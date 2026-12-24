// Scheduled backup of a space (v9, conception/v9.md §3.3): the same encrypted archive as the v8
// download (utils/spaceBackup.js), sent on its own at a fixed time to S3 (utils/s3.js) or SFTP
// (utils/sftp.js), the oldest ones removed beyond « keep ». Written to a temporary file, sent,
// then erased: nothing stays on the server.
//
// Trade-off, said in the documentation: a backup with nobody in front of the screen needs the
// server to keep the passphrase. It is sealed with the instance key (utils/secretBox.js), like the
// other secrets: who takes the whole server can read the archives, who only takes the destination
// cannot. With BACKUP_PASSPHRASE_KEY (v11) the passphrase is sealed a second time with that key,
// given outside the database (environment): a copy of the database alone no longer opens it.
//
// v11: the same schedule for the whole instance (utils/instanceBackup.js), in the global database
// (instance_backup_schedule, instance_backup_runs): every function takes a « scope ».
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
const INSTANCE_RE = /^datick-instance-(\d{8}-\d{9})\.datick$/;
const TEST_PREFIX = 'datick-test-';

const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const int = (v, [min, max], def) => (Number.isInteger(Number(v)) && v !== '' && v !== null ? Math.min(max, Math.max(min, Number(v))) : def);
const allowPrivate = () => process.env.BACKUP_ALLOW_PRIVATE_HOSTS === 'true';

// ── Scopes: a space (its own database) or the whole instance (the global database) ──
function spaceScope(guildId, db = require('./tenantDb').getTenantDb(guildId)) {
  return {
    kind: 'space', key: String(guildId), db, sched: 'backup_schedule', runs: 'backup_runs', lock: `lock:spacebackup:${guildId}`,
    nameFor: st => `datick-${guildId}-${st}.datick`, ours: n => NAME_RE.exec(n)?.[1] === String(guildId),
    async exportStream(pass) {
      const [g] = await require('./globalDb').globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [guildId]).catch(() => []);
      return require('./spaceBackup').exportSpace(guildId, pass, { guildId, guildName: g?.guild_name || null, by: 'Sauvegarde planifiée' });
    },
    audit: (actor, action, details) => recordEvent(db, { actor, action: `space_${action}`, details }),
    notify: error => notifyFailure(db, guildId, error),
  };
}
function instanceScope(client = null) {
  const { globalQuery } = require('./globalDb');
  return {
    kind: 'instance', key: 'instance', db: globalQuery, sched: 'instance_backup_schedule', runs: 'instance_backup_runs', lock: 'lock:instancebackup',
    nameFor: st => `datick-instance-${st}.datick`, ours: n => INSTANCE_RE.test(n),
    exportStream: pass => require('./instanceBackup').exportInstance(pass, { by: 'Sauvegarde planifiée' }),
    // (the settings change is journaled by the instance router's middleware already)
    audit: async (actor, action, details) => action !== 'backup_schedule' && globalQuery('INSERT INTO instance_audit_log (actor_id, actor_name, action, details) VALUES (?, ?, ?, ?)',
      [String(actor?.id || 'system'), String(actor?.username || actor?.tag || 'Système').slice(0, 100), `instance_${action}`, JSON.stringify(details || {})]),
    // The instance's alerts (Instance → Santé → Alertes): webhook, and the owner's DM when the bot is here
    async notify(error) {
      const { deliver, KEY, DEFAULTS } = require('./errorAlert');
      const settings = await require('./instanceSettings').getSetting(KEY, DEFAULTS);
      await deliver(client, settings, { title: '💾 Sauvegarde de l\'instance en échec', description: String(error).slice(0, 500), event: 'backup_problem', data: { problems: [String(error).slice(0, 200)] } });
    },
  };
}
const asScope = x => (x && x.sched ? x : null);

// ── The passphrase, sealed (and sealed again with BACKUP_PASSPHRASE_KEY when it is given) ──
const KEYED = 'datick-k1:';
const passKey = () => (process.env.BACKUP_PASSPHRASE_KEY ? crypto.createHash('sha256').update(String(process.env.BACKUP_PASSPHRASE_KEY)).digest() : null);
function sealPass(pass) {
  const k = passKey();
  if (!k) return box.seal(pass);
  const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const enc = Buffer.concat([c.update(String(pass), 'utf8'), c.final()]);
  return box.seal(`${KEYED}${Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64')}`);
}
function openPass(sealed) {
  const v = box.open(sealed);
  if (!String(v).startsWith(KEYED)) return v;
  const k = passKey();
  if (!k) throw Object.assign(new Error('Phrase de passe scellée par BACKUP_PASSPHRASE_KEY, absente de l\'environnement'), { expose: true });
  const raw = Buffer.from(v.slice(KEYED.length), 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', k, raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  try { return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8'); } catch { throw Object.assign(new Error('BACKUP_PASSPHRASE_KEY ne correspond pas à celle qui a scellé la phrase de passe'), { expose: true }); }
}
const isKeyed = sealed => { try { return String(box.open(sealed)).startsWith(KEYED); } catch { return false; } };

async function row(scope) {
  const [r] = await scope.db(`SELECT * FROM ${scope.sched} WHERE id = 1`).catch(() => []);
  return r || null;
}

// What the dashboard sees: never a secret, only whether it is set
async function settings(dbOrScope) {
  const scope = asScope(dbOrScope) || spaceScope(null, dbOrScope);
  const r = (await row(scope)) || {};
  const runs = await scope.db(`SELECT id, kind, started_at, finished_at, ok, name, size, removed, error, checked_at, check_ok FROM ${scope.runs} ORDER BY id DESC LIMIT 20`).catch(() => []);
  const checked = await require('./backupCheck').last(scope);
  return {
    enabled: !!Number(r.enabled), frequency: r.frequency || 'daily', weekday: r.weekday ?? 1, hour: r.hour ?? 3, keep: r.keep_count ?? 7,
    target: r.target || 's3',
    s3: { endpoint: r.s3_endpoint || '', region: r.s3_region || '', bucket: r.s3_bucket || '', prefix: r.s3_prefix || '', accessKey: r.s3_access_key || '', secretSet: !!r.s3_secret },
    sftp: { host: r.sftp_host || '', port: r.sftp_port || 22, user: r.sftp_user || '', path: r.sftp_path || '', fingerprint: r.sftp_fingerprint || '', passwordSet: !!r.sftp_password, keySet: !!r.sftp_key },
    passphraseSet: !!r.passphrase,
    // v11: BACKUP_PASSPHRASE_KEY given in the environment, and the stored passphrase sealed with it
    passphraseKey: { env: !!passKey(), sealed: !!r.passphrase && isKeyed(r.passphrase) },
    updatedBy: r.updated_by_tag || null, updatedAt: r.updated_at || null,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    // v20.4: the last archive read back (utils/backupCheck.js), and the monthly check
    verifyMonthly: !!Number(r.verify_monthly),
    lastCheck: checked ? { at: checked.checked_at, ok: !!Number(checked.check_ok), rows: Number(checked.check_rows) || 0, files: Number(checked.check_files) || 0, error: checked.check_error || null } : null,
    runs: runs.map(({ checked_at, check_ok, ...x }) => ({ ...x, check: checked_at ? { at: checked_at, ok: !!Number(check_ok) } : null })),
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
  v.verify_monthly = input.verifyMonthly === undefined ? Number(current?.verify_monthly) || 0 : input.verifyMonthly ? 1 : 0;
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
      v[k] = k === 'passphrase' ? sealPass(val) : box.seal(val.trim());
    } else v[k] = current?.[k] ?? null;
  }
  // v11: a passphrase kept from before is sealed again with BACKUP_PASSPHRASE_KEY once it is given
  if (v.passphrase && v.passphrase === current?.passphrase && passKey() && !isKeyed(v.passphrase)) {
    try { v.passphrase = sealPass(openPass(v.passphrase)); } catch { /* left as it was */ }
  }
  if (v.enabled) {
    if (!v.passphrase) return { error: 'Choisis une phrase de passe pour chiffrer les sauvegardes' };
    if (v.target === 's3' && !(v.s3_endpoint && v.s3_bucket && v.s3_access_key && v.s3_secret)) return { error: 'Destination S3 incomplète (adresse, bucket, clé d\'accès et clé secrète)' };
    if (v.target === 'sftp' && !(v.sftp_host && v.sftp_user && v.sftp_fingerprint && (v.sftp_password || v.sftp_key))) return { error: 'Destination SFTP incomplète (hôte, utilisateur, empreinte, mot de passe ou clé)' };
  }
  return { value: v };
}

async function save(dbOrScope, input, actor) {
  const scope = asScope(dbOrScope) || spaceScope(null, dbOrScope);
  const current = await row(scope);
  const c = clean(input || {}, current);
  if (c.error) return c;
  const v = { ...c.value, updated_by_tag: String(actor?.username || actor?.tag || '').slice(0, 100) || null };
  const cols = Object.keys(v);
  await scope.db(`INSERT INTO ${scope.sched} (id, ${cols.join(', ')}, updated_at) VALUES (1, ${cols.map(() => '?').join(', ')}, NOW())
            ON DUPLICATE KEY UPDATE ${cols.map(k => `${k} = VALUES(${k})`).join(', ')}, updated_at = NOW()`, cols.map(k => v[k]));
  await scope.audit(actor, 'backup_schedule', { enabled: !!v.enabled, target: v.target, frequency: v.frequency, keep: v.keep_count });
  return { value: await settings(scope) };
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

// The oldest archives of this space (or of the instance) beyond « keep » are removed (only files named like ours)
async function prune(d, guildIdOrScope, keep) {
  const scope = asScope(guildIdOrScope) || { ours: n => NAME_RE.exec(n)?.[1] === String(guildIdOrScope) };
  const ours = (await listNames(d)).filter(scope.ours).sort();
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
async function runBackup(guildIdOrScope, kind = 'scheduled', actor = SYSTEM) {
  const scope = asScope(guildIdOrScope) || spaceScope(guildIdOrScope);
  const r = await row(scope);
  if (!r || !r.passphrase) return { ok: false, error: 'Sauvegarde planifiée non réglée' };
  // One run at a time per space (or for the instance), across the containers
  const redis = require('./redis').getRedis();
  if ((await redis.set(scope.lock, '1', 'EX', 3 * 3600, 'NX').catch(() => 'OK')) !== 'OK') return { ok: false, error: 'Une sauvegarde est déjà en cours' };
  const { insertId: runId } = await scope.db(`INSERT INTO ${scope.runs} (kind) VALUES (?)`, [kind]);
  const name = scope.nameFor(stamp());
  const tmp = path.join(os.tmpdir(), `datick-${crypto.randomBytes(8).toString('hex')}.tmp`);
  try {
    const d = await destination(r);
    const stream = await scope.exportStream(openPass(r.passphrase));
    await pipeline(stream, fs.createWriteStream(tmp, { mode: 0o600 }));
    const size = await client(d).putFile(d.t, keyOf(d, name), tmp);
    const removed = await prune(d, scope, r.keep_count || 7).catch(err => { logger.warn('Sauvegarde planifiée : rétention', { scope: scope.key, err: err.message }); return 0; });
    await scope.db(`UPDATE ${scope.runs} SET finished_at = NOW(), ok = 1, name = ?, size = ?, removed = ? WHERE id = ?`, [name, size, removed, runId]);
    await scope.audit(actor, 'backup_sent', { kind, target: d.kind, name, size, removed });
    return { ok: true, name, size, removed };
  } catch (err) {
    const error = String(err.message || err).slice(0, 500);
    await scope.db(`UPDATE ${scope.runs} SET finished_at = NOW(), ok = 0, error = ? WHERE id = ?`, [error, runId]).catch(() => null);
    await scope.audit(actor, 'backup_failed', { kind, error: error.slice(0, 200) }).catch(() => null);
    await (async () => scope.notify(error))().catch(() => null);
    logger.warn('Sauvegarde planifiée en échec', { scope: scope.key, err: error });
    return { ok: false, error };
  } finally {
    fs.rmSync(tmp, { force: true });
    await redis.del(scope.lock).catch(() => null);
  }
}

// « Tester »: writes then removes a small file at the destination
async function testDestination(dbOrScope) {
  const r = await row(asScope(dbOrScope) || spaceScope(null, dbOrScope));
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
async function due(dbOrScope, r, now = new Date()) {
  const scope = asScope(dbOrScope) || spaceScope(null, dbOrScope);
  if (!Number(r.enabled) || now.getHours() !== Number(r.hour)) return false;
  if (r.frequency === 'weekly' && now.getDay() !== Number(r.weekday)) return false;
  const since = new Date(now); since.setMinutes(0, 0, 0);
  const [done] = await scope.db(`SELECT 1 AS x FROM ${scope.runs} WHERE kind = 'scheduled' AND started_at >= ? LIMIT 1`, [since]);
  return !done;
}

// BullMQ job « space-backup » (active container only), every 10 minutes
async function runDueBackups(now = new Date(), client = null) {
  let n = 0;
  for (const { guild_id } of await require('./guildScan').getActiveGuilds()) {
    if (require('./demo').DEMO_GUILD_ID === String(guild_id)) continue;
    const scope = spaceScope(guild_id);
    const r = await row(scope);
    if (!r || !(await due(scope, r, now).catch(() => false))) continue;
    if ((await runBackup(scope, 'scheduled')).ok) await require('./backupCheck').monthly(scope, now);
    n++;
  }
  // v11: the whole instance
  const inst = instanceScope(client);
  const ri = await row(inst);
  if (ri && (await due(inst, ri, now).catch(() => false))) { if ((await runBackup(inst, 'scheduled')).ok) await require('./backupCheck').monthly(inst, now); n++; }
  return n;
}

// ── Restoring from the destination (v11): the archives there, and one of them downloaded ──
async function remoteList(scope) {
  const r = await row(scope);
  if (!r) return { error: 'Destination non réglée', status: 409 };
  const d = await destination(r);
  const names = (await listNames(d)).filter(n => NAME_RE.test(n) || INSTANCE_RE.test(n)).sort().reverse().slice(0, 100);
  return { archives: names.map(n => ({ name: n, kind: INSTANCE_RE.test(n) ? 'instance' : 'space', guildId: NAME_RE.exec(n)?.[1] || null, at: (NAME_RE.exec(n)?.[2] || INSTANCE_RE.exec(n)?.[1] || '').replace(/^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2}).*$/, '$1-$2-$3T$4:$5:$6Z') })) };
}
// → { buffer, passphrase } (the stored passphrase, unless one is given)
async function remoteFetch(scope, name, { passphrase = null, maxBytes = 500 * 1024 * 1024 } = {}) {
  if (!(NAME_RE.test(String(name)) || INSTANCE_RE.test(String(name)))) throw Object.assign(new Error('Nom d\'archive invalide'), { status: 400 });
  const r = await row(scope);
  if (!r) throw Object.assign(new Error('Destination non réglée'), { status: 409 });
  const d = await destination(r);
  const tmp = path.join(os.tmpdir(), `datick-${crypto.randomBytes(8).toString('hex')}.tmp`);
  try {
    await client(d).getFile(d.t, keyOf(d, name), tmp, maxBytes);
    return { buffer: fs.readFileSync(tmp), passphrase: passphrase || (r.passphrase ? openPass(r.passphrase) : '') };
  } finally { fs.rmSync(tmp, { force: true }); }
}

module.exports = { NAME_RE, INSTANCE_RE, SECRETS, spaceScope, instanceScope, sealPass, openPass, settings, save, runBackup, testDestination, due, runDueBackups, prune, remoteList, remoteFetch };
