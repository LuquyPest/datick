// Instance of the disaster recovery test (tests/restore/run.sh), run in the « bot » container with the
// settings of the real docker-compose.yml: seed | change | fingerprint | databases | verify
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = path.join(__dirname, '..', '..');
const app = m => require(path.join(ROOT, m));
const { config } = app('utils/config');
const { globalQuery } = app('utils/globalDb');
const { getTenantDb } = app('utils/tenantDb');
const FILES = process.env.ATTACHMENTS_DIR || '/app/data/attachments';
const A = '123456789012345678', B = '223456789012345678';

const put = (rel, text) => { const f = path.join(FILES, rel); fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 }); fs.writeFileSync(f, text, { mode: 0o600 }); };
const walk = (dir, base = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(dir, e.name), `${base}${e.name}/`) : [`${base}${e.name}`]));

async function migrate() {
  const { ensureGlobalDatabase, ensureGlobalTables } = app('bootstrap');
  await ensureGlobalDatabase(config);
  await ensureGlobalTables(config);
  for (const g of [A, B]) await app('utils/tenantSchema').ensureTenantSchema(g);
}

const actions = {
  async seed() {
    await migrate();
    for (const [g, name] of [[A, 'Espace A'], [B, 'Espace B — été']]) {
      await globalQuery('INSERT INTO guilds (guild_id, guild_name, owner_discord_id, owner_discord_tag, db_name) VALUES (?, ?, 1, 1, ?) ON DUPLICATE KEY UPDATE guild_name = VALUES(guild_name)', [g, name, `ticketbot_guild_${g}`]);
      const db = getTenantDb(g);
      const secret = app('utils/secretBox').seal(`secret de ${g}`);
      await db('UPDATE guild_config SET dev_integrations = ? WHERE id = 1', [secret]);
      for (let i = 1; i <= 200; i++) {
        const id = (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject) VALUES (?, 'demandeur', ?, 'open', ?)", [String(300000000000000000n + BigInt(i)), `pra-${i}`, `Sujet ${i} ; « USE \`x\`; » 🎫`])).insertId;
        await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, '1', 'demandeur', ?, 'user')", [id, `Ligne 1\nUSE \`ticketbot_global\`;\nCREATE DATABASE \`x\`;\n${crypto.randomBytes(200).toString('base64')} \\ ' "`]);
        if (i <= 40) await app('utils/audit').recordEvent(db, { actor: { id: '1', tag: 'agent' }, action: 'ticket_close', ticketId: id, details: { i } });
      }
      await app('utils/auditChain').sealNow(db);
      put(`${g}/${crypto.randomBytes(16).toString('hex')}`, `CONTENU-TEMOIN ${g} `.repeat(50));
      put(`${g}/${crypto.randomBytes(16).toString('hex')}`, crypto.randomBytes(300000));
      put(`kb/${g}/${crypto.randomBytes(16).toString('hex')}`, crypto.randomBytes(5000));
    }
  },
  // What happens after the backup: must not be there once it is restored
  async change() {
    const db = getTenantDb(A);
    await db("UPDATE tickets SET subject = 'modifié après' WHERE id <= 50");
    await db('DELETE FROM ticket_notes WHERE ticket_id > 100');
    await getTenantDb(B)("UPDATE tickets SET subject = CONCAT('après ', subject) WHERE id = 7");
    const gone = fs.readdirSync(path.join(FILES, A))[0];
    fs.unlinkSync(path.join(FILES, A, gone));
    put(`${B}/apres${Date.now()}`, 'arrivé après');
  },
  async databases() { console.log((await globalQuery('SHOW DATABASES')).map(r => Object.values(r)[0]).join(' ')); },
  async fingerprint() {
    const tables = {};
    const list = await globalQuery("SELECT table_schema AS s, table_name AS t FROM information_schema.tables WHERE table_schema IN ('ticketbot_global', ?, ?) AND table_type = 'BASE TABLE' ORDER BY 1, 2", [`ticketbot_guild_${A}`, `ticketbot_guild_${B}`]);
    for (const { s, t } of list) {
      const [c] = await globalQuery(`CHECKSUM TABLE \`${s}\`.\`${t}\``);
      const [n] = await globalQuery(`SELECT COUNT(*) AS n FROM \`${s}\`.\`${t}\``);
      tables[`${s}.${t}`] = `${n.n}:${c.Checksum}`;
    }
    const files = {};
    for (const f of walk(FILES).sort()) files[f] = crypto.createHash('sha256').update(fs.readFileSync(path.join(FILES, f))).digest('hex');
    console.log(JSON.stringify({ tables, files }, null, 1));
  },
  async verify() {
    await migrate(); // what the bot does when it starts
    for (const g of [A, B]) {
      const db = getTenantDb(g);
      const [c] = await db('SELECT dev_integrations AS s FROM guild_config WHERE id = 1');
      if (app('utils/secretBox').open(c.s) !== `secret de ${g}`) throw new Error('secret illisible');
      const v = await app('utils/auditChain').verify(db);
      if (!v.ok || v.problems?.length) throw new Error(`journal : ${JSON.stringify(v).slice(0, 300)}`);
      await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject) VALUES ('1', 'x', 'pra-verify', 'open', 'x')");
      await db("DELETE FROM tickets WHERE channel_id = 'pra-verify'");
      const f = `${g}/ecriture`; put(f, 'x'); fs.unlinkSync(path.join(FILES, f));
    }
  },
};
actions[process.argv[2]]().then(() => process.exit(0)).catch(err => { console.error(err); process.exit(1); });
