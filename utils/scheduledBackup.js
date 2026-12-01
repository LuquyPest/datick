// Scheduled backup of a space (v9, conception/v9.md §3.3): the same encrypted archive as the v8
// download (utils/spaceBackup.js), sent on its own at a fixed time to S3 (utils/s3.js) or SFTP
// (utils/sftp.js), the oldest ones removed beyond « keep ». Written to a temporary file, sent,
// then erased: nothing stays on the server.
//
// Trade-off, said in the documentation: a backup with nobody in front of the screen needs the
// server to keep the passphrase. It is sealed with the instance key (utils/secretBox.js), like the
// other secrets: who takes the whole server can read the archives, who only takes the destination
// cannot.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');
const box = require('./secretBox');
const { recordEvent, SYSTEM } = require('./audit');
const logger = require('./logger');

const SECRETS = ['s3_secret', 'sftp_password', 'sftp_key', 'passphrase'];
const KEEP = [1, 365];
const NAME_RE = /^datick-(\d{17,20})-(\d{8}-\d{9})\.datick$/; // …-YYYYMMDD-HHMMSSmmm.datick (UTC)
const TEST_PREFIX = 'datick-test-';

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v, [min, max], def) => (Number.isInteger(Number(v)) && v !== '' && v !== null ? Math.min(max, Math.max(min, Number(v))) : def);
const allowPrivate = () => process.env.BACKUP_ALLOW_PRIVATE_HOSTS === 'true';

async function row(db) {
  const [r] = await db('SELECT * FROM backup_schedule WHERE id = 1').catch(() => []);
  return r || null;
}

// What the dashboard sees: never a secret, only whether it is set
async function settings(db) {
  const r = (await row(db)) || {};
  const runs = await db('SELECT id, kind, started_at, finished_at, ok, name, size, removed, error FROM backup_runs ORDER BY id DESC LIMIT 20').catch(() => []);
  return {
    enabled: !!Number(r.enabled), frequency: r.frequency || 'daily', weekday: r.weekday ?? 1, hour: r.hour ?? 3, keep: r.keep_count ?? 7,
    target: r.target || 's3',
    s3: { endpoint: r.s3_endpoint || '', region: r.s3_region || '', bucket: r.s3_bucket || '', prefix: r.s3_prefix || '', accessKey: r.s3_access_key || '', secretSet: !!r.s3_secret },
    sftp: { host: r.sftp_host || '', port: r.sftp_port || 22, user: r.sftp_user || '', path: r.sftp_path || '', fingerprint: r.sftp_fingerprint || '', passwordSet: !!r.sftp_password, keySet: !!r.sftp_key },
    passphraseSet: !!r.passphrase, updatedBy: r.updated_by_tag || null, updatedAt: r.updated_at || null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    runs,
  };
}

// The address must be public (no access to the server's own network), unless BACKUP_ALLOW_PRIVATE_HOSTS
async function publicIp(host) {
  if (allowPrivate()) return null;
  const ip = await require('./webhookEmitter').resolveAndPin(host);
  if (!ip) throw Object.assign(new Error(`${host} : adresse privée ou introuvable`), { expose: true });
  return ip;
}

// Input of the settings form → { value } or { error }. An empty secret keeps the stored one
function clean(input, current) {
  const v = {};
  v.enabled = input.enabled ? 1 : 0;
  v.frequency = input.frequency === 'weekly' ? 'weekly' : 'daily';
  v.weekday = int(input.weekday, [0, 6], 1);
  v.hour = int(input.hour, [0, 23], 3);
  v.keep_count = int(input.keep, KEEP, 7);
  v.target = input.target === 'sftp' ? 'sftp' : 's3';
  const s3 = input.s3 || {}, sftp = input.sftp || {};
  v.s3_endpoint = str(s3.endpoint, 255).replace(/\/+$/, '');
  v.s3_region = str(s3.region, 64);
  v.s3_bucket = str(s3.bucket, 255);
  v.s3_prefix = str(s3.prefix, 255).replace(/^\/+/, '');
  v.s3_access_key = str(s3.accessKey, 255);
  v.sftp_host = str(sftp.host, 255);
  v.sftp_port = int(sftp.port, [1, 65535], 22);
  v.sftp_user = str(sftp.user, 100);
  v.sftp_path = str(sftp.path, 255);
  v.sftp_fingerprint = str(sftp.fingerprint, 100);
  if (v.s3_endpoint) {
    let u;
    try { u = new URL(v.s3_endpoint); } catch { return { error: 'Adresse S3 invalide' }; }
    if (u.protocol !== 'https:' && !(allowPrivate() && u.protocol === 'http:')) return { error: 'Adresse S3 en https:// seulement' };
    if (u.username || u.password || u.search || u.hash) return { error: 'Adresse S3 invalide' };
  }
  if (v.s3_bucket && !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(v.s3_bucket)) return { error: 'Nom de bucket invalide' };
  if (v.sftp_host && !/^[a-z0-9.-]+$/i.test(v.sftp_host)) return { error: 'Hôte SFTP invalide' };
  if (v.sftp_fingerprint && !/^SHA256:[A-Za-z0-9+/]{43}=?$/.test(v.sftp_fingerprint)) return { error: 'Empreinte SFTP : SHA256:… comme l\'affiche ssh-keygen -lf' };
  // Secrets: sealed; empty = unchanged; « clear » lists the ones to remove
  const secrets = { s3_secret: s3.secret, sftp_password: sftp.password, sftp_key: sftp.privateKey, passphrase: input.passphrase };
  const clear = new Set(Array.isArray(input.clear) ? input.clear : []);
  for (const [k, val] of Object.entries(secrets)) {
    if (clear.has(k)) v[k] = null;
    else if (typeof val === 'string' && val.trim()) {
      if (k === 'passphrase') { const bad = require('./spaceBackup').checkPassphrase(val); if (bad) return { error: bad }; }
      if (k === 'sftp_key' && !/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(val)) return { error: 'Clé privée SFTP : format OpenSSH ou PEM attendu' };
      v[k] = box.seal(k === 'passphrase' ? val : val.trim());
    } else v[k] = current?.[k] ?? null;
  }
  if (v.enabled) {
    if (!v.passphrase) return { error: 'Choisis une phrase de passe pour chiffrer les sauvegardes' };
    if (v.target === 's3' && !(v.s3_endpoint && v.s3_bucket && v.s3_access_key && v.s3_secret)) return { error: 'Destination S3 incomplète (adresse, bucket, clé d\'accès et clé secrète)' };
    if (v.target === 'sftp' && !(v.sftp_host && v.sftp_user && v.sftp_fingerprint && (v.sftp_password || v.sftp_key))) return { error: 'Destination SFTP incomplète (hôte, utilisateur, empreinte, mot de passe ou clé)' };
  }
  return { value: v };
}

async function save(db, input, actor) {
  const current = await row(db);
  const c = clean(input || {}, current);
  if (c.error) return c;
  const v = { ...c.value, updated_by_tag: String(actor?.username || actor?.tag || '').slice(0, 100) || null };
  const cols = Object.keys(v);
  await db(`INSERT INTO backup_schedule (id, ${cols.join(', ')}, updated_at) VALUES (1, ${cols.map(() => '?').join(', ')}, NOW())
            ON DUPLICATE KEY UPDATE ${cols.map(k => `${k} = VALUES(${k})`).join(', ')}, updated_at = NOW()`, cols.map(k => v[k]));
  await recordEvent(db, { actor, action: 'space_backup_schedule', details: { enabled: !!v.enabled, target: v.target, frequency: v.frequency, keep: v.keep_count } });
  return { value: await settings(db) };
}

// Destination with its secrets opened, the address checked: { kind, t }
async function destination(r) {
  const open = k => (r[k] ? box.open(r[k]) : '');
  if (r.target === 'sftp') {
    const ip = await publicIp(r.sftp_host);
    return { kind: 'sftp', t: { host: r.sftp_host, ip, port: r.sftp_port, user: r.sftp_user, password: open('sftp_password'), privateKey: open('sftp_key') || null, fingerprint: r.sftp_fingerprint, dir: r.sftp_path || '.' } };
  }
  const ip = await publicIp(new URL(r.s3_endpoint).hostname);
  return { kind: 's3', t: { ip, endpoint: r.s3_endpoint, region: r.s3_region, bucket: r.s3_bucket, accessKey: r.s3_access_key, secret: open('s3_secret'), prefix: r.s3_prefix } };
}
const keyOf = (d, name) => (d.kind === 's3' ? `${d.t.prefix ? `${d.t.prefix.replace(/\/?$/, '/')}` : ''}${name}` : name);
const client = d => (d.kind === 's3' ? require('./s3') : require('./sftp'));
async function listNames(d) {
  if (d.kind === 's3') {
    const pre = keyOf(d, '');
    return (await require('./s3').list(d.t, pre)).map(k => k.slice(pre.length)).filter(k => !k.includes('/'));
  }
  return require('./sftp').list(d.t);
}

// The oldest archives of this space beyond « keep » are removed (only files named like ours)
async function prune(d, guildId, keep) {
  const ours = (await listNames(d)).filter(n => NAME_RE.exec(n)?.[1] === String(guildId)).sort();
  const extra = ours.slice(0, Math.max(0, ours.length - keep));
  for (const n of extra) await client(d).remove(d.t, keyOf(d, n));
  return extra.length;
}

const stamp = (d = new Date()) => d.toISOString().replace(/[-:.]/g, '').replace('T', '-').slice(0, 18);

async function notifyFailure(db, guildId, error) {
  const founders = (await db("SELECT user_id FROM dashboard_users WHERE role = 'fondateur'").catch(() => [])).map(r => String(r.user_id));
  for (const uid of founders) require('./sse').sendToUser(guildId, uid, 'followed', { ticketId: null, kind: 'backup', title: 'Sauvegarde planifiée en échec', body: String(error).slice(0, 200) });
}

// One run: export, send, prune. → { ok, name, size, removed } or { ok: false, error }
async function runBackup(guildId, kind = 'scheduled', actor = SYSTEM) {
  const db = require('./tenantDb').getTenantDb(guildId);
  const r = await row(db);
  if (!r || !r.passphrase) return { ok: false, error: 'Sauvegarde planifiée non réglée' };
  // One run at a time per space, across the containers
  const redis = require('./redis').getRedis();
  const lock = `lock:spacebackup:${guildId}`;
  if ((await redis.set(lock, '1', 'EX', 3 * 3600, 'NX').catch(() => 'OK')) !== 'OK') return { ok: false, error: 'Une sauvegarde de cet espace est déjà en cours' };
  const { insertId: runId } = await db('INSERT INTO backup_runs (kind) VALUES (?)', [kind]);
  const name = `datick-${guildId}-${stamp()}.datick`;
  const tmp = path.join(os.tmpdir(), `datick-${crypto.randomBytes(8).toString('hex')}.tmp`);
  try {
    const d = await destination(r);
    const [g] = await require('./globalDb').globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [guildId]).catch(() => []);
    const stream = await require('./spaceBackup').exportSpace(guildId, box.open(r.passphrase), { guildId, guildName: g?.guild_name || null, by: 'Sauvegarde planifiée' });
    await pipeline(stream, fs.createWriteStream(tmp, { mode: 0o600 }));
    const size = await client(d).putFile(d.t, keyOf(d, name), tmp);
    const removed = await prune(d, guildId, r.keep_count || 7).catch(err => { logger.warn('Sauvegarde planifiée : rétention', { guildId, err: err.message }); return 0; });
    await db('UPDATE backup_runs SET finished_at = NOW(), ok = 1, name = ?, size = ?, removed = ? WHERE id = ?', [name, size, removed, runId]);
    await recordEvent(db, { actor, action: 'space_backup_sent', details: { kind, target: d.kind, name, size, removed } });
    return { ok: true, name, size, removed };
  } catch (err) {
    const error = String(err.message || err).slice(0, 500);
    await db('UPDATE backup_runs SET finished_at = NOW(), ok = 0, error = ? WHERE id = ?', [error, runId]).catch(() => null);
    await recordEvent(db, { actor, action: 'space_backup_failed', details: { kind, error: error.slice(0, 200) } }).catch(() => null);
    await notifyFailure(db, guildId, error).catch(() => null);
    logger.warn('Sauvegarde planifiée en échec', { guildId, err: error });
    return { ok: false, error };
  } finally {
    fs.rmSync(tmp, { force: true });
    await redis.del(lock).catch(() => null);
  }
}

// « Tester »: writes then removes a small file at the destination
async function testDestination(db) {
  const r = await row(db);
  if (!r) return { ok: false, error: 'Enregistre d\'abord la destination' };
  try {
    const d = await destination(r);
    const name = `${TEST_PREFIX}${stamp()}.txt`;
    await client(d).putSmall(d.t, keyOf(d, name), 'Datick : fichier de test de la sauvegarde planifiée, supprimé aussitôt.\n');
    await client(d).remove(d.t, keyOf(d, name));
    return { ok: true };
  } catch (err) { return { ok: false, error: String(err.message || err).slice(0, 300) }; }
}

// Due now? Server local time; once per slot (the hour of the day, or of the weekday)
async function due(db, r, now = new Date()) {
  if (!Number(r.enabled) || now.getHours() !== Number(r.hour)) return false;
  if (r.frequency === 'weekly' && now.getDay() !== Number(r.weekday)) return false;
  const since = new Date(now); since.setMinutes(0, 0, 0);
  const [done] = await db("SELECT 1 AS x FROM backup_runs WHERE kind = 'scheduled' AND started_at >= ? LIMIT 1", [since]);
  return !done;
}

// BullMQ job « space-backup » (active container only), every 10 minutes
async function runDueBackups(now = new Date()) {
  let n = 0;
  for (const { guild_id } of await require('./guildScan').getActiveGuilds()) {
    if (require('./demo').DEMO_GUILD_ID === String(guild_id)) continue;
    const db = require('./tenantDb').getTenantDb(guild_id);
    const r = await row(db);
    if (!r || !(await due(db, r, now).catch(() => false))) continue;
    await runBackup(guild_id, 'scheduled');
    n++;
  }
  return n;
}

module.exports = { NAME_RE, SECRETS, settings, save, runBackup, testDestination, due, runDueBackups, prune };
