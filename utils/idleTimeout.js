// Sign-out after inactivity (guild setting idle_timeout_minutes, 0 = never). Activity = a real
// action of the user: any change request, or the dashboard's activity signal (POST
// /api/profile/activity, sent at most once a minute while the user types, clicks or scrolls).
// Background reads (lists refreshed, live stream, presence heartbeat) never count.
const CACHE_MS = 30000;
const cache = new Map(); // guildId -> { at, minutes }

// role (v11): the founders may have a duration of their own (idle_timeout_founder_minutes, 0 = the
// same as everyone)
async function idleMinutes(db, guildId, role = null) {
  let hit = cache.get(guildId);
  if (!hit || Date.now() - hit.at >= CACHE_MS) {
    const [row] = await db('SELECT * FROM guild_config WHERE id = 1').catch(() => []);
    hit = { at: Date.now(), minutes: Number(row?.idle_timeout_minutes) || 0, founder: Number(row?.idle_timeout_founder_minutes) || 0 };
    cache.set(guildId, hit);
  }
  return role === 'fondateur' && hit.founder ? hit.founder : hit.minutes;
}
const clearIdleCache = require('./cacheBus').shared('idle', guildId => cache.delete(guildId), () => cache.clear());

// Requests sent by the dashboard on its own, which must not keep an idle session alive
const BACKGROUND = [/^\/api\/tickets\/\d+\/presence$/];
const isUserAction = req => !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !BACKGROUND.some(re => re.test(req.originalUrl.split('?')[0]));

module.exports = { idleMinutes, clearIdleCache, isUserAction };
