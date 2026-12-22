// Equipment loans (v14.2, utils/assetLoans.js) and blocked periods of the changes (utils/changeBlackouts.js)
module.exports.testItsmLoans = async function testItsmLoans({ check, req, app, db, G, sessions, mkSession }) {
  const P = 'prêts v14.2: ', B = 'périodes bloquées v14.2: ';
  const F = '100000000000000001', S = '100000000000000094';
  const Loans = app('./utils/assetLoans'), Contacts = app('./utils/contacts');
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const [cfg] = await db('SELECT assets_enabled, changes_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET assets_enabled = 1, changes_enabled = 1 WHERE id = 1');
  await mkSession('PLF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'Lecteur prêts', 'support') ON DUPLICATE KEY UPDATE role = 'support'", [S]);
  await mkSession('PLS', { user: { id: S, username: 'Lecteur prêts', role: 'support' }, currentGuildId: G });
  const f = (m, p, body) => req(m, p, { sid: sessions.PLF, body }), s = (m, p, body) => req(m, p, { sid: sessions.PLS, body });
  let r;

  const typeId = (await db("INSERT INTO asset_types (name) VALUES ('Prêtable')")).insertId;
  const mk = async (name, loanable = 1) => (await db("INSERT INTO assets (type_id, name, status, loanable) VALUES (?, ?, 'in_stock', ?)", [typeId, name, loanable])).insertId;
  const pc = await mk('Portable de prêt'), fixed = await mk('Serveur fixe', 0);
  const contact = async name => (await db('INSERT INTO contacts (display_name, email) VALUES (?, ?)', [name, `${name.toLowerCase()}@pret.test`])).insertId;
  const ana = await contact('Anapret'), bob = await contact('Bobpret');
  const status = async id => (await db('SELECT status FROM assets WHERE id = ?', [id]))[0].status;
  const lend = (id, body, who = f) => who('POST', `/api/assets/${id}/loans`, body);

  // ── What is refused ──
  const bad = [];
  for (const body of [{ contactId: ana }, { contactId: ana, dueOn: '2026-13-45' }, { contactId: ana, startsOn: day(3), dueOn: day(1) }, { contactId: ana, startsOn: day(-9), dueOn: day(-3) }, { dueOn: day(3) },
    { contactId: 99999999, dueOn: day(3) }, { staffId: '999999999999999999', dueOn: day(3) }, { contactId: ana, dueOn: day(900) }, { contactId: ana, startsOn: day(2), dueOn: day(4), handOver: true }]) bad.push((await lend(pc, body)).status);
  check(P + 'dates impossibles, personne absente ou inconnue : refusées', bad.every(x => x === 400), JSON.stringify(bad));
  check(P + 'un élément qui ne se prête pas est refusé', (await lend(fixed, { contactId: ana, dueOn: day(3) })).status === 400);
  check(P + 'élément inconnu → 404', (await lend(99999999, { contactId: ana, dueOn: day(3) })).status === 404);
  const refused = [(await lend(pc, { contactId: ana, dueOn: day(3) }, s)).status, (await s('GET', '/api/assets/loans/people?q=pret')).status, (await s('GET', '/api/assets/loans')).status];
  check(P + 'sans la permission Répondre : lire oui, prêter et chercher une personne non', JSON.stringify(refused) === '[403,403,200]', JSON.stringify(refused));
  r = await lend(pc, { contactId: ana, dueOn: day(3), ticketId: 99999999 });
  check(P + 'un ticket inconnu est refusé', r.status === 404, r.status);

  // ── Hand over, conflicts, return ──
  r = await lend(pc, { contactId: ana, startsOn: day(0), dueOn: day(5), note: '  chargeur   inclus ', handOver: true });
  const first = r.body?.id, l0 = r.body?.loans?.find(l => l.id === first);
  check(P + 'remis tout de suite : prêté, note nettoyée, élément en service', r.status === 200 && l0.state === 'out' && l0.borrower === 'Anapret' && l0.note === 'chargeur inclus' && await status(pc) === 'in_use', JSON.stringify(r.body));
  const clash = [(await lend(pc, { contactId: bob, startsOn: day(5), dueOn: day(8) })).status, (await lend(pc, { contactId: bob, startsOn: day(6), dueOn: day(8) })).status, (await lend(pc, { contactId: bob, startsOn: day(1), dueOn: day(20) })).status];
  check(P + 'deux prêts ne couvrent jamais le même jour', JSON.stringify(clash) === '[409,200,409]', JSON.stringify(clash));
  const second = (await f('GET', `/api/assets/${pc}/loans`)).body.loans.find(l => l.state === 'booked').id;
  const at = async (from, to) => (await f('GET', `/api/assets/loans/available?from=${from}&to=${to}`)).body.assets.find(a => a.id === pc)?.free;
  const free = [await at(day(2), day(3)), await at(day(6), day(6)), await at(day(9), day(12))];
  check(P + 'disponibilité : pris, réservé, libre ; un élément non prêtable n est pas proposé', JSON.stringify(free) === '[false,false,true]' && !(await f('GET', '/api/assets/loans/available')).body.assets.some(a => a.id === fixed), JSON.stringify(free));
  check(P + 'on ne remet pas à quelqu un un matériel encore dehors', (await f('POST', `/api/assets/loans/${second}/out`)).status === 409);
  check(P + 'prolonger sur une réservation est refusé, avant elle accepté', (await f('POST', `/api/assets/loans/${first}/extend`, { dueOn: day(7) })).status === 409 && (await f('POST', `/api/assets/loans/${first}/extend`, { dueOn: day(4) })).status === 200);
  check(P + 'un prêt remis ne s annule pas, une réservation ne se rend pas', (await f('POST', `/api/assets/loans/${first}/cancel`)).status === 409 && (await f('POST', `/api/assets/loans/${second}/return`)).status === 409);
  check(P + 'sans la permission Répondre, rien ne change', (await s('POST', `/api/assets/loans/${first}/return`)).status === 403);

  // ── Reminders: the day before, late, then once a week ──
  const { remind } = Loans, count = async () => remind(db, G);
  await db('UPDATE asset_loans SET due_on = ? WHERE id = ?', [day(3), first]);
  const n1 = await count();
  await db('UPDATE asset_loans SET due_on = ? WHERE id = ?', [day(1), first]);
  const n2 = await count(), n3 = await count();
  await db('UPDATE asset_loans SET starts_on = ?, due_on = ?, reminded_on = ? WHERE id = ?', [day(-9), day(-1), day(-2), first]);
  const n4 = await count(), n5 = await count();
  await db('UPDATE asset_loans SET due_on = ?, reminded_on = ? WHERE id = ?', [day(-8), day(-7), first]);
  const n6 = await count();
  check(P + 'rappels : la veille une fois, en retard aussitôt puis chaque semaine', JSON.stringify([n1, n2, n3, n4, n5, n6]) === '[0,1,0,1,0,1]', JSON.stringify([n1, n2, n3, n4, n5, n6]));
  r = await f('GET', '/api/assets/loans?view=late');
  check(P + 'en retard : dans la liste, et l élément reste pris aujourd hui', r.body.loans.some(l => l.id === first && l.state === 'late') && await at(day(0), day(0)) === false, JSON.stringify(r.body));

  r = await f('POST', `/api/assets/loans/${first}/return`, { note: 'écran rayé', maintenance: true });
  check(P + 'rendu à réparer : élément en maintenance, plus proposé', r.status === 200 && await status(pc) === 'maintenance' && await at(day(0), day(0)) === undefined, JSON.stringify(r.body));
  check(P + 'rendre deux fois est refusé ; en maintenance, rien ne se remet', (await f('POST', `/api/assets/loans/${first}/return`)).status === 409 && (await f('POST', `/api/assets/loans/${second}/out`)).status === 409);
  await db("UPDATE assets SET status = 'in_stock' WHERE id = ?", [pc]);
  r = await f('POST', `/api/assets/loans/${second}/out`);
  check(P + 'remis avant le jour prévu : le prêt commence aujourd hui', r.status === 200 && r.body.loans.find(l => l.id === second).startsOn === day(0), JSON.stringify(r.body));
  await f('POST', `/api/assets/loans/${second}/return`);
  check(P + 'rendu : retour en stock', await status(pc) === 'in_stock');

  // ── Two people at the same moment, merge, deletion ──
  const both = await Promise.all([ana, bob, ana, bob].map(c => lend(pc, { contactId: c, startsOn: day(30), dueOn: day(33) })));
  check(P + 'quatre réservations simultanées des mêmes jours : une seule passe', both.filter(x => x.status === 200).length === 1 && both.filter(x => x.status === 409).length === 3, JSON.stringify(both.map(x => x.status)));
  const people = (await f('GET', '/api/assets/loans/people?q=anapret')).body.people;
  check(P + 'recherche d une personne par son nom', people.length === 1 && people[0].contactId === ana, JSON.stringify(people));
  await db("INSERT INTO contact_identities (contact_id, kind, value, label) VALUES (?, 'discord', '200000000000000941', 'a'), (?, 'discord', '200000000000000942', 'b')", [ana, bob]);
  const mine = (await db('SELECT COUNT(*) AS n FROM asset_loans WHERE contact_id IN (?, ?)', [ana, bob]))[0].n;
  const merged = await Contacts.merge(db, await Contacts.resolve(db, '200000000000000942'), await Contacts.resolve(db, '200000000000000941'));
  const after = (await db('SELECT COUNT(*) AS n FROM asset_loans WHERE contact_id = ?', [bob]))[0].n;
  check(P + 'fusion de deux contacts : leurs prêts suivent', merged.ok && Number(mine) >= 3 && Number(after) === Number(mine), JSON.stringify([merged, mine, after]));
  const steps = (await db("SELECT details FROM audit_log WHERE action = 'asset_loan' AND target_id = ?", [String(pc)])).map(x => (typeof x.details === 'string' ? JSON.parse(x.details) : x.details).step);
  check(P + 'chaque étape est au journal et à l historique de l élément', ['booked', 'out', 'extended', 'returned', 'reminder', 'late'].every(x => steps.includes(x)) && (await db('SELECT COUNT(*) AS n FROM asset_history WHERE asset_id = ?', [pc]))[0].n >= 6, JSON.stringify(steps));

  // ── Blocked periods ──
  const h = n => new Date(Date.now() + n * 36e5).toISOString();
  const wrong = [];
  for (const body of [{}, { title: 'x' }, { title: 'x', startsAt: h(5), endsAt: h(2) }, { title: '', startsAt: h(1), endsAt: h(2) }]) wrong.push((await f('POST', '/api/changes/blackouts', body)).status);
  check(B + 'période sans nom ou aux dates impossibles : refusée', wrong.every(x => x === 400), JSON.stringify(wrong));
  check(B + 'écrite par les fondateurs et la permission Paramètres seulement, lue par tous', (await s('POST', '/api/changes/blackouts', { title: 'x', startsAt: h(1), endsAt: h(2) })).status === 403 && (await s('GET', '/api/changes/blackouts')).status === 200);
  r = await f('POST', '/api/changes/blackouts', { title: 'Soldes', reason: 'Pic de ventes', startsAt: h(100), endsAt: h(200) });
  const sales = r.body.blackouts.find(b => b.title === 'Soldes').id;
  r = await f('POST', '/api/changes', { title: 'Bloqué', startsAt: h(150), endsAt: h(151) });
  check(B + 'un changement prévu dedans est refusé, avec la période', r.status === 409 && r.body.blackout?.title === 'Soldes', JSON.stringify(r.body));
  const c = (await f('POST', '/api/changes', { title: 'Essai périodes', startsAt: h(90), endsAt: h(99) })).body.id;
  const patch = body => f('PATCH', `/api/changes/${c}`, body);
  const edges = [(await patch({ endsAt: h(101) })).status, (await patch({ startsAt: h(201), endsAt: h(203) })).status, (await patch({ startsAt: h(99) })).status];
  check(B + 'déborder dedans est refusé, après est accepté, l englober est refusé', JSON.stringify(edges) === '[409,200,409]', JSON.stringify(edges));
  r = await patch({ startsAt: h(150), blackoutReason: 'Faille à corriger' });
  check(B + 'l exception expliquée passe et se voit', r.status === 200 && r.body.blackoutReason === 'Faille à corriger' && r.body.blackouts[0]?.title === 'Soldes', JSON.stringify(r.body));
  r = await patch({ startsAt: h(210), endsAt: h(211) });
  check(B + 'hors de la période, l exception s efface', r.status === 200 && r.body.blackoutReason === '' && r.body.blackouts.length === 0, JSON.stringify(r.body));

  // A period blocked afterwards, then one that is running
  await f('POST', `/api/changes/${c}/approvers`, { userId: F });
  r = await f('PUT', `/api/changes/blackouts/${sales}`, { title: 'Soldes', startsAt: h(100), endsAt: h(300) });
  check(B + 'une période modifiée est enregistrée', r.status === 200, JSON.stringify(r.body));
  const go = (st, extra = {}) => f('POST', `/api/changes/${c}/status`, { status: st, ...extra });
  const asked = [(await go('pending')).status];
  await f('PATCH', `/api/changes/${c}`, { startsAt: h(400), endsAt: h(401) });
  asked.push((await go('pending')).status, (await f('POST', `/api/changes/${c}/decide`, { decision: 'approved' })).status);
  check(B + 'une période ajoutée après coup bloque la demande de validation', JSON.stringify(asked) === '[409,200,200]', JSON.stringify(asked));
  const now = (await f('POST', '/api/changes/blackouts', { title: 'Clôture', startsAt: h(-1), endsAt: h(1) })).body.blackouts.find(b => b.title === 'Clôture').id;
  // Through a release first: its changes must have an exception too
  const rel = (await f('POST', '/api/releases', { title: 'MEP bloquée' })).body.id;
  await f('POST', `/api/releases/${rel}/changes`, { changeId: c });
  await f('POST', `/api/releases/${rel}/status`, { status: 'test' });
  r = await f('POST', `/api/releases/${rel}/status`, { status: 'deployment' });
  check(B + 'une mise en production ne se déploie pas pendant la période', r.status === 409 && /Clôture/.test(r.body.error), JSON.stringify(r.body));
  const start = [(await go('in_progress')).status, (await go('in_progress', { blackoutReason: 'Accord de la direction' })).status];
  check(B + 'démarrer pendant la période demande une exception', JSON.stringify(start) === '[409,200]', JSON.stringify(start));
  r = await f('POST', `/api/releases/${rel}/status`, { status: 'deployment' });
  check(B + 'avec l exception, la mise en production part', r.status === 200, JSON.stringify(r.body));
  r = await f('GET', `/api/planning?scope=me&from=${encodeURIComponent(h(-24))}&to=${encodeURIComponent(h(24))}`);
  check(B + 'affichées dans le planning', (r.body.blackouts || []).some(b => b.title === 'Clôture'), JSON.stringify(r.body).slice(0, 300));
  check(B + 'suppression, puis 404', (await f('DELETE', `/api/changes/blackouts/${now}`)).status === 200 && (await f('DELETE', `/api/changes/blackouts/${now}`)).status === 404);

  await db('DELETE FROM change_blackouts'); await db('DELETE FROM releases WHERE id = ?', [rel]); await db('DELETE FROM changes WHERE id = ?', [c]);
  await db('DELETE FROM assets WHERE type_id = ?', [typeId]); await db('DELETE FROM asset_types WHERE id = ?', [typeId]); await db('DELETE FROM contacts WHERE id IN (?, ?)', [ana, bob]);
  check(P + 'les prêts partent avec l élément', Number((await db('SELECT COUNT(*) AS n FROM asset_loans WHERE asset_id = ?', [pc]))[0].n) === 0);
  await db('UPDATE guild_config SET assets_enabled = ?, changes_enabled = ? WHERE id = 1', [cfg.assets_enabled, cfg.changes_enabled]);
};
