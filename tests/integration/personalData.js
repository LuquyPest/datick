// v23.5 (conception/v23-donnees-personnelles.md): the requests of people about their data, from their arrival to
// their answer; how long everything is kept; the register and its history; one's own requests in the member space.
module.exports.testPersonalData = async function testPersonalData({ check, req, app, db, G, sessions, redis, mkSession }) {
  const P = 'v23.5: ', say = (...x) => JSON.stringify(x.map(r => (r?.status && 'body' in r ? [r.status, r.body] : r))).slice(0, 1500);
  const F = '100000000000235001', F2 = '100000000000235002', S = '100000000000235003', M = '200000000000235001', N = '200000000000235002', MAIL = 'pd.demandeur@example.com';
  const { ownerIdFor } = app('./utils/emailTickets'), E = ownerIdFor(MAIL), R = app('./utils/privacyRequests'), A = '/privacy/requests', NAME = 'Pd Zéphyrine', WORDS = 'phrase très personnelle';
  for (const [id, name, role] of [[F, 'pd fondateur', 'fondateur'], [F2, 'pd fondatrice', 'fondateur'], [S, 'pd support', 'support']]) await db('INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, ?)', [id, name, role]);
  const as = {};
  for (const [id, name, role] of [[F, 'pd fondateur', 'fondateur'], [F2, 'pd fondatrice', 'fondateur'], [S, 'pd support', 'support']]) { await mkSession(`PD${id}`, { user: { id, username: name, role }, currentGuildId: G }); as[id] = (method, path, body, query) => req(method, `/api${path}`, { sid: sessions[`PD${id}`], body, query }); }
  for (const id of [M, N]) { await redis.set(`memberguilds:${id}`, JSON.stringify([{ id: G, name: 'G' }])); await mkSession(`PD${id}`, { member: { id, username: `membre${id.slice(-1)}`, avatar: null } }); as[id] = (method, path, body) => req(method, `/api/member/guilds/${G}${path}`, { sid: sessions[`PD${id}`], body, headers: { 'X-Member-Lang': 'fr' } }); }
  const f = as[F], g = as[F2], s = as[S], one = async (sql, p) => (await db(sql, p))[0], made = [];
  const [cfg] = await db('SELECT privacy_settings, gdpr_register, ticket_retention_mode FROM guild_config WHERE id = 1'), [mail0] = await db('SELECT * FROM email_settings WHERE id = 1');
  const maxReq = Number((await one('SELECT COALESCE(MAX(id), 0) AS n FROM privacy_requests')).n), maxReg = Number((await one('SELECT COALESCE(MAX(id), 0) AS n FROM gdpr_register_events')).n);
  await db('UPDATE guild_config SET privacy_settings = NULL, gdpr_register = NULL WHERE id = 1');
  let k = 0;
  const ticket = async (owner, subject = 'PD ticket') => (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, subject, status) VALUES (?, ?, ?, ?, 'open')", [owner, NAME, `web:pd${Date.now()}${k++}`, subject])).insertId;
  const create = async (o = {}) => { const r = await f('POST', A, { kind: 'access', receivedOn: day(-1), subjectId: M, ...o }); if (r.body.id) made.push(r.body.id); return r; };
  const day = n => R.plusMonths(new Date(Date.parse(`${R.today()}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10), 0), read = async id => (await f('GET', `${A}/${id}`)).body.request;
  const sse = app('./utils/sse'), real = sse.sendToUser, told = [];
  sse.sendToUser = (gid, id, event, data) => { if (data?.kind === 'privacy') told.push([String(id), data.title, data.body, data.link]); return real(gid, id, event, data); };
  const mine = () => told.splice(0).filter(x => [F, F2, S].includes(x[0]));
  let r;
  try {
    const contact = (await db('INSERT INTO contacts (display_name, email) VALUES (?, ?)', [NAME, MAIL])).insertId;
    await db("INSERT INTO contact_identities (value, contact_id, kind, label) VALUES (?, ?, 'discord', ?), (?, ?, 'email', ?)", [M, contact, NAME, E, contact, MAIL]);
    const t1 = await ticket(M), t2 = await ticket(E), tN = await ticket(N, 'PD autre personne');
    await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, ?, ?, ?, 'user'), (?, ?, ?, 'chez un autre', 'user')", [t1, M, NAME, WORDS, tN, M, NAME]);

    for (const [mail, x] of [[MAIL, 'a'], ['pd.autre@example.com', 'b']]) await db('INSERT INTO status_subscribers (email, token_hash, unsub_token, confirmed_at) VALUES (?, ?, ?, NOW())', [mail, x.repeat(64), x.repeat(32)]);

    // ── Rights ──
    const id0 = (await create()).body.id;
    r = [await s('GET', A), await s('POST', A, { kind: 'access', subjectId: M }), await s('GET', `${A}/${id0}`), await s('PATCH', `${A}/${id0}`, {}), await s('POST', `${A}/${id0}/export`), await s('POST', `${A}/${id0}/erase`, {}), await s('GET', '/privacy/settings'), await s('PUT', '/privacy/settings', { alertDays: 1 }), await s('GET', '/privacy/keeping'), await s('PUT', '/privacy/files', { days: 1 })];
    check(`${P}réservé aux fondateurs, page par page et geste par geste`, r.every(x => x.status === 403), say(r.map(x => x.status)));

    // ── A request, its dates ──
    check(`${P}un mois plus tard, ou le dernier jour d un mois plus court`, [R.plusMonths('2026-01-31', 1), R.plusMonths('2028-01-31', 1), R.plusMonths('2026-12-31', 2), R.plusMonths('2026-03-15', 1), R.plusMonths('2026-05-31', 3)].join() === '2026-02-28,2028-02-29,2027-02-28,2026-04-15,2026-08-31', '');
    r = await f('GET', `${A}/start`, undefined, { ticket: t1 });
    const from = (await create({ kind: 'rectification', ...r.body, receivedOn: day(-1) })).body.id, x = await read(from);
    check(`${P}ouverte depuis un ticket : son demandeur, son nom, le lien vers le ticket, un mois pour répondre`, r.body.subjectId === M && x.subjectName === NAME && x.ticketId === t1 && x.origin === 'ticket' && x.dueOn === R.plusMonths(day(-1), 1) && x.state === 'open', say(x));
    r = [await create({ kind: 'autre' }), await create({ receivedOn: day(2) }), await create({ receivedOn: '2026-02-31' }), await create({ subjectId: 'x' }), await create({ subjectId: null }), await create({ assigneeId: S }), await create({ ticketId: 999999999 })];
    const hand = await create({ subjectId: null, subjectName: 'Pd Inconnue', origin: 'portal' });
    check(`${P}nature, date future ou impossible, personne, personne en charge, ticket : refusés ; une personne inconnue de l espace, acceptée`, r.map(y => y.status).join() === '400,400,400,400,400,400,404' && hand.status === 201 && (await read(hand.body.id)).origin === 'manual', say(r.map(y => y.status), hand));
    const v = x.version, two = await Promise.all([f('PATCH', `${A}/${from}`, { message: 'première', version: v }), g('PATCH', `${A}/${from}`, { message: 'seconde', version: v })]);
    check(`${P}deux fondateurs au même moment : le second est refusé, rien n est écrasé`, two.map(y => y.status).sort().join() === '200,409' && (await read(from)).version === v + 1, say(...two));
    mine(); r = await f('PATCH', `${A}/${from}`, { assigneeId: F2, receivedOn: day(-3) });
    let sent = mine();
    check(`${P}confiée : la personne en charge est prévenue, sans le nom du demandeur ; la date reçue déplace l échéance`, r.body.request.assignee === 'pd fondatrice' && r.body.request.dueOn === R.plusMonths(day(-3), 1) && sent.length === 1 && sent[0][0] === F2 && !JSON.stringify(sent).includes(NAME), say(r.body.request, sent));

    // ── Extension ──
    r = [await f('POST', `${A}/${from}/extend`, { months: 3, reason: 'x' }), await f('POST', `${A}/${from}/extend`, { months: 2, reason: ' ' }), await f('POST', `${A}/${from}/extend`, { months: 2, reason: 'Demande complexe' }), await f('POST', `${A}/${from}/extend`, { months: 1, reason: 'encore' })];
    const old = (await create({ receivedOn: day(-60) })).body.id, over = await f('POST', `${A}/${old}/extend`, { months: 1, reason: 'trop tard' });
    check(`${P}prolongée une fois, de deux mois au plus, avec un motif, et avant l échéance`, r.map(y => y.status).join() === '400,400,200,409' && r[2].body.request.dueOn === R.plusMonths(day(-3), 3) && over.status === 409, say(...r, over));

    // ── Identity, what was done, answer ──
    const url = `${A}/${id0}`;
    r = [await f('POST', `${url}/export`), await f('POST', `${url}/close`, { state: 'answered', channel: 'email' })];
    check(`${P}ni export ni réponse avant d avoir vérifié l identité`, r.every(y => y.status === 409), say(...r));
    r = [await f('POST', `${url}/identity`, { how: '' }), await f('POST', `${url}/identity`, { how: 'Rappel au numéro connu' }), await f('POST', `${url}/close`, { state: 'answered', channel: 'email' })];
    check(`${P}identité vérifiée : comment, par qui ; une réponse attend que quelque chose soit fait`, r.map(y => y.status).join() === '400,200,409' && r[1].body.request.identity.by === 'pd fondateur', say(...r));
    r = await f('POST', `${url}/export`);
    const again = await read(id0);
    check(`${P}export depuis la demande : le même que celui de la personne, ses autres identités et ses demandes comprises`, r.status === 200 && r.body.tickets.some(t => t.id === t1) && r.body.otherIdentities[E].tickets.some(t => t.id === t2) && r.body.privacyRequests.some(y => y.id === id0) && !!again.handledAt, say(Object.keys(r.body)));
    check(`${P}export : son abonnement à la page de statut, sans sa clé`, r.body.otherIdentities?.[E]?.statusSubscription?.email === MAIL && !JSON.stringify(r.body).includes('a'.repeat(32)), say(r.body.otherIdentities?.[E]?.statusSubscription));
    r = [await f('POST', `${url}/close`, { state: 'answered' }), await f('POST', `${url}/close`, { state: 'answered', channel: 'portal', answer: 'x' }), await f('POST', `${url}/close`, { state: 'refused', channel: 'email' }), await f('POST', `${url}/close`, { state: 'answered', channel: 'email', answer: 'Export envoyé', proof: 'Message du 3', answeredOn: day(1) }), await f('POST', `${url}/close`, { state: 'answered', channel: 'email', answer: 'Export envoyé', proof: 'Message du 3' })];
    check(`${P}réponse : son moyen, un refus motivé, une date possible, puis terminée avec sa preuve`, r.map(y => y.status).join() === '400,400,400,400,200' && r[4].body.request.state === 'answered' && r[4].body.request.proof === 'Message du 3' && r[4].body.request.late === false, say(...r));
    r = [await f('PATCH', url, { message: 'après' }), await f('POST', `${url}/reopen`, {}), await f('PATCH', url, { message: 'après' })];
    check(`${P}terminée, elle ne change plus ; rouverte, si`, r.map(y => y.status).join() === '409,200,200' && r[0].body.error.includes('rouvre'), say(...r));

    // ── Erasure ──
    const e1 = (await create({ kind: 'erasure', message: WORDS })).body.id, eu = `${A}/${e1}`, ids = [M, E];
    const kept = (await create({ kind: 'access', subjectId: N, message: 'de quelqu un d autre' })).body.id;
    await f('POST', `${eu}/identity`, { how: `Appel de ${NAME}` });
    let seen = (await f('GET', `${eu}/preview`)).body.identities, expected = Object.fromEntries(seen.map(y => [y.id, y.counts]));
    const never = [await f('POST', `${eu}/erase`, { ids, expected }), await f('POST', `${eu}/erase`, { confirm: M, ids: [E], expected }), await f('POST', `${eu}/erase`, { confirm: M, ids }), await f('POST', `${A}/${old}/erase`, { confirm: M, ids, expected })];
    check(`${P}effacement : rien sans confirmation, sans aperçu, ni pour une autre sorte de demande`, seen.length === 2 && seen[0].id === M && seen[0].counts.tickets === 1 && never.map(y => y.status).join() === '400,400,409,409' && !!(await one('SELECT id FROM tickets WHERE id = ?', [t1])), say(seen, ...never));
    const t3 = await ticket(M, 'PD arrivé entre-temps');
    r = await f('POST', `${eu}/erase`, { confirm: M, ids, expected });
    check(`${P}les données ont changé depuis l aperçu : refusé, avec les nouveaux chiffres, rien n est effacé`, r.status === 409 && r.body.conflict.identities[0].counts.tickets === 2 && !!(await one('SELECT id FROM tickets WHERE id = ?', [t3])), say(r));
    seen = r.body.conflict.identities; expected = Object.fromEntries(seen.map(y => [y.id, y.counts]));
    await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'pd staff', 'support')", [M]);
    r = await f('POST', `${eu}/erase`, { confirm: M, ids, expected }); await db('DELETE FROM dashboard_users WHERE user_id = ?', [M]);
    check(`${P}le compte d un membre du staff ne s efface pas par là`, r.status === 400 && r.body.error.includes('staff'), say(r));
    r = await Promise.all([1, 2].map(() => f('POST', `${eu}/erase`, { confirm: M, ids, expected })));
    const gone = await db('SELECT id FROM tickets WHERE id IN (?)', [[t1, t2, t3, tN]]);
    check(`${P}deux clics : un seul effacement, tickets et messages de la personne partis, le ticket d un autre gardé`, r.map(y => y.status).sort()[0] === 200 && r.filter(y => y.status === 200).length === 1 && gone.map(y => y.id).join() === String(tN) && !(await one("SELECT id FROM ticket_notes WHERE author_id = ?", [M])) && !(await one('SELECT id FROM contacts WHERE id = ?', [contact])), say(...r, gone));
    const subs = (await db("SELECT email FROM status_subscribers WHERE email LIKE 'pd.%'")).map(y => y.email).join();
    check(`${P}effacement : son abonnement à la page de statut part aussi, celui d un autre reste`, subs === 'pd.autre@example.com', subs);
    const all = await db('SELECT * FROM privacy_requests WHERE id > ?', [maxReq]), hist = await db('SELECT detail FROM privacy_request_events WHERE request_id IN (?)', [all.map(y => y.id)]), log = await db("SELECT target_id, details FROM audit_log WHERE action LIKE 'privacy_%' AND target_id IN (?)", [all.map(y => String(y.id))]);
    const left = JSON.stringify([all.filter(y => y.id !== kept && y.id !== hand.body.id), hist, log]), clean = all.find(y => y.id === e1);
    check(`${P}après l effacement, aucune demande de cette personne ne garde son nom, son identifiant ni un de ses mots`, ![M, E, NAME, MAIL, WORDS, 'première', 'seconde', 'Rappel au numéro', 'Export envoyé'].some(w => left.includes(w)) && clean.subject_ref?.length === 16 && !!clean.erased_at && !!clean.handled_at && ymdOf(clean.received_on) === day(-1), left.slice(0, 900));
    check(`${P}la demande d une autre personne reste entière`, all.find(y => y.id === kept).message === 'de quelqu un d autre' && all.find(y => y.id === kept).subject_id === N, '');
    r = [await f('PATCH', eu, { subjectName: NAME }), await f('PATCH', eu, { message: 'retour' }), await f('POST', `${eu}/close`, { state: 'answered', channel: 'email', answer: NAME }), await f('POST', `${eu}/close`, { state: 'answered', channel: 'email' })];
    check(`${P}ce qui a été effacé ne revient pas dans la demande, qui se termine quand même`, r.map(y => y.status).join() === '409,409,409,200' && r[3].body.history.some(h => h.kind === 'erased' && h.detail.identities === 2) && r[3].body.history.some(h => h.kind === 'forgotten' && h.auto), say(...r));
    const direct = await req('DELETE', `/api/members/${N}`, { sid: sessions[`PD${F}`], body: { confirm: N } });
    check(`${P}effacer depuis la page d une personne vide aussi ses demandes`, direct.status === 200 && (await read(kept)).subjectId === null && (await read(kept)).message === null && !!(await read(kept)).erasedAt, say(direct));

    // ── Alerts ──
    mine(); await db('UPDATE privacy_requests SET alerted_at = NOW(), late_alerted_at = NOW() WHERE id <= ?', [maxReq]);
    await db("UPDATE privacy_requests SET state = 'withdrawn', closed_at = NOW() WHERE id > ? AND state = 'open'", [maxReq]);
    const [far, near, late] = [(await create({ subjectName: NAME })).body.id, (await create({ subjectName: NAME })).body.id, (await create({ subjectName: NAME, receivedOn: day(-50) })).body.id];
    await db('UPDATE privacy_requests SET due_on = ? WHERE id = ?', [day(7), near]);
    await Promise.all([R.checkDue(db, G), R.checkDue(db, G)]); await R.checkDue(db, G); sent = mine();
    const about = id => sent.filter(y => y[3].endsWith(`/demandes/${id}`)).map(y => y[0]).sort().join();
    check(`${P}alerte à sept jours et une fois dépassée, une seule fois, aux fondateurs, sans nom`, about(far) === '' && about(near) === `${F},${F2}` && about(late) === `${F},${F2}` && !JSON.stringify(sent).includes(NAME), say(sent));
    await f('POST', `${A}/${near}/extend`, { months: 1, reason: 'Complexe' }); await db('UPDATE privacy_requests SET due_on = ? WHERE id = ?', [day(3), near]); await R.checkDue(db, G);
    check(`${P}prolongée, l alerte revient à la nouvelle échéance`, mine().length === 2, '');
    r = (await f('GET', A)).body; const row = id => r.requests.find(y => y.id === id);
    check(`${P}liste : dépassée, bientôt, sans personne, et leurs nombres ; aucun texte de la demande`, row(late).late && row(near).soon && !row(far).soon && r.counts.late >= 1 && r.counts.soon >= 1 && r.counts.nobody >= 3 && r.counts.all === r.requests.length && !('message' in row(far)), say(r.counts));
    r = (await f('GET', '/config/attention')).body.items;
    check(`${P}une échéance dépassée est signalée dans les réglages`, r.some(y => y.code === 'privacy-late' && y.page === 'donnees-personnelles'), say(r));

    // ── Settings and durations ──
    const set0 = (await f('GET', '/privacy/settings')).body;
    r = [await f('PUT', '/privacy/settings', { keepMonths: 500 }), await f('PUT', '/privacy/settings', { alertDays: 31 }), await f('PUT', '/privacy/settings', { memberRequests: 'oui' }), await f('PUT', '/privacy/settings', { keepMonths: 12, expected: set0 }), await g('PUT', '/privacy/settings', { keepMonths: 24, expected: set0 })];
    check(`${P}réglages : éteint au départ pour les membres, valeurs bornées, 409 si changés entre-temps`, set0.memberRequests === false && r.map(y => y.status).join() === '400,400,400,200,409' && r[4].body.conflict.current.keepMonths === 12, say(set0, ...r));
    await f('POST', `${A}/${far}/close`, { state: 'withdrawn' }); const before = (await f('GET', '/privacy/keeping/preview', undefined, { requests: 12 })).body.requests;
    await db('UPDATE privacy_requests SET closed_at = NOW() - INTERVAL 13 MONTH WHERE id = ?', [far]);
    const after = (await f('GET', '/privacy/keeping/preview', undefined, { requests: 12 })).body.requests; await R.clearOld(db);
    const cleared = await read(far);
    check(`${P}demandes terminées depuis longtemps : aperçu, puis noms et textes retirés, dates gardées`, after === before + 1 && cleared.subjectId === null && cleared.subjectName === null && !!cleared.clearedAt && cleared.receivedOn === day(-1) && (await read(late)).subjectName === NAME, say(before, after, cleared));
    await f('PUT', '/privacy/files', { days: 90 }); // whatever the modules before left
    const keep = (await f('GET', '/privacy/keeping')).body;
    const tc = await ticket(M, 'PD fichiers'); await db("UPDATE tickets SET status = 'closed', closed_at = NOW() - INTERVAL 40 DAY WHERE id = ?", [tc]);
    const p0 = (await f('GET', '/privacy/keeping/preview', undefined, { files: 30 })).body; await db("INSERT INTO email_attachments (ticket_id, filename, size, sha256, stored_name) VALUES (?, 'pd.txt', 12, ?, ?)", [tc, '0'.repeat(64), `pd${Date.now()}`]);
    const p1 = (await f('GET', '/privacy/keeping/preview', undefined, { files: 30 })).body, p2 = (await f('GET', '/privacy/keeping/preview', undefined, { files: 45 })).body, p3 = (await f('GET', '/privacy/keeping/preview', undefined, { files: 0 })).body;
    r = [await f('PUT', '/privacy/files', { days: 30, expected: keep.files.days }), await g('PUT', '/privacy/files', { days: 60, expected: keep.files.days }), await f('PUT', '/privacy/files', { days: 9999 }), await f('PUT', '/privacy/files', {})];
    const mailNow = await one('SELECT * FROM email_settings WHERE id = 1');
    check(`${P}pièces jointes : aperçu, enregistrées ici, 409 si changées entre-temps, le reste de la boîte intact`, p1.files === p0.files + 1 && p2.files <= p1.files - 1 && p3.files === 0 && r.map(y => y.status).join() === '200,409,400,400' && r[0].body.days === 30 && Number(mailNow.attach_retention_days) === 30 && Number(mailNow.enabled) === Number(mail0?.enabled || 0) && (mailNow.address || null) === (mail0?.address || null), say(p0, p1, p2, p3, ...r));
    check(`${P}durées de l instance montrées, sans moyen de les changer d ici`, keep.instance.length === 6 && keep.instance.some(y => y.id === 'auditLogDays' && y.days >= 0) && keep.fixed.some(y => y.id === 'calls' && y.days === 365) && (await f('PUT', '/privacy/keeping', {})).status === 404, say(keep));

    // ── Register ──
    await db("UPDATE guild_config SET ticket_retention_mode = 'off' WHERE id = 1");
    const g0 = (await f('GET', '/gdpr-register')).body;
    r = [await f('PUT', '/gdpr-register', { ...g0.identity, controller: 'Pd Association', expected: g0.identity }), await g('PUT', '/gdpr-register', { ...g0.identity, controller: 'Autre', expected: g0.identity })];
    const g1 = (await f('GET', '/gdpr-register')).body;
    check(`${P}registre : ce qui manque, l historique, 409 si complété entre-temps`, g0.missing.join() === 'controller,address,contact,retention' && r.map(y => y.status).join() === '200,409' && g1.missing.join() === 'address,contact,retention' && g1.history[0].kind === 'edit' && g1.history[0].changes[0].to === 'Pd Association' && g1.list.some(y => y.name.startsWith('Demandes des personnes')), say(g0.missing, ...r, g1.history));
    await f('GET', '/gdpr-register/export.md'); const g2 = (await f('GET', '/gdpr-register')).body;
    await db("UPDATE guild_config SET ticket_retention_mode = 'delete' WHERE id = 1"); await f('PUT', '/gdpr-register', { ...g1.identity, contact: 'pd@example.com' });
    const g3 = (await f('GET', '/gdpr-register')).body;
    check(`${P}registre : ce qui a changé depuis le dernier téléchargement`, g2.since.any === false && g3.since.any === true && g3.since.identityChanged.join() === 'contact' && g3.since.keepChanged.length === 1 && !g3.missing.includes('retention'), say(g2.since, g3.since));

    // ── Member space ──
    const m = as[M], n = as[N];
    r = [await m('GET', '/privacy'), await m('POST', '/privacy', { kind: 'access' })];
    check(`${P}espace client : éteint, rien n y est proposé ni accepté`, r[0].body.on === false && r[1].status === 403, say(...r));
    await f('PUT', '/privacy/settings', { memberRequests: true }); mine();
    r = await Promise.all([1, 2].map(() => m('POST', '/privacy', { kind: 'access', message: WORDS }))); sent = mine();
    const wrong = await m('POST', '/privacy', { kind: 'autre' }), own = (await m('GET', '/privacy')).body.requests, id = own[0]?.id;
    check(`${P}demande du membre : une seule malgré deux clics, les fondateurs prévenus, l échéance dite`, r.map(y => y.status).sort().join() === '201,409' && wrong.status === 400 && own.length === 1 && own[0].dueOn === R.plusMonths(R.today(), 1) && sent.map(y => y[0]).sort().join() === `${F},${F2}` && !JSON.stringify(sent).includes(WORDS), say(...r, own, sent));
    check(`${P}chacun ne voit que les siennes, et rien de celles notées par l équipe`, (await n('GET', '/privacy')).body.requests.length === 0 && !own.some(y => y.id === late) && !('identity' in own[0]) && !('assignee' in own[0]), say(own));
    await f('POST', `${A}/${id}/identity`, { how: 'Connecté à son espace' }); await f('PATCH', `${A}/${id}`, { handledNote: 'note interne' });
    await f('POST', `${A}/${id}/close`, { state: 'answered', channel: 'portal', answer: 'Voici ta réponse', proof: 'preuve interne' });
    r = await m('GET', '/privacy');
    check(`${P}la réponse se lit dans son espace, sans les notes de l équipe`, r.body.requests[0].answer === 'Voici ta réponse' && r.body.requests[0].state === 'answered' && !JSON.stringify(r.body).includes('interne'), say(r));
    // Its page is offered next to the privacy policy of the space, which stays what it was
    const [legal] = await db('SELECT portal_privacy_url, member_portal_enabled FROM guild_config WHERE id = 1'), client = { guilds: { cache: new Map([[G, { name: 'G', members: { fetch: async () => ({}) } }]]) } };
    const spaces = async () => { await redis.del(`memberguilds:${M}`); return (await app('./utils/memberPortal').memberGuilds({ id: M }, client)).find(x => x.id === G); };
    await db("UPDATE guild_config SET portal_privacy_url = 'https://example.com/pd', member_portal_enabled = 1 WHERE id = 1");
    const lit = await spaces(); await f('PUT', '/privacy/settings', { memberRequests: false }); const dark = await spaces();
    await db('UPDATE guild_config SET portal_privacy_url = ?, member_portal_enabled = ? WHERE id = 1', [legal.portal_privacy_url, legal.member_portal_enabled]);
    check(`${P}page « Mes données » proposée seulement si l espace l active, sa politique de confidentialité reste`, lit?.dataRequests === true && dark && !dark.dataRequests && [lit, dark].every(x => x.privacy?.url === 'https://example.com/pd'), say(lit, dark));
    r = await req('GET', `/api/member/guilds/${G}/privacy`, {});
    check(`${P}sans être connecté : refusé`, r.status === 401, say(r));
  } finally {
    sse.sendToUser = real;
    await db("DELETE FROM status_subscribers WHERE email LIKE 'pd.%'");
    await db('DELETE FROM privacy_requests WHERE id > ?', [maxReq]); await db('DELETE FROM gdpr_register_events WHERE id > ?', [maxReg]);
    await db('UPDATE guild_config SET privacy_settings = ?, gdpr_register = ?, ticket_retention_mode = ? WHERE id = 1', [cfg.privacy_settings, cfg.gdpr_register, cfg.ticket_retention_mode]);
    if (mail0) await db('UPDATE email_settings SET attach_retention_days = ? WHERE id = 1', [mail0.attach_retention_days]); else await db('DELETE FROM email_settings WHERE id = 1');
    await db('DELETE FROM tickets WHERE owner_id IN (?)', [[M, N, E]]); await db('DELETE FROM contacts WHERE email = ? OR id IN (SELECT contact_id FROM contact_identities WHERE value IN (?))', [MAIL, [M, N, E]]);
    await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[F, F2, S, M]]); await redis.del(`memberguilds:${M}`, `memberguilds:${N}`, `rl:bot:burst:privacy:${G}:${M}`);
  }
  function ymdOf(d) { return d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : String(d).slice(0, 10); }
};
