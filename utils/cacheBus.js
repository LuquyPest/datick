// What a container keeps in memory for a few seconds (settings, languages, list of spaces…) is
// forgotten as soon as it changes. With several containers at work (HA_MODE=active, v13,
// utils/haActive.js), the others are told through Redis; back from a cut, a container forgets
// everything, since it may have missed something. With one container at work nothing is sent.
const CHANNEL = 'ha:cache';
const clearers = new Map(); // name → { clear(...args), clearAll() }
let sub = null;
const active = () => process.env.HA_MODE === 'active';
const ID = require('./leader').ID;

// Gives the function to call when the thing changes: forgets here, then everywhere else
function shared(name, clear, clearAll = clear) {
  clearers.set(name, { clear, clearAll });
  return (...args) => {
    const r = clear(...args);
    if (active()) require('./redis').getRedis().publish(CHANNEL, JSON.stringify({ from: ID, name, args })).catch(() => null);
    return r;
  };
}

function clearAll() { for (const c of clearers.values()) { try { Promise.resolve(c.clearAll()).catch(() => null); } catch { /* the next one */ } } }

async function start() {
  if (sub || !active()) return;
  sub = require('./redis').getRedis().duplicate({ autoResubscribe: false });
  sub.on('error', () => {});
  sub.on('message', (channel, raw) => {
    try {
      const m = JSON.parse(raw);
      if (m.from !== ID) Promise.resolve(clearers.get(m.name)?.clear(...(m.args || []))).catch(() => null);
    } catch { /* not ours */ }
  });
  sub.on('ready', () => { sub?.subscribe(CHANNEL).then(clearAll).catch(() => null); });
  await sub.connect().catch(() => null);
}
async function stop() { const s = sub; sub = null; s?.disconnect(); }

module.exports = { shared, start, stop, clearAll, CHANNEL };
