// What waits for the owner of the instance (v20.4), read where each thing lives, worst first: backups,
// restore drill, disk, scheduled jobs, databases behind, errors, update, copies kept after a restore.
// Read only, and quick: what asks Discord or a destination stays on its own page.
const { globalQuery } = require('./globalDb');
const RANK = { error: 0, warn: 1, info: 2 };
const DAY = 86400000, GB = 1073741824;
const DISK = [[0.05, 2 * GB, 'error'], [0.1, 5 * GB, 'warn']]; // free share, and free space, under which it is said

async function backups(now) {
  const b = require('./backupStatus').backupStatus();
  const [s] = await globalQuery('SELECT enabled, updated_at, frequency FROM instance_backup_schedule WHERE id = 1');
  const [last] = await globalQuery('SELECT started_at, ok, error FROM instance_backup_runs WHERE ok IS NOT NULL ORDER BY id DESC LIMIT 1');
  const [checked] = await globalQuery('SELECT checked_at, check_ok, check_error FROM instance_backup_runs WHERE checked_at IS NOT NULL ORDER BY checked_at DESC LIMIT 1');
  const on = !!Number(s?.enabled), out = [];
  if (!b.configured && !on) out.push({ id: 'backup-none', level: 'error' });
  // The words of the backup service come with it (utils/backupStatus.js)
  for (const p of b.problems) { const id = p.key.split(':')[0]; out.push({ id, level: ['drill-failed', 'verify-failed', 'backup-failed', 'backup-stale', 'backup-none'].includes(id) ? 'error' : 'warn', error: p.text }); }
  if (b.configured && !b.drill) out.push({ id: 'drill-none', level: 'info' });
  if (on && last && !Number(last.ok)) out.push({ id: 'instance-backup-failed', level: 'error', at: last.started_at, error: last.error });
  if (checked && !Number(checked.check_ok)) out.push({ id: 'instance-backup-unreadable', level: 'error', at: checked.checked_at, error: checked.check_error });
  else if (on && last && Number(last.ok) && now - new Date(checked?.checked_at || 0) > 90 * DAY) out.push({ id: 'instance-backup-unchecked', level: 'info', at: checked?.checked_at || null });
  return out;
}
function disk() {
  const d = require('./fileStore').disk();
  if (!d || !d.totalBytes) return [];
  const hit = DISK.find(([share, bytes]) => d.freeBytes < bytes && d.freeBytes / d.totalBytes < share * 2 || d.freeBytes / d.totalBytes < share);
  return hit ? [{ id: 'disk-low', level: hit[2], free: d.freeBytes }] : [];
}
async function jobs(now) {
  const j = (await require('./jobQueue').jobsStatus()).jobs || [];
  const failed = j.filter(x => x.last && !x.last.ok).length, late = j.filter(x => x.next && now - x.next > 120000).length;
  return [failed && { id: 'jobs-failed', level: 'warn', n: failed }, late && { id: 'jobs-late', level: 'warn', n: late }].filter(Boolean);
}
async function schemas() {
  const { schemaVersion, LATEST_VERSION } = require('./tenantMigrations');
  let n = 0;
  for (const g of await globalQuery("SELECT guild_id FROM guilds WHERE status = 'active'")) if (await schemaVersion(require('./tenantDb').getTenantDb(g.guild_id)).catch(() => null) !== LATEST_VERSION) n++;
  return n ? [{ id: 'schemas-behind', level: 'error', n }] : [];
}
async function errors() {
  const [{ n }] = await globalQuery('SELECT COUNT(*) AS n FROM error_logs WHERE created_at >= DATE_SUB(NOW(), INTERVAL 1 DAY)');
  return Number(n) ? [{ id: 'errors', level: 'warn', n: Number(n) }] : [];
}
async function update() {
  const u = await require('./updates').updateState();
  return [u.status?.state === 'failed' && { id: 'update-failed', level: 'warn', at: u.status.at || null }, u.available && { id: 'update-available', level: 'info', error: null }].filter(Boolean);
}
async function guilds() {
  const [{ n }] = await globalQuery("SELECT COUNT(*) AS n FROM guilds WHERE status = 'pending'");
  return Number(n) ? [{ id: 'spaces-pending', level: 'warn', n: Number(n) }] : [];
}

async function attention(now = Date.now()) {
  const out = [];
  for (const [part, fn] of Object.entries({ backups, disk, jobs, schemas, errors, update, guilds })) {
    // One part that cannot be read does not hide the others, and is said
    try { out.push(...await fn(now)); } catch (err) { require('./logger').warn('Instance : à regarder', { part, err: err.message }); out.push({ id: 'unread', level: 'warn' }); }
  }
  const seen = new Set();
  return { waiting: out.filter(x => !seen.has(x.id) && seen.add(x.id)).sort((a, b) => RANK[a.level] - RANK[b.level]) };
}

module.exports = { attention };
