// Review after an incident (v14.8): once it is resolved, the team writes what happened, why, what went
// well or badly, and what it will do so that it does not happen again. The figures come from the
// incident itself. A draft is read by those who write it; published, by the whole staff.
// Each action has someone in charge and a date; that person is told the day before, then each week late.

const FIELDS = ['summary', 'impact', 'cause', 'good', 'bad'];
const MAX_TEXT = 5000, MAX_ACTIONS = 50;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ymd = d => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : d ? String(d).slice(0, 10) : null);
const realDate = s => { if (!DATE_RE.test(String(s))) return false; const d = new Date(`${s}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
const minutes = (a, b) => (a && b ? Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000)) : null);

async function figures(db, inc) {
  const ups = await db('SELECT kind, state, created_at FROM incident_updates WHERE incident_id = ? ORDER BY id', [inc.id]);
  const [n] = await db('SELECT COUNT(*) AS tickets, COUNT(DISTINCT owner_id) AS members FROM incident_tickets WHERE incident_id = ?', [inc.id]);
  const at = test => ups.find(test)?.created_at || null;
  return { duration: minutes(inc.created_at, inc.resolved_at), firstUpdate: minutes(inc.created_at, at(u => u.kind === 'update')),
    identified: minutes(inc.created_at, at(u => ['identified', 'monitoring'].includes(u.state))), updates: ups.filter(u => u.kind === 'update').length, tickets: Number(n.tickets), members: Number(n.members) };
}
const shapeAction = a => ({ id: a.id, title: a.title, ownerId: a.owner_id || null, ownerTag: a.owner_tag || null, dueOn: ymd(a.due_on), doneAt: a.done_at || null, late: !a.done_at && !!a.due_on && ymd(a.due_on) < ymd(new Date()) });
const actionsOf = async (db, id) => (await db(`SELECT a.*, u.username AS owner_tag FROM incident_actions a LEFT JOIN dashboard_users u ON u.user_id = a.owner_id
  WHERE a.incident_id = ? ORDER BY a.done_at IS NOT NULL, a.due_on IS NULL, a.due_on, a.id`, [id])).map(shapeAction);
const resolvedIncident = async (db, id) => {
  const [inc] = await db('SELECT id, title, created_at, resolved_at FROM incidents WHERE id = ?', [id]);
  if (!inc) return { error: 'Incident introuvable', status: 404 };
  return inc.resolved_at ? { inc } : { error: 'L\'incident n\'est pas encore résolu', status: 409 };
};

async function get(db, id, { canManage }) {
  const r = await resolvedIncident(db, id);
  if (r.error) return r;
  const [v] = await db('SELECT * FROM incident_reviews WHERE incident_id = ?', [id]);
  const published = !!v?.published_at;
  if (!canManage && !published) return { figures: await figures(db, r.inc), published: false, actions: [] };
  const [p] = v?.problem_id ? await db('SELECT id, title, status FROM problems WHERE id = ?', [v.problem_id]) : [];
  return { figures: await figures(db, r.inc), published, publishedAt: v?.published_at || null, updatedAt: v?.updated_at || null, updatedBy: v?.updated_by || null,
    ...Object.fromEntries(FIELDS.map(k => [k, v?.[k] || ''])), problem: p ? { id: p.id, title: p.title, status: p.status } : null, actions: await actionsOf(db, id) };
}
async function save(db, id, input = {}, actor) {
  const r = await resolvedIncident(db, id);
  if (r.error) return r;
  const [cur] = await db('SELECT * FROM incident_reviews WHERE incident_id = ?', [id]);
  const v = {};
  for (const k of FIELDS) v[k] = typeof input[k] === 'string' ? input[k].trim().slice(0, MAX_TEXT) || null : input[k] === undefined ? cur?.[k] ?? null : null;
  v.problem_id = input.problemId === undefined ? cur?.problem_id ?? null : Number(input.problemId) || null;
  if (v.problem_id && v.problem_id !== cur?.problem_id && !(await db('SELECT 1 FROM problems WHERE id = ?', [v.problem_id])).length) return { error: 'Problème introuvable' };
  const publish = input.published === undefined ? !!cur?.published_at : !!input.published;
  if (publish && (!v.summary || !v.cause)) return { error: 'Pour publier : au moins le résumé et la cause' };
  v.published_at = publish ? cur?.published_at || new Date() : null;
  v.updated_by = String(actor?.username || actor?.tag || '').slice(0, 100);
  const cols = Object.keys(v);
  await db(`INSERT INTO incident_reviews (incident_id, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')}) ON DUPLICATE KEY UPDATE ${cols.map(c => `${c} = VALUES(${c})`).join(', ')}`, [id, ...cols.map(c => v[c])]);
  return { ok: true, justPublished: publish && !cur?.published_at };
}
async function saveAction(db, id, actionId, input = {}) {
  const r = await resolvedIncident(db, id);
  if (r.error) return r;
  const [cur] = actionId ? await db('SELECT * FROM incident_actions WHERE id = ? AND incident_id = ?', [actionId, id]) : [];
  if (actionId && !cur) return { error: 'Action introuvable', status: 404 };
  const title = input.title === undefined && cur ? cur.title : typeof input.title === 'string' ? input.title.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
  if (!title) return { error: 'Décris l\'action' };
  const dueOn = input.dueOn === undefined ? ymd(cur?.due_on) : input.dueOn || null;
  if (dueOn && !realDate(dueOn)) return { error: 'Date au format AAAA-MM-JJ' };
  const ownerId = input.ownerId === undefined ? cur?.owner_id ?? null : input.ownerId ? String(input.ownerId) : null;
  if (ownerId && ownerId !== cur?.owner_id && !(await db("SELECT 1 FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [ownerId])).length) return { error: 'Personne introuvable' };
  const doneAt = input.done === undefined ? cur?.done_at ?? null : input.done ? cur?.done_at || new Date() : null;
  if (cur) await db('UPDATE incident_actions SET title = ?, owner_id = ?, due_on = ?, done_at = ?, reminded_on = IF(due_on <=> ?, reminded_on, NULL) WHERE id = ?', [title, ownerId, dueOn, doneAt, dueOn, cur.id]);
  else {
    const [{ n }] = await db('SELECT COUNT(*) AS n FROM incident_actions WHERE incident_id = ?', [id]);
    if (Number(n) >= MAX_ACTIONS) return { error: `${MAX_ACTIONS} actions au plus` };
    await db('INSERT INTO incident_actions (incident_id, title, owner_id, due_on, done_at) VALUES (?, ?, ?, ?, ?)', [id, title, ownerId, dueOn, doneAt]);
  }
  return { ok: true };
}
async function deleteAction(db, id, actionId) {
  const r = await db('DELETE FROM incident_actions WHERE id = ? AND incident_id = ?', [actionId, id]);
  return r.affectedRows ? { ok: true } : { error: 'Action introuvable', status: 404 };
}

// The person in charge: the day before, then every seven days once late → number of reminders
async function remind(db, guildId) {
  const today = ymd(new Date()), tomorrow = ymd(new Date(Date.now() + 864e5));
  const rows = await db(`SELECT a.*, i.title AS incident FROM incident_actions a JOIN incidents i ON i.id = a.incident_id WHERE a.done_at IS NULL AND a.owner_id IS NOT NULL AND a.due_on <= ?
    AND (a.reminded_on IS NULL OR (a.due_on < ? AND a.reminded_on <= ? - INTERVAL 7 DAY)) LIMIT 500`, [tomorrow, today, today]);
  for (const a of rows) {
    await db('UPDATE incident_actions SET reminded_on = ? WHERE id = ?', [today, a.id]);
    const due = ymd(a.due_on);
    require('./sse').sendToUser(guildId, a.owner_id, 'followed', { ticketId: null, kind: 'incident', title: `Action à faire : ${a.title}`.slice(0, 120), body: `${due < today ? 'En retard, prévue le' : 'Prévue le'} ${due} · ${a.incident}` });
  }
  return rows.length;
}
async function runReminders() {
  const { getTenantDb } = require('./tenantDb');
  for (const { guild_id } of await require('./guildScan').getActiveGuilds()) await remind(getTenantDb(guild_id), guild_id).catch(err => console.error('revues d\'incident:', guild_id, err.message));
}

module.exports = { FIELDS, get, save, saveAction, deleteAction, remind, runReminders };
