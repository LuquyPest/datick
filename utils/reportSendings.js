// v19.1 (conception/v19-rapports.md): what each report sent became. One row per sending, whatever sent it:
//   kind    scheduled (utils/scheduledReports.js) | weekly | monthly (posted in Discord) | org (one organisation)
//   mode    auto (on its date) | manual (« envoyer maintenant ») | test (to oneself)
//   result  done | partial (some addresses refused it) | failed
//   reason  no_mail | no_email | address | auth | refused | unreachable | channel | discord | rights | build | other: never the raw
//           message of the mail server, which can name what it should not
// The file itself is not kept. Rows go after a year.
const { parseJsonField } = require('./jsonField');
const logger = require('./logger');

const KEEP_DAYS = 365, MAX_LIMIT = 500;
const KINDS = ['scheduled', 'weekly', 'monthly', 'org'], MODES = ['auto', 'manual', 'test'], RESULTS = ['done', 'partial', 'failed'];

// Why an e-mail did not leave, from the error of instanceMail.js or nodemailer
function reasonOf(err) {
  const code = String(err?.code || ''), smtp = Number(err?.responseCode) || 0;
  if (err?.reason) return err.reason;
  if (err?.status === 409) return 'no_mail';
  if (err?.status === 400) return 'address';
  if (code === 'EAUTH' || smtp === 535) return 'auth';
  if (code === 'EENVELOPE' || (smtp >= 400 && smtp < 600)) return 'refused';
  if (['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ENOTFOUND', 'ECONNREFUSED', 'ECONNRESET'].includes(code)) return 'unreachable';
  return 'other';
}

// Never stops what it describes
async function write(db, e) {
  try {
    await db('INSERT INTO report_sendings (kind, ref_id, name, owner_id, mode, format, recipients, total, result, reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [e.kind, e.refId || null, e.name ? String(e.name).slice(0, 120) : null, e.ownerId || null, e.mode || 'auto', e.format || null, JSON.stringify(e.recipients || []), e.total ?? null, e.result, e.reason || null]);
  } catch (err) { logger.warn('Historique des envois de rapports', { err: err.message }); }
}

const shape = r => ({ id: r.id, kind: r.kind, refId: r.ref_id || null, name: r.name || null, mode: r.mode, format: r.format || null, recipients: parseJsonField(r.recipients, []) || [],
  total: r.total === null ? null : Number(r.total), result: r.result, reason: r.reason || null, at: r.at, ...(r.known === undefined ? {} : { known: !!Number(r.known) }) });
const like = s => `%${String(s).replace(/[\\%_]/g, '\\$&')}%`;

// ownerId: only the scheduled reports of that person (utils/scheduledReports.js: the view_audit permission)
async function list(db, { q = '', kind = '', mode = '', result = '', report = '', days = 0, limit = 50, offset = 0, ownerId = null } = {}) {
  const where = ['1 = 1'], params = [];
  if (ownerId) { where.push("r.kind = 'scheduled' AND r.owner_id = ?"); params.push(String(ownerId)); }
  if (KINDS.includes(kind)) { where.push('r.kind = ?'); params.push(kind); }
  if (MODES.includes(mode)) { where.push('r.mode = ?'); params.push(mode); }
  if (RESULTS.includes(result)) { where.push('r.result = ?'); params.push(result); }
  if (report) { where.push("r.kind = 'scheduled' AND r.ref_id = ?"); params.push(Number(report) || 0); }
  if (Number(days) > 0) { where.push('r.at > NOW() - INTERVAL ? DAY'); params.push(Math.min(Number(days), KEEP_DAYS)); }
  const text = String(q).trim().slice(0, 100);
  if (text) { where.push("(r.name LIKE ? OR CONCAT_WS(' ', JSON_EXTRACT(r.recipients, '$[*].to')) LIKE ?)"); params.push(like(text), like(text)); }
  const max = Math.min(Math.max(parseInt(limit) || 50, 1), MAX_LIMIT), skip = Math.max(parseInt(offset) || 0, 0);
  const from = `FROM report_sendings r WHERE ${where.join(' AND ')}`;
  const [{ n }] = await db(`SELECT COUNT(*) AS n ${from}`, params);
  const rows = await db(`SELECT r.*, r.kind = 'scheduled' AND EXISTS (SELECT 1 FROM scheduled_reports s WHERE s.id = r.ref_id) AS known ${from} ORDER BY r.id DESC LIMIT ${max} OFFSET ${skip}`, params);
  return { total: Number(n), rows: rows.map(shape) };
}

// The last sending of each: Map « scheduled:3 », « weekly » → row. Tries to oneself do not count
async function latest(db) {
  const rows = await db("SELECT r.* FROM report_sendings r JOIN (SELECT MAX(id) AS id FROM report_sendings WHERE mode <> 'test' GROUP BY kind, IF(kind = 'scheduled', ref_id, 0)) m ON m.id = r.id").catch(() => []);
  return new Map(rows.map(r => [r.kind === 'scheduled' ? `scheduled:${r.ref_id}` : r.kind, shape(r)]));
}
// How many by hand in the last minute: a report cannot be sent in a loop
async function recent(db, { refId = null, ownerId = null, mode }) {
  const [r] = await db(`SELECT COUNT(*) AS n FROM report_sendings WHERE kind = 'scheduled' AND mode = ? AND at > NOW() - INTERVAL 1 MINUTE AND ${refId ? 'ref_id = ?' : 'owner_id = ?'}`, [mode, refId || ownerId]);
  return Number(r.n);
}
const purge = db => db('DELETE FROM report_sendings WHERE at < NOW() - INTERVAL ? DAY', [KEEP_DAYS]);

module.exports = { KEEP_DAYS, KINDS, MODES, RESULTS, reasonOf, write, list, latest, recent, purge };
