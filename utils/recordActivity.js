// v15.1: the « Activité » tab of a record (problem, organisation…), read from the journal.
// Who did what and when, never the details: they may name tickets the reader cannot see, and the
// whole journal keeps its own permission (view_audit).
const { ACTIONS } = require('./audit');

const LIMIT = 100;
async function recordActivity(db, type, id) {
  const rows = await db('SELECT id, actor_tag, action, created_at FROM audit_log WHERE target_type = ? AND target_id = ? ORDER BY id DESC LIMIT ?', [type, String(id), LIMIT]);
  return rows.map(r => ({ id: r.id, actor: r.actor_tag, action: r.action, label: ACTIONS[r.action]?.[0] || r.action, at: r.created_at }));
}
module.exports = { recordActivity };
