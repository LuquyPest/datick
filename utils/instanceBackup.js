// Backup of the whole instance (v11, conception/v11.md §3.5): the global database and every space,
// in one encrypted file, sent on a schedule to S3 or SFTP from Instance → Sauvegarde
// (utils/scheduledBackup.js, scope « instance »). Same container as a space archive
// (utils/spaceBackup.js), with its own magic bytes:
//
//   file  = "DATICKI1" · salt (16) · iv (12) · AES-256-GCM(gzip(JSON lines)) · tag (16)
//   lines = { format: "datick-instance", version: 1, appVersion, createdAt, spaces: [{ guildId, guildName }], globalTables }
//           then { g: table, r: row } for each row of the global database,
//           then for each space: { space: "<id>" } and that space's own lines (its header … its { end })
//           then { end: true, spaces, globalRows }
//
// Sealed secrets stay sealed (the instance key is not in it), and where the instance is backed up
// (instance_backup_schedule, instance_backup_runs) never goes in. Restoring: any space of the
// archive into a space of this instance (Instance → Espaces → Restaurer, « depuis la destination »);
// the global database is read with scripts/decrypt-space-backup.js and put back by hand.
const SB = require('./spaceBackup');

const MAGIC = Buffer.from('DATICKI1');
const FORMAT = 'datick-instance', FORMAT_VERSION = 1;
const PRIVATE_GLOBAL = new Set(['instance_backup_schedule', 'instance_backup_runs']);
const globalName = () => require('./config').config.database?.database || 'ticketbot_global';

async function* globalLines() {
  const conn = await SB.connect(null, globalName());
  let rows = 0;
  try {
    await conn.query('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conn.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');
    const tables = (await SB.baseTables(conn)).filter(t => !PRIVATE_GLOBAL.has(t));
    yield { tables };
    for (const t of tables) {
      const [all] = await conn.query(`SELECT * FROM \`${t}\``);
      for (const r of all) { rows++; yield { line: `${JSON.stringify({ g: t, r: SB.encodeRow(r) })}\n` }; }
    }
    await conn.query('COMMIT');
  } finally { await conn.end().catch(() => null); }
  yield { rows };
}

async function* lines(meta = {}) {
  const { globalQuery } = require('./globalDb');
  const demo = require('./demo').DEMO_GUILD_ID;
  const spaces = (await globalQuery('SELECT guild_id, guild_name FROM guilds ORDER BY guild_id')).filter(g => String(g.guild_id) !== String(demo));
  const g = globalLines();
  const first = (await g.next()).value;
  yield `${JSON.stringify({ format: FORMAT, version: FORMAT_VERSION, appVersion: require('../package.json').version, createdAt: new Date().toISOString(), ...meta,
    spaces: spaces.map(s => ({ guildId: String(s.guild_id), guildName: s.guild_name || null })), globalTables: first.tables })}\n`;
  let globalRows = 0;
  for await (const x of g) { if (x.line) yield x.line; else if (x.rows != null) globalRows = x.rows; }
  for (const s of spaces) {
    yield `${JSON.stringify({ space: String(s.guild_id) })}\n`;
    yield* SB.lines(String(s.guild_id), await SB.spaceMeta(String(s.guild_id), { guildId: String(s.guild_id), guildName: s.guild_name || null, by: meta.by || null }));
  }
  yield `${JSON.stringify({ end: true, spaces: spaces.length, globalRows })}\n`;
}

const exportInstance = async (passphrase, meta = {}) => SB.encrypt(lines(meta), passphrase, MAGIC);

// Decrypted and checked in full: { header, end, plain }
async function inspect(buf, passphrase) {
  const plain = await SB.decrypt(buf, passphrase, MAGIC);
  let header = null, end = null;
  for await (const o of SB.parseLines(plain)) { if (!header) header = o; if (o.end && o.spaces != null) end = o; }
  if (header?.format !== FORMAT || !end) throw Object.assign(new Error('Sauvegarde d\'instance incomplète ou d\'un autre format'), { status: 400 });
  if (header.version > FORMAT_VERSION) throw Object.assign(new Error('Sauvegarde d\'un format plus récent : mets Datick à jour d\'abord'), { status: 400 });
  return { header, end, plain };
}

// One space of an instance archive, as restoreChecked() wants it: { header, end, plain }
async function spaceOf({ plain }, guildId) {
  const out = [];
  let inside = false, header = null, end = null;
  for await (const o of SB.parseLines(plain)) {
    if (o.space !== undefined) { if (inside) break; inside = String(o.space) === String(guildId); continue; }
    if (!inside) continue;
    if (!header) header = o;
    out.push(JSON.stringify(o));
    if (o.end) { end = o; break; }
  }
  if (!header || header.format !== SB.FORMAT || !end) throw Object.assign(new Error('Cet espace n\'est pas dans la sauvegarde de l\'instance'), { status: 404 });
  return { header, end, plain: Buffer.from(`${out.join('\n')}\n`) };
}

// Which kind of archive a file is (its first 8 bytes)
const kindOf = buf => (Buffer.isBuffer(buf) && buf.subarray(0, 8).equals(MAGIC) ? 'instance' : Buffer.isBuffer(buf) && buf.subarray(0, 8).equals(SB.MAGIC) ? 'space' : null);

module.exports = { MAGIC, FORMAT, PRIVATE_GLOBAL, exportInstance, inspect, spaceOf, kindOf, lines };
