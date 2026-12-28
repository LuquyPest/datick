// Two people on the settings of a space (v22.0). Every writing of guild_config through
// web/routes/config.js holds one lock per space, and a page sends « expected »: for each setting it
// changes, the value it showed. When one of them has changed since, nothing at all is written: 409,
// with the current value of each and who set it (from the history), and the page lets the person choose.
// Without « expected » (API, older pages, import, restore) nothing is compared, as before.
//
// The lock is a Redis key with a short life: released when the writing ends, gone by itself if the
// process stops in the middle. Whoever waited too long on Discord checks that it still holds it
// before writing (held).
const crypto = require('crypto');
const { parseJsonField } = require('./jsonField');

const LOCK_MS = 10000;
const WAIT_MS = 11000; // longer than the life of a lock left behind: a change without « expected » is never refused for it
const BUSY = { status: 409, error: 'Quelqu\'un enregistre ces réglages en ce moment : réessaie dans un instant', conflict: { busy: true } };

async function lockConfig(guildId) {
  const redis = require('./redis').getRedis(), key = `lock:config:${guildId}`, token = crypto.randomBytes(8).toString('hex'), end = Date.now() + WAIT_MS;
  while (!(await redis.set(key, token, 'PX', LOCK_MS, 'NX'))) {
    if (Date.now() > end) return null;
    await new Promise(r => setTimeout(r, 40));
  }
  const held = async () => (await redis.get(key)) === token;
  return { held, release: async () => { if (await held().catch(() => false)) await redis.del(key).catch(() => null); } };
}
// fn(lock) alone for this space; the answer « busy » when nobody lets go in time
async function alone(guildId, fn) {
  const lock = await lockConfig(guildId);
  if (!lock) return BUSY;
  try { return await fn(lock); } finally { await lock.release(); }
}

// The same setting whatever its writing: 0 and false, '' and nothing, an empty list and none, keys in any order
function canon(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (Array.isArray(v)) return v.length ? v.map(canon) : null;
  if (typeof v === 'object') {
    const keys = Object.keys(v).filter(k => canon(v[k]) !== null).sort();
    return keys.length ? Object.fromEntries(keys.map(k => [k, canon(v[k])])) : null;
  }
  return v;
}
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

// Who changed these settings last: { field: { by, at } }
async function lastChanges(db, fields) {
  const out = {};
  for (const r of await db('SELECT actor_tag, created_at, changes FROM config_history ORDER BY id DESC LIMIT 200').catch(() => [])) {
    const changes = parseJsonField(r.changes, {}) || {};
    for (const f of fields) if (!out[f] && f in changes) out[f] = { by: r.actor_tag, at: r.created_at };
    if (fields.every(f => out[f])) break;
  }
  return out;
}
// A secret never leaves the server: the page expects the number of its last change instead of its value
async function secretRev(db, field) {
  const [r] = await db('SELECT MAX(id) AS id FROM config_history WHERE JSON_VALUE(changes, ?) IS NOT NULL', [`$.${field}.secret`]).catch(() => []);
  return Number(r?.id) || 0;
}

// → null to go on, or the refusal. current: what the space holds now, read under the lock
async function conflictOf(db, { expected, updates, current, secrets = [] }) {
  if (expected === undefined) return null;
  if (!expected || typeof expected !== 'object' || Array.isArray(expected)) return { status: 400, error: 'Valeurs attendues invalides' };
  const items = [];
  for (const field of Object.keys(updates)) {
    if (!Object.hasOwn(expected, field)) continue;
    if (secrets.includes(field)) { if (Number(expected[field] || 0) !== await secretRev(db, field)) items.push({ field, secret: true }); continue; }
    // Someone else already set the very value being sent: nothing to choose between
    if (!same(current[field], expected[field]) && !same(current[field], updates[field])) items.push({ field, current: current[field] ?? null });
  }
  if (!items.length) return null;
  const who = await lastChanges(db, items.map(i => i.field));
  return { status: 409, error: 'Ces réglages ont changé entre-temps', conflict: { items: items.map(i => ({ ...i, by: who[i.field]?.by || null, at: who[i.field]?.at || null })) } };
}

module.exports = { alone, BUSY, same, canon, conflictOf, secretRev, lastChanges };
