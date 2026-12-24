// The spaces, for the owner of the instance (v21.5): where each stands and what waits, worst first. Numbers,
// dates and settings only: never a subject, a message or the name of a requester.
const { globalQuery } = require('./globalDb');
const { getTenantDb } = require('./tenantDb');
const RANK = { error: 0, warn: 1, info: 2 }, DAY = 864e5;
const IDLE_DAYS = 90, FULL = 0.9;

const num = v => Number(v) || 0;
const later = (...d) => d.filter(Boolean).map(x => new Date(x)).sort((a, b) => b - a)[0] || null;

async function facts(g, { defaultMb, latest, errors, client }) {
  const discord = num(g.discord) === 1, demo = g.guild_id === require('./demo').DEMO_GUILD_ID;
  const server = discord ? client?.guilds?.cache?.get?.(g.discord_guild_id || g.guild_id) || null : null;
  const out = {
    id: g.guild_id, name: g.guild_name, icon: g.guild_icon, status: g.status, reason: g.suspension_reason || null, maintenance: !!num(g.maintenance_mode), demo, testOf: g.test_of || null,
    owner: { id: g.owner_discord_id, name: g.owner_discord_tag }, createdAt: g.created_at, memberCount: g.member_count,
    discord: { linked: discord, serverId: discord ? g.discord_guild_id || g.guild_id : null, present: discord ? (client?.ws?.status === 0 ? !!server : null) : null },
    readable: true, usage: null, lastActivityAt: g.last_activity_at || null, errors: num(errors[g.guild_id]),
    storage: { bytes: 0, files: 0, limitMb: g.storage_quota_mb === null ? defaultMb : num(g.storage_quota_mb), own: g.storage_quota_mb !== null },
    schema: { version: null, latest },
  };
  try {
    const db = getTenantDb(g.guild_id);
    const [[t], [people], files, version] = await Promise.all([
      db(`SELECT COUNT(*) AS total, SUM(status = 'open') AS open, SUM(created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)) AS opened, SUM(closed_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)) AS closed, MAX(created_at) AS last FROM tickets`),
      db("SELECT SUM(role IN ('support', 'fondateur')) AS staff, SUM(role = 'fondateur') AS founders, MAX(CASE WHEN role IN ('support', 'fondateur') THEN last_login END) AS login FROM dashboard_users"),
      require('./fileStore').usage(db).catch(() => ({ files: 0, bytes: 0 })),
      require('./tenantMigrations').schemaVersion(db).catch(() => null),
    ]);
    out.usage = { tickets: num(t.total), open: num(t.open), opened30d: num(t.opened), closed30d: num(t.closed), staff: num(people.staff), founders: num(people.founders) };
    out.lastActivityAt = later(g.last_activity_at, t.last, people.login);
    out.storage.bytes = num(files.bytes); out.storage.files = num(files.files); out.schema.version = version;
  } catch { out.readable = false; }
  out.waiting = waitingFor(out);
  return out;
}

function waitingFor(s, now = Date.now()) {
  const w = [], add = (id, level, more = {}) => w.push({ id, level, ...more });
  if (!s.readable) add('unread', 'error');
  if (s.status === 'suspended') { if (s.reason === 'bot_removed') add('bot-removed', 'warn'); }
  else if (s.status !== 'active') add('pending', 'warn');
  else {
    if (s.usage && !s.usage.founders && !s.demo) add('no-founder', 'error');
    if (s.discord.present === false && !s.demo) add('bot-absent', 'warn');
    if (s.maintenance) add('maintenance', 'warn');
    if (s.readable && s.schema.version !== s.schema.latest) add('schema', 'error');
    const max = s.storage.limitMb * 1048576;
    if (max && s.storage.bytes >= max * FULL) add('storage', s.storage.bytes >= max ? 'error' : 'warn', { n: Math.round(s.storage.bytes / max * 100) });
    if (s.errors) add('errors', 'warn', { n: s.errors });
    if (!s.demo && !s.testOf && now - new Date(s.lastActivityAt || s.createdAt) > IDLE_DAYS * DAY) add('idle', 'info', { at: s.lastActivityAt });
  }
  return w.sort((a, b) => RANK[a.level] - RANK[b.level]);
}

async function context(client) {
  const [{ defaultMb }, errors] = await Promise.all([require('./instanceSettings').getSetting('storage', { defaultMb: 0 }), require('./errorGroups').waiting(24 * 7).then(r => r.spaces).catch(() => ({}))]);
  return { defaultMb: num(defaultMb), errors, client, latest: require('./tenantMigrations').LATEST_VERSION };
}

async function list(client) {
  const c = await context(client), out = [];
  // A few at a time: an instance of many spaces does not open a connection for each at once
  const rows = await globalQuery('SELECT * FROM guilds ORDER BY guild_name');
  for (let i = 0; i < rows.length; i += 5) out.push(...await Promise.all(rows.slice(i, i + 5).map(g => facts(g, c))));
  return out;
}

async function one(client, id) {
  const [g] = await globalQuery('SELECT * FROM guilds WHERE guild_id = ?', [String(id)]);
  if (!g) return null;
  const out = await facts(g, await context(client));
  const [test] = await globalQuery('SELECT guild_id, guild_name FROM guilds WHERE test_of = ? OR guild_id = ?', [g.guild_id, g.test_of || '']);
  out.test = test ? { id: test.guild_id, name: test.guild_name } : null;
  out.daily = []; out.backup = null;
  if (out.readable) {
    const db = getTenantDb(g.guild_id);
    // Days ago, as counts: 0 is the last 24 hours
    const per = column => db(`SELECT FLOOR(TIMESTAMPDIFF(HOUR, ${column}, NOW()) / 24) AS ago, COUNT(*) AS n FROM tickets WHERE ${column} >= DATE_SUB(NOW(), INTERVAL 30 DAY) GROUP BY ago`).catch(() => []);
    const [opened, closed, [plan], [run]] = await Promise.all([per('created_at'), per('closed_at'), db('SELECT enabled, frequency FROM backup_schedule LIMIT 1').catch(() => []), db('SELECT started_at, ok FROM backup_runs WHERE ok IS NOT NULL ORDER BY id DESC LIMIT 1').catch(() => [])]);
    const at = (rows, ago) => num(rows.find(r => num(r.ago) === ago)?.n);
    out.daily = Array.from({ length: 30 }, (_, i) => ({ ago: 29 - i, opened: at(opened, 29 - i), closed: at(closed, 29 - i) }));
    out.backup = { on: !!num(plan?.enabled), frequency: plan?.frequency || null, lastAt: run?.started_at || null, lastOk: run ? !!num(run.ok) : null };
  }
  return out;
}

module.exports = { list, one, waitingFor };
