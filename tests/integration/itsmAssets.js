// Inventory filled by Intune and the GLPI agent, consumables, review after an incident (v14.8):
// utils/assetSources.js, consumables.js, incidentReviews.js
const zlib = require('zlib');
const http = require('http');
module.exports.testItsmAssets = async function testItsmAssets({ check, req, app, db, G, sessions, mkSession }) {
  const P = 'parc v14.8: ', C = 'consommables v14.8: ', R = 'revue v14.8: ';
  const F = '100000000000000001', S = '100000000000000148';
  const Src = app('./utils/assetSources'), Rev = app('./utils/incidentReviews'), sse = app('./utils/sse');
  const J = JSON.stringify, port = app('./utils/config').config.webServerPort;
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const [cfg] = await db('SELECT assets_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET assets_enabled = 1 WHERE id = 1');
  await mkSession('IAF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'Lecteur parc', 'support') ON DUPLICATE KEY UPDATE role = 'support'", [S]);
  const grade = (await db("INSERT INTO grades (name) VALUES ('Lecture v148')")).insertId;
  await db("INSERT INTO grade_permissions VALUES (?, 'view_tickets')", [grade]);
  await db("INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, 'x', 'x')", [S, grade]);
  await mkSession('IAS', { user: { id: S, username: 'Lecteur parc', role: 'support' }, currentGuildId: G });
  const f = (m, p, body) => req(m, p, { sid: sessions.IAF, body }), s = (m, p, body) => req(m, p, { sid: sessions.IAS, body });
  const realFetch = Src.http.fetch, realWait = Src.http.wait, realSend = sse.sendToUser, sent = [];
  sse.sendToUser = (g, u, e, d) => { sent.push({ u: String(u), ...d }); };
  const typeId = (await db("INSERT INTO asset_types (name) VALUES ('Poste v148')")).insertId;
  const mine = (await db("INSERT INTO contacts (display_name, email) VALUES ('Nadia', 'nadia@parc148.test')")).insertId;
  const asset = async id => (await db('SELECT * FROM assets WHERE id = ?', [id]))[0];
  const count = async () => Number((await db('SELECT COUNT(*) AS n FROM assets WHERE type_id = ?', [typeId]))[0].n);
  let r;
  try {
    // ── Sources ──
    const GUID = '11111111-2222-3333-4444-555555555555';
    const bad = [];
    for (const b of [{ kind: 'jamf', name: 'x', typeId }, { kind: 'glpi', name: ' ', typeId }, { kind: 'glpi', name: 'x', typeId: 999999 }, { kind: 'intune', name: 'x', typeId, tenant: 'a/../b', clientId: GUID, clientSecret: 'k' },
      { kind: 'intune', name: 'x', typeId, tenant: 'acme.test', clientId: 'x', clientSecret: 'k' }, { kind: 'intune', name: 'x', typeId, tenant: 'acme.test', clientId: GUID }]) bad.push((await f('POST', '/api/asset-sources', b)).status);
    check(P + 'une source incomplète est refusée', bad.every(x => x === 400), J(bad));
    check(P + 'sans la permission Paramètres, ni lire ni créer', J([(await s('GET', '/api/asset-sources')).status, (await s('POST', '/api/asset-sources', { kind: 'glpi', name: 'x', typeId })).status]) === '[403,403]');
    r = await f('POST', '/api/asset-sources', { kind: 'intune', name: 'Intune', typeId, tenant: 'acme.test', clientId: GUID, clientSecret: 'cle-tres-secrete' });
    const intune = r.body?.id, row = (await db('SELECT settings FROM asset_sources WHERE id = ?', [intune]))[0];
    check(P + 'le secret d\'Intune est chiffré et jamais renvoyé', r.status === 200 && row.settings.startsWith('enc:') && !J(r.body).includes('cle-tres') && r.body.sources.find(x => x.id === intune).hasSecret === true, J(r.body));
    check(P + 'changer d\'annuaire demande un nouveau secret', (await f('PUT', `/api/asset-sources/${intune}`, { name: 'Intune', typeId, tenant: 'autre.test', clientId: GUID })).status === 400
      && (await f('PUT', `/api/asset-sources/${intune}`, { name: 'Intune A', typeId, tenant: 'acme.test', clientId: GUID })).status === 200);

    // ── Intune, page by page ──
    const team = (await db("INSERT INTO assets (type_id, name, serial, status, location) VALUES (?, 'PC de Nadia', 'SN-148-A', 'maintenance', 'Bureau 3')", [typeId])).insertId;
    await db("INSERT INTO assets (type_id, name, serial) VALUES (?, 'Double 1', 'SN-148-D'), (?, 'Double 2', 'SN-148-D')", [typeId, typeId]);
    const calls = [], waits = [];
    const page1 = { value: [{ id: 'd1', deviceName: 'LAPTOP-NADIA', serialNumber: 'SN-148-A', manufacturer: 'Dell', model: 'Latitude', operatingSystem: 'Windows', osVersion: '10.0.26100', emailAddress: 'Nadia@parc148.test', userDisplayName: 'Nadia', lastSyncDateTime: '2026-12-01T08:00:00Z', complianceState: 'compliant', totalStorageSpaceInBytes: 512e9 },
      { id: 'd2', deviceName: 'PC-NEUF', serialNumber: 'To be filled by O.E.M.' }], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/deviceManagement/managedDevices?$skiptoken=2' };
    const page2 = { value: [{ id: 'd3', deviceName: 'PC-DOUBLE', serialNumber: 'SN-148-D' }, { id: 'd4', deviceName: 'PC-GENERIQUE', serialNumber: 'to be filled by o.e.m.' }], '@odata.nextLink': 'https://pirate.example.com/next' };
    let limited = true;
    Src.http.wait = async ms => { waits.push(ms); };
    Src.http.fetch = async (url, o = {}) => {
      calls.push([url, o.headers?.Authorization || null, o.body || null]);
      if (url.includes('/oauth2/')) return Response.json({ access_token: 'jeton' });
      if (limited) { limited = false; return new Response('{}', { status: 429, headers: { 'retry-after': '7' } }); }
      return Response.json(url.includes('skiptoken') ? page2 : page1);
    };
    const before = await count();
    r = await Src.run(db, intune);
    check(P + 'Intune : reconnu par son numéro de série, créé sinon, doublon laissé à l\'équipe', r.ok && J([r.result.linked, r.result.created, r.result.ambiguous, r.result.errors]) === '[1,2,1,0]' && await count() === before + 2, J([r, before, await count()]));
    check(P + 'Intune : attend comme Microsoft le demande, et le jeton ne part jamais ailleurs', J(waits) === '[7000]' && calls.length === 4 && calls.every(([u]) => /^https:\/\/(graph\.microsoft\.com|login\.microsoftonline\.com)\//.test(u)), J([waits, calls.map(c => c[0])]));
    let a = await asset(team);
    check(P + 'ce que l\'équipe a écrit reste, le contact vide est rempli', a.name === 'PC de Nadia' && a.status === 'maintenance' && a.location === 'Bureau 3' && a.owner_contact_id === mine, J(a));
    r = await f('GET', `/api/assets/${team}`);
    const sg = r.body.sightings?.[0];
    check(P + 'la fiche montre ce que dit la source, à part', sg?.source === 'Intune A' && sg.data.model === 'Latitude' && sg.data.compliance === 'compliant' && String(sg.seenAt).startsWith('2026-12-01'), J(r.body.sightings));
    await db('UPDATE assets SET owner_contact_id = NULL, name = ? WHERE id = ?', ['Renommé', team]);
    page1.value[0].deviceName = 'AUTRE-NOM';
    r = await Src.run(db, intune);
    a = await asset(team);
    check(P + 'une deuxième lecture ne crée rien et ne renomme pas', r.ok && r.result.seen === 3 && r.result.created === 0 && a.name === 'Renommé' && await count() === before + 2, J([r, a.name]));
    // Refused by Microsoft: said plainly, the last figures kept, nothing of the secret in it
    Src.http.fetch = async url => (url.includes('/oauth2/') ? Response.json({ error: 'invalid_client', error_description: 'AADSTS7000215: Invalid client secret cle-tres-secrete' }, { status: 401 }) : Response.json({}));
    r = await Src.run(db, intune);
    const list1 = (await f('GET', '/api/asset-sources')).body.sources.find(x => x.id === intune);
    check(P + 'un refus de Microsoft est dit, sans le secret, et les chiffres restent', r.error?.includes('AADSTS7000215') && !r.error.includes('cle-tres') && list1.lastError === r.error && list1.result.seen === 3 && list1.running === false, J(list1));
    Src.http.fetch = async url => (url.includes('/oauth2/') ? Response.json({ access_token: 'j' }) : Response.json({ error: { code: 'Forbidden' } }, { status: 403 }));
    check(P + 'permission manquante : le nom de la permission est donné', (await Src.run(db, intune)).error?.includes('DeviceManagementManagedDevices.Read.All'));
    let release;
    Src.http.fetch = () => new Promise(ok => { release = () => ok(Response.json({ error: 'x' }, { status: 400 })); });
    const running = Src.run(db, intune);
    await new Promise(ok => setTimeout(ok, 150));
    const twice = [(await Src.run(db, intune)).status, (await f('POST', `/api/asset-sources/${intune}/run`)).status];
    release(); await running;
    check(P + 'une seule lecture à la fois', J(twice) === '[409,409]', J(twice));

    // ── GLPI agent ──
    r = await f('POST', '/api/asset-sources', { kind: 'glpi', name: 'Agents', typeId });
    const glpi = r.body.id, url = r.body.sources.find(x => x.id === glpi).url, path = new URL(url).pathname;
    const post = (p, body, type = 'application/json') => new Promise((ok, ko) => {
      const q = http.request({ host: '127.0.0.1', port, path: p, method: 'POST', headers: { 'Content-Type': type, 'Content-Length': body.length, 'GLPI-Agent-ID': GUID } }, x => {
        let t = ''; x.on('data', d => { t += d; }); x.on('end', () => { let b = null; try { b = JSON.parse(t); } catch { /* not JSON */ } ok({ status: x.statusCode, type: x.headers['content-type'], body: b }); });
      });
      q.on('error', ko); q.end(body);
    });
    const buf = o => Buffer.from(J(o)), inv = (id, content, more = {}) => ({ action: 'inventory', deviceid: id, itemtype: 'Computer', content, ...more });
    r = await post(path, zlib.deflateSync(buf({ action: 'contact', deviceid: 'PC-1', name: 'GLPI-Agent' })), 'application/x-compress-zlib');
    check(P + 'agent GLPI : seul l\'inventaire est demandé', r.status === 200 && /^application\/json/.test(r.type) && r.body.status === 'ok' && r.body.tasks.inventory.server === 'glpi' && Object.keys(r.body.tasks).length === 1 && ['deploy', 'collect', 'remoteinventory'].every(t => r.body.disabled.includes(t)), J(r));
    const full = inv('PC-1-2026', { hardware: { name: 'PC-ATELIER', memory: 16384, lastloggeduser: 'nadia@parc148.test', chassis_type: 'Laptop' }, bios: { ssn: 'SN-148-G', smanufacturer: 'LENOVO', smodel: 'T14' }, operatingsystem: { full_name: 'Debian 13', arch: 'x86_64' }, versionclient: 'GLPI-Agent_v1.11' });
    const n0 = await count();
    const both = await Promise.all([post(path, zlib.gzipSync(buf(full)), 'application/x-compress-gzip'), post(path, zlib.deflateSync(buf(full)), 'application/x-compress-zlib')]);
    check(P + 'agent GLPI : deux envois au même instant ne font qu\'un élément', await count() === n0 + 1 && both.some(x => x.status === 200) && both.every(x => [200, 503].includes(x.status)), J(both));
    const [g1] = await db("SELECT * FROM assets WHERE serial = 'SN-148-G'");
    r = await post(path, buf(inv('PC-1-2026', { hardware: { memory: 32768 } }, { partial: true })));
    const said = (await f('GET', `/api/assets/${g1.id}`)).body.sightings[0].data;
    check(P + 'agent GLPI : nom, contact et inventaire partiel qui complète', g1.name === 'PC-ATELIER' && g1.owner_contact_id === mine && r.status === 200 && said.memory === 32 * 1024 ** 3 && said.model === 'T14' && said.os === 'Debian 13', J([g1, said]));
    const wrong = [];
    for (const [p, b, t] of [[path.slice(0, -1) + (path.endsWith('0') ? '1' : '0'), buf(full)], [path.replace(`/${glpi}/`, `/${intune}/`), buf(full)], [path, Buffer.from('<REQUEST/>'), 'application/xml'], [path, Buffer.from('pas du zlib'), 'application/x-compress-zlib'],
      [path, buf(inv('PC-9', { hardware: { memory: 1 } }, { partial: true }))], [path, buf(inv('SW-1', {}, { itemtype: 'NetworkEquipment' }))], [path, buf({ action: 'deploy' })], [path, buf([1])]]) wrong.push((await post(p, b, t)).status);
    check(P + 'agent GLPI : mauvaise adresse, XML, corps illisible, partiel inconnu, autre matériel : refusés', J(wrong) === '[404,404,400,400,400,400,400,400]', J(wrong));
    r = await post(path, zlib.deflateSync(Buffer.alloc(60 * 1024 * 1024, 32)), 'application/x-compress-zlib');
    check(P + 'agent GLPI : une bombe de décompression est refusée', r.status === 400, J(r));
    r = await f('PUT', `/api/asset-sources/${glpi}`, { name: 'Agents', typeId, newSecret: true });
    check(P + 'agent GLPI : une nouvelle adresse coupe l\'ancienne', r.body.sources.find(x => x.id === glpi).url !== url && (await post(path, buf(full))).status === 404);
    const path2 = new URL(r.body.sources.find(x => x.id === glpi).url).pathname;
    await f('PUT', `/api/asset-sources/${glpi}`, { name: 'Agents', typeId, active: false });
    const off = (await post(path2, buf(full))).status;
    await f('PUT', `/api/asset-sources/${glpi}`, { name: 'Agents', typeId, active: true });
    await db('UPDATE guild_config SET assets_enabled = 0 WHERE id = 1');
    const closed = (await post(path2, buf(full))).status;
    await db('UPDATE guild_config SET assets_enabled = 1 WHERE id = 1');
    check(P + 'agent GLPI : source en pause ou parc coupé → rien n\'entre', off === 404 && closed === 404, J([off, closed]));
    await db('UPDATE asset_sightings SET seen_at = NOW() - INTERVAL 40 DAY WHERE asset_id = ?', [g1.id]);
    r = await f('GET', '/api/assets?unseen=1');
    check(P + 'le filtre « pas vu depuis 30 jours »', r.body.assets.some(x => x.id === g1.id) && !r.body.assets.some(x => x.name === 'Double 1'), J(r.body.assets.map(x => x.name)));
    r = await f('DELETE', `/api/asset-sources/${glpi}`);
    check(P + 'supprimer une source garde les éléments', r.status === 200 && !!(await asset(g1.id)) && (await f('GET', `/api/assets/${g1.id}`)).body.sightings.length === 0);
    check(P + 'numéros de série jamais remplis reconnus', ['Default string', '0', '00000000', 'None', 'System Serial Number', 'N/A', 'xxxxxxx', '', null].every(v => Src.goodSerial(v) === '') && ['5CG1234XYZ', 'PF-3ABCD', 'C02XK0AAJG5H', '1000200'].every(v => Src.goodSerial(v) === v));

    // ── Consumables ──
    const tk = (await db("INSERT INTO tickets (channel_id, owner_id, owner_tag, subject, status) VALUES ('conso-148', '200000000000000148', 'conso', 'Toner', 'open')")).insertId;
    const cb = [];
    for (const b of [{ name: '' }, { name: 'x', stock: -1 }, { name: 'x', stock: 1.5 }, { name: 'x', alertAt: 'dix' }]) cb.push((await f('POST', '/api/consumables', b)).status);
    r = await f('POST', '/api/consumables', { name: ' Toner  noir ', reference: 'TN-2420', stock: 3, alertAt: 1 });
    const toner = r.body?.id, move = (body, who = f) => who('POST', `/api/consumables/${toner}/moves`, body);
    check(C + 'création : champs vérifiés, stock de départ dans les mouvements', cb.every(x => x === 400) && r.body.name === 'Toner noir' && r.body.stock === 3 && r.body.moves.length === 1 && !r.body.low, J([cb, r.body]));
    check(C + 'le staff lit, sans « Répondre » il ne sort rien', (await s('GET', '/api/consumables')).body.consumables.some(x => x.id === toner) && (await move({ delta: -1 }, s)).status === 403);
    sent.length = 0;
    const rush = await Promise.all([1, 2, 3, 4, 5].map(() => move({ delta: -1, reason: 'imprimante', ticketId: tk })));
    r = await f('GET', `/api/consumables/${toner}`);
    check(C + 'cinq sorties au même instant pour trois en stock : trois passent, jamais sous zéro', rush.filter(x => x.status === 200).length === 3 && rush.filter(x => x.status === 409).length === 2 && r.body.stock === 0 && J(r.body.moves.slice(0, 3).map(m => m.stock).sort()) === '[0,1,2]' && r.body.moves[0].ticketId === tk, J([rush.map(x => x.status), r.body]));
    const low = () => sent.filter(x => x.title === 'Stock bas : Toner noir' && x.u === F).length;
    check(C + 'le seuil atteint prévient les fondateurs une seule fois', low() === 1, J(sent));
    await move({ delta: 5, reason: 'livraison' }); await move({ delta: -4 });
    check(C + 'rempli puis de nouveau bas : prévenu de nouveau', low() === 2, low());
    const mbad = [];
    for (const b of [{ delta: 0 }, { delta: 1.5 }, { delta: 'x' }, { delta: -1, ticketId: 99999999 }, { delta: 1000000 }]) mbad.push((await move(b)).status);
    check(C + 'quantités impossibles et ticket inconnu refusés', J(mbad) === '[400,400,400,404,409]', J(mbad));
    check(C + 'suppression', (await f('DELETE', `/api/consumables/${toner}`)).status === 200 && (await f('GET', `/api/consumables/${toner}`)).status === 404);

    // ── Review after an incident ──
    const inc = (await db("INSERT INTO incidents (title, message, created_by_id, created_by_tag, created_at) VALUES ('Panne 148', 'x', ?, 'F', NOW() - INTERVAL 3 HOUR)", [F])).insertId;
    const rv = `/api/incidents/${inc}/review`;
    check(R + 'pas de revue avant la résolution', (await f('GET', rv)).status === 409 && (await f('PUT', rv, { summary: 'x' })).status === 409);
    await db("INSERT INTO incident_updates (incident_id, kind, state, message, created_at) VALUES (?, 'update', 'identified', 'trouvé', NOW() - INTERVAL 150 MINUTE)", [inc]);
    await db("INSERT INTO incident_tickets (incident_id, ticket_id, owner_id) VALUES (?, ?, 'a'), (?, ?, 'a')", [inc, tk, inc, tk + 1000000]);
    await db('UPDATE incidents SET resolved_at = created_at + INTERVAL 2 HOUR WHERE id = ?', [inc]);
    r = await f('GET', rv);
    check(R + 'les chiffres viennent de l\'incident', J(r.body.figures) === J({ duration: 120, firstUpdate: 30, identified: 30, updates: 1, tickets: 2, members: 1 }), J(r.body));
    const pb = (await db("INSERT INTO problems (title, status) VALUES ('Routeur 148', 'open')").catch(() => ({ insertId: null }))).insertId;
    const noCause = (await f('PUT', rv, { summary: 'Le routeur a lâché', published: true })).status;
    r = await f('PUT', rv, { summary: 'Le routeur a lâché', impact: 'Tout le site', problemId: pb });
    const draft = (await s('GET', rv)).body;
    check(R + 'brouillon : pas publié sans cause, et invisible du reste du staff', noCause === 400 && r.status === 200 && r.body.published === false && draft?.published === false && draft.figures?.duration === 120 && draft.summary === undefined && (await s('PUT', rv, { summary: 'y' })).status === 403, J([noCause, r.body, draft]));
    r = await f('POST', `/api/incidents/${inc}/actions`, { title: 'Acheter un routeur de secours', ownerId: S, dueOn: day(1) });
    const act = r.body.actions?.[0];
    const abad = [(await f('POST', `/api/incidents/${inc}/actions`, { title: ' ' })).status, (await f('POST', `/api/incidents/${inc}/actions`, { title: 'x', dueOn: '2026-02-31' })).status, (await f('POST', `/api/incidents/${inc}/actions`, { title: 'x', ownerId: '999999999999999999' })).status, (await f('PATCH', `/api/incidents/${inc}/actions/99999999`, { done: true })).status];
    check(R + 'actions : responsable et échéance vérifiés', act?.ownerTag === 'Lecteur parc' && act.dueOn === day(1) && !act.late && J(abad) === '[400,400,400,404]', J([act, abad]));
    r = await f('PUT', rv, { cause: 'Alimentation usée', good: 'Annonce rapide', bad: 'Pas de secours', published: true });
    const pub = (await s('GET', rv)).body;
    check(R + 'publiée : lue par le staff, rien de perdu, problème lié', pub.published && pub.summary === 'Le routeur a lâché' && pub.cause === 'Alimentation usée' && pub.actions.length === 1 && (!pb || pub.problem?.id === pb), J(pub));
    sent.length = 0;
    const told = [await Rev.remind(db, G), await Rev.remind(db, G)];
    await db('UPDATE incident_actions SET due_on = ?, reminded_on = ? WHERE id = ?', [day(-9), day(-7), act.id]);
    told.push(await Rev.remind(db, G), await Rev.remind(db, G));
    const mineSent = sent.filter(x => x.u === S && x.title.includes('routeur de secours'));
    check(R + 'la personne chargée est prévenue la veille, puis chaque semaine de retard', mineSent.length === 2 && mineSent[1].body.startsWith('En retard'), J([told, mineSent]));
    r = await f('PATCH', `/api/incidents/${inc}/actions/${act.id}`, { done: true });
    await db('UPDATE incident_actions SET reminded_on = NULL WHERE id = ?', [act.id]);
    sent.length = 0; await Rev.remind(db, G);
    check(R + 'faite : plus de rappel', !!r.body.actions[0].doneAt && !r.body.actions[0].late && !sent.some(x => x.u === S), J(r.body.actions));
    check(R + 'supprimer une action', (await f('DELETE', `/api/incidents/${inc}/actions/${act.id}`)).body.actions.length === 0);
    await db('DELETE FROM incidents WHERE id = ?', [inc]);
    if (pb) await db('DELETE FROM problems WHERE id = ?', [pb]);
    await db('DELETE FROM tickets WHERE id = ?', [tk]);
  } finally {
    Src.http.fetch = realFetch; Src.http.wait = realWait; sse.sendToUser = realSend;
    await db('DELETE FROM grades WHERE id = ?', [grade]);
    await db('UPDATE guild_config SET assets_enabled = ? WHERE id = 1', [cfg.assets_enabled]);
  }
};
