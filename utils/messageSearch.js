// Full-text search over ticket conversations (member messages, staff replies, internal notes)
// and subjects / member names. Words of 3+ characters use the FULLTEXT index on ticket_notes.content (prefix
// match); a query made only of shorter words falls back to LIKE.
const { norm } = require('./subjectMatch');

const SOURCES = {
  member: ['user'],
  staff: ['reply', 'scheduled', 'discord'],
  notes: ['web'],
};

const SEARCH_MAX_SECONDS = 5;
const TOO_BROAD = 'Trop de messages contiennent ces mots : ajoute un mot plus précis, ou cherche dans un seul statut ou un seul auteur';

// Words of the query, without the boolean-mode operators
function terms(q) {
  return [...new Set(String(q).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean))].slice(0, 8);
}

const likeEscape = s => s.replace(/[%_\\]/g, '\\$&');

// SQL condition on ticket_notes (alias n) matching the query
function matchSql(q) {
  const words = terms(q);
  if (words.length && words.every(w => w.length >= 3)) {
    return { sql: 'MATCH(n.content) AGAINST (? IN BOOLEAN MODE)', params: [words.map(w => `+${w}*`).join(' ')] };
  }
  return { sql: 'n.content LIKE ?', params: [`%${likeEscape(String(q).trim())}%`] };
}

// ~160 characters around the first matched word
function snippet(content, words) {
  const text = String(content).replace(/\s+/g, ' ').trim();
  const lower = norm(text);
  let at = -1;
  for (const w of words) { const i = lower.indexOf(norm(w)); if (i >= 0 && (at < 0 || i < at)) at = i; }
  if (at < 0 || text.length <= 160) return text.slice(0, 160) + (text.length > 160 ? '…' : '');
  const start = Math.max(0, at - 60);
  return (start > 0 ? '…' : '') + text.slice(start, start + 160) + (start + 160 < text.length ? '…' : '');
}

// { results: [{ ticket, hits, match: { id, author_tag, source, created_at, snippet } | null }], total, page, pages, terms }
// v21.1: written: the messages alone, not the subject nor the name (the search page has them apart);
// where / since: the filters of the tickets, and messages written from that date; seconds: how long at most
async function searchMessages(db, { q, source = '', status = '', vis, page = 1, limit = 20, written = false, where: more = null, since = null, seconds = SEARCH_MAX_SECONDS }) {
  const words = terms(q);
  const m = matchSql(q);
  const srcList = SOURCES[source];
  const noteWhere = [m.sql, ...(srcList ? ['n.source IN (?)'] : []), ...(since ? ['n.created_at >= ?'] : [])].join(' AND ');
  const noteParams = [...m.params, ...(srcList ? [srcList] : []), ...(since ? [since] : [])];
  // A subject or member-name match counts only when every source is searched.
  // v12 (ROADMAP 4.1): the tickets are found from the matching messages and, separately, from their
  // subject or member name, each through an index (FULLTEXT ft_tickets_subject for words of 3+
  // characters: a word that starts like the query, as in the messages), then joined. A condition
  // « matching messages OR subject LIKE '%…%' » made MariaDB read every ticket of the space
  // (3 s a search on a million tickets, enough to hold every database connection)
  const like = `%${likeEscape(String(q).trim())}%`;
  const ft = m.sql.startsWith('MATCH');
  const hitsSql = `SELECT n.ticket_id, COUNT(*) AS hits, MAX(n.created_at) AS last_at FROM ticket_notes n WHERE ${noteWhere} GROUP BY n.ticket_id`;
  const subject = srcList || written ? null : ft
    ? { sql: 'SELECT s.id, 0, NULL FROM tickets s WHERE MATCH(s.subject, s.owner_tag) AGAINST (? IN BOOLEAN MODE)', params: m.params }
    : { sql: 'SELECT s.id, 0, NULL FROM tickets s WHERE s.subject LIKE ? OR s.owner_tag LIKE ?', params: [like, like] };
  const found = subject
    ? `SELECT ticket_id, SUM(hits) AS hits, MAX(last_at) AS last_at FROM (${hitsSql} UNION ALL ${subject.sql}) u GROUP BY ticket_id`
    : hitsSql;
  const where = [vis.sql, ...(status ? ['t.status = ?'] : []), ...(more?.sql || [])];
  const from = `FROM (${found}) h JOIN tickets t ON t.id = h.ticket_id
    WHERE ${where.join(' AND ')}`;
  const foundParams = [...noteParams, ...(subject ? subject.params : [])];
  const whereParams = [...vis.params, ...(status ? [status] : []), ...(more?.params || [])];

  const offset = (page - 1) * limit;
  // v12 (ROADMAP 4.1): words found in a large share of the messages of a big space make MariaDB
  // read millions of rows (38 s measured on a million tickets): stopped after SEARCH_MAX_SECONDS so
  // that the database connections stay available to everyone; the person is asked for more words
  const bounded = sql => `SET STATEMENT max_statement_time = ${Number(seconds)} FOR ${sql}`;
  let rows, total;
  try {
    [rows, [{ total }]] = await Promise.all([
      db(bounded(`SELECT t.id, t.owner_tag, t.subject, t.status, t.stage, t.priority, t.created_at, t.closed_at,
                 COALESCE(h.hits, 0) AS hits, h.last_at
          ${from} ORDER BY COALESCE(h.last_at, t.created_at) DESC LIMIT ? OFFSET ?`),
        [...foundParams, ...whereParams, limit, offset]),
      db(bounded(`SELECT COUNT(*) AS total ${from}`), [...foundParams, ...whereParams]),
    ]);
  } catch (err) {
    if (err?.errno === 1969) throw Object.assign(new Error(TOO_BROAD), { status: 422 });
    throw err;
  }

  // Latest matching message of each ticket on this page. v12 (ROADMAP 4.1): with full-text words, the
  // messages are read by ticket (index) and the words checked here, as the FULLTEXT index does (each
  // word starts a word of the message): MATCH would make MariaDB read every matching message of the
  // space first (seconds on a large base when the words are common)
  const byTicket = new Map();
  const ids = rows.filter(r => r.hits > 0).map(r => r.id);
  if (ids.length) {
    const notes = await db(
      `SELECT n.id, n.ticket_id, n.author_tag, n.source, n.content, n.created_at FROM ticket_notes n
       WHERE n.ticket_id IN (?) AND ${ft ? [srcList ? 'n.source IN (?)' : '1', ...(since ? ['n.created_at >= ?'] : [])].join(' AND ') : noteWhere} ORDER BY n.created_at DESC LIMIT ${ft ? 3000 : 500}`,
      [ids, ...(ft ? [...(srcList ? [srcList] : []), ...(since ? [since] : [])] : noteParams)]
    );
    const wanted = words.map(norm);
    const hit = n => !ft || (toks => wanted.every(w => toks.some(t => t.startsWith(w))))(norm(n.content).split(/[^\p{L}\p{N}]+/u));
    for (const n of notes) if (!byTicket.has(n.ticket_id) && hit(n)) byTicket.set(n.ticket_id, n);
  }

  const results = rows.map(({ hits, last_at, ...ticket }) => {
    const n = byTicket.get(ticket.id);
    return {
      ticket, hits: Number(hits),
      match: n ? { id: n.id, author_tag: n.author_tag, source: n.source, created_at: n.created_at, snippet: snippet(n.content, words) } : null,
    };
  });
  return { results, total: Number(total), page, pages: Math.ceil(total / limit), terms: words };
}

module.exports = { searchMessages, terms, snippet, SOURCES, SEARCH_MAX_SECONDS };
