// Files kept by Datick (v12, ROADMAP 4.9): real type from the content, limits per space, cleaning of
// the files nothing points to, files following their ticket, their member and their space. Real files
// in a temporary folder, through the real routes when there is one.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

// The smallest contents that the real programs produce
const pe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(58), Buffer.from([0x80, 0, 0, 0]), Buffer.alloc(64), Buffer.from('PE\0\0'), Buffer.alloc(200)]);
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(60, 1)]);
const ole = clsid => { // a compound file whose directory is its second sector
  const b = Buffer.alloc(2048);
  Buffer.from('d0cf11e0a1b11ae1', 'hex').copy(b);
  b.writeUInt16LE(9, 30); b.writeUInt32LE(1, 48);
  if (clsid) Buffer.from(clsid, 'hex').copy(b, 1024 + 80);
  return b;
};

module.exports.testFiles = async function testFiles({ check, req, reqMultipart, app, db, G, sessions, fakeClient, getTenantDb, globalQuery, redis }) {
  const P = 'fichiers v12: ';
  const FT = app('./utils/fileType'), FS = app('./utils/fileStore'), EA = app('./utils/emailAttachments'), KB = app('./utils/kbImages');
  const { zip } = app('./utils/reportExport');
  const cfg = app('./utils/config').config, dirBefore = cfg.attachmentsDir;
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-files-'));
  cfg.attachmentsDir = base;
  const dir = path.join(base, G), kbDir = path.join(base, 'kb', G);
  const ls = d => { try { return fs.readdirSync(d); } catch { return []; } };
  const newName = () => crypto.randomBytes(16).toString('hex');
  const mk = (owner, status = 'open', d = db) => d("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, closed_at) VALUES (?, 'fichiers', ?, ?, 'Fichiers v12', IF(? = 'closed', NOW(), NULL))", [owner, `db-${newName().slice(0, 12)}`, status, status]).then(r => Number(r.insertId));
  const note = (ticketId, owner) => db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, ?, 'fichiers', 'x', 'user')", [ticketId, owner]).then(r => Number(r.insertId));
  // A row and its file, as before v12 unless said otherwise
  const put = async (ticketId, { name = 'a.txt', type = 'text/plain', content = 'abc', size, noteId = null, d = db, guild = G } = {}) => {
    const stored = newName(), folder = path.join(base, guild);
    fs.mkdirSync(folder, { recursive: true });
    if (content !== null) fs.writeFileSync(path.join(folder, stored), content);
    const r = await d('INSERT INTO email_attachments (ticket_id, note_id, filename, content_type, size, sha256, stored_name) VALUES (?, ?, ?, ?, ?, ?, ?)', [ticketId, noteId, name, type, size ?? Buffer.byteLength(content || ''), 'x', stored]);
    return { id: Number(r.insertId), stored, file: path.join(folder, stored) };
  };
  const [mailBefore] = await db('SELECT * FROM email_settings WHERE id = 1');
  const [{ storage_quota_mb: quotaBefore }] = await globalQuery('SELECT storage_quota_mb FROM guilds WHERE guild_id = ?', [G]);
  await db('INSERT INTO email_settings (id, attach_enabled, attach_max_mb, attach_quota_mb, attach_blocked, attach_retention_days) VALUES (1, 1, 10, 500, ?, 90) ON DUPLICATE KEY UPDATE attach_enabled = 1, attach_max_mb = 10, attach_quota_mb = 500, attach_blocked = VALUES(attach_blocked), attach_retention_days = 90', [EA.DEFAULTS.blocked.join(',')]);
  const own = new Set((await db('SELECT id FROM tickets')).map(t => t.id));
  await db('DELETE FROM email_attachments'); // rows of the tests before, whose folders are gone
  try {
    // ── Real type ──
    const office = d => zip([['[Content_Types].xml', '<x/>'], [`${d}/document.xml`, '<x/>']]);
    const jar = zip([['META-INF/MANIFEST.MF', 'x'], ['A.class', 'x']]);
    const cases = [
      [pe, 'x', 'exe'], [PNG, 'x.pdf', 'png'], [Buffer.from('%PDF-1.7\n'), 'x', 'pdf'], [Buffer.from('\r\n%PDF-1.4'), 'x.pdf', 'pdf'],
      [office('word'), 'x', 'docx'], [office('xl'), 'x', 'xlsx'], [app('./utils/reportExport').xlsx([['a']]), 'r.bin', 'xlsx'], [jar, 'x', 'jar'], [zip([['AndroidManifest.xml', 'x']]), 'x', 'apk'], [zip([['a.txt', 'x']]), 'x', 'zip'],
      [ole('84100c0000000000c000000000000046'), 'x.doc', 'msi'], [ole(), 'lettre.doc', 'doc'], [ole(), 'x', 'ole'],
      [Buffer.from('7f454c46020101', 'hex'), 'x', 'elf'], [Buffer.from('4c0000000114020000', 'hex'), 'x', 'lnk'],
      [Buffer.from('<?xml version="1.0"?>\n<!-- a -->\n<svg xmlns="x">'), 'x.png', 'svg'], [Buffer.from('  <!DOCTYPE html><p>'), 'x', 'html'], [Buffer.from('#!/bin/sh\n'), 'x', 'sh'],
      [Buffer.from('nom;prix\né;1'), 'x.csv', 'csv'], [Buffer.from('caf\xe9 cr\xe8me', 'latin1'), 'x.txt', 'txt'], [Buffer.from('﻿bonjour', 'utf16le'), 'x.txt', 'txt'],
      [Buffer.from('MZ est un sigle'), 'x.txt', 'txt'], [Buffer.from([0, 1, 2, 3, 0, 9]), 'x.pdf', null], [Buffer.alloc(0), 'x.pdf', null], [Buffer.from('PK\x03\x04 coupé'), 'x', 'zip'],
    ];
    const wrong = cases.filter(([b, n, ext]) => FT.detect(b, n).ext !== ext).map(([b, n, ext]) => [n, ext, FT.detect(b, n).ext]);
    check(P + `type réel d'après le contenu (${cases.length} fichiers)`, !wrong.length, JSON.stringify(wrong));
    const long = Buffer.from('é'.repeat(40000));
    check(P + 'texte long coupé au milieu d une lettre : toujours du texte', FT.detect(Buffer.concat([Buffer.from('a'), long]), 'x.txt').type === 'text/plain', '');
    const html = Buffer.from('<html><script>alert(1)</script>'), B = EA.DEFAULTS.blocked;
    const hidden = [FT.hiddenType(pe, 'facture.pdf', B), FT.hiddenType(html, 'photo.png', B), FT.hiddenType(html, 'page.txt', B), FT.hiddenType(html, 'export.xls', B), FT.hiddenType(jar, 'code.zip', B), FT.hiddenType(jar, 'facture.docx', B), FT.hiddenType(pe, 'facture.pdf', ['html']), FT.hiddenType(Buffer.from('7f454c46', 'hex'), 'notes.txt', B)];
    check(P + 'type refusé caché : le nom qui ment est vu, un texte ou un export HTML en .xls passent', hidden.join() === 'exe,html,,,,jar,,elf', hidden.join());

    // ── Received from a requester ──
    const M = '200000000000000091', t1 = await mk(M);
    const tm = app('./utils/ticketManager').createManager(db, fakeClient, G);
    const RF = app('./utils/requesterFiles');
    const ticketOf = async id => (await db('SELECT * FROM tickets WHERE id = ?', [id]))[0];
    const user = { id: M, username: 'fichiers', tag: 'fichiers' };
    const send = async (files, ticket = t1) => RF.addFiles({ db, guildId: G, tm, ticket: await ticketOf(ticket), user, text: 'Voici', files: files.map(([originalname, buffer, mimetype]) => ({ originalname, buffer, mimetype, size: buffer.length })) });
    let out = await send([['facture.pdf', pe, 'application/pdf'], ['devis.pdf', Buffer.from('%PDF-1.4 devis'), 'text/html'], ['photo.png', PNG, 'application/octet-stream']]);
    const rows = await db('SELECT id, filename, content_type, type_checked FROM email_attachments WHERE ticket_id = ? ORDER BY id', [t1]);
    const [n1] = await db("SELECT content FROM ticket_notes WHERE ticket_id = ? AND source = 'user' ORDER BY id DESC LIMIT 1", [t1]);
    check(P + 'un programme nommé .pdf est refusé, et le ticket dit pourquoi', out.sent && out.files[0].kept === false && /facture\.pdf \(non conservée : type refusé, contenu \.exe\)/.test(n1?.content) && rows.length === 2, JSON.stringify([out, n1]));
    check(P + 'le type gardé est celui du contenu, pas celui annoncé', rows[0]?.content_type === 'application/pdf' && rows[1]?.content_type === 'image/png' && rows.every(r => Number(r.type_checked) === 1), JSON.stringify(rows));
    const fake = await put(t1, { name: 'photo.png', type: 'image/png', content: html });
    let r = await req('GET', `/api/tickets/${t1}/attachments/${fake.id}`, { sid: sessions.F, query: { inline: '1' } });
    const good = await req('GET', `/api/tickets/${t1}/attachments/${rows[1]?.id}`, { sid: sessions.F, query: { inline: '1' } });
    check(P + 'ancienne « image » qui n en est pas une : jamais affichée dans la page', r.status === 200 && r.headers['content-type'] === 'application/octet-stream' && /^attachment/.test(r.headers['content-disposition']) && good.headers['content-type'] === 'image/png' && /^inline/.test(good.headers['content-disposition']), JSON.stringify([r.status, r.headers, good.headers]));

    // ── Sent by the staff ──
    const staff = (name, content) => reqMultipart(`/api/tickets/${t1}/reply-file`, { sid: sessions.F, fields: { content: 'Voici' }, file: { field: 'file', name, content } });
    const lie = await staff('rapport.pdf', pe), honest = await staff('outil.exe', pe);
    check(P + 'staff : un programme sous un nom de document est refusé, sous son vrai nom il part', lie.status === 422 && /programme \(\.exe\)/.test(lie.body.error) && honest.status === 200, JSON.stringify([lie, honest.status]));

    // ── Limits ──
    const put_ = (p, body, sid = sessions.OWN) => req('PUT', `/api/instance/storage${p}`, { sid, body });
    const bad = [await put_('', { defaultMb: 5 }), await put_('', { defaultMb: '100' }), await put_('', {}), await put_(`/${G}`, { quotaMb: -1 }), await put_(`/${G}`, { quotaMb: 1.5 })];
    const denied = [await put_('', { defaultMb: 100 }, sessions.NOWN), await req('GET', '/api/instance/storage', { sid: sessions.NOWN }), await req('POST', '/api/instance/storage/clean', { sid: sessions.NOWN })];
    check(P + 'limites : valeurs invalides refusées, propriétaire de l instance seulement', bad.every(x => x.status === 400) && denied.every(x => x.status === 403) && (await put_('/999999999999999998', { quotaMb: 100 })).status === 404, JSON.stringify([bad.map(x => x.status), denied.map(x => x.status)]));
    await put_('', { defaultMb: 100 });
    r = await put_(`/${G}`, { quotaMb: 10 });
    const mine = r.body.spaces?.find(s => s.id === G), otherSpace = r.body.spaces?.find(s => s.id !== G && s.quotaMb === null);
    check(P + 'limites : celle de l espace, sinon celle par défaut ; place utilisée et disque donnés', r.status === 200 && mine?.limitMb === 10 && mine.files === 3 && mine.bytes > 0 && (!otherSpace || otherSpace.limitMb === 100) && r.body.disk?.freeBytes > 0, JSON.stringify(r.body).slice(0, 400));
    const u0 = (await FS.usage(db)).bytes;
    await redis.del(`files:warned:${G}`);
    const notif = () => db("SELECT user_id, data FROM staff_notifications WHERE kind = 'storage'");
    await db("DELETE FROM staff_notifications WHERE kind = 'storage'");
    const big = await put(t1, { name: 'gros.bin', content: 'x', size: 10 * FS.MB - u0 - 1000 });
    out = await send([['petit.txt', Buffer.alloc(500, 97), 'text/plain'], ['trop.txt', Buffer.alloc(800, 97), 'text/plain']]);
    await new Promise(x => setTimeout(x, 200));
    const told = await notif();
    check(P + 'limite atteinte : le fichier qui tient est gardé, le suivant seulement nommé', out.files[0].kept === true && out.files[1].kept === false && /trop\.txt \(non conservée : espace des pièces jointes plein\)/.test(out.files[1].line), JSON.stringify(out));
    check(P + 'les fondateurs sont prévenus', told.length >= 1 && told.every(n => /plein/.test(JSON.stringify(n.data))) && new Set(told.map(n => n.user_id)).size === told.length, JSON.stringify(told));
    await send([['encore.txt', Buffer.alloc(900, 97), 'text/plain']]);
    await new Promise(x => setTimeout(x, 200));
    check(P + 'prévenus une seule fois', (await notif()).length === told.length, String((await notif()).length));
    const [art] = [Number((await db("INSERT INTO faq_entries (question, answer) VALUES ('Images v12', 'x')")).insertId)];
    const full = await KB.store(db, G, art, { buffer: Buffer.concat([PNG, Buffer.alloc(2000)]), originalname: 'a.png' });
    check(P + 'image de la base refusée quand l espace est plein', full.status === 507 && ls(kbDir).length === 0, JSON.stringify(full));
    // Two files at the same moment for one free place
    await db('UPDATE email_attachments SET size = ? WHERE id = ?', [4 * FS.MB, big.id]);
    const both = await Promise.all([send([['a.txt', Buffer.alloc(4 * FS.MB, 97), 'text/plain']]), send([['b.txt', Buffer.alloc(4 * FS.MB, 97), 'text/plain']])]);
    const after = await FS.usage(db);
    check(P + 'deux fichiers au même moment pour une seule place : un seul gardé', both.filter(x => x.files[0].kept).length === 1 && after.bytes <= 10 * FS.MB, JSON.stringify([both, after]));
    await db('UPDATE email_attachments SET size = 1 WHERE ticket_id = ? AND size > 1000000', [t1]);
    const rush = await Promise.all(Array.from({ length: 10 }, () => FS.reserve(db, G, 4 * FS.MB)));
    check(P + 'dix demandes de place au même moment : seulement ce qui tient', rush.filter(x => x.ok).length === 2, JSON.stringify(rush));
    await FS.release(G, rush.map(x => x.id));
    const lost = await RF.addFiles({ db, guildId: G, tm: { relayToTicket: async () => null }, ticket: {}, user, text: '', files: [{ originalname: 'c.txt', buffer: Buffer.alloc(10, 97), size: 10 }] });
    check(P + 'message non transmis : la place promise est rendue', lost.sent === false && Object.keys(await redis.hgetall(`files:reserved:${G}`)).length === 0, JSON.stringify(await redis.hgetall(`files:reserved:${G}`)));
    await put_(`/${G}`, { quotaMb: null }); await put_('', { defaultMb: 0 });
    r = await req('GET', '/api/email', { sid: sessions.F });
    check(P + 'sans limite de l instance, seule celle de l espace compte (comme avant)', r.body.attachments?.instance?.limitMb === 0 && r.body.attachments.quotaMb === 500 && (await send([['d.txt', Buffer.alloc(4 * FS.MB, 97), 'text/plain']])).files[0].kept, JSON.stringify(r.body.attachments));

    // ── Cleaning ──
    fs.mkdirSync(kbDir, { recursive: true });
    const orphan = path.join(dir, newName()), kbOrphan = path.join(kbDir, newName()), foreign = path.join(dir, 'lisezmoi.txt');
    for (const f of [orphan, kbOrphan, foreign]) fs.writeFileSync(f, 'orphelin');
    const image = async (days, text) => {
      const x = await KB.store(db, G, art, { buffer: PNG, originalname: 'a.png' });
      const token = x.url.split('/').pop();
      await db('UPDATE faq_images SET created_at = NOW() - INTERVAL ? DAY WHERE token = ?', [days, token]);
      if (text) await text(x.markdown);
      return token;
    };
    const shown = await image(60, md => db('UPDATE faq_entries SET answer = ? WHERE id = ?', [`Voir ${md}`, art]));
    const inVersion = await image(60, md => db("INSERT INTO faq_revisions (faq_id, question, answer, category, edited_by_tag) VALUES (?, 'q', ?, '', 'F')", [art, md]));
    const inNote = await image(60, md => db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, '1', 'F', ?, 'reply')", [t1, md]));
    const recent = await image(2), unused = await image(60);
    const realPrev = app('./utils/backupRestore').previousCopies;
    app('./utils/backupRestore').previousCopies = async () => [G];
    const held = await FS.sweepOrphans(db, G);
    app('./utils/backupRestore').previousCopies = realPrev;
    check(P + 'restauration encore annulable : aucun fichier orphelin effacé', held.files === 0 && fs.existsSync(orphan), JSON.stringify(held));
    const gone = await put(t1, { name: 'perdu.txt', content: null });
    r = await req('POST', '/api/instance/storage/clean', { sid: sessions.OWN });
    const left = (await db('SELECT token FROM faq_images')).map(x => x.token);
    check(P + 'nettoyage : fichiers sans ligne effacés, les autres gardés', r.status === 200 && !fs.existsSync(orphan) && !fs.existsSync(kbOrphan) && fs.existsSync(foreign) && fs.existsSync(big.file) && r.body.report.files === 3, JSON.stringify(r.body.report));
    check(P + 'nettoyage : image retirée de partout effacée après 30 jours, pas celle d un article, d une version, d une réponse ni une récente', !left.includes(unused) && [shown, inVersion, inNote, recent].every(x => left.includes(x)) && ls(kbDir).length === 4, JSON.stringify([left.length, ls(kbDir).length]));
    const [fixed] = await db('SELECT content_type, type_checked FROM email_attachments WHERE id = ?', [fake.id]);
    check(P + 'nettoyage : type des anciens fichiers corrigé, fichier disparu signalé et sa ligne gardée', fixed.content_type === 'text/html' && Number(fixed.type_checked) === 1 && r.body.report.missing === 1 && (await db('SELECT id FROM email_attachments WHERE id = ?', [gone.id])).length === 1 && r.body.last?.missing === 1, JSON.stringify([fixed, r.body.report]));
    const [jr] = await globalQuery("SELECT COUNT(*) AS n FROM instance_audit_log WHERE action IN ('storage_clean', 'storage_limit', 'storage_default')");
    check(P + 'limites et nettoyage au journal de l instance', Number(jr.n) >= 4, JSON.stringify(jr));
    // A file arriving while the cleaning runs: written on the disk, its row not there yet (slow database)
    const slow = async (sql, params) => { if (/INSERT INTO email_attachments/.test(sql)) await new Promise(x => setTimeout(x, 500)); return db(sql, params); };
    const late = await EA.decide(db, [{ filename: 'course.txt', content: Buffer.from('en route') }], {}, G);
    const storing = EA.store(slow, G, t1, null, late);
    await new Promise(x => setTimeout(x, 150));
    await FS.sweepOrphans(db, G);
    await storing;
    const [race] = await db("SELECT stored_name FROM email_attachments WHERE filename = 'course.txt'");
    check(P + 'fichier reçu pendant un nettoyage : pas pris pour un orphelin', !!race && fs.existsSync(path.join(dir, race.stored_name)), JSON.stringify(race));

    // ── Files going with their ticket, their member ──
    const t2 = await mk(M, 'closed'), f2 = await put(t2);
    await db('UPDATE tickets SET deleted_at = NOW() WHERE id = ?', [t2]);
    r = await req('DELETE', `/api/tickets/${t2}/trash`, { sid: sessions.F });
    check(P + 'ticket purgé de la corbeille : son fichier part tout de suite', r.status === 200 && !fs.existsSync(f2.file) && !(await db('SELECT id FROM email_attachments WHERE id = ?', [f2.id])).length, JSON.stringify(r.body));
    const M2 = '200000000000000092', t3 = await mk(M2), f3 = await put(t3);
    const f4 = await put(t1, { noteId: await note(t1, M2) }), f5 = await put(t1, { noteId: await note(t1, M) });
    r = await req('DELETE', `/api/members/${M2}`, { sid: sessions.F, body: { confirm: M2 } });
    check(P + 'données d un membre effacées : ses fichiers aussi, même sur le ticket d un autre', r.status === 200 && !fs.existsSync(f3.file) && !fs.existsSync(f4.file) && fs.existsSync(f5.file), JSON.stringify(r.body));

    // ── Files following their space ──
    r = await req('POST', '/api/instance/guilds', { sid: sessions.OWN, body: { name: 'Espace fichiers' } });
    const S1 = r.body.id, X1 = '987650000000000456', sdb = getTenantDb(S1);
    const ts = await mk('mail:bbbbbbbbbbbbbbbbbbbbbbbb', 'open', sdb);
    const fs1 = await put(ts, { d: sdb, guild: S1, content: 'avant' });
    const sArt = Number((await sdb("INSERT INTO faq_entries (question, answer, visibility, status, active) VALUES ('Q', 'x', 'public', 'published', 1)")).insertId);
    const sImg = await KB.store(sdb, S1, sArt, { buffer: PNG, originalname: 'i.png' });
    await sdb('UPDATE faq_entries SET answer = ? WHERE id = ?', [sImg.markdown, sArt]);
    await app('./utils/spaces').rekeySpace(S1, { id: X1, name: 'X', iconURL: () => null, memberCount: 3 });
    const xdb = getTenantDb(X1);
    const found = await EA.fileFor(xdb, X1, ts, fs1.id);
    const [xa] = await xdb('SELECT answer FROM faq_entries WHERE id = ?', [sArt]);
    const url = /\((\/api\/kb\/[^)]+)\)/.exec(xa.answer)?.[1] || '/rien';
    const img = await req('GET', url);
    check(P + 'espace relié à Discord : pièces jointes et images le suivent', !!found && fs.readFileSync(found.file, 'utf8') === 'avant' && url.startsWith(`/api/kb/${X1}/`) && img.status === 200 && img.headers['content-type'] === 'image/png' && !fs.existsSync(path.join(base, S1)), JSON.stringify([!!found, xa.answer, img.status]));
    // As before v12: the files stayed under the old identifier
    fs.renameSync(path.join(base, X1), path.join(base, S1)); fs.renameSync(path.join(base, 'kb', X1), path.join(base, 'kb', S1));
    await xdb('UPDATE faq_entries SET answer = REPLACE(answer, ?, ?) WHERE id = ?', [X1, S1, sArt]);
    const lostDir = '987650000000000789', lostFile = path.join(base, lostDir, newName());
    fs.mkdirSync(path.dirname(lostFile)); fs.writeFileSync(lostFile, 'espace supprimé avant la v12');
    await redis.del('files:unknown');
    const s1 = await FS.sweepUnknown();
    const [xa2] = await xdb('SELECT answer FROM faq_entries WHERE id = ?', [sArt]);
    check(P + 'fichiers laissés par une liaison d avant la v12 : rendus à leur espace', s1.recovered === 2 && !!(await EA.fileFor(xdb, X1, ts, fs1.id)) && xa2.answer.includes(`/api/kb/${X1}/`) && !fs.existsSync(path.join(base, S1)), JSON.stringify([s1, xa2]));
    const s2 = await FS.sweepUnknown(Date.now() + 29 * 864e5), still = fs.existsSync(lostFile), s3 = await FS.sweepUnknown(Date.now() + 31 * 864e5);
    check(P + 'dossier d un espace inconnu : gardé 30 jours, puis effacé', s1.waiting === 1 && s2.files === 0 && still && s3.files === 1 && !fs.existsSync(path.dirname(lostFile)), JSON.stringify([s1, s2, s3]));
    await globalQuery("UPDATE guilds SET guild_name = 'Espace fichiers' WHERE guild_id = ?", [X1]);
    r = await req('DELETE', `/api/instance/guilds/${X1}`, { sid: sessions.OWN, body: { confirm: 'Espace fichiers' } });
    check(P + 'espace supprimé : ses fichiers aussi, ceux des autres restent', r.status === 200 && !fs.existsSync(path.join(base, X1)) && !fs.existsSync(path.join(base, 'kb', X1)) && fs.existsSync(big.file), JSON.stringify(r.body));
    await db('DELETE FROM faq_entries WHERE id = ?', [art]);

    // ── Never saved: the page says what happens (kept with no limit), and the founder chooses ──
    await db('DELETE FROM email_settings WHERE id = 1');
    const tOld = await mk(M, 'closed');
    await db('UPDATE tickets SET closed_at = NOW() - INTERVAL 200 DAY WHERE id = ?', [tOld]);
    const old = await put(tOld, { content: 'pièce jointe d un ticket fermé il y a 200 jours' });
    const neverSaved = (await req('GET', '/api/email', { sid: sessions.F })).body.attachments;
    await EA.runAttachmentRetention(G, db);
    const keptNight = fs.existsSync(old.file);
    r = await req('POST', '/api/email/attachments/purge', { sid: sessions.F, body: { all: false } });
    check(P + 'conservation jamais enregistrée : la page affiche « toujours », rien n est effacé', neverSaved.retentionDays === 0 && neverSaved.retentionSaved === false && keptNight && r.status === 200 && fs.existsSync(old.file), JSON.stringify([neverSaved, keptNight, r.status]));
    const page = (await req('GET', '/api/email', { sid: sessions.F })).body;
    r = await req('PUT', '/api/email', { sid: sessions.F, body: { ...page, attachments: { ...page.attachments, retentionDays: 90, blocked: page.attachments.blocked.join(',') } } });
    await EA.runAttachmentRetention(G, db);
    check(P + 'conservation choisie par le fondateur : appliquée la nuit suivante', r.status === 200 && r.body.attachments.retentionSaved === true && r.body.attachments.retentionDays === 90 && !fs.existsSync(old.file), JSON.stringify(r.body.attachments));
  } finally {
    const mineNow = (await db('SELECT id FROM tickets')).map(t => t.id).filter(id => !own.has(id));
    if (mineNow.length) await db("UPDATE tickets SET status = 'closed', closed_at = NOW() WHERE id IN (?)", [mineNow]);
    await db('DELETE FROM email_attachments');
    await db("DELETE FROM staff_notifications WHERE kind = 'storage'");
    if (mailBefore) await db('UPDATE email_settings SET attach_enabled = ?, attach_max_mb = ?, attach_quota_mb = ?, attach_blocked = ?, attach_retention_days = ? WHERE id = 1', [mailBefore.attach_enabled, mailBefore.attach_max_mb, mailBefore.attach_quota_mb, mailBefore.attach_blocked, mailBefore.attach_retention_days]);
    else await db('DELETE FROM email_settings WHERE id = 1');
    await globalQuery('UPDATE guilds SET storage_quota_mb = ? WHERE guild_id = ?', [quotaBefore, G]);
    cfg.attachmentsDir = dirBefore;
    fs.rmSync(base, { recursive: true, force: true });
  }
};
