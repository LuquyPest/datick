// v15.3: inventory, objects and contacts as lists cut by the server and record pages
module.exports.testInventoryLists = async function testInventoryLists({ check, req, app, db, G, sessions, mkSession }) {
  const P = 'parc v15.3: ', O = 'objets v15.3: ', C = 'contacts v15.3: ';
  const F = '100000000000000001', S = '100000000000000531', R = '100000000000000532', J = JSON.stringify;
  const grade = async (name, perms) => { const id = (await db('INSERT INTO grades (name) VALUES (?)', [name])).insertId; for (const p of perms) await db('INSERT INTO grade_permissions VALUES (?, ?)', [id, p]); return id; };
  const writer = await grade('Parc écrit', ['view_tickets', 'reply_ticket']), reader = await grade('Parc lu', ['view_tickets']), other = await grade('Parc caché', []);
  for (const [u, name, g] of [[S, 'Prêteuse', writer], [R, 'Lecteur', reader]]) {
    await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, 'support')", [u, name]);
    await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [u, g]);
  }
  await mkSession('V3F', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('V3S', { user: { id: S, username: 'Prêteuse', role: 'support' }, currentGuildId: G });
  await mkSession('V3R', { user: { id: R, username: 'Lecteur', role: 'support' }, currentGuildId: G });
  const as = sid => (m, p, body, query) => req(m, p, { sid: sessions[sid], body, query });
  const f = as('V3F'), s = as('V3S'), r = as('V3R');
  const [cfg] = await db('SELECT assets_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET assets_enabled = 1 WHERE id = 1');
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const org = (await db("INSERT INTO organizations (name) VALUES ('Zeta v153')")).insertId;
  const nadia = (await db("INSERT INTO contacts (display_name, email) VALUES ('Nadia V153', 'nadia@v153.test')")).insertId;
  const type = (await db('INSERT INTO asset_types (name, fields) VALUES (?, ?)', ['Poste v153', J([{ key: 'systeme', label: 'Système', type: 'choice', options: ['Windows', 'Linux'] }, { key: 'ram', label: 'Ram', type: 'number' }])])).insertId;
  const ids = [];
  const objTypes = [], tickets = [];
  try {
    for (const a of [{ name: 'V153-A', location: 'Lyon', warrantyEndsOn: '2031-05-01', fields: { systeme: 'Linux', ram: 16 } }, { name: 'V153-B', location: 'Brest', ownerOrgId: org, loanable: true, status: 'in_stock' }, { name: 'V153-C', serial: 'C-9' }]) ids.push((await f('POST', '/api/assets', { typeId: type, ...a })).body.id);
    const [a, b, c] = ids;
    const list = async query => { const x = await r('GET', '/api/assets', undefined, { type, ...query }); return [x.body.total, x.body.assets?.map(y => y.name.slice(-1)).join('')]; };

    // ── The list ──
    const orders = [await list({ sort: 'location', dir: 'asc' }), await list({ sort: 'location', dir: 'desc' }), await list({ sort: 'ends' }), await list({ sort: 'name', dir: 'desc' }), await list({ sort: 'a.id; DROP', limit: '1', offset: '1' })];
    check(P + 'tri par le serveur, lignes sans valeur à la fin, une page à la fois', J(orders) === J([[3, 'BAC'], [3, 'ABC'], [3, 'ABC'], [3, 'CBA'], [3, 'B']]), J(orders));
    const codes = [];
    for (const [url, keys] of [['assets', 'name type status serial location owner organization ends cost updated number'], ['objects', 'name contact organization created updated number'], ['profiles', 'name email organization tickets open last']])
      for (const sort of keys.split(' ')) codes.push((await r('GET', `/api/${url}`, undefined, { sort, dir: 'desc' })).status);
    check('listes v15.3: chaque colonne se trie sans erreur', codes.length === 23 && codes.every(k => k === 200), J(codes));
    const found = [await list({ organization: 'aucune' }), await list({ organization: org }), await list({ q: 'zeta v153' }), await list({ q: `#${c}` })];
    check(P + 'filtre sans organisation, recherche par organisation et par numéro', J(found) === J([[2, 'AC'], [1, 'B'], [1, 'B'], [1, 'C']]), J(found));

    // ── One value at a time ──
    let x = await s('PATCH', `/api/assets/${a}`, { fields: { systeme: 'Windows' } });
    check(P + 'un champ du type changé, les autres gardés', x.status === 200 && J(x.body.fields) === J({ systeme: 'Windows', ram: 16 }) && x.body.location === 'Lyon', J([x.status, x.body.fields]));
    x = await s('PATCH', `/api/assets/${a}`, { warrantyEndsOn: '2031-05-01' });
    const n = (await db('SELECT COUNT(*) AS n FROM asset_history WHERE asset_id = ?', [a]))[0].n;
    check(P + 'une date identique n\'écrit rien à l\'historique', x.status === 200 && Number(n) === 2, String(n));
    const bad = [(await s('PATCH', `/api/assets/${a}`, { ownerContactId: 99999999 })).status, (await r('PATCH', `/api/assets/${a}`, { location: 'x' })).status, (await r('POST', '/api/assets/bulk', { ids: [a], action: 'status', value: 'retired' })).status, (await r('POST', `/api/assets/${a}/hand-over`, { contactId: nadia })).status, (await r('POST', `/api/assets/${a}/take-back`)).status, (await s('PATCH', '/api/assets/99999999', { location: 'x' })).status];
    check(P + 'refus : contact inconnu, lecteur, élément inconnu', J(bad) === J([400, 403, 403, 403, 403, 404]), J(bad));

    // ── Handing over, giving back ──
    x = await s('POST', `/api/assets/${a}/hand-over`, { contactId: nadia });
    check(P + 'remis pour de bon : la personne en devient propriétaire', x.status === 200 && x.body.ownerContactName === 'Nadia V153' && x.body.status === 'in_use' && x.body.loan === null && x.body.history[0].changes.contact === 'Nadia V153', J([x.status, x.body.history?.[0]]));
    check(P + 'l\'historique en base garde un numéro, pas un nom', !(await db('SELECT changes FROM asset_history WHERE asset_id = ?', [a])).some(h => J(h.changes).includes('Nadia')));
    const byOwner = await list({ q: 'nadia@v153' });
    x = await s('POST', `/api/assets/${a}/take-back`);
    check(P + 'rendu : plus de propriétaire, en stock, l\'ancien à l\'historique', byOwner[1] === 'A' && x.status === 200 && x.body.ownerContactId === null && x.body.status === 'in_stock' && x.body.history[0].changes['contact avant'] === 'Nadia V153', J([byOwner, x.body.status, x.body.history?.[0]]));
    const twice = await s('POST', `/api/assets/${a}/take-back`);
    x = await s('POST', `/api/assets/${b}/hand-over`, { staffId: S, dueOn: day(5) });
    const seen = (await r('GET', '/api/assets', undefined, { type, q: 'V153-B' })).body.assets[0].loan;
    check(P + 'remis en prêt à un membre de l\'équipe, visible dans la liste', twice.status === 409 && x.status === 200 && x.body.loan?.person === 'Prêteuse' && seen?.dueOn === day(5) && seen.late === false, J([twice.status, x.status, x.body.loan, seen]));
    const [again, noDate] = [await s('POST', `/api/assets/${b}/hand-over`, { contactId: nadia }), await s('POST', `/api/assets/${c}/hand-over`, { staffId: S })];
    x = await s('POST', `/api/assets/${b}/take-back`, { maintenance: true });
    const [loan] = await db('SELECT returned_at FROM asset_loans WHERE asset_id = ?', [b]);
    check(P + 'un élément prêté ne se remet pas ; son retour ferme le prêt', again.status === 409 && noDate.status === 400 && x.body.loan === null && x.body.status === 'maintenance' && !!loan.returned_at && x.body.ownerOrgId === org, J([again.status, noDate.status, x.body.status, loan]));

    // ── Several at once ──
    x = await s('POST', '/api/assets/bulk', { ids: [a, b, c, a, 99999999], action: 'person', value: nadia });
    check(P + 'plusieurs remis à la fois, les refus nommés', x.status === 200 && x.body.done === 2 && x.body.errors.map(e => e.name).join() === `V153-B,#99999999`, J(x.body));
    const back = await s('POST', '/api/assets/bulk', { ids: [a, c], action: 'return' }), place = await s('POST', '/api/assets/bulk', { ids, action: 'location', value: 'Nantes' }), st = await s('POST', '/api/assets/bulk', { ids, action: 'status', value: 'in_use' });
    const rows = await db('SELECT DISTINCT location, status, owner_contact_id FROM assets WHERE id IN (?)', [ids]);
    check(P + 'rendre, lieu et statut en lot', [back, place, st].map(y => y.body.done).join() === '2,3,3' && rows.length === 1 && rows[0].location === 'Nantes' && rows[0].status === 'in_use' && rows[0].owner_contact_id === null, J([back.body, place.body, st.body, rows]));
    const wrong = [];
    for (const y of [{ ids: [], action: 'return' }, { ids, action: 'status', value: 'perdu' }, { ids, action: 'effacer' }, { ids, action: 'constructor' }, { ids: Array.from({ length: 501 }, (_, i) => i + 1), action: 'return' }]) wrong.push((await s('POST', '/api/assets/bulk', y)).status);
    const log = await db("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'asset_bulk' AND actor_id = ?", [S]);
    check(P + 'lot refusé s\'il n\'a pas de sens ; les autres sont au journal', wrong.join() === '400,400,400,400,400' && Number(log[0].n) === 4, J([wrong, log]));

    // ── The map: a needs b, b needs c ──
    await s('POST', `/api/assets/${a}/relations`, { to: b, kind: 'depends_on' });
    await s('POST', `/api/assets/${b}/relations`, { to: c, kind: 'installed_on' });
    const levels = async id => (await r('GET', `/api/assets/${id}/map`)).body, m1 = await levels(a), m2 = await levels(b);
    const flat = m => m.nodes.map(z => `${z.name.slice(-1)}${z.level}`).join();
    check(P + 'la carte : ce dont il a besoin, et ce qui a besoin de lui', flat(m1) === 'A0,B1,C2' && flat(m2) === 'A-1,B0,C1' && m1.edges.length === 2 && m1.more === false && (await r('GET', '/api/assets/99999999/map')).status === 404, J([m1, m2]));

    // ── Objects ──
    const ot = (await f('POST', '/api/objects/types', { name: 'Colis v153', plural: 'Colis v153', fields: [{ label: 'Poids', type: 'number' }, { label: 'État', type: 'choice', options: 'Prêt, Parti' }, { label: 'Fragile', type: 'checkbox' }] })).body.id;
    objTypes.push(ot);
    for (const y of [{ name: 'X1', fields: { poids: 9, etat: 'Prêt', fragile: true } }, { name: 'X2', fields: { poids: 100, etat: 'Parti' }, organizationId: org }, { name: 'X3', fields: {} }]) await s('POST', '/api/objects', { typeId: ot, ...y });
    const objs = async query => { const y = await r('GET', '/api/objects', undefined, { type: ot, ...query }); return `${y.body.total}:${y.body.objects?.map(z => z.name).join()}`; };
    const got = [await objs({ sort: 'f_poids', dir: 'desc' }), await objs({ sort: 'f_poids' }), await objs({ f_etat: 'Parti' }), await objs({ f_fragile: 'oui' }), await objs({ f_fragile: 'non' }), await objs({ organization: 'aucune' }), await objs({ f_inconnu: 'x', sort: 'f_inconnu' })];
    check(O + 'tri (nombres compris) et filtres sur les champs du type', J(got) === J(['3:X2,X1,X3', '3:X1,X2,X3', '1:X2', '1:X1', '2:X2,X3', '2:X1,X3', '3:X1,X2,X3']), J(got));

    // ── Contacts ──
    const mk = async (owner, tag, status, vis = null) => { const { insertId } = await db('INSERT INTO tickets (channel_id, owner_id, owner_tag, subject, status, visibility_grade_id) VALUES (?, ?, ?, ?, ?, ?)', [`v153-${tickets.length}`, owner, tag, 'v153', status, vis]); tickets.push(insertId); };
    const [m, w, h] = ['mail:0000000000000000000v1531', 'mail:0000000000000000000v1532', 'mail:0000000000000000000v1533'].map(v => v.replace('v', 'a'));
    await mk(m, 'Alpha v153', 'open'); await mk(m, 'Alpha v153', 'open'); await mk(w, 'Beta v153', 'closed'); await mk(h, 'Gamma v153', 'open', other);
    const { sync } = app('./utils/contacts');
    await sync(db, { force: true });
    await s('PUT', `/api/profiles/${m}/organization`, { organizationId: org });
    const dir = async query => { const y = await r('GET', '/api/profiles', undefined, { q: 'v153', limit: '50', ...query }); return `${y.body.total}:${y.body.members?.map(z => z.tag.split(' ')[0]).join()}`; };
    const seenC = [await dir({ sort: 'name', dir: 'asc' }), await dir({ sort: 'tickets', dir: 'asc' }), await dir({ sort: 'organization', dir: 'asc' }), await dir({ sort: 'open' }), await dir({ open: 'oui' }), await dir({ open: 'non' }), await dir({ organization: org }), await dir({ organization: 'aucune' }), await dir({ kind: 'discord' }), await dir({ sort: 'name', dir: 'asc', limit: '1', offset: '1' })];
    check(C + 'tri, filtres et pages, sans les tickets cachés au lecteur', J(seenC) === J(['2:Alpha,Beta', '2:Beta,Alpha', '2:Alpha,Beta', '2:Alpha,Beta', '1:Alpha', '1:Beta', '1:Alpha', '1:Beta', '0:', '2:Beta']), J(seenC));
    await s('PATCH', `/api/profiles/${m}/contact`, { notes: 'secret de la fiche' });
    await db("INSERT INTO audit_log (actor_id, actor_tag, action, target_type, target_id) VALUES ('1', 'F', 'ticket_open_staff', 'user', ?)", [m]);
    x = await r('GET', `/api/profiles/${m}/activity`);
    check(C + 'activité : les changements de la fiche, sans détail ni ticket', x.status === 200 && x.body.some(e => e.action === 'contact_update') && x.body.some(e => e.action === 'contact_organization') && !x.body.some(e => e.action === 'ticket_open_staff') && !J(x.body).includes('secret'), J(x.body));
  } finally {
    if (tickets.length) {
      const owners = (await db('SELECT DISTINCT owner_id FROM tickets WHERE id IN (?)', [tickets])).map(t => t.owner_id);
      await db('DELETE FROM tickets WHERE id IN (?)', [tickets]);
      await db('DELETE FROM contacts WHERE seed IN (?)', [owners]);
    }
    for (const t of objTypes) { await db('DELETE FROM custom_objects WHERE type_id = ?', [t]); await db('DELETE FROM object_types WHERE id = ?', [t]); }
    await db('DELETE FROM assets WHERE type_id = ?', [type]);
    await db('DELETE FROM asset_types WHERE id = ?', [type]);
    await db('DELETE FROM contacts WHERE id = ?', [nadia]);
    await db('DELETE FROM organizations WHERE id = ?', [org]);
    await db('UPDATE guild_config SET assets_enabled = ? WHERE id = 1', [cfg.assets_enabled]);
    for (const u of [S, R]) { await db('DELETE FROM user_grades WHERE user_id = ?', [u]); await db('DELETE FROM dashboard_users WHERE user_id = ?', [u]); }
    await db('DELETE FROM grade_permissions WHERE grade_id IN (?)', [[writer, reader, other]]);
    await db('DELETE FROM grades WHERE id IN (?)', [[writer, reader, other]]);
  }
};
