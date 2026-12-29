// Attachments of the e-mails received for tickets (tickets by e-mail): kept on the server, in
// ATTACHMENTS_DIR (/app/data/attachments, Docker volume « attachments »), one folder per server,
// files under a random name. Everything is set per server in Paramètres → Intégrations → Tickets
// par e-mail: on or off, size per file, total space, refused types, how long files are kept once
// the ticket is closed, and whether they are also posted in the ticket's Discord channel.
// The staff downloads them from the ticket view (same visibility as the ticket); nothing is
// ever served inline except plain images, and never with the sender's content type: the type comes
// from the content (utils/fileType.js), and so do the refused types (v12). The room, the cleaning and
// what is shared with the images of the knowledge base are in utils/fileStore.js.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { detect, hiddenType, inlineType, extOf } = require('./fileType');
const fileStore = require('./fileStore');

const SNOWFLAKE = /^\d{17,20}$/;
const DEFAULT_BLOCKED = ['exe', 'bat', 'cmd', 'com', 'scr', 'msi', 'ps1', 'vbs', 'js', 'jar', 'apk', 'sh', 'hta', 'lnk', 'dll', 'html', 'htm', 'svg'];
const DEFAULTS = { enabled: true, maxMb: 10, quotaMb: 500, retentionDays: 90, postDiscord: true, blocked: DEFAULT_BLOCKED };
const LIMITS = { maxMb: [1, 25], quotaMb: [10, 50000], retentionDays: [0, 3650] };
const DISCORD_MAX = 8 * 1024 * 1024;

const guildDir = guildId => {
  if (!SNOWFLAKE.test(String(guildId))) throw new Error('Serveur invalide');
  return fileStore.dirs(guildId).files;
};

// Settings stored in email_settings (attach_* columns) → plain object. Never saved (no row): the files are
// kept with no limit, and the page says so; the founder chooses a duration (v12, choice of the owner)
function attachSettings(row = {}) {
  const saved = !!row && row.id !== undefined;
  const num = (v, [min, max], def) => (Number.isFinite(Number(v)) && v !== null ? Math.min(max, Math.max(min, Math.round(Number(v)))) : def);
  let blocked = DEFAULT_BLOCKED;
  if (typeof row.attach_blocked === 'string') blocked = row.attach_blocked.split(',').map(x => x.trim().toLowerCase().replace(/^\./, '')).filter(Boolean);
  return {
    enabled: row.attach_enabled === undefined || row.attach_enabled === null ? DEFAULTS.enabled : !!Number(row.attach_enabled),
    maxMb: num(row.attach_max_mb, LIMITS.maxMb, DEFAULTS.maxMb),
    quotaMb: num(row.attach_quota_mb, LIMITS.quotaMb, DEFAULTS.quotaMb),
    retentionDays: saved ? num(row.attach_retention_days, LIMITS.retentionDays, DEFAULTS.retentionDays) : 0,
    retentionSaved: saved,
    postDiscord: row.attach_post_discord === undefined || row.attach_post_discord === null ? DEFAULTS.postDiscord : !!Number(row.attach_post_discord),
    blocked,
  };
}

// Input of the settings page → columns (null when nothing about attachments was sent)
function cleanAttachInput(input = {}) {
  if (!input || typeof input !== 'object') return { value: null };
  const out = {};
  if ('enabled' in input) out.attach_enabled = input.enabled === true ? 1 : 0;
  if ('postDiscord' in input) out.attach_post_discord = input.postDiscord === true ? 1 : 0;
  for (const [k, col] of [['maxMb', 'attach_max_mb'], ['quotaMb', 'attach_quota_mb'], ['retentionDays', 'attach_retention_days']]) {
    if (!(k in input)) continue;
    const n = Number(input[k]);
    const [min, max] = LIMITS[k];
    if (!Number.isInteger(n) || n < min || n > max) return { error: `Pièces jointes : valeur entre ${min} et ${max} attendue (${{ maxMb: 'taille par fichier', quotaMb: 'espace total', retentionDays: 'conservation' }[k]})` };
    out[col] = n;
  }
  if ('blocked' in input) {
    const list = (Array.isArray(input.blocked) ? input.blocked : String(input.blocked || '').split(','))
      .map(x => String(x).trim().toLowerCase().replace(/^\./, '')).filter(Boolean);
    if (list.some(x => !/^[a-z0-9]{1,10}$/.test(x))) return { error: 'Pièces jointes : types refusés en extensions simples, séparées par des virgules (exe, bat…)' };
    out.attach_blocked = [...new Set(list)].slice(0, 60).join(',');
  }
  return { value: out };
}

async function usage(db) {
  const [r] = await db('SELECT COUNT(*) AS files, COALESCE(SUM(size), 0) AS bytes FROM email_attachments').catch(() => [{ files: 0, bytes: 0 }]);
  return { files: Number(r.files) || 0, bytes: Number(r.bytes) || 0 };
}

const cleanName = name => String(name || 'pièce jointe').replace(/[\\/\0\r\n<>:"|?*]+/g, '_').replace(/^\.+/, '').trim().slice(0, 150) || 'pièce jointe';
const human = b => (b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(b / 1024))} Ko`);

// v12.3: which parts of a message are files for the ticket. Images placed in the text (« cid: ») used to be
// left out, with the screenshots people paste. They are kept when they are in what the person wrote now
// (not in the quoted history) and are not a signature: too small, or already received from this sender.
const MIN_BODY_IMAGE = 6 * 1024, MAX_BODY_IMAGES = 10;
const QUOTE_RE = /<blockquote|class="?[^">]*gmail_quote|id="?(?:divRplyFwdMsg|appendonsend|reply-intro)|-{2,}\s*(?:original message|message d'origine|ursprüngliche nachricht)/i;
async function pickFiles(db, mail) {
  const html = typeof mail.html === 'string' ? mail.html : '';
  const cut = html.search(QUOTE_RE);
  const written = (cut >= 0 ? html.slice(0, cut) : html).toLowerCase();
  const from = String(mail.from?.value?.[0]?.address || '').trim().toLowerCase();
  const out = [];
  let images = 0;
  for (const a of mail.attachments || []) {
    const cid = String(a.cid || a.contentId || '').replace(/^<|>$/g, '').toLowerCase();
    if (a.contentDisposition !== 'inline' || !a.contentId) { out.push(a); continue; }
    if (!Buffer.isBuffer(a.content) || !inlineType(a.content) || a.content.length < MIN_BODY_IMAGE) continue;
    // mailparser puts the images it finds in the HTML as data: URLs; both forms are looked for
    const used = !html || (cid && written.includes(`cid:${cid}`)) || written.includes(a.content.toString('base64', 0, 300).toLowerCase());
    if (!used || images >= MAX_BODY_IMAGES) continue;
    const sha = crypto.createHash('sha256').update(a.content).digest('hex');
    const [seen] = await db(`SELECT a.id FROM email_attachments a JOIN tickets t ON t.id = a.ticket_id JOIN email_contacts c ON c.owner_id = t.owner_id
      WHERE c.address = ? AND a.sha256 = ? LIMIT 1`, [from, sha]).catch(() => []);
    if (seen) continue;
    images++;
    out.push({ ...a, content: a.content, inBody: true, filename: a.filename || `image-${images}.${(inlineType(a.content) || 'image/png').split('/')[1].replace('jpeg', 'jpg')}` });
  }
  return out;
}

// What will be done with each attachment of a message (before the ticket note is written). A file
// that would be kept is first scanned by the antivirus when one is set (utils/antivirus.js, v9), then
// takes its place in the space (v12): store() or cancel() gives the promised place back.
async function decide(db, attachments, settings, guildId = null) {
  const s = attachSettings(settings);
  const out = [];
  for (const a of attachments || []) {
    const name = cleanName(a.filename);
    const size = Number(a.size) || a.content?.length || 0;
    let reason = null, virus = null, place = null;
    const content = Buffer.isBuffer(a.content) ? a.content : null;
    const hidden = content && s.enabled ? hiddenType(content, name, s.blocked) : null;
    if (!s.enabled) reason = 'non conservée';
    else if (s.blocked.includes(extOf(name))) reason = 'non conservée : type refusé';
    else if (hidden) reason = `non conservée : type refusé, contenu .${hidden}`;
    else if (size > s.maxMb * 1048576) reason = `non conservée : plus de ${s.maxMb} Mo`;
    if (!reason && content) {
      const v = await require('./antivirus').verdict(content);
      if (v.reason === 'virus') { reason = 'non conservée : virus détecté'; virus = v.signature; }
      else if (v.reason === 'unscanned') reason = 'non conservée : analyse antivirus impossible';
    }
    if (virus) {
      await require('./audit').recordEvent(db, { actor: require('./audit').SYSTEM, action: 'attachment_virus', details: { file: name, size, signature: virus } }).catch(() => null);
    }
    if (!reason && guildId) {
      place = await fileStore.reserve(db, guildId, size, { ownMb: s.quotaMb });
      if (!place.ok) reason = 'non conservée : espace des pièces jointes plein';
    }
    out.push({ a, name, size, keep: !reason, virus, place: place?.id || null, line: `📎 ${name} (${reason || human(size)})` });
  }
  return out;
}

// The message could not reach its ticket: the places are free again
const cancel = (guildId, decisions) => fileStore.release(guildId, decisions.map(d => d.place));

// Writes the kept ones, linked to the ticket note; returns the stored rows
// sideMessageId: a file of a conversation with a third party (utils/sideConversations.js), for the staff only
async function store(db, guildId, ticketId, noteId, decisions, { sideMessageId = null } = {}) {
  try { return await fileStore.withLock(guildId, () => write(db, guildId, ticketId, noteId, decisions, sideMessageId)); } finally {
    await cancel(guildId, decisions);
    await fileStore.warn(db, guildId).catch(() => null);
  }
}
async function write(db, guildId, ticketId, noteId, decisions, sideMessageId = null) {
  const kept = decisions.filter(d => d.keep && Buffer.isBuffer(d.a.content));
  if (!kept.length) return [];
  const dir = guildDir(guildId);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const rows = [];
  for (const d of kept) {
    const stored = crypto.randomBytes(16).toString('hex');
    fs.writeFileSync(path.join(dir, stored), d.a.content, { mode: 0o600 });
    const { type } = detect(d.a.content, d.name);
    const sha = crypto.createHash('sha256').update(d.a.content).digest('hex');
    const r = await db('INSERT INTO email_attachments (ticket_id, note_id, filename, content_type, size, sha256, stored_name, type_checked, in_body, side_message_id, access) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)',
      [ticketId, noteId, d.name, type, d.a.content.length, sha, stored, d.a.inBody ? 1 : 0, sideMessageId, sideMessageId ? 'staff' : 'all']);
    rows.push({ id: Number(r.insertId), filename: d.name, size: d.a.content.length, content_type: type, buffer: d.a.content });
  }
  return rows;
}

// Also in the ticket's Discord channel (when it has one), up to 8 MB per file and 10 per message
async function postToChannel(channel, rows) {
  if (!channel || channel.virtual || !rows.length) return;
  const files = rows.filter(r => r.size <= DISCORD_MAX).slice(0, 10).map(r => ({ attachment: r.buffer, name: r.filename }));
  if (!files.length) return;
  const L = await require('./staffI18n').staffT(channel.guildId || channel.guild?.id || null, { client: channel.client });
  await channel.send({ content: L('tm.mailFiles'), files }).catch(() => null);
}

const listForTicket = (db, ticketId) => db(
  'SELECT id, note_id, filename, content_type, size, created_at, access, access_grade_ids, access_by, in_body FROM email_attachments WHERE ticket_id = ? AND side_message_id IS NULL ORDER BY id', [ticketId]
);

async function fileFor(db, guildId, ticketId, id) {
  const [row] = await db('SELECT * FROM email_attachments WHERE id = ? AND ticket_id = ?', [id, ticketId]);
  if (!row || !/^[0-9a-f]{32}$/.test(row.stored_name)) return null;
  const file = path.join(guildDir(guildId), row.stored_name);
  if (!fs.existsSync(file)) return null;
  // Shown in the page only when its first bytes are those of an image, whatever the row says
  const head = Buffer.alloc(32), fd = fs.openSync(file, 'r');
  try { fs.readSync(fd, head, 0, 32, 0); } finally { fs.closeSync(fd); }
  const type = inlineType(head);
  return { row, file, inline: !!type, type: type || 'application/octet-stream' };
}

// Files of tickets closed more than `days` ago (all closed tickets with days = 0 and force),
// and files left without a row (member data deleted, ticket removed): removed
async function purge(db, guildId, { days, closedOnly = true } = {}) {
  let rows;
  if (closedOnly) {
    rows = await db(`SELECT a.id, a.stored_name, a.size FROM email_attachments a JOIN tickets t ON t.id = a.ticket_id
                     WHERE t.status = 'closed' AND t.closed_at < DATE_SUB(NOW(), INTERVAL ? DAY)`, [Math.max(0, days || 0)]);
  } else rows = await db('SELECT id, stored_name, size FROM email_attachments');
  let dir = null;
  try { dir = guildDir(guildId); } catch { return { files: 0, bytes: 0 }; }
  let bytes = 0;
  for (const r of rows) {
    fs.rmSync(path.join(dir, r.stored_name), { force: true });
    bytes += Number(r.size) || 0;
  }
  if (rows.length) await db('DELETE FROM email_attachments WHERE id IN (?)', [rows.map(r => r.id)]);
  // Orphans: files on disk that no row points to any more
  const orphans = await fileStore.sweepOrphans(db, guildId);
  return { files: rows.length + orphans.files, bytes: bytes + orphans.bytes };
}

// Daily retention (job « retention-purge »): per server, its own setting (0 = kept forever)
async function runAttachmentRetention(guildId, db) {
  const [row] = await db('SELECT * FROM email_settings WHERE id = 1').catch(() => []);
  // No e-mail settings saved yet: files of the member space may be there all the same, kept until the
  // founder chooses a duration (v12)
  const s = attachSettings(row);
  if (!s.retentionDays) return purgeOrphansOnly(db, guildId);
  return purge(db, guildId, { days: s.retentionDays });
}
const purgeOrphansOnly = (db, guildId) => purge(db, guildId, { days: 36500 });

module.exports = { DEFAULTS, LIMITS, attachSettings, cleanAttachInput, usage, pickFiles, decide, cancel, store, postToChannel, listForTicket, fileFor, purge, runAttachmentRetention, human };
