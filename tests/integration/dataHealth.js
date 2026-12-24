// State of the data and administration (v20.4): overview, backup read back, import seen before it is
// written, its history, quick views of the journal, retention preview, getting started, what waits for
// the owner. Works on what is already there: every count is compared before and after.
const fs = require('fs'), os = require('os'), path = require('path');

async function testDataHealth({ check, req, app, db, G, sessions }) {
  const F = { sid: sessions.F }, S1 = { sid: sessions.S1 };
  let r;
  // ── Overview ──
  const [schedBefore] = await db('SELECT * FROM backup_schedule WHERE id = 1');
  const lastRun = Number((await db('SELECT COALESCE(MAX(id), 0) AS n FROM backup_runs'))[0].n);
  await db('DELETE FROM backup_schedule WHERE id = 1');
  r = await req('GET', '/api/data-health', F);
  const ids = () => (r.body.waiting || []).map(w => w.id);
  check('données v20.4: la vue d ensemble lit chaque partie et dit qu aucune sauvegarde n est planifiée', r.status === 200 && ['backup', 'imports', 'test', 'retention', 'journal', 'files'].every(k => r.body.cards[k]) && ids().includes('backup-none'), JSON.stringify(r.body).slice(0, 600));
  check('données v20.4: réservée aux fondateurs', (await req('GET', '/api/data-health', S1)).status === 403);

  // ── A backup read back: the real archive, its destination replaced by a folder ──
  const S = app('./utils/scheduledBackup'), s3 = app('./utils/s3'), box = fs.mkdtempSync(path.join(os.tmpdir(), 'v204-'));
  const real = { putFile: s3.putFile, getFile: s3.getFile, list: s3.list, env: process.env.BACKUP_ALLOW_PRIVATE_HOSTS };
  process.env.BACKUP_ALLOW_PRIVATE_HOSTS = 'true';
  s3.putFile = async (t, key, file) => { fs.copyFileSync(file, path.join(box, path.basename(key))); return fs.statSync(file).size; };
  s3.getFile = async (t, key, file) => fs.copyFileSync(path.join(box, path.basename(key)), file);
  s3.list = async (t, pre) => fs.readdirSync(box).map(n => `${pre}${n}`);
  try {
    r = await req('PUT', '/api/space-backup/schedule', { ...F, body: { enabled: true, frequency: 'daily', hour: 3, keep: 7, target: 's3', verifyMonthly: true, passphrase: 'phrase de passe v20.4', s3: { endpoint: 'https://s3.example.com', region: 'x', bucket: 'essai-v204', accessKey: 'AK', secret: 'cle-secrete-v204' } } });
    check('données v20.4: « relire une fois par mois » enregistré, aucun secret renvoyé', r.status === 200 && r.body.verifyMonthly === true && r.body.passphraseSet && !/cle-secrete-v204|phrase de passe v20/.test(JSON.stringify(r.body)), JSON.stringify(r.body).slice(0, 300));
    if (!lastRun) check('données v20.4: rien à vérifier avant le premier envoi', (await req('POST', '/api/space-backup/schedule/check', { ...F, body: {} })).status === 409);
    const sent = await S.runBackup(G, 'manual');
    r = await req('GET', '/api/data-health', F);
    check('données v20.4: envoyée mais jamais relue → conseil', sent.ok && r.body.cards.backup.last.ok && ids().includes('backup-unchecked') === !r.body.cards.backup.check, JSON.stringify([sent, r.body.waiting]));
    const tickets = Number((await db('SELECT COUNT(*) AS n FROM tickets'))[0].n);
    r = await req('POST', '/api/space-backup/schedule/check', { ...F, body: {} });
    const seen = (await req('GET', '/api/space-backup/schedule', F)).body;
    check('données v20.4: la dernière archive est relue jusqu au bout, rien n est restauré', r.status === 200 && r.body.ok && r.body.rows > 0 && seen.lastCheck.ok && seen.lastCheck.rows === r.body.rows && seen.runs[0].check.ok && Number((await db('SELECT COUNT(*) AS n FROM tickets'))[0].n) === tickets, JSON.stringify([r.body, seen.lastCheck]));
    check('données v20.4: la vérification est réservée aux fondateurs', (await req('POST', '/api/space-backup/schedule/check', { ...S1, body: {} })).status === 403);
    // One byte changed at the destination: it no longer opens, and the overview says so
    const file = path.join(box, sent.name), bytes = fs.readFileSync(file); bytes[bytes.length >> 1] ^= 1; fs.writeFileSync(file, bytes);
    const bad = await req('POST', '/api/space-backup/schedule/check', { ...F, body: {} });
    r = await req('GET', '/api/data-health', F);
    check('données v20.4: une archive abîmée est dite illisible, en premier', bad.body.ok === false && ids().includes('backup-unreadable') && r.body.waiting.find(w => w.id === 'backup-unreadable').level === 'error', JSON.stringify([bad.body, r.body.waiting]));
    const again = await app('./utils/backupCheck').monthly(S.spaceScope(G));
    await db('UPDATE backup_runs SET checked_at = DATE_SUB(NOW(), INTERVAL 40 DAY) WHERE checked_at IS NOT NULL');
    const later = await app('./utils/backupCheck').monthly(S.spaceScope(G));
    check('données v20.4: la relecture automatique attend un mois', again === null && later?.ok === false, JSON.stringify([again, later]));
  } finally {
    Object.assign(s3, { putFile: real.putFile, getFile: real.getFile, list: real.list });
    if (real.env === undefined) delete process.env.BACKUP_ALLOW_PRIVATE_HOSTS; else process.env.BACKUP_ALLOW_PRIVATE_HOSTS = real.env;
    fs.rmSync(box, { recursive: true, force: true });
    await db('DELETE FROM backup_runs WHERE id > ?', [lastRun]);
    await db('DELETE FROM backup_schedule WHERE id = 1');
    if (schedBefore) await db(`INSERT INTO backup_schedule (${Object.keys(schedBefore).join(', ')}) VALUES (?)`, [Object.values(schedBefore)]);
  }

  // ── Import seen before it is written ──
  const count = async t => Number((await db(`SELECT COUNT(*) AS n FROM ${t}`))[0].n);
  const csv = 'N°;Courriel client;Objet;Etat;Priorité\n204001;v204a@example.com;Écran noir;Closed;High\n204002;pas une adresse;Clavier;open;low\n204001;v204a@example.com;Écran noir;Closed;High\n204003;v204b@example.com;Souris;open;';
  const body = { source: 'generic', kind: 'tickets', format: 'csv', text: csv };
  const before = [await count('tickets'), await count('contacts'), await count('import_runs'), await count('organizations')];
  r = await req('POST', '/api/imports', { ...F, body: { ...body, dryRun: true } });
  check('import v20.4: sans la colonne de l adresse, chaque ligne est refusée et la colonne est à choisir', r.status === 200 && r.body.created === 0 && r.body.refusedCount === 4 && r.body.analysis.fields.find(f => f.id === 'email').column === null && r.body.analysis.columns.some(c => c.name === 'Courriel client' && c.sample === 'v204a@example.com'), JSON.stringify(r.body).slice(0, 500));
  const mapping = { id: 'N°', email: 'Courriel client' };
  r = await req('POST', '/api/imports', { ...F, body: { ...body, mapping, dryRun: true } });
  const what = r.body.sample?.map(x => x.result).join();
  check('import v20.4: l aperçu dit ligne par ligne ce qui serait écrit', r.body.created === 2 && r.body.skipped === 1 && what === 'create,refuse,skip,create' && r.body.sample[0].status === 'closed' && r.body.sample[0].priority === 'urgent' && r.body.refused[0].line === 2 && r.body.refused[0].why === 'requester', JSON.stringify(r.body).slice(0, 700));
  check('import v20.4: l aperçu n écrit rien', JSON.stringify([await count('tickets'), await count('contacts'), await count('import_runs'), await count('organizations')]) === JSON.stringify(before));
  const made = await req('POST', '/api/imports', { ...F, body: { ...body, mapping } });
  check('import v20.4: l import fait exactement ce que l aperçu annonçait', made.body.created === r.body.created && made.body.skipped === r.body.skipped && made.body.refusedCount === r.body.refusedCount && await count('tickets') === before[0] + 2, JSON.stringify(made.body).slice(0, 300));
  r = await req('GET', '/api/imports/runs', { ...F, query: { limit: 5 } });
  const run = r.body.rows[0];
  check('import v20.4: l historique garde les comptes et les lignes refusées, jamais leur contenu', r.body.total === before[2] + 1 && run.created === 2 && run.refused === 1 && run.lines[0].line === 2 && !/example\.com|adresse"|Clavier/.test(JSON.stringify(run)), JSON.stringify(run));
  check('import v20.4: historique réservé aux fondateurs', (await req('GET', '/api/imports/runs', S1)).status === 403);
  r = await req('GET', '/api/data-health', F);
  check('données v20.4: des lignes refusées attendent une action', ids().includes('import-refused'), JSON.stringify(r.body.waiting));
  const changed = csv.replace('204003;v204b@example.com;Souris;open;', '204003;v204b@example.com;Souris;closed;');
  r = await req('POST', '/api/imports', { ...F, body: { ...body, text: changed, mapping, update: true, dryRun: true } });
  const still = await db("SELECT t.status FROM tickets t JOIN import_refs i ON i.local_id = t.id AND i.kind = 'tickets' WHERE i.external_id = '204003'");
  check('import v20.4: l aperçu compte aussi les mises à jour, sans les faire', r.body.updated === 1 && r.body.created === 0 && still[0].status === 'open', JSON.stringify([r.body.updated, r.body.skipped, still]));

  // ── Journal: quick views ──
  const meta = (await req('GET', '/api/audit/meta', F)).body;
  r = await req('GET', '/api/audit', { ...F, query: { view: 'donnees', limit: 100 } });
  check('journal v20.4: une vue rapide ne montre que ses actions', !!meta.views?.donnees && r.body.total > 0 && r.body.rows.some(x => x.action === 'helpdesk_import') && r.body.rows.every(x => /import|export|backup|restore|retention|member_data/.test(x.action)) && (await req('GET', '/api/audit', { ...F, query: { view: 'x' } })).status === 400, JSON.stringify([meta.views, r.body.total]));

  // ── Retention: seen before it is saved ──
  const old = (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, created_at, closed_at) VALUES ('200000000000000204', 'v204', 'v204-1', 'closed', 'Vieux', '2001-01-01', '2001-01-02')")).insertId;
  const kept = (await req('GET', '/api/ticket-retention', F)).body;
  r = await req('GET', '/api/ticket-retention/preview', { ...F, query: { mode: 'delete', months: 240, archiveMonths: 240 } });
  const now = (await req('GET', '/api/ticket-retention', F)).body;
  check('conservation v20.4: l aperçu nomme les plus anciens sans rien changer', r.body.due >= 1 && r.body.oldest[0].id === old && r.body.archived >= 1 && now.mode === kept.mode && now.months === kept.months && (await db('SELECT id FROM tickets WHERE id = ?', [old])).length === 1, JSON.stringify([r.body, now]));
  check('conservation v20.4: aperçu réservé aux fondateurs, valeurs vérifiées', (await req('GET', '/api/ticket-retention/preview', S1)).status === 403 && (await req('GET', '/api/ticket-retention/preview', { ...F, query: { mode: 'delete', months: 0 } })).status === 400);
  await db('DELETE FROM tickets WHERE id = ?', [old]);

  // ── Getting started: a step that does not concern the space ──
  const s0 = (await req('GET', '/api/config/setup-status', F)).body, step = s0.items.find(i => !i.done && !i.skipped);
  r = await req('PUT', `/api/config/setup-status/${step.id}`, { ...F, body: { skipped: true } });
  const back = await req('PUT', `/api/config/setup-status/${step.id}`, { ...F, body: { skipped: false } });
  check('mise en route v20.4: « pas pour nous » ne compte plus, et revient', r.body.total === s0.total - 1 && r.body.items.find(i => i.id === step.id).skipped === true && back.body.total === s0.total && (await req('PUT', '/api/config/setup-status/inconnue', { ...F, body: { skipped: true } })).status === 404 && (await req('PUT', `/api/config/setup-status/${step.id}`, { ...S1, body: { skipped: true } })).status === 403, JSON.stringify([s0.total, r.body.total]));

  // ── A configuration file, seen before it is imported ──
  const file = await req('GET', '/api/config/export', F), data = file.body, tags = await count('ticket_tags');
  r = await req('POST', '/api/config/import/preview', { ...F, body: { data } });
  const same = r.body.items;
  data.tags = [...data.tags, { name: 'v204 nouveau', color: '#123456' }]; data.config.ticket_prefix = 'v204';
  r = await req('POST', '/api/config/import/preview', { ...F, body: { data } });
  check('transfert v20.4: l aperçu ne montre que ce qui changerait, et n écrit rien', same?.length === 0 && r.body.items.length === 2 && r.body.items.some(i => i.id === 'tags:v204 nouveau' && i.kind === 'added') && r.body.items.some(i => i.id === 'config:ticketPrefix' && i.after === 'v204') && await count('ticket_tags') === tags, JSON.stringify([same, r.body]).slice(0, 700));
  check('transfert v20.4: fichier étranger refusé, droit vérifié', (await req('POST', '/api/config/import/preview', { ...F, body: { data: { a: 1 } } })).status === 400 && (await req('POST', '/api/config/import/preview', { ...S1, body: { data } })).status === 403);

  // ── What waits for the owner of the instance ──
  const seenNow = await app('./utils/instanceAttention').attention();
  check('instance v20.4: ce qui attend le propriétaire, le plus grave d abord', Array.isArray(seenNow.waiting) && !seenNow.waiting.some(w => w.id === 'unread') && seenNow.waiting.map(w => ['error', 'warn', 'info'].indexOf(w.level)).every((v, i, a) => !i || v >= a[i - 1]), JSON.stringify(seenNow));
  check('instance v20.4: réservé au propriétaire', [401, 403].includes((await req('GET', '/api/instance/attention', S1)).status));

  for (const t of await db("SELECT local_id FROM import_refs WHERE kind = 'tickets' AND external_id LIKE '20400%'")) await db('DELETE FROM tickets WHERE id = ?', [t.local_id]);
  await db("DELETE FROM import_refs WHERE external_id LIKE '20400%'");
}

module.exports = { testDataHealth };
