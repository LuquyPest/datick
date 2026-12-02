// Push notifications for the requesters (v11, conception/v11.md §3.4): from the member space, a
// requester allows notifications on their browser; a staff reply on one of their tickets then shows
// a notification (no content, only the ticket number) that opens the conversation in the space.
// The subscription is kept for each of the member's identities (Discord account, e-mail address).
//
// Table (bootstrap.js): member_push_subscriptions (member_id, endpoint, p256dh, auth_key).
const { globalQuery } = require('./globalDb');

const MAX_PER_MEMBER = 10;

async function subscribe(ids, sub) {
  const push = require('../web/routes/push');
  if (!sub?.endpoint || typeof sub.keys?.p256dh !== 'string' || typeof sub.keys?.auth !== 'string') return { status: 400, error: 'Abonnement invalide' };
  if (!push.isValidPushEndpoint(sub.endpoint)) return { status: 400, error: 'Service de notification non autorisé' };
  for (const id of ids) {
    const [n] = await globalQuery('SELECT COUNT(*) AS n FROM member_push_subscriptions WHERE member_id = ?', [id]);
    if (Number(n.n) >= MAX_PER_MEMBER) await globalQuery('DELETE FROM member_push_subscriptions WHERE member_id = ? ORDER BY created_at LIMIT 1', [id]);
    await globalQuery(`INSERT INTO member_push_subscriptions (member_id, endpoint, p256dh, auth_key) VALUES (?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE p256dh = VALUES(p256dh), auth_key = VALUES(auth_key)`, [id, sub.endpoint, sub.keys.p256dh, sub.keys.auth]);
  }
  return { ok: true };
}
async function unsubscribe(ids, endpoint) {
  if (typeof endpoint !== 'string') return { status: 400, error: 'endpoint requis' };
  await globalQuery('DELETE FROM member_push_subscriptions WHERE member_id IN (?) AND endpoint = ?', [ids, endpoint]);
  return { ok: true };
}

// A staff reply on ticketId: the requester's browsers show it
async function notifyReply(guildId, memberId, ticketId, { title, body }) {
  const push = require('../web/routes/push');
  if (!push.vapidOn()) return 0;
  const subs = await globalQuery('SELECT id, endpoint, p256dh, auth_key FROM member_push_subscriptions WHERE member_id = ?', [String(memberId)]).catch(() => []);
  const webpush = require('web-push');
  const payload = JSON.stringify({ title, body, ticketId, url: `/espace/${guildId}/${ticketId}` });
  let sent = 0;
  for (const s of subs) {
    if (!push.isValidPushEndpoint(s.endpoint)) continue;
    try { await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_key } }, payload, { TTL: 3600 }); sent++; }
    catch (err) { if (err.statusCode === 404 || err.statusCode === 410) await globalQuery('DELETE FROM member_push_subscriptions WHERE id = ?', [s.id]).catch(() => null); }
  }
  return sent;
}

module.exports = { MAX_PER_MEMBER, subscribe, unsubscribe, notifyReply };
