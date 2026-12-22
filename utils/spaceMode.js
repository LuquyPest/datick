// Mode of the spaces (v10, conception/v10.md §3.1): « single » (the default) — the instance serves
// one space, entered straight after signing in, linked to one Discord server — or « multi », the
// behaviour up to v9. Nothing is moved or deleted: in « single », the other spaces are suspended
// (reason « single_space ») and come back when the owner goes back to « multi ».
//
// Setting (instance_settings « space_mode »): { mode, guildId }. Without it, an instance that has
// more than one real space (the demonstration aside) stays « multi » so that nobody loses access.
const { globalQuery } = require('./globalDb');
const { getSetting, setSetting } = require('./instanceSettings');

const KEY = 'space_mode';
const MODES = ['single', 'multi'];
const DEMO = () => require('./demo').DEMO_GUILD_ID;
const REASON = 'single_space';

let cache = null; // { at, value }
const TTL_MS = 30 * 1000;
const clearCache = require('./cacheBus').shared('spaceMode', () => { cache = null; });

async function realSpaces() {
  return globalQuery('SELECT guild_id, guild_name, status, suspension_reason, discord, discord_guild_id FROM guilds WHERE guild_id <> ? AND test_of IS NULL ORDER BY created_at, guild_id', [DEMO()]);
}

// → { mode, guildId } ; guildId: the space of the instance in « single » (null when there is none yet)
async function current() {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const s = await getSetting(KEY, null).catch(() => null);
  const spaces = await realSpaces().catch(() => []);
  const active = spaces.filter(g => g.status === 'active');
  let mode = MODES.includes(s?.mode) ? s.mode : (active.length > 1 ? 'multi' : 'single');
  let guildId = null;
  if (mode === 'single') {
    guildId = s?.guildId && spaces.some(g => g.guild_id === s.guildId) ? s.guildId : (active[0]?.guild_id || null);
  }
  const value = { mode, guildId };
  cache = { at: Date.now(), value };
  return value;
}
const isSingle = async () => (await current()).mode === 'single';
const theSpace = async () => (await current()).guildId;

// Owner of the instance: change the mode. « single » needs the space kept (one of the real ones)
async function setMode({ mode, guildId }, actor) {
  if (!MODES.includes(mode)) return { error: 'Mode inconnu' };
  const spaces = await realSpaces();
  if (mode === 'single') {
    const keep = guildId ? spaces.find(g => g.guild_id === String(guildId)) : spaces.find(g => g.status === 'active');
    if (spaces.length && !keep) return { error: 'Choisis l\'espace à garder' };
    if (keep && keep.status !== 'active' && keep.suspension_reason !== REASON) return { error: 'Cet espace est suspendu : réactive-le d\'abord' };
    if (keep) {
      await globalQuery("UPDATE guilds SET status = 'active', suspension_reason = NULL WHERE guild_id = ? AND suspension_reason = ?", [keep.guild_id, REASON]);
      await globalQuery("UPDATE guilds SET status = 'suspended', suspension_reason = ? WHERE guild_id <> ? AND guild_id <> ? AND status = 'active' AND test_of IS NULL", [REASON, keep.guild_id, DEMO()]);
    }
    await setSetting(KEY, { mode, guildId: keep?.guild_id || null });
  } else {
    await globalQuery("UPDATE guilds SET status = 'active', suspension_reason = NULL WHERE status = 'suspended' AND suspension_reason = ?", [REASON]);
    await setSetting(KEY, { mode, guildId: null });
  }
  clearCache();
  await require('./spaces').changed().catch(() => null);
  await globalQuery('INSERT INTO instance_audit_log (actor_id, actor_name, action, details) VALUES (?, ?, ?, ?)',
    [String(actor?.id || 'system'), String(actor?.username || 'Système').slice(0, 100), 'space_mode', JSON.stringify({ mode, guildId: guildId || null })]).catch(() => null);
  return { value: await status() };
}

// After a space changed its id (linked to a Discord server, utils/spaces.js rekeySpace)
async function followRekey(oldId, newId) {
  const s = await getSetting(KEY, null).catch(() => null);
  if (s?.guildId === oldId) await setSetting(KEY, { ...s, guildId: newId });
  clearCache();
}

// For Instance → Espaces
async function status() {
  const c = await current();
  const spaces = await realSpaces();
  return { ...c, spaces: spaces.map(g => ({ id: g.guild_id, name: g.guild_name, status: g.status, suspendedBySingle: g.suspension_reason === REASON, discord: !!Number(g.discord) })) };
}

module.exports = { KEY, MODES, REASON, current, isSingle, theSpace, setMode, followRekey, status, clearCache };
