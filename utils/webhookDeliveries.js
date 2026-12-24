// Outgoing webhooks of a space (v12): the space's webhook (Settings → Integrations) and those of its
// extensions. Each call is a delivery recorded in webhook_deliveries: sent at once, and when the
// receiver does not answer 2xx, sent again with an exponential backoff (job « webhook-retry ») until
// it does or the attempts run out. Before v12 a failed call was lost without a trace.
//
// Headers of every call (besides the signatures each target always had):
//   X-Datick-Delivery   id of the delivery, the same on every attempt: the receiver drops a repeat
//   X-Datick-Event      the event
//   X-Datick-Timestamp  Unix time of this attempt
//   X-Datick-Signature  « t=<timestamp>,v1=<HMAC-SHA256 hex of "<timestamp>.<body>"> » when a secret
//                       is set: the receiver refuses an old timestamp (replay) and a bad signature
// The secret and the address are read again at each attempt: a rotated secret signs the retries,
// a webhook turned off or removed cancels them. The body never changes from one attempt to the next.
const crypto = require('crypto');

const BACKOFF_MIN = [1, 5, 15, 60, 180, 360, 720, 1440];
const MAX_ATTEMPTS = BACKOFF_MIN.length + 1;
// The space's webhook is turned off after this many deliveries in a row given up (the founders are told)
const DISABLE_AFTER = 10;
const KEEP_DAYS = 30;
const PER_RUN = 50;
const backoffMinutes = n => BACKOFF_MIN[Math.min(n, BACKOFF_MIN.length) - 1] || BACKOFF_MIN[0];
const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('hex');

// Where a delivery goes, read now: { url, secret, legacy(body) → headers } or null (off, removed)
async function resolveTarget(db, target) {
  if (target === 'space') {
    const [cfg] = await db('SELECT webhooks_enabled, webhook_url, webhook_secret FROM guild_config LIMIT 1');
    if (!cfg?.webhooks_enabled || !cfg.webhook_url) return null;
    const secret = cfg.webhook_secret || null;
    // Headers of the space's webhook since v1, kept for the receivers that check them
    return { url: cfg.webhook_url, secret, legacy: (body, event) => ({ 'X-TicketBot-Event': event, ...(secret ? { 'X-TicketBot-Signature-256': `sha256=${hmac(secret, body)}` } : {}) }) };
  }
  const hook = /^hook:(\d+)$/.exec(target); // subscribed by an API key (v12.4, utils/apiHooks.js)
  if (hook) return require('./apiHooks').target(db, Number(hook[1]));
  const m = /^ext:(\d+)$/.exec(target);
  if (!m) return null;
  const [e] = await db('SELECT id, active, manifest, webhook_secret FROM extensions WHERE id = ?', [Number(m[1])]).catch(() => []);
  if (!e?.active || !e.webhook_secret) return null;
  let manifest = {};
  try { manifest = JSON.parse(e.manifest || '{}'); } catch { return null; }
  if (!manifest.webhook?.url) return null;
  return { url: manifest.webhook.url, secret: e.webhook_secret, legacy: body => ({ 'X-Datick-Signature-256': `sha256=${hmac(e.webhook_secret, body)}`, 'X-Datick-Extension': String(e.id) }) };
}

function headersFor(t, row) {
  const ts = Math.floor(Date.now() / 1000);
  return {
    ...t.legacy(row.body, row.event),
    'X-Datick-Delivery': row.delivery_id,
    'X-Datick-Event': row.event,
    'X-Datick-Timestamp': String(ts),
    ...(t.secret ? { 'X-Datick-Signature': `t=${ts},v1=${hmac(t.secret, `${ts}.${row.body}`)}` } : {}),
  };
}

// One HTTP call. → { ok, status, error, permanent }
async function post(t, row) {
  const r = await require('./webhookEmitter').safePostJson(t.url, row.body, headersFor(t, row)).catch(err => ({ error: true, message: err.message }));
  if (r?.blocked) return { permanent: true, error: 'Adresse refusée (https vers une adresse publique seulement)' };
  if (r?.timeout) return { error: 'Pas de réponse en 5 s' };
  if (r?.error || !r?.status) return { error: r?.message ? `Injoignable : ${r.message}` : 'Injoignable' };
  if (r.status >= 200 && r.status < 300) return { ok: true, status: r.status };
  return { status: r.status, error: `Réponse ${r.status}` };
}

// Records one attempt's outcome. done: no more tries (delivered, given up)
async function settle(db, row, attempts, res) {
  if (res.ok) {
    await db("UPDATE webhook_deliveries SET status = 'delivered', response_status = ?, last_error = NULL, next_attempt_at = NULL, delivered_at = NOW() WHERE id = ?", [res.status, row.id]);
    return 'delivered';
  }
  const hook = /^hook:(\d+)$/.exec(row.target);
  const gone = !!hook && res.status === 410; // the automation was turned off without saying so
  if (gone) await require('./apiHooks').gone(db, Number(hook[1]));
  const done = res.permanent || gone || attempts >= MAX_ATTEMPTS;
  if (done) {
    await db("UPDATE webhook_deliveries SET status = 'failed', response_status = ?, last_error = ?, next_attempt_at = NULL WHERE id = ?", [res.status || null, String(res.error).slice(0, 300), row.id]);
    if (row.target === 'space') await maybeDisable(db);
    return 'failed';
  }
  await db("UPDATE webhook_deliveries SET status = 'pending', response_status = ?, last_error = ?, next_attempt_at = NOW() + INTERVAL ? MINUTE WHERE id = ?",
    [res.status || null, String(res.error).slice(0, 300), backoffMinutes(attempts), row.id]);
  return 'pending';
}

// The space's webhook given up DISABLE_AFTER times in a row (and delivered never since): turned off,
// its waiting deliveries cancelled, the act in the log. Turning it back on is a founder's choice.
async function maybeDisable(db) {
  const last = await db("SELECT status FROM webhook_deliveries WHERE target = 'space' AND status IN ('delivered', 'failed') ORDER BY id DESC LIMIT ?", [DISABLE_AFTER]);
  if (last.length < DISABLE_AFTER || last.some(r => r.status !== 'failed')) return false;
  const r = await db('UPDATE guild_config SET webhooks_enabled = 0 WHERE webhooks_enabled = 1');
  if (!r.affectedRows) return false;
  await db("UPDATE webhook_deliveries SET status = 'cancelled', next_attempt_at = NULL, last_error = 'Webhook coupé après des échecs répétés' WHERE target = 'space' AND status = 'pending'");
  const { recordEvent } = require('./audit');
  await recordEvent(db, { actor: { id: 'system', username: 'Webhooks' }, action: 'webhook_auto_disabled', details: { failures: DISABLE_AFTER } }).catch(() => null);
  return true;
}

// A new delivery, tried at once. → 'delivered' | 'pending' | 'failed' | null (target off)
async function deliver(db, target, event, payload) {
  const t = await resolveTarget(db, target);
  if (!t) return null;
  const body = JSON.stringify({ event, timestamp: new Date().toISOString(), ...payload });
  const row = { delivery_id: crypto.randomUUID(), target, event: String(event).slice(0, 40), body };
  // ticket_id: the body names the requester — anonymising or erasing the ticket removes its deliveries
  const ticketId = Number.isInteger(payload?.ticketId) ? payload.ticketId : null;
  row.id = (await db("INSERT INTO webhook_deliveries (delivery_id, target, ticket_id, url, event, body, status, attempts) VALUES (?, ?, ?, ?, ?, ?, 'sending', 1)",
    [row.delivery_id, target, ticketId, String(t.url).slice(0, 500), row.event, body])).insertId;
  return settle(db, row, 1, await post(t, row));
}

// One more attempt of an existing delivery (job or « Send again »)
async function attempt(db, row, { manual = false } = {}) {
  const from = manual ? "('pending', 'failed', 'delivered', 'cancelled')" : "('pending')";
  const claim = await db(`UPDATE webhook_deliveries SET status = 'sending', attempts = attempts + 1 WHERE id = ? AND status IN ${from}`, [row.id]);
  if (!claim.affectedRows) return 'busy';
  const t = await resolveTarget(db, row.target);
  if (!t) {
    await db("UPDATE webhook_deliveries SET status = 'cancelled', next_attempt_at = NULL, last_error = 'Webhook désactivé ou retiré' WHERE id = ?", [row.id]);
    return 'cancelled';
  }
  // A manual try starts a new series: a failure then waits like a first one
  const attempts = manual ? 1 : Number(row.attempts) + 1;
  return settle(db, row, attempts, await post(t, row));
}

async function processSpace(guildId) {
  const db = require('./tenantDb').getTenantDb(guildId);
  const { getRedis } = require('./redis');
  if (!(await getRedis().set(`lock:webhooks:${guildId}`, '1', 'EX', 300, 'NX'))) return { skipped: 'déjà en cours' };
  const counts = { delivered: 0, pending: 0, failed: 0, cancelled: 0 };
  try {
    await db("UPDATE webhook_deliveries SET status = 'pending', next_attempt_at = NOW() WHERE status = 'sending' AND updated_at < NOW() - INTERVAL 10 MINUTE");
    const rows = await db("SELECT id, delivery_id, target, event, body, attempts FROM webhook_deliveries WHERE status = 'pending' AND next_attempt_at <= NOW() ORDER BY next_attempt_at LIMIT ?", [PER_RUN]);
    for (const row of rows) {
      const r = await attempt(db, row);
      if (counts[r] !== undefined) counts[r]++;
    }
    return counts;
  } finally {
    await getRedis().del(`lock:webhooks:${guildId}`).catch(() => null);
  }
}

// Job « webhook-retry »: every active space with deliveries due; history purged after 30 days
async function runRetries() {
  const { globalQuery } = require('./globalDb');
  const { getTenantDb } = require('./tenantDb');
  const guilds = await globalQuery("SELECT guild_id FROM guilds WHERE status = 'active'");
  const total = { delivered: 0, pending: 0, failed: 0, cancelled: 0 };
  for (const { guild_id: guildId } of guilds) {
    const db = getTenantDb(guildId);
    const [due] = await db("SELECT COUNT(*) AS n FROM webhook_deliveries WHERE (status = 'pending' AND next_attempt_at <= NOW()) OR (status = 'sending' AND updated_at < NOW() - INTERVAL 10 MINUTE)").catch(() => [{ n: 0 }]);
    if (Number(due?.n)) {
      const r = await processSpace(guildId).catch(err => { console.error('webhook-retry', guildId, err.message); return {}; });
      for (const k of Object.keys(total)) total[k] += r[k] || 0;
    }
    await db(`DELETE FROM webhook_deliveries WHERE status <> 'pending' AND created_at < NOW() - INTERVAL ${KEEP_DAYS} DAY`).catch(() => null);
    await require('./telephony').purge(db); // journal of the calls (v13)
  }
  return total;
}

// ── Settings → Integrations: the deliveries and their outcome ──
const STATUSES = ['pending', 'sending', 'delivered', 'failed', 'cancelled'];
async function list(db, { status = '', target = '', limit = 50 } = {}) {
  const where = [], params = [];
  if (STATUSES.includes(status)) { where.push('status = ?'); params.push(status); }
  if (target === 'space' || /^(ext|hook):\d+$/.test(target)) { where.push('target = ?'); params.push(target); }
  const rows = await db(`SELECT id, delivery_id, target, ticket_id, url, event, status, attempts, response_status, last_error, next_attempt_at, created_at, delivered_at
    FROM webhook_deliveries ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY id DESC LIMIT ?`, [...params, limit]);
  const counts = Object.fromEntries((await db('SELECT status, COUNT(*) AS n FROM webhook_deliveries GROUP BY status')).map(r => [r.status, Number(r.n)]));
  // v20.3: only the host. The rest of the address is often the key of the service it calls
  const host = u => { try { return new URL(u).host; } catch { return ''; } };
  return { items: rows.map(r => ({ ...r, url: host(r.url) })), counts: { pending: 0, sending: 0, delivered: 0, failed: 0, cancelled: 0, ...counts } };
}

// « Send again »: any delivery not being sent, at once, with its own id and body
async function retryNow(db, id) {
  const [row] = await db('SELECT id, delivery_id, target, event, body, attempts, status FROM webhook_deliveries WHERE id = ?', [id]);
  if (!row) return { error: 'Livraison introuvable', status: 404 };
  if (row.status === 'sending') return { error: 'Envoi déjà en cours', status: 409 };
  return { status: await attempt(db, row, { manual: true }) };
}

async function cancel(db, id) {
  return (await db("UPDATE webhook_deliveries SET status = 'cancelled', next_attempt_at = NULL WHERE id = ? AND status = 'pending'", [id])).affectedRows > 0;
}

module.exports = { deliver, attempt, processSpace, runRetries, list, retryNow, cancel, resolveTarget, headersFor, backoffMinutes, MAX_ATTEMPTS, DISABLE_AFTER };
