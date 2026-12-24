// v19.4: what waits in the inventory, repairs, leaving it, history before → after (utils/assetAttention.js,
// assetLife.js)
module.exports.testAssetLife = async function testAssetLife({ check, req, app, db, G, sessions, mkSession }) {
  const A = 'parc v19.4, à traiter : ', V = 'parc v19.4, vie : ', J = JSON.stringify;
  const F = '100000000000000001', S = '100000000000001941', R = '100000000000001942';
  const grade = async (name, perms) => { const id = (await db('INSERT INTO grades (name) VALUES (?)', [name])).insertId; for (const p of perms) await db('INSERT INTO grade_permissions VALUES (?, ?)', [id, p]); return id; };
  const writer = await grade('Vie écrit', ['view_tickets', 'reply_ticket']), reader = await grade('Vie lu', ['view_tickets']), hidden = await grade('Vie caché', []);
  for (const [u, name, g] of [[S, 'Atelier', writer], [R, 'Regard', reader]]) {
    await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, 'support')", [u, name]);
    await db("INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, 'x', 'x')", [u, g]);
  }
  await mkSession('LF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('LS', { user: { id: S, username: 'Atelier', role: 'support' }, currentGuildId: G });
  await mkSession('LR', { user: { id: R, username: 'Regard', role: 'support' }, currentGuildId: G });
  const as = sid => (m, p, body, query) => req(m, p, { sid: sessions[sid], body, query });
  const f = as('LF'), s = as('LS'), r = as('LR');
  const [cfg] = await db('SELECT assets_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET assets_enabled = 1 WHERE id = 1');
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const org = (await db("INSERT INTO organizations (name) VALUES ('Orga v194')")).insertId;
  const zoe = (await db("INSERT INTO contacts (display_name, email) VALUES ('Zoé V194', 'zoe@v194.test')")).insertId;
  const type = (await f('POST', '/api/assets/types', { name: 'Poste v194', fields: [{ label: 'Système', type: 'choice', options: ['Windows', 'Linux'] }, { label: 'Disque', type: 'text' }] })).body.id;
  const bare = (await f('POST', '/api/assets/types', { name: 'Serveur v194', fields: [], ownerRule: 'none' })).body.id;
  const mk = async (name, more = {}) => (await s('POST', '/api/assets', { typeId: type, name, ownerOrgId: org, ...more })).body.id;
  // What waits, of the elements of this test only
  const mine = async (kind, sess = r) => ((await sess('GET', `/api/assets/attention/${kind}`)).body.items || []).filter(x => /V194/.test(x.name)).map(x => x.name.slice(5)).sort().join();
  const tickets = [], stock = [], sources = [];
  let x;
  try {
    // ── What waits ──
    const late = await mk('V194-garantie-finie', { warrantyEndsOn: day(-12) });
    await mk('V194-garantie-loin', { warrantyEndsOn: day(200) });
    await mk('V194-support', { supportEndsOn: day(10) });
    const lic = await mk('V194-licence', { licenceExpiresOn: day(5), seats: 1 });
    await mk('V194-retire', { warrantyEndsOn: day(-3), status: 'retired' });
    const alone = await mk('V194-seul', { ownerOrgId: null });
    await mk('V194-serveur', { ownerOrgId: null, typeId: bare });
    const lent = await mk('V194-prete', { loanable: true, status: 'in_stock' });
    await mk('V194-double-1', { serial: 'V194-SN' }); await mk('V194-double-2', { serial: 'V194-SN' });
    await s('POST', `/api/assets/${lic}/assignments`, { kind: 'contact', ref: zoe }); await s('POST', `/api/assets/${lic}/assignments`, { kind: 'asset', ref: alone });
    await s('POST', `/api/assets/${lent}/hand-over`, { contactId: zoe, dueOn: day(2) });
    await db('UPDATE asset_loans SET starts_on = ?, due_on = ? WHERE asset_id = ?', [day(-9), day(-2), lent]);
    await db("INSERT INTO contracts (organization_id, name, kind, starts_on, ends_on, alert_days, auto_renew) VALUES (?, 'V194-contrat', 'unlimited', ?, ?, 30, 0), (?, 'V194-reconduit', 'unlimited', ?, ?, 30, 1)", [org, day(-300), day(9), org, day(-300), day(9)]);
    stock.push((await s('POST', '/api/consumables', { name: 'V194-toner', stock: 1, alertAt: 2 })).body.id, (await s('POST', '/api/consumables', { name: 'V194-cables', stock: 9, alertAt: 2 })).body.id);
    sources.push((await db("INSERT INTO asset_sources (name, kind, type_id, settings, last_error) VALUES ('V194-source', 'glpi', ?, 'x', 'Panne')", [type])).insertId);
    await db('INSERT INTO asset_sightings (source_id, external_id, asset_id, data, seen_at) VALUES (?, ?, ?, ?, NOW() - INTERVAL 40 DAY)', [sources[0], 'v194', late, '{}']);
    const got = {};
    for (const k of ['warranty', 'support', 'licence', 'seats', 'owner', 'loan_late', 'serial', 'contract', 'stock', 'unseen']) got[k] = await mine(k);
    check(A + 'chaque sujet trouve les siens, et eux seuls', J(got) === J({ warranty: 'garantie-finie', support: 'support', licence: 'licence', seats: 'licence', owner: 'seul', loan_late: 'prete', serial: 'double-1,double-2', contract: 'contrat', stock: 'toner', unseen: 'garantie-finie' }), J(got));
    x = await r('GET', '/api/assets/attention');
    const asF = await f('GET', '/api/assets/attention');
    check(A + 'la vue d\'ensemble compte tout ; les sources en panne seulement pour qui les règle', x.status === 200 && x.body.total === x.body.groups.reduce((n, g) => n + g.total, 0) && x.body.groups.every(g => g.items.length > 0 && g.items.length <= 5) && !x.body.groups.some(g => g.kind === 'source')
      && asF.body.groups.some(g => g.kind === 'source') && (await r('GET', '/api/assets/attention/source')).status === 404 && await mine('source', f) === 'source', J(x.body.groups?.map(g => [g.kind, g.total])));
    await f('PUT', `/api/assets/types/${bare}`, { name: 'Serveur v194', fields: [], ownerRule: 'person' });
    const strict = await mine('owner'), kept = (await f('PUT', `/api/assets/types/${bare}`, { name: 'Serveur v194', fields: [] })).body.types.find(t => t.id === bare).ownerRule;
    check(A + 'le type dit si quelqu\'un doit avoir l\'élément', strict === 'serveur,seul' && kept === 'person' && (await f('PUT', `/api/assets/types/${bare}`, { name: 'Serveur v194', ownerRule: 'x' })).status === 400, J([strict, kept]));

    // Set aside, until the value changes
    const no = [(await r('POST', `/api/assets/attention/warranty/${late}/aside`, {})).status, (await s('POST', '/api/assets/attention/warranty/99999999/aside', {})).status, (await s('POST', '/api/assets/attention/constructor/1/aside', {})).status, (await s('POST', `/api/assets/attention/source/${sources[0]}/aside`, {})).status, (await s('POST', `/api/assets/attention/warranty/${late}/aside`, { days: 4000 })).status];
    x = await s('POST', `/api/assets/attention/warranty/${late}/aside`, {});
    const gone = await mine('warranty'), list = (await r('GET', '/api/assets/attention/aside')).body.items.filter(i => i.ref === late);
    await s('PATCH', `/api/assets/${late}`, { warrantyEndsOn: day(3) });
    const again = await mine('warranty');
    check(A + 'une ligne mise de côté revient quand la date change', J(no) === '[403,404,404,404,400]' && x.status === 200 && gone === '' && list.length === 1 && list[0].by === 'Atelier' && again === 'garantie-finie', J([no, x.status, gone, list, again]));
    await s('POST', `/api/assets/attention/owner/${alone}/aside`, { days: 30 });
    const off = await mine('owner');
    await db('UPDATE asset_set_aside SET until_on = CURDATE() WHERE kind = ? AND ref = ?', ['owner', alone]);
    const back = await mine('owner');
    await s('POST', `/api/assets/attention/owner/${alone}/aside`, {});
    const undo = await s('DELETE', `/api/assets/attention/owner/${alone}/aside`);
    check(A + 'mise de côté pour un temps, ou reprise à la main', off === 'serveur' && back === 'serveur,seul' && undo.status === 200 && await mine('owner') === 'serveur,seul', J([off, back, undo.status]));

    // ── Repairs ──
    const pc = await mk('V194-pc', { fields: { systeme: 'Windows', disque: 'ancien secret' } });
    const tk = async (vis = null) => { const { insertId } = await db("INSERT INTO tickets (channel_id, owner_id, owner_tag, subject, status, visibility_grade_id) VALUES (?, '200000000000001941', 'v194', 'Écran noir', 'open', ?)", [`v194-${tickets.length}`, vis]); tickets.push(insertId); return insertId; };
    const shown = await tk(), secret = await tk(hidden);
    await s('POST', `/api/assets/${pc}/hand-over`, { contactId: zoe });
    const bad = [(await r('POST', `/api/assets/${pc}/repair`, { reason: 'x' })).status, (await s('POST', `/api/assets/${pc}/repair`, {})).status, (await s('POST', `/api/assets/${pc}/repair`, { reason: 'x', expectedOn: day(-1) })).status, (await s('POST', `/api/assets/${pc}/repair`, { reason: 'x', ticketId: secret })).status, (await s('POST', `/api/assets/${lent}/repair`, { reason: 'x' })).status];
    x = await s('POST', `/api/assets/${pc}/repair`, { reason: 'Écran cassé', provider: 'SAV Dell', reference: 'RMA-1', expectedOn: day(4), ticketId: shown });
    check(V + 'en réparation : la panne, le réparateur, le retour prévu et le ticket ; la personne le garde', J(bad) === '[403,400,400,404,409]' && x.status === 200 && x.body.status === 'maintenance' && x.body.ownerContactId === zoe && x.body.repair?.provider === 'SAV Dell' && x.body.repair.expectedOn === day(4) && x.body.linked.tickets.some(t => t.id === shown && t.linkedAt)
      && x.body.history[0].changes.réparation === 'Écran cassé', J([bad, x.status, x.body.repair, x.body.history?.[0]]));
    const twice = (await s('POST', `/api/assets/${pc}/repair`, { reason: 'encore' })).status, calm = await mine('repair');
    await db('UPDATE asset_repairs SET expected_on = ? WHERE asset_id = ?', [day(-1), pc]);
    const slow = await mine('repair');
    x = await s('POST', `/api/assets/${pc}/repaired`, { outcome: 'fixed', cost: 89.5, note: 'Dalle changée' });
    check(V + 'retour en retard signalé ; réparé, il revient en service chez la personne', twice === 409 && calm === '' && slow === 'pc' && x.status === 200 && x.body.status === 'in_use' && x.body.repair === null && x.body.repairs[0].outcome === 'fixed' && x.body.repairs[0].cost === 89.5 && x.body.repairs[0].returnedOn === day(0), J([twice, calm, slow, x.body.repairs]));
    await s('POST', `/api/assets/${pc}/repair`, { reason: 'Clavier' });
    await s('PATCH', `/api/assets/${pc}`, { status: 'in_use' });
    const [closed] = await db('SELECT returned_on, outcome FROM asset_repairs WHERE asset_id = ? ORDER BY id DESC LIMIT 1', [pc]);
    await db('UPDATE asset_repairs SET ticket_id = ? WHERE asset_id = ?', [secret, pc]);
    const [hid, full] = [(await r('GET', `/api/assets/${pc}`)).body.repairs, (await f('GET', `/api/assets/${pc}`)).body.repairs];
    check(V + 'changer le statut à la main ferme la réparation ; un ticket caché ne se voit pas', closed.outcome === 'closed' && !!closed.returned_on && hid.every(p => p.ticketId === null) && full.some(p => p.ticketId === secret), J([closed, hid.map(p => p.ticketId)]));

    // ── Before → after ──
    x = await s('PATCH', `/api/assets/${pc}`, { location: 'Lyon', ownerOrgId: null, fields: { systeme: 'Linux', disque: 'nouveau secret' } });
    const h = x.body.history[0];
    check(V + 'l\'historique dit avant et après, par champ, sans recopier un texte libre', h.before?.lieu === null && h.changes.lieu === 'Lyon' && h.before.organisation === 'Orga v194' && J(h.before.champs) === J([{ label: 'Système', from: 'Windows', to: 'Linux' }, { label: 'Disque' }]) && !J(x.body.history).includes('secret'), J(h));
    check(V + 'depuis quand la personne l\'a', !!x.body.ownerSince && !!x.body.statusSince && (await r('GET', `/api/assets/${pc}/history`, undefined, { offset: 1 })).body.history.length === x.body.history.length - 1, J([x.body.ownerSince, x.body.statusSince]));

    // ── Leaving ──
    await s('POST', `/api/assets/${lic}/assignments`, { kind: 'asset', ref: pc });
    const app1 = await mk('V194-appli'); await s('POST', `/api/assets/${app1}/relations`, { to: pc, kind: 'installed_on' });
    const plan = (await r('GET', `/api/assets/${pc}/retire`)).body;
    check(V + 'avant la sortie : licences libérées et éléments qui en dépendent', plan.loan === false && plan.licences.map(l => l.id).join() === String(lic) && plan.dependents.map(d => d.name).join() === 'V194-appli', J(plan));
    const wrong = [(await r('POST', `/api/assets/${pc}/retire`, { reason: 'sold' })).status, (await s('POST', `/api/assets/${pc}/retire`, { reason: 'perdu' })).status, (await s('POST', `/api/assets/${pc}/retire`, { reason: 'sold', on: day(2) })).status, (await s('POST', `/api/assets/${lent}/retire`, { reason: 'sold' })).status];
    x = await s('POST', `/api/assets/${pc}/retire`, { reason: 'sold', on: day(-1), note: 'Repris par le vendeur' });
    const seats = await db("SELECT 1 FROM asset_assignments WHERE kind = 'asset' AND ref = ?", [String(pc)]);
    check(V + 'sorti du parc : motif, date, plus de propriétaire ni de licence', J(wrong) === '[403,400,400,409]' && x.status === 200 && x.body.status === 'retired' && x.body.retiredOn === day(-1) && x.body.retiredReason === 'sold' && x.body.retiredNote === 'Repris par le vendeur' && x.body.ownerContactId === null && seats.length === 0
      && x.body.history[0].changes.sortie === 'sold' && x.body.history[0].changes['contact avant'] === 'Zoé V194', J([wrong, x.body.retiredOn, x.body.history?.[0], seats.length]));
    x = await s('PATCH', `/api/assets/${pc}`, { status: 'in_stock' });
    check(V + 'remis dans le parc : le motif et la date partent', x.body.status === 'in_stock' && x.body.retiredOn === null && x.body.retiredReason === null, J([x.body.status, x.body.retiredOn]));
    await s('POST', `/api/assets/${pc}/repair`, { reason: 'Carte mère' });
    x = await s('POST', `/api/assets/${pc}/repaired`, { outcome: 'unfixed', retire: true, note: 'Trop cher' });
    check(V + 'irréparable : la réparation se ferme et l\'élément sort, en une fois', x.status === 200 && x.body.status === 'retired' && x.body.retiredReason === 'broken' && x.body.repairs[0].outcome === 'unfixed', J([x.status, x.body.status, x.body.repairs?.[0]]));

    // ── Several at once ──
    const [b1, b2] = [await mk('V194-lot-1'), await mk('V194-lot-2')];
    const bulk = async (action, value) => { const y = await s('POST', '/api/assets/bulk', { ids: [b1, b2, lent], action, value }); return `${y.status}:${y.body.done}:${y.body.errors?.length}`; };
    const lots = [await bulk('repair', { reason: 'Rappel du fabricant' }), await bulk('warranty', day(90)), await bulk('organization', null), await bulk('organization', 99999999), await bulk('retire', { reason: 'recycled' }), await bulk('retire', 'x')];
    const after = await db('SELECT DISTINCT status, retired_reason, owner_org_id FROM assets WHERE id IN (?)', [[b1, b2]]);
    check(V + 'réparation, garantie, organisation et sortie en lot, le prêté refusé', J(lots) === J(['200:2:1', '200:3:0', '200:3:0', '400:undefined:undefined', '200:2:1', '200:0:3']) && J(after) === J([{ status: 'retired', retired_reason: 'recycled', owner_org_id: null }]), J([lots, after]));
    const log = (await db("SELECT DISTINCT action FROM audit_log WHERE actor_id = ? AND action LIKE 'asset\\_%'", [S])).map(l => l.action);
    check(V + 'chaque geste est au journal', ['asset_repair', 'asset_repaired', 'asset_retire', 'asset_set_aside'].every(a => log.includes(a)), J(log));
  } finally {
    if (tickets.length) await db('DELETE FROM tickets WHERE id IN (?)', [tickets]);
    if (sources.length) await db('DELETE FROM asset_sources WHERE id IN (?)', [sources]);
    if (stock.length) await db('DELETE FROM consumables WHERE id IN (?)', [stock]);
    await db('DELETE FROM asset_set_aside');
    await db('DELETE FROM contracts WHERE organization_id = ?', [org]);
    await db('DELETE FROM assets WHERE type_id IN (?)', [[type, bare]]);
    await db('DELETE FROM asset_types WHERE id IN (?)', [[type, bare]]);
    await db('DELETE FROM contacts WHERE id = ?', [zoe]);
    await db('DELETE FROM organizations WHERE id = ?', [org]);
    await db('UPDATE guild_config SET assets_enabled = ? WHERE id = 1', [cfg.assets_enabled]);
    for (const u of [S, R]) { await db('DELETE FROM user_grades WHERE user_id = ?', [u]); await db('DELETE FROM dashboard_users WHERE user_id = ?', [u]); }
    await db('DELETE FROM grade_permissions WHERE grade_id IN (?)', [[writer, reader, hidden]]);
    await db('DELETE FROM grades WHERE id IN (?)', [[writer, reader, hidden]]);
  }
};
