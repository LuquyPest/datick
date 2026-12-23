// v18.3 (conception/v18.md): what each automation did, and why a rule was ignored. One row per passage in
// automation_runs; the counters (ticket_rule_runs) and the journal of the ticket stay as they were.
//   kind    rule | subjects (the simple rules by subject) | sla | ola | resolved | silence | reminder | recurring | monitoring | report
//   result  done | failed | skipped | waiting (a rule with steps that wait: its flow says the rest)
//   detail  { trigger, branch, done: [types], failed: [{ action, step, reason }], why, unmet: [fields], objective, percent }
// Only types are kept, never the text of a message nor an address. Kept 30 days, 7 for what was ignored.
const { parseJsonField } = require('./jsonField');
const logger = require('./logger');

const KEEP_DAYS = 30, KEEP_SKIPPED_DAYS = 7, MAX_ROWS = 50000;
const RESULTS = ['done', 'failed', 'skipped', 'waiting', 'stopped'];
const KINDS = ['rule', 'subjects', 'sla', 'ola', 'resolved', 'silence', 'reminder', 'recurring', 'monitoring', 'report'];

// Never stops nor delays by an error what it describes
async function write(db, entries) {
  const list = [entries].flat().filter(Boolean);
  if (!list.length) return;
  await db('INSERT INTO automation_runs (kind, ref_id, name, ticket_id, flow_id, result, detail) VALUES ?', [list.map(e => [e.kind, e.refId || null, e.name ? String(e.name).slice(0, 120) : null, e.ticketId || null, e.flowId || null, e.result, JSON.stringify(e.detail || {})])])
    .catch(err => logger.warn('Journal des automatisations', { err: err.message }));
}
// A rule that waited went one step further
async function flowStep(db, flowId, { types = [], failed = [] }) {
  if (!types.length && !failed.length) return;
  try {
    const [r] = await db('SELECT id, detail FROM automation_runs WHERE flow_id = ?', [flowId]);
    if (!r) return;
    const d = parseJsonField(r.detail, {}) || {};
    await db('UPDATE automation_runs SET detail = ? WHERE id = ?', [JSON.stringify({ ...d, done: [...(d.done || []), ...types], failed: [...(d.failed || []), ...failed] }), r.id]);
  } catch (err) { logger.warn('Journal des automatisations', { err: err.message }); }
}

// The conditions that did not hold, from the results of the engine (evalList)
const unmetOf = results => [...new Set(results.filter(r => !r.ok).flatMap(r => (r.results ? unmetOf(r.results) : [r.field])))];

// ── Reading ──
// A rule that waits says where its flow is now; one that is no longer known (a year later) is over
const RESULT = `CASE WHEN r.result <> 'waiting' OR f.status = 'running' THEN r.result WHEN JSON_LENGTH(r.detail, '$.failed') > 0 THEN 'failed' WHEN f.status = 'done' THEN 'done' ELSE 'stopped' END`;
const like = s => `%${String(s).replace(/[\\%_]/g, '\\$&')}%`;
async function list(db, { q = '', automation = '', result = '', days = 0, limit = 50, offset = 0 } = {}) {
  const where = ['1 = 1'], params = [];
  const [kind, ref] = String(automation).split(':');
  if (automation) { where.push('r.kind = ?'); params.push(KINDS.includes(kind) ? kind : ''); if (ref) { where.push('r.ref_id = ?'); params.push(Number(ref) || 0); } }
  if (RESULTS.includes(result)) { where.push(`${RESULT} = ?`); params.push(result); }
  if (Number(days) > 0) { where.push('r.created_at > NOW() - INTERVAL ? DAY'); params.push(Math.min(Number(days), KEEP_DAYS)); }
  const text = String(q).trim().slice(0, 100), number = /^#?(\d{1,9})$/.exec(text);
  if (number) { where.push('r.ticket_id = ?'); params.push(Number(number[1])); }
  else if (text) { where.push('(r.name LIKE ? OR t.subject LIKE ?)'); params.push(like(text), like(text)); }
  const from = `FROM automation_runs r LEFT JOIN tickets t ON t.id = r.ticket_id AND t.deleted_at IS NULL LEFT JOIN rule_flows f ON f.id = r.flow_id WHERE ${where.join(' AND ')}`;
  const max = Math.min(Math.max(parseInt(limit) || 50, 1), 500), skip = Math.max(parseInt(offset) || 0, 0);
  const [{ n }] = await db(`SELECT COUNT(*) AS n ${from}`, params);
  const rows = await db(`SELECT r.id, r.kind, r.ref_id, r.name, r.ticket_id, r.detail, r.created_at, t.id AS seen, t.subject, ${RESULT} AS result, f.reason AS flow_reason,
    r.kind = 'rule' AND EXISTS (SELECT 1 FROM ticket_rules x WHERE x.id = r.ref_id) AS known ${from} ORDER BY r.id DESC LIMIT ${max} OFFSET ${skip}`, params);
  return { total: Number(n), rows: rows.map(r => ({ id: r.id, kind: r.kind, refId: r.ref_id || null, name: r.name || null, at: r.created_at, result: r.result, ticketId: r.seen || null, subject: r.subject || null,
    href: Number(r.known) ? `/reglages/regles/${r.ref_id}` : null, detail: { ...(parseJsonField(r.detail, {}) || {}), ...(r.flow_reason ? { reason: r.flow_reason } : {}) } })) };
}

// Once an hour per space at most
const last = new Map();
async function purge(db, guildId, now = Date.now()) {
  if (now - (last.get(guildId) || 0) < 3600000) return;
  last.set(guildId, now);
  await db("DELETE FROM automation_runs WHERE created_at < NOW() - INTERVAL ? DAY OR (result = 'skipped' AND created_at < NOW() - INTERVAL ? DAY)", [KEEP_DAYS, KEEP_SKIPPED_DAYS]);
  const [old] = await db('SELECT id FROM automation_runs ORDER BY id DESC LIMIT 1 OFFSET ?', [MAX_ROWS]);
  if (old) await db('DELETE FROM automation_runs WHERE id <= ?', [old.id]);
}

module.exports = { KEEP_DAYS, KEEP_SKIPPED_DAYS, write, flowStep, unmetOf, list, purge };
