// Webhooks an API key subscribes to by itself (v12.4): what Zapier, Make and the like need — one
// address per automation, created when it is turned on and removed when it is turned off. Each call is
// a delivery like those of the space's webhook (utils/webhookDeliveries.js): recorded, signed, sent
// again. A subscription belongs to its key: it stops with it (revoked, expired, account disabled, API
// turned off), and a receiver answering « 410 Gone » ends it.
const crypto = require('crypto');

const { EVENTS, ITSM } = require('./webhookEvents');
const MAX_PER_KEY = 50;
const out = h => ({ id: h.id, event: h.event, url: h.url, created_at: h.created_at });

const list = async (db, keyId) => (await db('SELECT id, event, url, created_at FROM api_hooks WHERE api_key_id = ? ORDER BY id', [keyId])).map(out);

// → { hook, secret } (the secret is only shown here) or { error }
async function add(db, keyId, { url, event } = {}) {
  if (!EVENTS.includes(event)) return { error: `event : ${EVENTS.join(', ')}` };
  let u = null;
  try { u = new URL(typeof url === 'string' ? url : ''); } catch { /* invalid */ }
  if (!u || u.protocol !== 'https:' || u.username || u.password || u.href.length > 500) return { error: 'url : une adresse https://, 500 caractères au plus' };
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM api_hooks WHERE api_key_id = ?', [keyId]);
  if (Number(n) >= MAX_PER_KEY) return { error: `${MAX_PER_KEY} abonnements au plus par clé` };
  const secret = crypto.randomBytes(32).toString('hex');
  const { insertId } = await db('INSERT INTO api_hooks (api_key_id, event, url, secret) VALUES (?, ?, ?, ?)', [keyId, event, u.href, require('./secretBox').seal(secret)]);
  return { hook: (await list(db, keyId)).find(h => h.id === insertId), secret };
}
const remove = async (db, keyId, id) => (await db('DELETE FROM api_hooks WHERE id = ? AND api_key_id = ?', [id, keyId])).affectedRows > 0;
const gone = (db, id) => db('DELETE FROM api_hooks WHERE id = ?', [id]);

// The key behind the subscription still works
const LIVE = `FROM api_hooks h JOIN api_keys k ON k.id = h.api_key_id LEFT JOIN service_accounts sa ON sa.id = k.service_account_id
  WHERE k.active = 1 AND (k.expires_at IS NULL OR k.expires_at > NOW()) AND (k.service_account_id IS NULL OR sa.active = 1)
    AND (SELECT api_keys_enabled FROM guild_config WHERE id = 1) = 1`;
async function target(db, id) {
  const [h] = await db(`SELECT h.url, h.secret, h.event, k.permissions, sa.permissions AS sa_permissions ${LIVE} AND h.id = ?`, [id]);
  return h && allowed(h) ? { url: h.url, secret: require('./secretBox').open(h.secret), legacy: () => ({}) } : null;
}
// The permission may have been taken back since
const NEEDED = ['manage_hooks', 'read_tickets']; // the calls tell about the tickets
const needs = event => (ITSM.includes(event) ? [...NEEDED, 'read_itsm'] : NEEDED);
const allowed = h => { const p = require('./jsonField').parseJsonField(h.sa_permissions || h.permissions, []) || []; return needs(h.event).every(x => p.includes(x)); };
async function deliver(db, event, payload) {
  const rows = (await db(`SELECT h.id, h.event, k.permissions, sa.permissions AS sa_permissions ${LIVE} AND h.event = ?`, [event])).filter(allowed);
  await Promise.all(rows.map(h => require('./webhookDeliveries').deliver(db, `hook:${h.id}`, event, payload).catch(err => console.error('api hook', err.message))));
}

module.exports = { needs, EVENTS, MAX_PER_KEY, list, add, remove, gone, target, deliver };
