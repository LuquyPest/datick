// Suggested articles in a ticket (v11, conception/v11.md §3.4): the knowledge base articles whose
// words match the ticket's subject and first message — a plain word search, no AI. A word found in
// the title counts three times, in the text once; the most solved articles come first on a tie.
// v12 (ROADMAP 5.2): when the space allows it, the articles close in meaning join them (utils/kbSemantic.js).
const { LIVE, kbUrl, kbEnabled } = require('./knowledgeBase');

const STOP = new Set(('bonjour merci avec pour dans cette votre notre leurs mais plus tres bien faire peux pouvez depuis avoir etre sont quand comment pourquoi encore toujours aussi alors donc '
  + 'hello thanks thank please with from this that your have been when what where which there their about would could should cannot still also just').split(' '));
const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
function words(text, min = 4) {
  const counts = new Map();
  for (const w of fold(text).match(/[\p{L}\p{N}]{3,}/gu) || []) if (w.length >= min && !STOP.has(w)) counts.set(w, (counts.get(w) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, 8).map(([w]) => w);
}

async function suggest(db, guildId, ticket, { limit = 5, filter = { sql: '1=1', params: [] } } = {}) {
  const [first] = await db("SELECT content FROM ticket_notes WHERE ticket_id = ? AND source = 'user' AND deleted_at IS NULL ORDER BY id LIMIT 1", [ticket.id]).catch(() => []);
  const byWords = await wordSearch(db, words(`${ticket.subject || ''} ${ticket.subject || ''} ${first?.content || ''}`), { filter });
  // A confidential or anonymised ticket is never sent to a service
  const secret = ticket.visibility_grade_id === require('./gradePermissions').CONFIDENTIAL || ticket.anonymized_at;
  const found = secret ? byWords : await withMeaning(db, guildId, `${ticket.subject || ''}\n${first?.content || ''}`, byWords, { filter, limit, names: require('./aiAssist').namesOf(ticket) });
  return found.slice(0, limit).map(r => ({ id: r.id, question: r.question, excerpt: String(r.answer || '').replace(/[#*_`>[\]()]/g, '').replace(/\s+/g, ' ').slice(0, 160), visibility: r.visibility, url: r.visibility === 'public' ? kbUrl(guildId, r.id) : null, score: r.score }));
}

// Articles holding one of the words, the best first. live: false also reads the drafts and the keywords (who edits them)
async function wordSearch(db, ws, { filter, live = true }) {
  if (!ws.length) return [];
  const text = live ? 'answer' : "CONCAT(answer, ' ', keywords)";
  const like = ws.map(() => `(question LIKE ? OR ${text} LIKE ?)`).join(' OR ');
  const rows = await db(`SELECT id, question, answer, visibility, solved_count, ${text} AS haystack FROM faq_entries WHERE ${live ? `${LIVE} AND translation_of IS NULL` : '1=1'} AND ${filter.sql} AND (${like}) LIMIT 200`,
    [...filter.params, ...ws.flatMap(w => [`%${w}%`, `%${w}%`])]).catch(() => []);
  return rows.map(r => {
    const q = fold(r.question), a = fold(r.haystack);
    const score = ws.reduce((s, w) => s + (q.includes(w) ? 3 : 0) + (a.includes(w) ? 1 : 0), 0);
    return { ...r, score, solved: Number(r.solved_count) || 0 };
  }).filter(r => r.score > 0).sort((x, y) => y.score - x.score || y.solved - x.solved);
}

// The articles close in meaning added to those found by their words; the same list when that search is
// off or fails: a ticket opens all the same
async function withMeaning(db, guildId, text, byWords, { filter, limit, names = [] }) {
  const S = require('./kbSemantic');
  const close = await S.search(db, guildId, text, { filter, names, limit }).catch(() => null);
  if (!close?.length) return byWords;
  const known = new Map(byWords.map(r => [r.id, r]));
  const missing = close.map(c => c.id).filter(id => !known.has(id));
  if (missing.length) for (const r of await db('SELECT id, question, answer, visibility FROM faq_entries WHERE id IN (?)', [missing])) known.set(r.id, { ...r, score: 0 });
  return S.merge(byWords.map(r => r.id), close.map(c => c.id), limit).map(id => known.get(id)).filter(Boolean);
}

// The search box of the knowledge base page (v12): ids of the articles, the best first
async function find(db, guildId, text, { filter, limit = 30 }) {
  const q = String(text || '').trim().slice(0, 200);
  const byWords = await wordSearch(db, words(q, 3), { filter, live: false });
  return (await withMeaning(db, guildId, q, byWords, { filter, limit })).slice(0, limit).map(r => r.id);
}

// « ?? » in the reply box (v15.2): 8 articles for the words typed, or for the ticket when nothing is typed.
// In a reply, only what the requester may read — an article of the team never leaves by mistake. url: the
// public page, when the space has one; otherwise the text itself is inserted.
async function forComposer(db, guildId, ticket, { q = '', reply = true, filter }) {
  const text = String(q).trim().slice(0, 100);
  const org = Number(ticket.organization_id) || 0;
  const scope = reply
    ? { sql: `${filter.sql} AND (visibility IN ('public', 'members') OR (visibility = 'organization' AND organization_id IN (SELECT id FROM organizations WHERE id = ? OR id = (SELECT parent_id FROM organizations WHERE id = ?))))`, params: [...filter.params, org, org] }
    : filter;
  const ws = text ? words(text, 3) : words(`${ticket.subject || ''}`);
  let rows = await wordSearch(db, ws, { filter: scope });
  // One or two letters, or nothing about this ticket: by the title, the most useful first
  if (!rows.length) rows = await db(`SELECT id, question, answer, visibility FROM faq_entries WHERE ${LIVE} AND translation_of IS NULL AND ${scope.sql}${text ? ' AND question LIKE ?' : ''} ORDER BY solved_count DESC, id LIMIT 8`,
    [...scope.params, ...(text ? [`%${text.replace(/[%_\\]/g, '\\$&')}%`] : [])]);
  const online = await kbEnabled(db);
  return rows.slice(0, 8).map(r => ({ id: r.id, question: r.question, answer: r.answer, visibility: r.visibility, url: online && r.visibility === 'public' ? kbUrl(guildId, r.id) : null }));
}

module.exports = { suggest, find, words, forComposer };
