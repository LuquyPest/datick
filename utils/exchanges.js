// v20.3 (conception/v20-integrations.md): what Datick exchanged with the other tools, in one journal.
// integration_exchanges holds what was written nowhere; the outbox of the e-mails, the deliveries of the
// webhooks and the calls are read in their own tables (list), where they already are.
//   connector  email | whatsapp | messenger | instagram | telegram | sms | phone | widget | slack | teams |
//              github | gitlab | jira | crm | monitoring | webhook | extension | api
//   ref_id     the monitoring source, or the extension
//   direction  in | out
//   what       message | call | ticket | notification | action | issue | sync | card | alert | event | read | test
//   result     ok | failed | refused (what came in and was not accepted) | waiting | cancelled
//   reason     one word of REASONS — never the text of an error, which may name an address
// Never a text, an address, a number nor a secret. Kept 30 days.
const logger = require('./logger');

const KEEP_DAYS = 30, MAX_ROWS = 50000;
const CHAT = ['whatsapp', 'messenger', 'instagram', 'telegram', 'sms'];
const CONNECTORS = ['email', ...CHAT, 'phone', 'widget', 'slack', 'teams', 'github', 'gitlab', 'jira', 'crm', 'monitoring', 'webhook', 'extension', 'api'];
const RESULTS = ['ok', 'waiting', 'failed', 'refused', 'cancelled'];
const REASONS = ['auth', 'forbidden', 'gone', 'limit', 'size', 'recipient', 'window', 'timeout', 'unreachable', 'tls', 'signature', 'address', 'off', 'format', 'server', 'rejected', 'other'];

// An error in one word: its HTTP status first, else what its text says
function reasonOf(status, text = '') {
  const s = Number(status) || Number(/(?:réponse|HTTP|status) (\d{3})/i.exec(text)?.[1]) || 0, t = String(text).toLowerCase();
  if (/signature|secret_token|jeton invalide/.test(t)) return 'signature';
  if (/24 h/.test(t)) return 'window';
  if (/adresse refusée|privée/.test(t)) return 'address';
  if (/désactivé|coupé|retiré/.test(t)) return 'off';
  if (/json|corps invalide|attendu/.test(t)) return 'format';
  if (s === 401 || /\b53[045]\b|authenti|invalid_grant|unauthori[sz]ed|credentials|login|mot de passe|jeton refusé|access token/.test(t)) return 'auth';
  if (s === 403) return 'forbidden';
  if (s === 404 || s === 410) return 'gone';
  if (s === 429 || /too many|limite|quota|trop de/.test(t)) return 'limit';
  if (s === 413 || /volumineu|too large|trop lourd/.test(t)) return 'size';
  if (s >= 500 && s < 550) return 'server';
  if (/\b5[05][0-9]\b|\b5\.\d\.\d\b|mailbox|user unknown|recipient/.test(t)) return 'recipient';
  if (s >= 400) return 'rejected';
  if (/certificat|certificate|\btls\b|\bssl\b/.test(t)) return 'tls';
  if (/timeout|timed out|etimedout|ne répond pas|pas de réponse/.test(t)) return 'timeout';
  if (/injoignable|econn|enotfound|ehost|eai_again|fetch failed|getaddrinfo/.test(t)) return 'unreachable';
  return 'other';
}

// Never stops nor delays by an error what it describes. A failure that comes back, alike, within the
// hour adds one to the line already there: a mailbox out of reach is read again every minute.
async function write(db, { connector, refId = null, direction = 'out', what, result = 'ok', status = null, error = null, ticketId = null }) {
  try {
    const reason = result === 'ok' ? null : reasonOf(status, error || '');
    if (result !== 'ok' && !ticketId) {
      const [last] = await db('SELECT id, direction, what, result, reason, ticket_id FROM integration_exchanges WHERE connector = ? AND ref_id <=> ? AND last_at > NOW() - INTERVAL 1 HOUR ORDER BY id DESC LIMIT 1', [connector, refId]);
      if (last && !last.ticket_id && last.direction === direction && last.what === what && last.result === result && last.reason === reason) { await db('UPDATE integration_exchanges SET times = times + 1, last_at = NOW() WHERE id = ?', [last.id]); return; }
    }
    await db('INSERT INTO integration_exchanges (connector, ref_id, direction, what, result, reason, ticket_id) VALUES (?, ?, ?, ?, ?, ?, ?)', [connector, refId, direction, what, result, reason, ticketId || null]);
  } catch (err) { logger.warn('Journal des échanges', { err: err.message }); }
}

// ── Reading: four tables, the same columns ──
const SOURCES = [
  { only: null, table: 'integration_exchanges', at: 'x.last_at', result: 'x.result', ticket: 'x.ticket_id', connector: 'x.connector', ref: 'x.ref_id',
    cols: "'x' AS src, x.id, x.connector, x.ref_id, x.direction, x.what, x.reason, NULL AS error, NULL AS http, NULL AS label, x.times" },
  { only: ['email'], table: 'email_outbox', at: 'x.created_at', ticket: 'x.ticket_id', connector: "'email'", ref: 'NULL',
    result: "CASE x.status WHEN 'sent' THEN 'ok' WHEN 'pending' THEN 'waiting' WHEN 'sending' THEN 'waiting' WHEN 'cancelled' THEN 'cancelled' ELSE 'failed' END",
    cols: "'mail' AS src, x.id, 'email' AS connector, NULL AS ref_id, 'out' AS direction, 'message' AS what, NULL AS reason, IF(x.status = 'sent', NULL, x.last_error) AS error, NULL AS http, NULL AS label, x.attempts AS times" },
  { only: ['webhook', 'extension', 'api'], table: 'webhook_deliveries', at: 'x.created_at', ticket: 'x.ticket_id',
    connector: "CASE WHEN x.target = 'space' THEN 'webhook' WHEN x.target LIKE 'ext:%' THEN 'extension' ELSE 'api' END", ref: "IF(x.target LIKE 'ext:%', CAST(SUBSTRING(x.target, 5) AS UNSIGNED), NULL)",
    result: "CASE x.status WHEN 'delivered' THEN 'ok' WHEN 'pending' THEN 'waiting' WHEN 'sending' THEN 'waiting' WHEN 'cancelled' THEN 'cancelled' ELSE 'failed' END",
    cols: "'hook' AS src, x.id, CASE WHEN x.target = 'space' THEN 'webhook' WHEN x.target LIKE 'ext:%' THEN 'extension' ELSE 'api' END AS connector, IF(x.target LIKE 'ext:%', CAST(SUBSTRING(x.target, 5) AS UNSIGNED), NULL) AS ref_id, 'out' AS direction, IF(x.event = 'ping', 'test', 'event') AS what, NULL AS reason, IF(x.status = 'delivered', NULL, x.last_error) AS error, x.response_status AS http, x.event AS label, x.attempts AS times" },
  { only: ['phone'], table: 'calls', at: 'x.started_at', ticket: 'x.ticket_id', connector: "'phone'", ref: 'NULL', result: "'ok'",
    cols: "'call' AS src, x.id, 'phone' AS connector, NULL AS ref_id, x.direction, 'call' AS what, NULL AS reason, NULL AS error, NULL AS http, x.status AS label, 1 AS times" },
];

// The typed names of the sources and of the extensions, read when shown (they may have changed)
async function names(db) {
  const all = async (sql, connector) => (await db(sql).catch(() => [])).map(r => [`${connector}:${r.id}`, r.name]);
  return new Map([...await all('SELECT id, name FROM monitoring_sources', 'monitoring'), ...await all('SELECT id, name FROM extensions', 'extension')]);
}

async function list(db, { connector = '', direction = '', result = '', days = 0, q = '', limit = 50, offset = 0 } = {}) {
  const [kind, ref] = String(connector).split(':');
  const max = Math.min(Math.max(parseInt(limit) || 50, 1), 500), skip = Math.min(Math.max(parseInt(offset) || 0, 0), MAX_ROWS);
  const since = Number(days) > 0 ? Math.min(Number(days), KEEP_DAYS) : KEEP_DAYS;
  const ticket = /^\s*#?(\d{1,9})\s*$/.exec(String(q))?.[1];
  if ((connector && !CONNECTORS.includes(kind)) || (String(q).trim() && !ticket)) return { total: 0, rows: [] };
  let total = 0;
  const parts = [], params = [];
  for (const s of SOURCES) {
    if (kind && s.only && !s.only.includes(kind)) continue;
    const where = [`${s.at} > NOW() - INTERVAL ? DAY`], p = [since];
    if (kind) { where.push(`${s.connector} = ?`); p.push(kind); }
    if (ref) { where.push(`${s.ref} = ?`); p.push(Number(ref) || 0); }
    if (['in', 'out'].includes(direction)) { if (s.only && s.only[0] !== 'phone') { if (direction === 'in') continue; } else { where.push('x.direction = ?'); p.push(direction); } }
    if (RESULTS.includes(result)) { where.push(`${s.result} = ?`); p.push(result); }
    if (ticket) { where.push(`${s.ticket} = ?`); p.push(Number(ticket)); }
    const from = `FROM ${s.table} x WHERE ${where.join(' AND ')}`;
    total += Number((await db(`SELECT COUNT(*) AS n ${from}`, p))[0].n);
    parts.push(`(SELECT ${s.cols}, ${s.result} AS result, ${s.ticket} AS ticket_id, ${s.at} AS at ${from} ORDER BY at DESC, id DESC LIMIT ${skip + max})`);
    params.push(...p);
  }
  if (!parts.length) return { total: 0, rows: [] };
  const rows = await db(`SELECT * FROM (${parts.join(' UNION ALL ')}) e ORDER BY at DESC, id DESC LIMIT ${max} OFFSET ${skip}`, params);
  const named = await names(db);
  return { total, rows: rows.map(r => ({ id: `${r.src}${r.id}`, connector: r.connector, refId: r.ref_id ? Number(r.ref_id) : null, name: r.ref_id ? named.get(`${r.connector}:${r.ref_id}`) || null : null,
    direction: r.direction, what: r.what, label: r.label || null, result: r.result, times: Number(r.times) || 1, at: r.at, ticketId: r.ticket_id || null,
    reason: ['ok', 'cancelled'].includes(r.result) ? null : r.reason || (r.error || r.http ? reasonOf(r.http, r.error || '') : null) })) };
}

// By connector (« monitoring:3 » when it has a reference): the last exchange, the last one that went
// through, and the week. What waits or was cancelled says nothing of the state.
async function summary(db) {
  const out = new Map();
  for (const s of SOURCES) {
    const from = `FROM ${s.table} x WHERE ${s.at} > NOW() - INTERVAL ${KEEP_DAYS} DAY`;
    const rows = await db(`SELECT ${s.connector} AS connector, ${s.ref} AS ref_id, MAX(IF(${s.result} = 'ok', ${s.at}, NULL)) AS ok_at, MAX(IF(${s.result} IN ('failed', 'refused'), ${s.at}, NULL)) AS bad_at, MAX(${s.at}) AS at,
      SUM(${s.at} > NOW() - INTERVAL 7 DAY AND ${s.result} IN ('failed', 'refused')) AS bad, SUM(${s.at} > NOW() - INTERVAL 7 DAY) AS n ${from} GROUP BY 1, 2`).catch(() => []);
    for (const r of rows) {
      const key = r.ref_id ? `${r.connector}:${r.ref_id}` : r.connector, cur = out.get(key) || { at: null, okAt: null, badAt: null, week: 0, failed: 0 };
      const late = (a, b) => (!a || (b && new Date(b) > new Date(a)) ? b || a : a);
      out.set(key, { at: late(cur.at, r.at), okAt: late(cur.okAt, r.ok_at), badAt: late(cur.badAt, r.bad_at), week: cur.week + Number(r.n), failed: cur.failed + Number(r.bad) });
    }
  }
  return out;
}

// Once an hour per space at most
const last = new Map();
async function purge(db, guildId, now = Date.now()) {
  if (now - (last.get(guildId) || 0) < 3600000) return;
  last.set(guildId, now);
  await db('DELETE FROM integration_exchanges WHERE last_at < NOW() - INTERVAL ? DAY', [KEEP_DAYS]);
  const [old] = await db('SELECT id FROM integration_exchanges ORDER BY id DESC LIMIT 1 OFFSET ?', [MAX_ROWS]);
  if (old) await db('DELETE FROM integration_exchanges WHERE id <= ?', [old.id]);
}

module.exports = { KEEP_DAYS, CONNECTORS, CHAT, REASONS, reasonOf, write, list, summary, purge };
