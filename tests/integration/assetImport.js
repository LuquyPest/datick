// v19.4: the import seen before it writes, undone afterwards; what a source would do, its devices and its
// readings; licences and contracts together (utils/assetImport.js, assetSources.js, assetLifecycle.js)
module.exports.testAssetImport = async function testAssetImport({ check, req, app, db, G, sessions, mkSession }) {
  const I = 'parc v19.4, import : ', S0 = 'parc v19.4, sources : ', J = JSON.stringify;
  const F = '100000000000000001', S = '100000000000001943', R = '100000000000001944';
  const Src = app('./utils/assetSources'), realFetch = Src.http.fetch;
  const grade = async (name, perms) => { const id = (await db('INSERT INTO grades (name) VALUES (?)', [name])).insertId; for (const p of perms) await db('INSERT INTO grade_permissions VALUES (?, ?)', [id, p]); return id; };
  const writer = await grade('Import écrit', ['view_tickets', 'reply_ticket']), reader = await grade('Import lu', ['view_tickets']);
  for (const [u, name, g] of [[S, 'Import', writer], [R, 'Regard', reader]]) {
    await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, 'support')", [u, name]);
    await db("INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, 'x', 'x')", [u, g]);
  }
  await mkSession('IF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('IS', { user: { id: S, username: 'Import', role: 'support' }, currentGuildId: G });
  await mkSession('IR', { user: { id: R, username: 'Regard', role: 'support' }, currentGuildId: G });
  const as = sid => (m, p, body, query) => req(m, p, { sid: sessions[sid], body, query });
  const f = as('IF'), s = as('IS'), r = as('IR');
  const [cfg] = await db('SELECT assets_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET assets_enabled = 1 WHERE id = 1');
  const org = (await db("INSERT INTO organizations (name) VALUES ('Orga import')")).insertId;
  const zoe = (await db("INSERT INTO contacts (display_name, email) VALUES ('Zoé Import', 'zoe@import.test')")).insertId;
  const type = (await f('POST', '/api/assets/types', { name: 'Poste import', fields: [{ label: 'Système', type: 'choice', options: ['Windows', 'Linux'] }, { label: 'Mémoire', type: 'number' }, { label: 'Livré le', type: 'date' }] })).body.id;
  const count = async () => Number((await db('SELECT COUNT(*) AS n FROM assets'))[0].n);
  const byName = async name => { const [a] = await db('SELECT id FROM assets WHERE name = ?', [name]); return a ? (await r('GET', `/api/assets/${a.id}`)).body : null; };
  let x, source = null;
  try {
    const old = (await s('POST', '/api/assets', { typeId: type, name: 'IMP-ancien', serial: 'IMP-1', location: 'Lyon', fields: { systeme: 'Windows', memoire: 8 } })).body.id;
    const head = 'type;nom;numero_de_serie;lieu;statut;organisation;contact;Système;Mémoire;Livré le;garantie_jusquau;cout;se_prete';
    const csv = [head,
      'Poste import;IMP-ancien;IMP-1;;en stock;;;linux;8;;31/12/2031;"1 234,50 €";',
      'Poste import;IMP-neuf;IMP-2;Brest;En service;Orga import;ZOE@import.test;Windows;16,5;01/02/2026;2031-05-01;;oui',
      'Poste import;IMP-neuf;IMP-2;Paris;;;;;;;;;',
      'Inconnu;IMP-x;;;;;;;;;;;',
      'Poste import;;IMP-9;;;;;;;;;;',
      'Poste import;IMP-date;;;;;;;;;32/13/2031;;',
      'Poste import;IMP-choix;;;;;;BeOS;;;;;',
      'Poste import;IMP-perdu;;;;;absent@import.test;;;;;;'].join('\r\n');

    // ── The preview ──
    const imports = async () => Number((await db('SELECT COUNT(*) AS n FROM asset_imports'))[0].n), importsBefore = await imports(); // the suite has imported before
    const before = await count(), hist = Number((await db('SELECT COUNT(*) AS n FROM asset_history'))[0].n);
    x = await s('POST', '/api/assets/import/preview', { csv });
    const p = x.body, up = p.rows?.update[0];
    check(I + 'l\'aperçu dit tout, sans rien écrire', x.status === 200 && p.total === 8 && p.created === 1 && p.updated === 2 && p.errors.length === 5 && await count() === before && Number((await db('SELECT COUNT(*) AS n FROM asset_history'))[0].n) === hist
      && await imports() === importsBefore, J([p.created, p.updated, p.errors]));
    check(I + 'ce qui change, avant et après', up?.id === old && J(up.changes.map(c => [c.label || c.field, c.from, c.to])) === J([['statut', 'in_use', 'in_stock'], ['fin de garantie', null, '2031-12-31'], ['coût', null, '1234.5'], ['Système', 'Windows', 'Linux']]) && p.rows.update[1].sameAs === 3, J(up?.changes));
    check(I + 'chaque refus dit sa ligne et sa raison', J(p.rows.error.map(e => e.line)) === '[5,6,7,8,9]' && /date « 32\/13\/2031 »/.test(p.errors[2]) && /BeOS/.test(p.errors[3]) && /absent@import\.test/.test(p.errors[4]) && J(p.unknownTypes) === '["Inconnu"]', J(p.errors));
    check(I + 'les colonnes reconnues', p.columns.find(c => c.header === 'garantie_jusquau').target === 'warranty' && p.columns.find(c => c.header === 'Mémoire').target === 'field:memoire' && p.columns.find(c => c.header === 'nom').sample === 'IMP-ancien', J(p.columns));
    // Other columns, other types, unknown people
    x = await s('POST', '/api/assets/import/preview', { csv: 'Machine,Genre,Qui,Divers\nIMP-c1,Laptop,absent@import.test,a\nIMP-c2,Poste import,,b' });
    const blind = [x.body.created, x.body.columns.map(c => c.target)];
    x = await s('POST', '/api/assets/import/preview', { csv: 'Machine,Genre,Qui,Divers\nIMP-c1,Laptop,absent@import.test,a\nIMP-c2,Poste import,,b', mapping: { Machine: 'name', Genre: 'type', Qui: 'contact', Divers: 'constructor' }, options: { types: { Laptop: type }, unknown: 'without' } });
    check(I + 'colonnes, types et contacts choisis', J(blind) === J([0, ['', '', '', '']]) && x.body.created === 2 && x.body.rows.create[0].warnings.length === 1 && J(x.body.unknownTypes) === '["Laptop"]' && x.body.columns[3].target === '', J([blind, x.body.created, x.body.rows?.create]));
    check(I + 'droits et fichiers vides', (await r('POST', '/api/assets/import/preview', { csv })).status === 403 && (await r('POST', '/api/assets/import', { csv })).status === 403 && (await s('POST', '/api/assets/import/preview', { csv: '' })).status === 400, '');

    // ── The writing does what was shown ──
    x = await s('POST', '/api/assets/import', { csv, fileName: 'parc.csv' });
    const first = x.body.importId, neuf = await byName('IMP-neuf'), kept = await byName('IMP-ancien');
    check(I + 'l\'import fait ce que l\'aperçu disait', x.status === 200 && x.body.created === 1 && x.body.updated === 2 && x.body.errors.length === 5 && await count() === before + 1
      && neuf.location === 'Paris' && neuf.ownerContactId === zoe && neuf.ownerOrgId === org && neuf.fields.memoire === 16.5 && neuf.fields.livre_le === '2026-02-01' && neuf.loanable === true && neuf.warrantyEndsOn === '2031-05-01', J([x.body, neuf]));
    check(I + 'une case vide ne change rien', kept.location === 'Lyon' && kept.status === 'in_stock' && kept.cost === 1234.5 && kept.fields.memoire === 8 && kept.fields.systeme === 'Linux', J(kept));
    x = await s('POST', '/api/assets/import', { csv: csv.split('\r\n').slice(0, 2).join('\n') });
    check(I + 'le même fichier une seconde fois ne change rien', x.body.created === 0 && x.body.updated === 0 && x.body.same === 1 && x.body.importId === null, J(x.body));
    const list = (await r('GET', '/api/assets', undefined, { import: String(first), sort: 'name' })).body.assets.map(a => a.name);
    const out = (await r('GET', '/api/assets/export.csv')).body, line = String(out).split('\n').find(l => l.includes('IMP-ancien'));
    check(I + 'ses éléments dans la liste ; l\'export garde ses colonnes et en a d\'autres', J(list) === '["IMP-ancien","IMP-neuf"]' && /^\ufeff?id;type;nom;statut;numero_de_serie;lieu;organisation;contact;/.test(out) && /;2031-12-31;;;;1234\.5;non$/.test(line), J([list, line]));
    x = await s('POST', '/api/assets/import/preview', { csv: String(out) });
    check(I + 'l\'export relu est déjà à jour', x.body.created === 0 && x.body.updated === 0 && x.body.errors.length === 0 && x.body.same === await count(), J([x.status, x.body.error, x.body.created, x.body.updated, x.body.same, x.body.errors?.slice(0, 3), x.body.rows?.update?.slice(0, 2), x.body.rows?.create?.slice(0, 2)]));

    // ── Undone: only what it created, and nobody touched ──
    const more = (await s('POST', '/api/assets/import', { csv: 'type;nom\nPoste import;IMP-u1\nPoste import;IMP-u2\nPoste import;IMP-u3\nPoste import;IMP-ancien' })).body.importId;
    const u2 = await byName('IMP-u2'), u3 = await byName('IMP-u3');
    await s('PATCH', `/api/assets/${u2.id}`, { location: 'Nice' });
    const lic = (await s('POST', '/api/assets', { typeId: type, name: 'IMP-licence', seats: 4, cost: 100 })).body.id;
    await s('POST', `/api/assets/${lic}/assignments`, { kind: 'asset', ref: u3.id });
    const plan = (await r('GET', `/api/assets/imports/${more}/undo`)).body, no = (await r('POST', `/api/assets/imports/${more}/undo`)).status;
    x = await s('POST', `/api/assets/imports/${more}/undo`);
    const again = (await s('POST', `/api/assets/imports/${more}/undo`)).status, item = (await r('GET', '/api/assets/imports')).body.imports.find(i => i.id === more);
    check(I + 'défaire enlève seulement ce que personne n\'a touché', plan.removed === 1 && plan.kept === 2 && no === 403 && x.body.removed === 1 && again === 409 && !(await byName('IMP-u1')) && !!(await byName('IMP-u2')) && !!(await byName('IMP-u3')) && !!(await byName('IMP-ancien')) && item.undoneBy === 'Import' && item.removed === 1, J([plan, no, x.body, again, item]));

    // ── Licences and contracts ──
    await db("INSERT INTO contracts (organization_id, name, kind, quota, starts_on, notes) VALUES (?, 'IMP-contrat', 'tickets', 10, '2026-01-01', 'interne')", [org]);
    x = await r('GET', '/api/assets/licences');
    const l = x.body.licences?.find(a => a.id === lic), c = x.body.contracts?.find(k => k.name === 'IMP-contrat');
    check('parc v19.4, licences et contrats : toutes les licences et les contrats de toutes les organisations', x.status === 200 && l.seats === 4 && l.seatsUsed === 1 && l.cost === 100 && c.organizationName === 'Orga import' && c.state === 'active' && c.remaining === 10 && !('notes' in c), J([l, c]));

    // ── Sources ──
    source = (await f('POST', '/api/asset-sources', { kind: 'intune', name: 'IMP-intune', typeId: type, tenant: 'imp.test', clientId: '11111111-2222-3333-4444-555555555555', clientSecret: 'cle-imp' })).body.id;
    const device = (id, name, serial) => ({ id, deviceName: name, serialNumber: serial, manufacturer: 'Dell', model: 'X1', lastSyncDateTime: new Date().toISOString() });
    Src.http.fetch = async url => (url.includes('/oauth2/') ? Response.json({ access_token: 'j' }) : Response.json({ value: [device('d1', 'IMP-ANCIEN', 'IMP-1'), device('d2', 'IMP-VU', 'IMP-77')], ...(url.includes('skip') ? {} : { '@odata.nextLink': 'https://graph.microsoft.com/v1.0/deviceManagement/managedDevices?skip=1' }) }));
    const n = await count();
    x = await f('POST', `/api/asset-sources/${source}/preview`);
    check(S0 + 'l\'aperçu lit une page et n\'écrit rien', x.status === 200 && x.body.more === true && x.body.linked === 1 && x.body.created === 1 && x.body.devices[0].asset.id === old && await count() === n && !(await db('SELECT 1 FROM asset_sightings WHERE source_id = ?', [source])).length && (await s('POST', `/api/asset-sources/${source}/preview`)).status === 403 && !J(x.body).includes('cle-imp'), J(x.body));
    await Src.run(db, source);
    Src.http.fetch = async () => Response.json({ error: 'invalid_client' }, { status: 401 });
    await Src.run(db, source);
    x = await f('GET', `/api/asset-sources/${source}`);
    const some = await f('GET', `/api/asset-sources/${source}`, undefined, { q: 'imp-vu' });
    check(S0 + 'ses appareils, et ses lectures réussies ou non', x.status === 200 && x.body.total === 2 && x.body.devices[0].model === 'Dell X1' && x.body.runs.length === 2 && !!x.body.runs[0].error && x.body.runs[1].result.created === 1 && some.body.total === 1 && (await s('GET', `/api/asset-sources/${source}`)).status === 403 && (await f('GET', '/api/asset-sources/99999')).status === 404, J(x.body));
  } finally {
    Src.http.fetch = realFetch;
    if (source) await db('DELETE FROM asset_sources WHERE id = ?', [source]);
    await db('DELETE FROM assets WHERE type_id = ?', [type]); await db('DELETE FROM asset_types WHERE id = ?', [type]);
    await db('DELETE FROM asset_imports'); await db('DELETE FROM contracts WHERE organization_id = ?', [org]); await db('DELETE FROM organizations WHERE id = ?', [org]); await db('DELETE FROM contacts WHERE id = ?', [zoe]);
    await db('UPDATE guild_config SET assets_enabled = ? WHERE id = 1', [cfg.assets_enabled]);
    for (const u of [S, R]) { await db('DELETE FROM user_grades WHERE user_id = ?', [u]); await db('DELETE FROM dashboard_users WHERE user_id = ?', [u]); }
    await db('DELETE FROM grade_permissions WHERE grade_id IN (?)', [[writer, reader]]); await db('DELETE FROM grades WHERE id IN (?)', [[writer, reader]]);
  }
};
