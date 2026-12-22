// Custom objects (v13, utils/objects.js): through the real routes, the API v3 and the configuration.
module.exports.testObjects = async function testObjects({ check, req, app, db, G, sessions, mkSession }) {
  const P = 'objets v13: ';
  const F = '100000000000000001', S = '100000000000000771', X = '100000000000000772', M = '200000000000000771';
  const Contacts = app('./utils/contacts'), Transfer = app('./utils/configTransfer'), O = app('./utils/objects');
  let r;
  const [{ n: types0 }] = await db('SELECT COUNT(*) AS n FROM object_types');
  // S: sees « Objets A », may answer · X: may only read tickets, no grade A
  const gA = (await db("INSERT INTO grades (name) VALUES ('Objets A')")).insertId, gB = (await db("INSERT INTO grades (name) VALUES ('Objets B')")).insertId;
  for (const p of ['view_tickets', 'reply_ticket']) await db('INSERT INTO grade_permissions VALUES (?, ?)', [gA, p]);
  await db("INSERT INTO grade_permissions VALUES (?, 'view_tickets')", [gB]);
  for (const [u, g] of [[S, gA], [X, gB]]) {
    await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, 'support')", [u, `o${u.slice(-1)}`]);
    await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [u, g]);
  }
  await mkSession('OF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('OS', { user: { id: S, username: 'o1', role: 'support' }, currentGuildId: G });
  await mkSession('OX', { user: { id: X, username: 'o2', role: 'support' }, currentGuildId: G });
  const as = who => (method, path, body, query) => req(method, path, { sid: sessions[who], body, query });
  const f = as('OF'), s = as('OS'), x = as('OX');
  const contact = async (value, name, email) => { const id = (await db('INSERT INTO contacts (display_name, email) VALUES (?, ?)', [name, email])).insertId; await db("INSERT INTO contact_identities (value, contact_id, kind) VALUES (?, ?, 'discord')", [value, id]); return id; };
  const c1 = await contact(M, 'Nadia Objet', 'nadia.objet@exemple.test'), c2 = await contact('200000000000000772', 'Nadia bis', 'bis.objet@exemple.test');
  const org = (await db("INSERT INTO organizations (name) VALUES ('Objets SARL')")).insertId;
  const ticket = async (ch, extra = null) => (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, organization_id, visibility_grade_id) VALUES (?, 'nadia', ?, 'open', 'colis perdu', ?, ?)", [M, ch, org, extra])).insertId;
  const tk = await ticket('obj-1'), tkF = await ticket('obj-2', -1);

  // ── Types ──
  r = await s('POST', '/api/objects/types', { name: 'Refusé' });
  const v = await f('POST', '/api/objects/types', { name: 'Véhicule', plural: 'Véhicules', gradeIds: [gB], fields: [{ label: 'Plaque', type: 'text' }] });
  const c = await f('POST', '/api/objects/types', { name: 'Commande', plural: 'Commandes', icon: '📦', gradeIds: [], fields: [
    { label: 'Montant', type: 'number', required: true }, { label: 'État', type: 'choice', options: ['Payée', 'Expédiée'] }, { label: 'Livrée le', type: 'date' }, { label: 'Suivi', type: 'link' }, { label: 'Urgent', type: 'checkbox' },
    { label: '2e véhicule', type: 'object', target: v.body.id }, { label: 'Commande liée', type: 'object', target: 'self' }] });
  const T = c.body.id, V = v.body.id;
  const bad = [];
  for (const b of [{ name: '' }, { name: 'Commande' }, { name: 'Z', fields: [{ label: 'a', type: 'code' }] }, { name: 'Z', fields: [{ label: 'a', type: 'text' }, { label: 'A', type: 'text' }] }, { name: 'Z', fields: [{ label: 'a', type: 'choice' }] }, { name: 'Z', fields: [{ label: 'a', type: 'object', target: 999999 }] }, { name: 'Z', gradeIds: [999999] }]) bad.push((await f('POST', '/api/objects/types', b)).status);
  const self = c.body.types?.find(t => t.id === T)?.fields.find(y => y.key === 'commande_liee');
  check(P + 'types définis par qui gère les paramètres seulement, formes fausses refusées', r.status === 403 && v.status === 200 && self?.target === T && bad.every(y => y === 400), JSON.stringify([r.status, c.body, bad]).slice(0, 900));

  // ── Objects ──
  const car = (await f('POST', '/api/objects', { typeId: V, name: 'Clio', fields: { plaque: 'AA-123-BB' } })).body.id;
  r = await s('POST', '/api/objects', { typeId: T, name: 'CMD-1', contactId: c1, organizationId: org, fields: { montant: '59,90', etat: 'payée', livree_le: '2026-12-22', suivi: 'https://suivi.exemple.test/1', urgent: true } });
  const o1 = r.body.id;
  check(P + 'créé avec ses champs mis en forme', r.status === 200 && r.body.fields.montant === 59.9 && r.body.fields.etat === 'Payée' && r.body.fields.urgent === true && r.body.contactName === 'Nadia Objet' && r.body.organizationName === 'Objets SARL', JSON.stringify(r.body));
  const wrong = [];
  for (const fields of [{}, { montant: 'x' }, { montant: 1, etat: 'Volée' }, { montant: 1, livree_le: '2026-02-30' }, { montant: 1, suivi: 'javascript:alert(1)' }, { montant: 1, inconnu: 1 }, { montant: 1, commande_liee: 999999 }, { montant: 1, '2e_vehicule': car }]) wrong.push((await s('POST', '/api/objects', { typeId: T, name: 'KO', fields })).status);
  const xw = (await x('POST', '/api/objects', { typeId: T, name: 'KO', fields: { montant: 1 } })).status;
  check(P + 'valeurs fausses refusées, objet d un type caché compris ; écrire demande de pouvoir répondre', wrong.every(y => y === 400) && xw === 403, JSON.stringify([wrong, xw]));
  await f('PUT', `/api/objects/${o1}`, { fields: { '2e_vehicule': car } });
  r = await s('PUT', `/api/objects/${o1}`, { fields: { etat: 'Expédiée', '2e_vehicule': car } });
  const hist = r.body.history?.[0];
  const nop = await s('PUT', `/api/objects/${o1}`, { fields: { etat: 'Expédiée' } });
  check(P + 'modifié champ par champ, avec l avant et l après ; rien d écrit sans changement', r.status === 200 && r.body.fields.montant === 59.9 && hist?.changes['État']?.before === 'Payée' && hist.changes['État'].after === 'Expédiée' && Object.keys(hist.changes).length === 1 && nop.body.history.length === r.body.history.length, JSON.stringify(r.body).slice(0, 900));

  // ── A type kept to some grades does not exist for the others ──
  const hidden = [(await s('GET', `/api/objects/${car}`)).status, (await s('PUT', `/api/objects/${car}`, { name: 'x' })).status, (await s('DELETE', `/api/objects/${car}`)).status, (await s('GET', `/api/objects/types/${V}/export.csv`)).status, (await s('POST', `/api/objects/ticket/${tk}`, { objectId: car })).status];
  const l = (await s('GET', '/api/objects')).body, tp = (await s('GET', '/api/objects/types')).body, seenX = (await x('GET', `/api/objects/${car}`));
  check(P + 'type réservé : introuvable pour les autres grades, partout', hidden.every(y => y === 404) && !l.objects.some(o => o.typeId === V) && !tp.types.some(t => t.id === V) && !JSON.stringify([l, r.body.names]).includes('Clio') && seenX.status === 200, JSON.stringify([hidden, l, tp]).slice(0, 700));
  check(P + 'ce qui le nomme est montré à qui voit les deux', seenX.body.usedBy?.some(u => u.id === o1), JSON.stringify(seenX.body));
  const me = [(await s('GET', '/api/auth/me')).body.objects, (await x('GET', '/api/auth/me')).body.objects];
  const gs = (await s('GET', '/api/search', undefined, { q: 'CMD-1' })).body.objects, gh = (await s('GET', '/api/search', undefined, { q: 'Clio' })).body.objects, gx = (await x('GET', '/api/search', undefined, { q: 'AA-123' })).body.objects;
  check(P + 'recherche générale : par nom ou valeur, dans les types vus', me.join() === 'true,true' && gs?.[0]?.id === o1 && gh?.length === 0 && gx?.[0]?.id === car, JSON.stringify([me, gs, gh, gx]));

  // ── Tickets ──
  const before = (await s('GET', `/api/objects/ticket/${tk}`)).body;
  r = await s('POST', `/api/objects/ticket/${tk}`, { objectId: o1 });
  const sheet = (await s('GET', `/api/objects/${o1}`)).body;
  const conf = [(await s('GET', `/api/objects/ticket/${tkF}`)).status, (await s('POST', `/api/objects/ticket/${tkF}`, { objectId: o1 })).status];
  await f('POST', `/api/objects/ticket/${tkF}`, { objectId: o1 });
  const after = (await s('GET', `/api/objects/${o1}`)).body.tickets.map(t => t.id), all = (await f('GET', `/api/objects/${o1}`)).body.tickets.map(t => t.id);
  check(P + 'proposé puis lié au ticket du demandeur', before.suggested?.[0]?.id === o1 && before.objects.length === 0 && r.body.objects?.[0]?.id === o1 && r.body.suggested.length === 0 && sheet.tickets[0]?.id === tk, JSON.stringify([before, r.body]).slice(0, 700));
  check(P + 'un ticket confidentiel ne se voit ni par l objet ni par le lien', conf.join() === '404,404' && !after.includes(tkF) && all.includes(tkF), JSON.stringify([conf, after, all]));

  // ── CSV ──
  await s('POST', '/api/objects', { typeId: T, name: '=1+1', fields: { montant: 3 } });
  const csv = String((await s('GET', `/api/objects/types/${T}/export.csv`)).body);
  r = await s('POST', `/api/objects/types/${T}/import`, { csv: 'nom;contact;organisation;Montant;État;Commande liée\nCMD-1;;;70;;\nCMD-2;nadia.objet@exemple.test;Objets SARL;12,5;Payée;CMD-1\nCMD-3;;;abc;;\nCMD-4;personne@exemple.test;;1;;\n\'=1+1;;;3;;' });
  const two = (await s('GET', '/api/objects', undefined, { type: T, q: 'CMD-2' })).body;
  check(P + 'export CSV sans formule, sans nommer un objet caché', /'=1\+1/.test(csv) && !/;=1\+1/.test(csv) && /59\.9/.test(csv) && !/Clio/.test(csv), csv.slice(0, 500));
  check(P + 'import CSV : créé, mis à jour, inchangé, lignes fausses signalées', r.body.created === 1 && r.body.updated === 1 && r.body.unchanged === 1 && r.body.errors?.length === 2 && two.objects[0]?.fields.commande_liee === o1 && two.objects[0].contactId === c1, JSON.stringify([r.body, two]).slice(0, 800));
  const big = await s('POST', `/api/objects/types/${T}/import`, { csv: `nom;Montant\n${'x'.repeat(400000)};1` });
  check(P + 'un fichier de 400 Ko est accepté', big.status === 200, `${big.status}`);

  // ── API v3 ──
  await mkSession('OK3', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  const key = async permissions => ({ Authorization: `Bearer ${(await req('POST', '/api/api-keys', { sid: sessions.OK3, body: { name: `objets ${permissions.join().slice(0, 40)}`, permissions } })).body.key}` });
  const [api0] = await db('SELECT api_keys_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET api_keys_enabled = 1 WHERE id = 1');
  const kW = await key(['read_objects', 'write_objects']), kN = await key(['read_tickets']);
  const api = (method, path, body, query, headers = kW) => req(method, `/api/v3${path}`, { headers, body, query });
  const made = await api('POST', '/objects', { type_id: T, name: 'CMD-API', contact_id: c1, fields: { montant: 5 } });
  const patched = await api('PATCH', `/objects/${made.body.id}`, { fields: { etat: 'Expédiée' } });
  const lst = await api('GET', '/objects', undefined, { type_id: T, q: 'CMD-API' }), tps = await api('GET', '/object-types');
  const byTicket = [(await api('GET', '/objects', undefined, { ticket_id: tk })).body.total, (await api('GET', '/objects', undefined, { ticket_id: tkF })).body.total];
  const no = [(await api('GET', '/objects', undefined, undefined, kN)).status, (await api('GET', `/objects/${car}`)).status, (await api('PATCH', '/objects/0', { name: 'x' })).status, (await api('POST', '/objects', { type_id: T, name: 'x', fields: { montant: 'x' } })).status];
  check(P + 'API v3 : créer, modifier, lister', made.status === 200 && patched.body.fields?.etat === 'Expédiée' && patched.body.fields.montant === 5 && lst.body.total === 1 && tps.body.types?.some(t => t.id === T), JSON.stringify([made.body, patched.body, lst.body]).slice(0, 700));
  check(P + 'API v3 : droit exigé, type réservé et ticket confidentiel tus', no.join() === '403,404,404,400' && !tps.body.types.some(t => t.id === V) && byTicket.join() === '1,0', JSON.stringify([no, byTicket]));

  // ── What follows a person ──
  const pc = await db("SELECT id FROM asset_types LIMIT 1");
  const at = pc[0]?.id || (await db("INSERT INTO asset_types (name) VALUES ('Type objets')")).insertId;
  const asset = (await db("INSERT INTO assets (type_id, name, owner_contact_id) VALUES (?, 'PC de Nadia', ?)", [at, c1])).insertId;
  const data = await f('GET', `/api/members/${M}/export`);
  check(P + 'export des données d une personne', JSON.stringify(data.body).includes('CMD-API'), `${data.status} ${JSON.stringify(data.body).slice(0, 300)}`);
  const m = await Contacts.merge(db, await Contacts.resolve(db, '200000000000000772'), await Contacts.resolve(db, M));
  const [a] = await db('SELECT owner_contact_id FROM assets WHERE id = ?', [asset]), [mo] = await db('SELECT contact_id FROM custom_objects WHERE id = ?', [o1]);
  check(P + 'fusion de deux contacts : objets et éléments du parc suivent', m.ok && a.owner_contact_id === c2 && mo.contact_id === c2, JSON.stringify([m, a, mo]));

  // ── Configuration ──
  const conf0 = await Transfer.exportConfig(db);
  const sent = conf0.objectTypes?.find(t => t.name === 'Commande');
  check(P + 'exportés avec la configuration, par noms', sent?.fields.find(y => y.key === '2e_vehicule')?.target === 'Véhicule' && conf0.objectTypes.find(t => t.name === 'Véhicule')?.grades.join() === 'Objets B', JSON.stringify(conf0.objectTypes));
  await Transfer.importConfig(db, { ...conf0, objectTypes: [{ name: 'Contrat v13', plural: 'Contrats', grades: [], fields: [{ key: 'voiture', label: 'Voiture', type: 'object', target: 'Garage v13' }] }, { name: 'Garage v13', plural: 'Garages', grades: [], fields: [] }, { name: 'Secret v13', plural: 'Secrets', grades: ['Grade absent'], fields: [] }] }, { applyConfig: async () => {} });
  const now = await O.listTypes(db), ct = now.find(t => t.name === 'Contrat v13'), ga = now.find(t => t.name === 'Garage v13');
  check(P + 'importés dans n importe quel ordre, jamais ouverts à tous faute de grade', ct?.fields[0]?.target === ga?.id && !!ga && !now.some(t => t.name === 'Secret v13'), JSON.stringify(now));

  // ── Deleting ──
  const refused = [(await f('DELETE', `/api/objects/types/${T}`)).status, (await f('DELETE', `/api/objects/types/${ga?.id}`)).status];
  await f('DELETE', `/api/objects/${car}`);
  const [left] = await db('SELECT fields FROM custom_objects WHERE id = ?', [o1]);
  check(P + 'supprimer un objet le retire de ceux qui le nomment ; un type utilisé reste', refused.join() === '409,409' && !JSON.stringify(left.fields).includes('2e_vehicule') && /59\.9|70/.test(JSON.stringify(left.fields)), JSON.stringify([refused, left]));
  const audit = (await db("SELECT DISTINCT action FROM audit_log WHERE action LIKE 'object%'").catch(() => [])).map(y => y.action);
  check(P + 'journal', ['object_type_save', 'object_save', 'object_delete', 'object_link', 'object_import', 'object_export'].every(y => audit.includes(y)), audit.join());

  await db('UPDATE guild_config SET api_keys_enabled = ? WHERE id = 1', [api0.api_keys_enabled]);
  await db('DELETE FROM custom_objects'); await db('DELETE FROM object_types');
  await db('DELETE FROM assets WHERE id = ?', [asset]);
  await db("DELETE FROM tickets WHERE channel_id LIKE 'obj-%'");
  await db('DELETE FROM user_grades WHERE user_id IN (?)', [[S, X]]); await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[S, X]]);
  await db('DELETE FROM grades WHERE id IN (?)', [[gA, gB]]);
  check(P + 'ménage', Number(types0) === 0, String(types0));
};
