// Several containers at work at the same time (v13, HA_MODE=active, guide « Haute disponibilité »).
// Without HA_MODE, nothing here runs: one container works, the others wait (utils/leader.js, v7).
// With it, every container signs in to Discord and serves the dashboard and the API; the one that
// holds the lock (the leader) is the only one to migrate the databases, handle what comes from
// Discord and run the scheduled jobs.
//   – Discord sends every event to every container. The others keep the latest ones in memory; the
//     one that takes over handles those the previous leader had not started: each event is claimed
//     in Redis before it is handled, so none is handled twice.
//   – A container gets traffic (/api/health/ready) once the databases are at the version it knows.
//   – A container of a newer version asks the leader for its place: it alone can migrate.
const { config } = require('./config');
const { globalQuery } = require('./globalDb');
const leader = require('./leader');
const logger = require('./logger');

const on = () => process.env.HA_MODE === 'active';
const redis = () => require('./redis').getRedis();
const wait = ms => new Promise(r => setTimeout(r, ms));

const KEEP_MS = leader.TTL_MS * 2 + 10000; // longer than a takeover
const MAX_HELD = 5000;
const CLAIM_S = Math.max(300, Math.ceil(KEEP_MS / 1000) * 3);
const REPLY_MS = 2500;                    // Discord refuses the answer to an interaction after 3 s
const MIGRATIONS = 'ha:migrations';       // { version, failed: [space IDs] }, written by the leader
const WANTED = 'ha:wanted';               // version of a container that waits for the databases to follow
const DRAIN_MS = 7000;

let phase = 'closed';                     // closed → migrated → open; closing: this container is leaving
let held = [];                            // { at, event, args, key }
let warned = false;
const inFlight = new Set();
let worker = null;
let deps = null;                          // { client, startWorkers, exit }
let checked = false;                      // the databases were seen at the version of this container
let freeSince = 0;

// ── Events ──
const ours = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`;
// True for the only container that will handle this event. Redis refusing: handled all the same,
// the leader is alone to get here
async function claim(key) {
  try { return (await redis().set(`ha:ev:${key}`, leader.ID, 'EX', CLAIM_S, 'NX')) === 'OK'; } catch { return true; }
}

function hold(item) {
  held.push(item);
  // While another container leads, only the last moments matter; during a takeover, everything does
  if (!leader.isLeader()) { const from = Date.now() - KEEP_MS; let n = 0; while (n < held.length && held[n].at < from) n++; if (n) held.splice(0, n); }
  if (held.length > MAX_HELD) {
    held.shift();
    if (!warned) { warned = true; logger.warn('Trop d\'événements Discord en attente : les plus anciens sont abandonnés', { max: MAX_HELD }); }
  }
}

async function handle({ at, event, args, key }) {
  if (event.haLive && Date.now() - at > REPLY_MS) return; // the person has already seen it fail
  if (key) {
    if (!(await claim(key))) return;
    // The lock went away meanwhile: given back, for the next leader
    if (!leader.isLeader()) { await redis().eval(ours, 1, `ha:ev:${key}`, leader.ID).catch(() => null); return; }
  }
  await event.execute(deps.client, ...args);
}
function run(item) {
  const p = handle(item).catch(err => logger.error('Événement Discord', { event: item.event.name, err: err?.message })).finally(() => inFlight.delete(p));
  inFlight.add(p);
  return p;
}

// What index.js plugs on the Discord client for a file of events/. Its haKey(...args) gives the
// identity of the event, the same in every container; null: nothing in it for this file. Without
// haKey the event is only a hint (its scheduled job catches up): never kept for later.
function listener(client, event) {
  if (!on()) return (...args) => event.execute(client, ...args);
  return (...args) => {
    const key = event.haKey ? event.haKey(...args) : undefined;
    if (key === null) return undefined;
    const item = { at: Date.now(), event, args, key };
    if (leader.isLeader() && (phase === 'open' || (phase === 'migrated' && event.haLive))) return run(item);
    if (key !== undefined) hold(item);
    return undefined;
  };
}

// At a takeover: only the last moments, without what the previous leader had started (looked at now,
// not after a long migration: the marks do not last for ever)
async function dropHandled() {
  const from = Date.now() - KEEP_MS;
  const recent = held.filter(i => i.at >= from);
  held = recent;
  const seen = new Set();
  for (const i of recent) if (await redis().exists(`ha:ev:${i.key}`).catch(() => 0)) seen.add(i);
  held = held.filter(i => !seen.has(i));
}

// ── The leader's duties ──
async function onLeader() {
  const { client } = deps;
  const ready = require('../events/ready');
  logger.info('Conteneur meneur', { id: leader.ID });
  freeSince = 0;
  await dropHandled();
  if (config.token) {
    if (client.isReady()) await ready.syncGuilds(client);
    else client.once('clientReady', () => { if (leader.isLeader()) ready.syncGuilds(client).catch(err => logger.error('Synchronisation des serveurs', { err: err.message })); });
  }
  const failed = await ready.migrateTenants();
  if (!leader.isLeader() || phase === 'closing') return;
  const { LATEST_VERSION } = require('./tenantMigrations');
  await redis().set(MIGRATIONS, JSON.stringify({ version: LATEST_VERSION, failed })).catch(() => null);
  checked = true;
  phase = 'migrated';
  // In their order; those that arrive meanwhile go to the end of the queue
  while (held.length && phase === 'migrated' && leader.isLeader()) await run(held.shift());
  if (phase !== 'migrated' || !leader.isLeader()) return;
  phase = 'open';
  worker = await deps.startWorkers(client);
  require('./installation').announceIfNeeded(client).catch(() => null);
  if (config.token) require('./ecoWatch').syncAllCommands(client).catch(err => logger.warn('Veille OVH', { err: err.message }));
}

// Stops handling events and jobs, and lets those under way finish (the lock is still held)
async function drain() {
  phase = 'closing';
  const w = worker; worker = null;
  await Promise.race([Promise.all([Promise.allSettled([...inFlight]), w?.close()]), wait(DRAIN_MS)]).catch(() => null);
}

// A newer container waits for the databases: this one gives its place, and goes on serving
async function yieldTo(version) {
  logger.info('Un conteneur plus récent prend le relais', { version });
  await drain();
  await leader.stepDown();
  phase = 'closed';
}

async function wanted() { return Number(await redis().get(WANTED)) || 0; }

// Asked at each turn by a container without the lock
async function canLead() {
  const { LATEST_VERSION } = require('./tenantMigrations');
  if (phase === 'closing') return false;
  if (await wanted() > LATEST_VERSION) return false;
  if (!checked && await leader.current() && !(await databasesReady())) await askForPlace(LATEST_VERSION);
  if (!config.token || deps.client.isReady()) return true;
  // Not signed in to Discord: only when no other container has wanted the lock for a while
  if (await leader.current()) { freeSince = 0; return false; }
  freeSince ||= Date.now();
  return Date.now() - freeSince >= leader.TTL_MS;
}
async function askForPlace(version) {
  const done = JSON.parse(await redis().get(MIGRATIONS) || 'null');
  if (!(done?.version >= version)) await redis().set(WANTED, String(version), 'PX', leader.TTL_MS * 2);
}
async function onRenewed() {
  if (phase !== 'open') return;
  const v = await wanted();
  if (v > require('./tenantMigrations').LATEST_VERSION) await yieldTo(v);
}

// ── Ready for traffic ──
// Every active space is at the version of this container — or its migration was tried by the leader
// and failed: one broken space must not close the dashboard of the others
async function databasesReady() {
  const { LATEST_VERSION } = require('./tenantMigrations');
  const spaces = await globalQuery("SELECT guild_id FROM guilds WHERE status = 'active'");
  const { getDbName } = require('./tenantDb');
  const behind = [];
  for (const { guild_id: id } of spaces) {
    const [row] = await globalQuery(`SELECT MAX(version) AS v FROM \`${getDbName(id)}\`.schema_migrations`).catch(() => []);
    if (!(Number(row?.v) >= LATEST_VERSION)) behind.push(id);
  }
  if (behind.length) {
    const done = JSON.parse(await redis().get(MIGRATIONS) || 'null');
    if (!(done?.version >= LATEST_VERSION) || !behind.every(id => done.failed.includes(id))) return false;
  }
  checked = true; // said once: a space being created is behind for a second, and nothing goes back
  return true;
}

let connectedOnce = false;
async function isReady() {
  const role = leader.status().role;
  if (role === 'lost' || phase === 'closing') return false;
  if (redis().status !== 'ready') return false; // sessions, limits and live events are there
  if (deps && config.token && !connectedOnce) {
    // The owner is known once signed in to Discord; Discord down must not close the dashboard
    if (deps.client.isReady()) connectedOnce = true;
    else if (process.uptime() < 60) return false;
  }
  return checked || databasesReady().catch(() => false);
}

// ── Start and stop ──
async function login() {
  for (;;) {
    try { await deps.client.login(config.token); return; } catch (err) {
      logger.error('Connexion à Discord impossible', { err: err.message });
      if (err.code === 'TokenInvalid') return;
      await wait(30000);
    }
  }
}
function start({ client, startWorkers, onLost }) {
  deps = { client, startWorkers };
  require('./cacheBus').start();
  if (config.token) login();
  return leader.start({ onLeader, onLost: err => { phase = 'closing'; onLost(err); }, canLead, onRenewed });
}

const mayWork = () => !on() || leader.isLeader();
const state = () => ({ phase, held: held.length, inFlight: inFlight.size, checked });

module.exports = { on, listener, start, drain, isReady, databasesReady, mayWork, state };
