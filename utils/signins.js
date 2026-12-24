// What is unusual in the sign-ins of an account (v21.2, v21.3), read from login_logs. Nothing more is
// kept or shown than before: the same rows, each with what it deserves to be looked at for.
//   blocked: too many wrong codes · unfinished: the first step passed, never the code · device: a
//   successful sign-in from a browser + system pair this account had not used · refused: the space or
//   the account does not let it in (single sign-on required, account turned off)
const { globalQuery } = require('./globalDb');
const { deviceOf } = require('./deviceAlert');

const FINISH = 15 * 60 * 1000; // a sign-in waiting for its code is finished within a quarter of an hour
const REPEAT = 3; // so many refused sign-ins within a day: « repeated »
const DAY = 86400 * 1000;

// rows: login_logs, any order, one or several accounts → [{ ...row, device, flags: [] }], same order.
// known: { user_id: Set of devices } seen before the oldest row given (devicesBefore)
function flag(rows, known = {}) {
  const byUser = new Map();
  for (const r of rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) || []), r]);
  const flags = new Map();
  for (const [uid, list] of byUser) {
    const at = r => new Date(r.created_at).getTime(), old = [...list].sort((a, b) => at(a) - at(b) || Number(a.id) - Number(b.id));
    const seen = new Set(known[uid] || []), failed = [];
    old.forEach((r, i) => {
      const f = [];
      if (r.status === 'success') {
        const device = deviceOf(r.user_agent);
        if (seen.size && !seen.has(device)) f.push('device');
        seen.add(device);
      } else if (r.status === 'blocked') f.push('blocked');
      else if (r.status === '2fa_required') {
        const next = old.slice(i + 1).find(x => x.status === 'success' || x.status === 'blocked');
        if (!(next?.status === 'success' && at(next) - at(r) <= FINISH) && Date.now() - at(r) > FINISH) f.push('unfinished');
      } else f.push('refused');
      if (f.some(x => x !== 'device')) {
        failed.push(at(r));
        if (failed.filter(x => at(r) - x < DAY).length >= REPEAT) f.push('repeated');
      }
      flags.set(r, f);
    });
  }
  return rows.map(r => ({ ...r, device: deviceOf(r.user_agent), flags: flags.get(r) }));
}

// The devices these accounts had used before a date (successful sign-ins)
async function devicesBefore(ids, before) {
  if (!ids.length) return {};
  const rows = await globalQuery("SELECT DISTINCT user_id, user_agent FROM login_logs WHERE user_id IN (?) AND status = 'success' AND created_at < ?", [ids, before]);
  const out = {};
  for (const r of rows) (out[r.user_id] = out[r.user_id] || new Set()).add(deviceOf(r.user_agent));
  return out;
}

// The refused sign-ins of one account over the last days → { n, at }
async function recentFailures(userId, days = 7) {
  const rows = flag(await globalQuery('SELECT id, user_id, status, user_agent, created_at FROM login_logs WHERE user_id = ? AND created_at > NOW() - INTERVAL ? DAY', [String(userId), days]))
    .filter(r => r.flags.includes('blocked') || r.flags.includes('unfinished')).sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  return { n: rows.length, blocked: rows.some(r => r.flags.includes('blocked')), at: rows[0]?.created_at || null };
}

module.exports = { flag, devicesBefore, recentFailures, REPEAT };
