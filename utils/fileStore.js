// Files kept on the disk for a space (v12, ROADMAP 4.9): the attachments of its tickets
// (utils/emailAttachments.js, <dir>/<space>/) and the images of its knowledge base
// (utils/kbImages.js, <dir>/kb/<space>/). Here is what both share:
//   – the room: the limit of the instance for each space (Instance → Santé → Stockage), 0 = none;
//   – one writer at a time per space (Redis), so that two files arriving together cannot both take
//     the last free place, and the cleaning never meets a file whose row is not written yet;
//   – the cleaning: files without a row, images no text shows any more, folders of spaces that no
//     longer exist, real types of the older files;
//   – the files following their space: erased with it, moved when it is linked to a Discord server.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { config } = require('./config');
const { globalQuery } = require('./globalDb');
const logger = require('./logger');

const SPACE = /^\d{17,20}$/;
const STORED = /^[0-9a-f]{32}$/;
const MB = 1048576;
const LIMIT = [10, 1000000]; // MB
const LOCK_MS = 60 * 1000, WAIT_MS = 15 * 1000;
const RESERVED_MS = 10 * 60 * 1000;
const UNKNOWN_DAYS = 30;     // a folder without a space is kept this long after it was first seen
const IMAGE_DAYS = 30;       // an image no text shows is kept this long (an article being written)
const WARN_AT = 80, WARN_RESET = 70;

const redis = () => require('./redis').getRedis();
const baseDir = () => config.attachmentsDir || process.env.ATTACHMENTS_DIR || '/app/data/attachments';
function dirs(guildId) {
  if (!SPACE.test(String(guildId))) throw new Error('Espace invalide');
  return { files: path.join(baseDir(), String(guildId)), kb: path.join(baseDir(), 'kb', String(guildId)) };
}
const storedNames = dir => { try { return fs.readdirSync(dir).filter(f => STORED.test(f)); } catch { return []; } };
const sizeOf = file => { try { return fs.statSync(file).size; } catch { return 0; } };
const human = b => (b >= MB ? `${(b / MB).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(b / 1024))} Ko`);

// fn(locked): alone on the files of the space. Redis down or a wait too long: fn still runs, with
// locked = false (a file received is never lost for that; the cleaning, it, gives up)
async function withLock(guildId, fn) {
  const key = `files:lock:${guildId}`, token = crypto.randomBytes(8).toString('hex');
  let locked = false;
  try {
    const end = Date.now() + WAIT_MS;
    while (!(locked = (await redis().set(key, token, 'PX', LOCK_MS, 'NX')) === 'OK') && Date.now() < end) await new Promise(r => setTimeout(r, 40));
  } catch { locked = false; }
  try { return await fn(locked); } finally {
    if (locked) await redis().eval("if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end", 1, key, token).catch(() => null);
  }
}

// ── Room ──
async function usage(db) {
  const one = async table => {
    const [r] = await db(`SELECT COUNT(*) AS files, COALESCE(SUM(size), 0) AS bytes FROM ${table}`).catch(() => []);
    return { files: Number(r?.files) || 0, bytes: Number(r?.bytes) || 0 };
  };
  const attachments = await one('email_attachments'), images = await one('faq_images');
  return { attachments, images, files: attachments.files + images.files, bytes: attachments.bytes + images.bytes };
}

const instanceSettings = () => require('./instanceSettings').getSetting('storage', { defaultMb: 0 });
// Limit set by the owner of the instance for this space, in MB: its own, else the default; 0 = none
async function limitMb(guildId) {
  const [g] = await globalQuery('SELECT storage_quota_mb FROM guilds WHERE guild_id = ?', [String(guildId)]);
  return g?.storage_quota_mb === null || g?.storage_quota_mb === undefined ? Number((await instanceSettings()).defaultMb) || 0 : Number(g.storage_quota_mb);
}
// → { value } (null allowed for a space: « the default ») or { error }
function cleanLimit(v, { nullable = false } = {}) {
  if (nullable && (v === null || v === '')) return { value: null };
  const n = typeof v === 'number' ? v : NaN;
  if (n === 0 || (Number.isInteger(n) && n >= LIMIT[0] && n <= LIMIT[1])) return { value: n };
  return { error: `Limite de stockage : 0 (aucune) ou un nombre de Mo entre ${LIMIT[0]} et ${LIMIT[1]}` };
}

// Places promised to files accepted but not written yet (the message goes to its ticket in between)
async function reserved(guildId) {
  const all = await redis().hgetall(`files:reserved:${guildId}`).catch(() => ({}));
  let bytes = 0;
  for (const [id, v] of Object.entries(all || {})) {
    const [size, at] = String(v).split(':').map(Number);
    if (Date.now() - at < RESERVED_MS) bytes += size; else await redis().hdel(`files:reserved:${guildId}`, id).catch(() => null);
  }
  return bytes;
}
// Takes `size` bytes if there is room: → { ok, id } or { ok: false }. ownMb: the space's own limit on
// its attachments (Réglages → Tickets par e-mail)
async function reserve(db, guildId, size, { ownMb = 0 } = {}) {
  return withLock(guildId, async () => {
    const u = await usage(db), waiting = await reserved(guildId), max = await limitMb(guildId);
    if ((ownMb && u.attachments.bytes + waiting + size > ownMb * MB) || (max && u.bytes + waiting + size > max * MB)) {
      await warn(db, guildId, { full: true }).catch(() => null);
      return { ok: false };
    }
    const id = crypto.randomBytes(8).toString('hex');
    await redis().hset(`files:reserved:${guildId}`, id, `${size}:${Date.now()}`).catch(() => null);
    return { ok: true, id };
  });
}
const release = (guildId, ids) => (ids.filter(Boolean).length ? redis().hdel(`files:reserved:${guildId}`, ...ids.filter(Boolean)).catch(() => null) : null);

// The founders are told once at 80 %, once when a file is refused; again only after it went down
async function warn(db, guildId, { full = false } = {}) {
  const u = await usage(db), max = await limitMb(guildId);
  const s = require('./emailAttachments').attachSettings((await db('SELECT * FROM email_settings WHERE id = 1').catch(() => []))[0]);
  const parts = [s.enabled && { used: u.attachments.bytes, max: s.quotaMb }, max && { used: u.bytes, max }].filter(Boolean);
  if (!parts.length) return null;
  const top = parts.sort((a, b) => b.used / b.max - a.used / a.max)[0];
  const percent = Math.floor((100 * top.used) / (top.max * MB));
  const level = full || percent >= 100 ? 2 : percent >= WARN_AT ? 1 : 0;
  const key = `files:warned:${guildId}`;
  if (!level) { if (percent < WARN_RESET) await redis().del(key); return null; }
  if (Number(await redis().get(key)) >= level) return null;
  await redis().set(key, String(level), 'EX', 30 * 24 * 3600);
  const { recordEvent, SYSTEM } = require('./audit');
  await recordEvent(db, { actor: SYSTEM, action: 'quota_warning', details: { storage: level === 2 ? 'full' : 'near', percent, usedMb: Math.round(top.used / MB), maxMb: top.max } }).catch(() => null);
  const title = level === 2 ? 'Espace des fichiers plein : des fichiers ne sont plus gardés' : 'Espace des fichiers bientôt plein';
  for (const f of await db("SELECT user_id FROM dashboard_users WHERE role = 'fondateur'").catch(() => [])) {
    require('./sse').sendToUser(guildId, f.user_id, 'followed', { ticketId: null, kind: 'storage', title, body: `${human(top.used)} utilisés sur ${top.max} Mo` });
  }
  return level;
}

// ── Files going with their rows ──
// Reads the names first, then the caller deletes the rows; run the result to erase the files
async function filesOf(db, guildId, where, params) {
  const rows = await db(`SELECT a.id, a.stored_name FROM email_attachments a WHERE ${where}`, params).catch(() => []);
  return {
    count: rows.length,
    erase: async () => {
      if (!rows.length) return 0;
      await db('DELETE FROM email_attachments WHERE id IN (?)', [rows.map(r => r.id)]);
      const { files } = dirs(guildId);
      for (const r of rows) if (STORED.test(r.stored_name)) fs.rmSync(path.join(files, r.stored_name), { force: true });
      return rows.length;
    },
  };
}
const filesOfTickets = (db, guildId, ids) => filesOf(db, guildId, 'a.ticket_id IN (?)', [ids.length ? ids : [0]]);

// Every file of a deleted space
function removeSpace(guildId) {
  for (const d of Object.values(dirs(guildId))) fs.rmSync(d, { recursive: true, force: true });
}

// Texts that may show an image of the knowledge base: every text column of the space, except the
// journal (chained: never rewritten) and the images themselves
async function textColumns(db) {
  return db(`SELECT c.table_name AS t, c.column_name AS c FROM information_schema.columns c JOIN information_schema.tables x ON x.table_schema = c.table_schema AND x.table_name = c.table_name
    WHERE c.table_schema = DATABASE() AND x.table_type = 'BASE TABLE' AND c.data_type IN ('text', 'mediumtext', 'longtext') AND c.table_name NOT IN ('audit_log', 'faq_images')`);
}
const quote = id => `\`${String(id).replace(/`/g, '``')}\``;

function moveFiles(from, to, names = null) {
  if (!fs.existsSync(from)) return 0;
  let n = 0;
  fs.mkdirSync(to, { recursive: true, mode: 0o700 });
  for (const f of names || storedNames(from)) {
    if (fs.existsSync(path.join(to, f))) continue;
    try { fs.renameSync(path.join(from, f), path.join(to, f)); n++; } catch (err) { logger.error('Fichier non déplacé', { from, to, err: err.message }); }
  }
  try { if (!fs.readdirSync(from).length) fs.rmdirSync(from); } catch { /* kept */ }
  return n;
}
// The addresses of the images name their space: rewritten in the texts of the space
async function renameImages(db, from, to) {
  for (const { t, c } of await textColumns(db)) {
    await db(`UPDATE ${quote(t)} SET ${quote(c)} = REPLACE(${quote(c)}, ?, ?) WHERE ${quote(c)} LIKE ?`, [`/api/kb/${from}/images/`, `/api/kb/${to}/images/`, `%/api/kb/${from}/images/%`])
      .catch(err => logger.error('Adresse d\'image non mise à jour', { table: t, err: err.message }));
  }
}
// A space changed its identifier (linked to a Discord server, utils/spaces.js)
async function moveSpace(db, from, to) {
  const a = dirs(from), b = dirs(to);
  const files = moveFiles(a.files, b.files), images = moveFiles(a.kb, b.kb);
  await renameImages(db, from, to);
  await redis().del(`files:reserved:${from}`, `files:warned:${from}`).catch(() => null);
  return { files, images };
}

// ── Cleaning ──
function eraseAll(dir, names) {
  let bytes = 0;
  for (const f of names) { bytes += sizeOf(path.join(dir, f)); fs.rmSync(path.join(dir, f), { force: true }); }
  return { files: names.length, bytes };
}

// Files of the space that no row names. Nothing is touched while a restore can still be cancelled
// (utils/backupRestore.js): the previous tables may need them.
async function sweepOrphans(db, guildId) {
  const none = { files: 0, bytes: 0 };
  const d = dirs(guildId);
  if (!storedNames(d.files).length && !storedNames(d.kb).length) return none;
  if ((await require('./backupRestore').previousCopies()).includes(String(guildId))) return none;
  return withLock(guildId, async locked => {
    if (!locked) return none;
    const out = { ...none };
    for (const [dir, table] of [[d.files, 'email_attachments'], [d.kb, 'faq_images']]) {
      const names = storedNames(dir);
      if (!names.length) continue;
      const known = new Set((await db(`SELECT stored_name FROM ${table}`)).map(r => r.stored_name)); // an error stops here: nothing erased
      const gone = eraseAll(dir, names.filter(f => !known.has(f)));
      out.files += gone.files; out.bytes += gone.bytes;
    }
    return out;
  });
}

// Images that no text of the space shows any more (removed from the article and from its versions)
async function sweepImages(db, guildId) {
  const rows = await db(`SELECT id, token, stored_name, size FROM faq_images WHERE created_at < DATE_SUB(NOW(), INTERVAL ${IMAGE_DAYS} DAY)`);
  if (!rows.length) return { files: 0, bytes: 0 };
  const left = new Map(rows.map(r => [r.token, r]));
  for (const { t, c } of await textColumns(db)) {
    if (!left.size) break;
    for (const r of await db(`SELECT ${quote(c)} AS v FROM ${quote(t)} WHERE ${quote(c)} LIKE '%/images/%'`)) {
      for (const m of String(r.v).matchAll(/\/images\/([0-9a-f]{32})/g)) left.delete(m[1]);
    }
  }
  const gone = [...left.values()];
  if (!gone.length) return { files: 0, bytes: 0 };
  await db('DELETE FROM faq_images WHERE id IN (?)', [gone.map(r => r.id)]);
  for (const r of gone) if (STORED.test(r.stored_name)) fs.rmSync(path.join(dirs(guildId).kb, r.stored_name), { force: true });
  return { files: gone.length, bytes: gone.reduce((n, r) => n + Number(r.size), 0) };
}

// Files kept before v12 carry the type announced by the sender: replaced by the real one
async function checkTypes(db, guildId, max = 500) {
  const rows = await db('SELECT id, filename, stored_name FROM email_attachments WHERE type_checked = 0 ORDER BY id LIMIT ?', [max]);
  const { files } = dirs(guildId);
  for (const r of rows) {
    let buf = null;
    try { buf = await fs.promises.readFile(path.join(files, r.stored_name)); } catch { /* file missing */ }
    if (buf) await db('UPDATE email_attachments SET content_type = ?, type_checked = 1 WHERE id = ?', [require('./fileType').detect(buf, r.filename).type, r.id]);
    else await db('UPDATE email_attachments SET type_checked = 1 WHERE id = ?', [r.id]);
  }
  return rows.length;
}

// Rows whose file is not on the disk any more: only counted (a restore of the files may bring it back)
async function missing(db, guildId) {
  const d = dirs(guildId);
  let n = 0;
  for (const [dir, table] of [[d.files, 'email_attachments'], [d.kb, 'faq_images']]) {
    const there = new Set(storedNames(dir));
    for (const r of await db(`SELECT stored_name FROM ${table}`)) if (!there.has(r.stored_name)) n++;
  }
  return n;
}

async function sweepSpace(db, guildId) {
  const out = { files: 0, bytes: 0, missing: 0 };
  for (const step of [sweepImages, sweepOrphans]) { const r = await step(db, guildId); out.files += r.files; out.bytes += r.bytes; }
  await checkTypes(db, guildId);
  out.missing = await missing(db, guildId);
  await warn(db, guildId).catch(() => null);
  return out;
}

// Folders of spaces that do not exist any more. First, a file named by a row of another space goes
// back to it (before v12, linking a space to Discord left its files behind). What is left is erased
// 30 days after it was first seen. A space that cannot be read: nothing is erased this time.
async function sweepUnknown(now = Date.now()) {
  const out = { files: 0, bytes: 0, recovered: 0, waiting: 0 };
  const guilds = (await globalQuery('SELECT guild_id FROM guilds')).map(g => String(g.guild_id));
  if (!guilds.length) return out;
  const known = new Set(guilds);
  const list = dir => { try { return fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory() && SPACE.test(d.name) && !known.has(d.name)).map(d => d.name); } catch { return []; } };
  const unknown = [...new Set([...list(baseDir()), ...list(path.join(baseDir(), 'kb'))])];
  const seen = await redis().hgetall('files:unknown');
  for (const id of Object.keys(seen)) if (!unknown.includes(id)) await redis().hdel('files:unknown', id);
  for (const id of unknown) {
    const from = dirs(id);
    let readable = true;
    for (const [kind, table] of [['files', 'email_attachments'], ['kb', 'faq_images']]) {
      for (const g of guilds) {
        const names = storedNames(from[kind]);
        if (!names.length) break;
        try {
          const db = require('./tenantDb').getTenantDb(g);
          const mine = [];
          for (let i = 0; i < names.length; i += 1000) mine.push(...(await db(`SELECT stored_name FROM ${table} WHERE stored_name IN (?)`, [names.slice(i, i + 1000)])).map(r => r.stored_name));
          if (!mine.length) continue;
          out.recovered += moveFiles(from[kind], dirs(g)[kind], mine);
          if (kind === 'kb') await renameImages(db, id, g);
        } catch { readable = false; }
      }
    }
    const left = storedNames(from.files).length + storedNames(from.kb).length;
    if (!left) { for (const d of Object.values(from)) { try { fs.rmdirSync(d); } catch { /* absent, or holds something else */ } } await redis().hdel('files:unknown', id); continue; }
    if (!seen[id]) await redis().hset('files:unknown', id, String(now));
    if (!readable || !seen[id] || now - Number(seen[id]) < UNKNOWN_DAYS * 864e5) { out.waiting += left; continue; }
    for (const d of Object.values(from)) { const r = eraseAll(d, storedNames(d)); out.files += r.files; out.bytes += r.bytes; try { fs.rmdirSync(d); } catch { /* holds something else */ } }
    await redis().hdel('files:unknown', id);
    logger.info('Fichiers d\'un espace supprimé effacés', { guildId: id, files: left });
  }
  return out;
}

// Kept for Instance → Santé
async function saveReport(spaces, unknown) {
  const last = { at: Date.now(), files: unknown.files, bytes: unknown.bytes, recovered: unknown.recovered, waiting: unknown.waiting, missing: 0 };
  for (const r of spaces) { last.files += r.files; last.bytes += r.bytes; last.missing += r.missing; }
  await require('./instanceSettings').setSetting('storage_last', last);
  return last;
}
// « Nettoyer maintenant »: only what nothing points to; the retention of each space is not applied
async function sweepAll() {
  const spaces = [];
  for (const g of await globalQuery("SELECT guild_id FROM guilds WHERE status IN ('active', 'suspended')")) {
    try { spaces.push(await sweepSpace(require('./tenantDb').getTenantDb(g.guild_id), g.guild_id)); } catch (err) { logger.error('Nettoyage des fichiers', { guildId: g.guild_id, err: err.message }); }
  }
  return saveReport(spaces, await sweepUnknown());
}

// Instance → Santé → Stockage
// Free space where the files are kept, or null
function disk() {
  try { const d = fs.statfsSync(fs.existsSync(baseDir()) ? baseDir() : path.dirname(baseDir())); return { freeBytes: d.bavail * d.bsize, totalBytes: d.blocks * d.bsize }; } catch { return null; }
}
async function overview() {
  const s = await instanceSettings();
  const last = await require('./instanceSettings').getSetting('storage_last');
  const spaces = [];
  for (const g of await globalQuery("SELECT guild_id, guild_name, storage_quota_mb FROM guilds WHERE status IN ('active', 'suspended') ORDER BY guild_name")) {
    const u = await usage(require('./tenantDb').getTenantDb(g.guild_id));
    const own = g.storage_quota_mb === null ? null : Number(g.storage_quota_mb);
    spaces.push({ id: g.guild_id, name: g.guild_name, files: u.files, bytes: u.bytes, quotaMb: own, limitMb: own === null ? Number(s.defaultMb) || 0 : own });
  }
  return { defaultMb: Number(s.defaultMb) || 0, spaces: spaces.sort((a, b) => b.bytes - a.bytes), last: last.at ? last : null, disk: disk() };
}
async function setDefault(mb) { await require('./instanceSettings').setSetting('storage', { defaultMb: mb }); }

module.exports = { MB, STORED, LIMIT, baseDir, dirs, withLock, usage, limitMb, cleanLimit, reserve, release, warn, filesOf, filesOfTickets, removeSpace, moveSpace, sweepOrphans, sweepImages, checkTypes, sweepSpace, sweepUnknown, sweepAll, saveReport, disk, overview, setDefault };
