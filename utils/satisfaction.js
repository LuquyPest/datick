// Satisfaction, read in one place (v22.2, conception/v22-satisfaction.md): the ratings received, whatever
// way they came (Discord buttons or the survey page), and what is done about the low ones.
// A low rating (≤ guild_config.low_rating_threshold, 0 = none) is in one of four states:
//   new        nobody has taken it
//   taken      someone has (rating_followups.assignee_id)
//   contacted  the requester was written to again after it (tickets.followup_at, POST /api/tickets/:id/followup)
//   done       somebody said it is dealt with
// Everything is limited to the tickets the reader may open (vis, on the alias « t »).
const { parseJsonField } = require('./jsonField');
const { recordEvent } = require('./audit');

const STATE = `CASE WHEN f.done_at IS NOT NULL THEN 'done' WHEN t.followup_at >= r.rated_at THEN 'contacted' WHEN f.assignee_id IS NOT NULL THEN 'taken' ELSE 'new' END`;
const FROM = `FROM ticket_ratings r JOIN tickets t ON t.id = r.ticket_id LEFT JOIN rating_followups f ON f.rating_id = r.id
  LEFT JOIN dashboard_users u ON u.user_id = r.closed_by_id LEFT JOIN organizations o ON o.id = t.organization_id LEFT JOIN teams tm ON tm.id = t.team_id`;
const COLS = `r.id, r.ticket_id, r.rating, r.comment, r.rated_at, r.closed_by_id, t.subject, t.owner_id, t.owner_tag, t.status, t.followup_at, t.followup_by_tag, COALESCE(u.username, IF(r.closed_by_id = t.closed_by_id, t.closed_by_tag, NULL)) AS staff,
  o.name AS organization, tm.name AS team, f.assignee_id, f.assignee_tag, f.note, f.done_at, f.done_by_tag, COALESCE(f.rev, 0) AS rev, ${STATE} AS state`;
const ORDERS = { ticket: 'r.ticket_id', rating: 'r.rating', date: 'r.rated_at', owner: 't.owner_tag', staff: 'staff', organization: 'o.name', team: 'tm.name', state: `FIELD(${STATE}, 'new', 'taken', 'contacted', 'done')`, assignee: 'f.assignee_tag' };
const STATES = ['new', 'taken', 'contacted', 'done'];
const like = v => `%${v.slice(0, 100).replace(/[\\%_]/g, m => `\\${m}`)}%`;

async function threshold(db) {
  const [c] = await db('SELECT low_rating_threshold FROM guild_config WHERE id = 1');
  return Number(c?.low_rating_threshold ?? 2);
}
const shape = (r, low) => ({ id: r.id, ticketId: r.ticket_id, rating: Number(r.rating), comment: r.comment, at: r.rated_at, subject: r.subject, owner: r.owner_tag, ticketStatus: r.status, staff: r.staff || null, organization: r.organization || null, team: r.team || null,
  low: Number(r.rating) <= low, state: r.state, assigneeId: r.assignee_id, assignee: r.assignee_tag, note: r.note, doneAt: r.done_at, doneBy: r.done_by_tag, contactedAt: r.state === 'contacted' || (r.followup_at && r.followup_at >= r.rated_at) ? r.followup_at : null, contactedBy: r.followup_at && r.followup_at >= r.rated_at ? r.followup_by_tag : null, rev: Number(r.rev) });

// q: the filters of the address; period: { from, to } or null; me: the reader. low: only what is to be handled
function conditions(q, { vis, low, period, me, onlyLow }) {
  const word = k => (typeof q[k] === 'string' ? q[k].trim() : ''), where = [vis.sql], params = [...vis.params];
  const add = (sql, ...p) => { where.push(sql); params.push(...p); };
  if (onlyLow) add('(r.rating <= ? OR f.rating_id IS NOT NULL)', low);
  const search = word('q'), num = /^#?(\d{1,9})$/.exec(search);
  if (search) add(`(t.owner_tag LIKE ? OR t.subject LIKE ? OR r.comment LIKE ?${num ? ' OR r.ticket_id = ?' : ''})`, like(search), like(search), like(search), ...(num ? [Number(num[1])] : []));
  if (/^[1-5]$/.test(word('note'))) add('r.rating = ?', Number(word('note')));
  if (word('note') === 'basse') add('r.rating <= ?', low);
  if (word('commentaire') === 'avec') add("r.comment IS NOT NULL AND r.comment <> ''");
  if (word('commentaire') === 'sans') add("(r.comment IS NULL OR r.comment = '')");
  if (STATES.includes(word('etat'))) add(`${STATE} = ?`, word('etat'));
  if (word('etat') === 'attente') add(`${STATE} IN ('new', 'taken')`);
  if (word('suivi') === 'moi') add('f.assignee_id = ?', String(me));
  else if (word('suivi') === 'personne') add('f.assignee_id IS NULL');
  else if (word('suivi')) add('f.assignee_id = ?', word('suivi').slice(0, 80));
  if (word('equipier')) add('r.closed_by_id = ?', word('equipier').slice(0, 80));
  for (const [k, col] of [['organisation', 't.organization_id'], ['equipe', 't.team_id']]) if (/^\d{1,9}$/.test(word(k))) add(`${col} = ?`, Number(word(k)));
  if (period) add('r.rated_at >= ? AND r.rated_at < ?', period.from, period.to);
  return { sql: where.join(' AND '), params };
}
async function list(db, q, { vis, period, me, onlyLow = false, limit = 50, offset = 0 }) {
  const low = await threshold(db), w = conditions(q, { vis, low, period, me, onlyLow });
  const [col, way] = String(q.sort || '').split(':'), known = Object.hasOwn(ORDERS, col), by = known ? ORDERS[col] : ORDERS.date, dir = known && way !== 'desc' ? 'ASC' : 'DESC';
  const [rows, [{ total }]] = await Promise.all([
    db(`SELECT ${COLS} ${FROM} WHERE ${w.sql} ORDER BY (${by} IS NULL), ${by} ${dir}, r.id DESC LIMIT ? OFFSET ?`, [...w.params, limit, offset]),
    db(`SELECT COUNT(*) AS total ${FROM} WHERE ${w.sql}`, w.params),
  ]);
  return { rows: rows.map(r => shape(r, low)), total: Number(total), threshold: low };
}
// One answer: every question with the words it was asked with, what was done, and the other ratings of the person
async function one(db, id, { vis }) {
  const low = await threshold(db);
  const [row] = await db(`SELECT ${COLS} ${FROM} WHERE r.id = ? AND ${vis.sql}`, [id, ...vis.params]);
  if (!row) return null;
  const [[answer], history, others] = await Promise.all([
    db('SELECT a.answers, q.version FROM survey_responses a LEFT JOIN survey_requests q ON q.id = a.request_id WHERE a.ticket_id = ? ORDER BY a.id DESC LIMIT 1', [row.ticket_id]),
    db("SELECT id, action, actor_tag, details, created_at FROM audit_log WHERE ticket_id = ? AND action IN ('ticket_followup', 'rating_followup') ORDER BY id DESC LIMIT 50", [row.ticket_id]),
    db(`SELECT r.id, r.ticket_id, r.rating, r.rated_at FROM ticket_ratings r JOIN tickets t ON t.id = r.ticket_id WHERE r.owner_id = ? AND r.id <> ? AND ${vis.sql} ORDER BY r.rated_at DESC LIMIT 5`, [row.owner_id, id, ...vis.params]),
  ]);
  const a = parseJsonField(answer?.answers, null) || {};
  return { ...shape(row, low), ownerId: row.owner_id, threshold: low, version: answer?.version ?? null,
    answers: (a.questions || []).map(q => ({ label: q.label, type: q.type, value: a.answers?.[q.id] ?? null })),
    history: history.map(h => { const d = parseJsonField(h.details, {}) || {}; return { id: h.id, action: h.action, by: h.actor_tag, at: h.created_at, done: d.done, assignee: d.assignee, note: !!d.note }; }),
    others: others.map(o => ({ id: o.id, ticketId: o.ticket_id, rating: Number(o.rating), at: o.rated_at })) };
}

// input: { assigneeId?, note?, done?, expected: the rev shown }. Another change made meanwhile → 409, nothing written
async function follow(db, id, input, { guildId, actor, vis }) {
  const has = k => Object.hasOwn(input, k), expected = Number(input.expected);
  if (!Number.isInteger(expected) || expected < 0) return { error: 'Version affichée requise', status: 400 };
  const [row] = await db(`SELECT ${COLS} ${FROM} WHERE r.id = ? AND ${vis.sql}`, [id, ...vis.params]);
  if (!row) return { error: 'Introuvable', status: 404 };
  const set = [], params = [], said = {};
  if (has('assigneeId')) {
    const uid = input.assigneeId ? String(input.assigneeId) : null;
    const [who] = uid ? await db("SELECT username FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [uid]) : [];
    if (uid && (!who || !(await require('./gradePermissions').canUserSeeTicket(db, uid, (await db('SELECT id, visibility_grade_id FROM tickets WHERE id = ?', [row.ticket_id]))[0])))) return { error: 'Cette personne ne peut pas ouvrir ce ticket', status: 400 };
    set.push('assignee_id = ?', 'assignee_tag = ?'); params.push(uid, who?.username || null); said.assignee = who?.username || null;
  }
  if (has('note')) {
    const note = typeof input.note === 'string' ? input.note.trim() : '';
    if (note.length > 2000) return { error: 'Note de suivi : 2000 caractères au plus', status: 400 };
    set.push('note = ?'); params.push(note || null); said.note = true; // the text itself stays out of the journal
  }
  if (has('done')) {
    if (typeof input.done !== 'boolean') return { error: 'Champ « done » invalide', status: 400 };
    set.push(input.done ? 'done_at = NOW()' : 'done_at = NULL', 'done_by_tag = ?'); params.push(input.done ? actor.tag : null); said.done = input.done;
  }
  if (!set.length) return { error: 'Rien à enregistrer', status: 400 };
  await db('INSERT IGNORE INTO rating_followups (rating_id) VALUES (?)', [id]);
  const w = await db(`UPDATE rating_followups SET ${set.join(', ')}, rev = rev + 1 WHERE rating_id = ? AND rev = ?`, [...params, id, expected]);
  if (!w.affectedRows) return { error: 'Ce suivi a été modifié entre-temps', status: 409, conflict: await one(db, id, { vis }) };
  await recordEvent(db, { actor, action: 'rating_followup', ticketId: row.ticket_id, targetType: 'rating', targetId: id, details: said });
  // The person it is given to is told, as for the alert itself
  if (said.assignee && String(input.assigneeId) !== String(actor.id) && String(input.assigneeId) !== row.assignee_id) {
    require('./sse').sendToUser(guildId, String(input.assigneeId), 'low_rating', { ticketId: row.ticket_id, rating: Number(row.rating), subject: row.subject, ownerTag: row.owner_tag });
  }
  return { value: await one(db, id, { vis }) };
}

// The figures of a period next to the one before, and (canRead) what is waiting now
async function overview(db, { period, vis, me, canRead }) {
  const length = period.to - period.from, before = { from: new Date(period.from.getTime() - length), to: period.from };
  const S = require('./surveys');
  const figures = async p => {
    const rows = await db(`SELECT r.rating, COUNT(*) AS n, SUM(r.comment IS NOT NULL AND r.comment <> '') AS c FROM ticket_ratings r JOIN tickets t ON t.id = r.ticket_id WHERE r.rated_at >= ? AND r.rated_at < ? AND ${vis.sql} GROUP BY r.rating`, [p.from, p.to, ...vis.params]);
    const distribution = [1, 2, 3, 4, 5].map(rating => ({ rating, count: Number(rows.find(x => Number(x.rating) === rating)?.n || 0) })), total = distribution.reduce((a, d) => a + d.count, 0);
    return { total, comments: rows.reduce((a, x) => a + Number(x.c || 0), 0), average: total ? Math.round(distribution.reduce((a, d) => a + d.rating * d.count, 0) / total * 10) / 10 : null, distribution };
  };
  const [now, past, survey, surveyBefore, low, settings] = await Promise.all([figures(period), figures(before), S.stats(db, { ...period, vis }), S.stats(db, { ...before, vis }), threshold(db), S.settings(db)]);
  const out = { ...now, before: { total: past.total, average: past.average, ratePct: surveyBefore.ratePct }, survey: { sent: survey.sent, answered: survey.answered, ratePct: survey.ratePct, questions: survey.questions }, threshold: low, mode: settings.mode, waiting: null };
  if (!canRead || !low) return out;
  const w = conditions({}, { vis, low, period: null, me, onlyLow: true });
  const [n] = await db(`SELECT SUM(${STATE} = 'new') AS fresh, SUM(${STATE} = 'taken') AS taken, SUM(${STATE} = 'taken' AND f.assignee_id = ?) AS mine, SUM(${STATE} = 'contacted') AS contacted, MIN(IF(${STATE} = 'new', r.rated_at, NULL)) AS oldest ${FROM} WHERE ${w.sql}`, [String(me), ...w.params]);
  const first = await list(db, { etat: 'new', sort: 'date:asc' }, { vis, me, onlyLow: true, limit: 5 });
  return { ...out, waiting: { new: Number(n.fresh || 0), taken: Number(n.taken || 0), mine: Number(n.mine || 0), contacted: Number(n.contacted || 0), oldest: n.oldest, first: first.rows } };
}

module.exports = { STATES, list, one, follow, overview, threshold };
