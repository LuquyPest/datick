// Outgoing e-mails of a space (v12): every message to a requester by e-mail is recorded in
// email_outbox. Sent at once when the mail server takes it (the row keeps no content: it is the
// delivery history); otherwise kept with its content and sent again with an exponential backoff
// (job « email-outbox ») until the server takes it, refuses it for good (5xx) or the attempts run
// out. Before v12 a refused or unreachable server lost the staff's reply without a trace.
//
// The signatures (DKIM, S/MIME: utils/emailSigning.js, v12.4) are made at each attempt: the row keeps
// the message without them.
//
// The Message-ID is fixed before the first attempt: sent twice (the server took it but its answer
// was lost), it is the same message for the recipient's software, and the thread of the ticket
// (email_threads.last_message_id) stays right. A failed message can be sent again by hand from
// Settings → E-mail, with that same Message-ID: no second copy in the ticket's thread.
const { getTenantDb } = require('./tenantDb');

// Minutes to wait after attempt n (1-based): about 1 day 18 hours in all, then « failed »
const BACKOFF_MIN = [1, 5, 15, 60, 180, 360, 720, 1440];
const MAX_ATTEMPTS = BACKOFF_MIN.length + 1;
// A message bigger than this (attachments in base64) is not kept for a retry: it fails at once
const MAX_PAYLOAD = 24 * 1024 * 1024;
const KEEP_DAYS = 30;
const PER_RUN = 20;

const backoffMinutes = attempts => BACKOFF_MIN[Math.min(attempts, BACKOFF_MIN.length) - 1] || BACKOFF_MIN[0];

// A refusal the server will repeat: 5xx reply, or a message nodemailer itself cannot build or address.
// Everything else (connection, timeout, 4xx, authentication) may pass later: the founders get the
// error in Settings and the message waits.
function isPermanent(err) {
  const code = Number(err?.responseCode);
  if (code >= 500 && code < 600) return true;
  return ['EENVELOPE', 'EMESSAGE'].includes(err?.code) && !(code >= 400 && code < 500);
}

const errText = err => String(err?.response || err?.message || err || 'erreur').replace(/\s+/g, ' ').slice(0, 500);

// nodemailer message ⇄ JSON (Buffers of the attachments in base64)
function serialize(msg) {
  const json = JSON.stringify({ ...msg, attachments: (msg.attachments || []).map(a => ({ filename: a.filename, content: Buffer.from(a.content).toString('base64'), ...(a.contentType ? { contentType: a.contentType } : {}) })) });
  return json.length > MAX_PAYLOAD ? null : json;
}
function deserialize(json) {
  const msg = JSON.parse(json);
  msg.attachments = (msg.attachments || []).map(a => ({ ...a, content: Buffer.from(a.content, 'base64') }));
  return msg;
}

const toOf = msg => String(msg.to?.address || msg.to || '').slice(0, 254);

// Sends msg (with its messageId) through the space's SMTP. Returns { sent, queued, failed, error }.
// transportOf: async () => nodemailer transport (utils/emailTickets.js smtpTransport)
async function send(db, msg, { ticketId = null, transportOf }) {
  const ins = await db(
    "INSERT INTO email_outbox (ticket_id, to_address, subject, message_id, status, attempts) VALUES (?, ?, ?, ?, 'sending', 1)",
    [ticketId, toOf(msg), String(msg.subject || '').slice(0, 300), String(msg.messageId).slice(0, 255)]);
  const id = ins.insertId;
  try {
    const transport = await transportOf();
    try { await transport.sendMail(await require('./emailSigning').sign(db, msg)); } finally { transport.close?.(); }
    await db("UPDATE email_outbox SET status = 'sent', sent_at = NOW(), last_error = NULL WHERE id = ?", [id]);
    return { sent: true, id };
  } catch (err) {
    const error = errText(err);
    const payload = serialize(msg);
    if (isPermanent(err) || !payload) {
      await db("UPDATE email_outbox SET status = 'failed', last_error = ?, payload = ? WHERE id = ?", [payload ? error : `${error} (message trop lourd pour être gardé)`.slice(0, 500), payload, id]);
      return { failed: true, id, error };
    }
    await db("UPDATE email_outbox SET status = 'pending', last_error = ?, payload = ?, next_attempt_at = NOW() + INTERVAL ? MINUTE WHERE id = ?", [error, payload, backoffMinutes(1), id]);
    return { queued: true, id, error };
  }
}

// One more attempt for a waiting row (job or « Send again »). Returns the new status.
async function attempt(db, row, transportOf) {
  // Taken by this run only: another instance (or a double click) does not send it at the same time
  const claim = await db("UPDATE email_outbox SET status = 'sending', attempts = attempts + 1 WHERE id = ? AND status IN ('pending', 'failed')", [row.id]);
  if (!claim.affectedRows) return 'busy';
  const attempts = Number(row.attempts) + 1;
  try {
    const msg = deserialize(row.payload);
    const transport = await transportOf();
    try { await transport.sendMail(await require('./emailSigning').sign(db, msg)); } finally { transport.close?.(); }
    await db("UPDATE email_outbox SET status = 'sent', sent_at = NOW(), last_error = NULL, payload = NULL, next_attempt_at = NULL WHERE id = ?", [row.id]);
    return 'sent';
  } catch (err) {
    const done = isPermanent(err) || attempts >= MAX_ATTEMPTS;
    await db(`UPDATE email_outbox SET status = ?, last_error = ?, next_attempt_at = ${done ? 'NULL' : 'NOW() + INTERVAL ? MINUTE'} WHERE id = ?`,
      done ? ['failed', errText(err), row.id] : ['pending', errText(err), backoffMinutes(attempts), row.id]);
    return done ? 'failed' : 'pending';
  }
}

// Due messages of one space; one run at a time per space (Redis lock)
async function processSpace(guildId) {
  const db = getTenantDb(guildId);
  const { getRedis } = require('./redis');
  if (!(await getRedis().set(`lock:outbox:${guildId}`, '1', 'EX', 300, 'NX'))) return { skipped: 'déjà en cours' };
  const counts = { sent: 0, pending: 0, failed: 0 };
  try {
    // A row left « sending » by a crash in the middle of a send: back in the queue after 10 minutes
    await db("UPDATE email_outbox SET status = 'pending', next_attempt_at = NOW() WHERE status = 'sending' AND payload IS NOT NULL AND updated_at < NOW() - INTERVAL 10 MINUTE");
    const rows = await db("SELECT id, attempts, payload FROM email_outbox WHERE status = 'pending' AND next_attempt_at <= NOW() ORDER BY next_attempt_at LIMIT ?", [PER_RUN]);
    if (!rows.length) return counts;
    const email = require('./emailTickets');
    const s = await email.emailSettings(db, { withSecrets: true });
    if (!s.enabled) return counts; // the box was turned off: the messages wait
    for (const row of rows) {
      const r = await attempt(db, row, () => email.smtpTransport(s));
      if (counts[r] !== undefined) counts[r]++;
    }
    if (counts.failed) await db('UPDATE email_settings SET last_error = ? WHERE id = 1', [`Envoi : ${counts.failed} message(s) abandonné(s), voir la file d'envoi`]).catch(() => null);
    return counts;
  } finally {
    await getRedis().del(`lock:outbox:${guildId}`).catch(() => null);
  }
}

// Job « email-outbox »: every active space with messages due; old history purged
async function runOutbox() {
  const { globalQuery } = require('./globalDb');
  const guilds = await globalQuery("SELECT guild_id FROM guilds WHERE status = 'active'");
  const total = { sent: 0, pending: 0, failed: 0 };
  for (const { guild_id: guildId } of guilds) {
    const db = getTenantDb(guildId);
    const [due] = await db("SELECT COUNT(*) AS n FROM email_outbox WHERE (status = 'pending' AND next_attempt_at <= NOW()) OR (status = 'sending' AND payload IS NOT NULL AND updated_at < NOW() - INTERVAL 10 MINUTE)").catch(() => [{ n: 0 }]);
    if (Number(due?.n)) {
      const r = await processSpace(guildId).catch(err => { console.error('email-outbox', guildId, err.message); return {}; });
      for (const k of Object.keys(total)) total[k] += r[k] || 0;
    }
    await db(`DELETE FROM email_outbox WHERE status IN ('sent', 'failed', 'cancelled', 'sending', 'bounced') AND created_at < NOW() - INTERVAL ${KEEP_DAYS} DAY`).catch(() => null);
  }
  return total;
}

// ── Settings → E-mail: the queue and its history ──
async function list(db, { status = '', limit = 50 } = {}) {
  const where = ['pending', 'sent', 'failed', 'cancelled', 'sending', 'bounced'].includes(status) ? 'WHERE status = ?' : '';
  const rows = await db(`SELECT id, ticket_id, to_address, subject, status, attempts, next_attempt_at, last_error, created_at, sent_at FROM email_outbox ${where} ORDER BY id DESC LIMIT ?`,
    where ? [status, limit] : [limit]);
  const counts = Object.fromEntries((await db('SELECT status, COUNT(*) AS n FROM email_outbox GROUP BY status')).map(r => [r.status, Number(r.n)]));
  return { items: rows, counts: { pending: 0, sending: 0, sent: 0, failed: 0, cancelled: 0, bounced: 0, ...counts } };
}

// « Send again »: a failed or waiting message, at once. Returns { status } or { error }.
async function retryNow(db, id) {
  const [row] = await db('SELECT id, attempts, payload, status FROM email_outbox WHERE id = ?', [id]);
  if (!row) return { error: 'Message introuvable', status: 404 };
  if (!['pending', 'failed'].includes(row.status) || !row.payload) return { error: 'Ce message ne peut pas être renvoyé', status: 400 };
  const email = require('./emailTickets');
  const s = await email.emailSettings(db, { withSecrets: true });
  if (!s.enabled) return { error: 'La boîte e-mail est désactivée', status: 400 };
  return { status: await attempt(db, row, () => email.smtpTransport(s)) };
}

async function cancel(db, id) {
  const r = await db("UPDATE email_outbox SET status = 'cancelled', payload = NULL, next_attempt_at = NULL WHERE id = ? AND status IN ('pending', 'failed')", [id]);
  return r.affectedRows > 0;
}

module.exports = { send, attempt, processSpace, runOutbox, list, retryNow, cancel, isPermanent, backoffMinutes, serialize, deserialize, MAX_ATTEMPTS };
