// v15.1: the « Activité » tab of a record (problem, organisation…), read from the journal.
// Who did what and when, never the details: they may name tickets the reader cannot see, and the
// whole journal keeps its own permission (view_audit).
const { ACTIONS } = require('./audit');

const LIMIT = 100;
// A contact is written in the journal under several targets (its card, its identities): give the list
// of them, [[type, id, actions?], …], instead of « type »; « actions » keeps only these ones
async function recordActivity(db, type, id) {
  const targets = (Array.isArray(type) ? type : [[type, id]]).map(([t, i, only]) => (only ? [t, String(i), only] : [t, String(i)]));
  const rows = await db(`SELECT id, actor_tag, action, created_at FROM audit_log WHERE ${targets.map(t => `(target_type = ? AND target_id = ?${t[2] ? ' AND action IN (?)' : ''})`).join(' OR ')} ORDER BY id DESC LIMIT ?`, [...targets.flat(1), LIMIT]);
  return rows.map(r => ({ id: r.id, actor: r.actor_tag, action: r.action, label: ACTIONS[r.action]?.[0] || r.action, at: r.created_at }));
}
module.exports = { recordActivity };
