// Clients and member space (v20.1, utils/clientCare.js, utils/portalView.js, utils/memberTodo.js): through the real routes.
module.exports.testClientCare = async function testClientCare({ check, req, app, db, G, sessions, redis, mkSession }) {
  const P = 'clients et espace client v20.1: ';
  const F = '100000000000000001', S = '100000000000002011', R = '100000000000002012';
  const M = n => `2000000000000020${10 + n}`;
  const { webOwnerIdFor } = app('./utils/webRequesters');
  const [cfg0] = await db('SELECT member_portal_enabled, portal_email_open FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET member_portal_enabled = 1, portal_email_open = 0 WHERE id = 1');
  // S reads and answers, R only reads
  const grade = async (name, perms) => { const g = (await db('INSERT INTO grades (name) VALUES (?)', [name])).insertId; for (const p of perms) await db('INSERT INTO grade_permissions VALUES (?, ?)', [g, p]); return g; };
  const gs = await grade('Clients écriture', ['view_tickets', 'reply_ticket']), gr = await grade('Clients lecture', ['view_tickets']), hidden = await grade('Clients caché', []);
  for (const [u, g] of [[S, gs], [R, gr]]) {
    await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, 'support')", [u, `cc${u.slice(-1)}`]);
    await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [u, g]);
  }
  await mkSession('CCF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('CCS', { user: { id: S, username: 'cc1', role: 'support' }, currentGuildId: G });
  await mkSession('CCR', { user: { id: R, username: 'cc2', role: 'support' }, currentGuildId: G });
  const as = who => (method, path, body, query) => req(method, path, { sid: sessions[who], body, query });
  const f = as('CCF'), s = as('CCS'), ro = as('CCR');

  const org = async (name, more = {}) => (await db('INSERT INTO organizations (name, parent_id, manager_id, portal_visibility) VALUES (?, ?, ?, ?)', [name, more.parent || null, more.manager || null, more.visibility || 'none'])).insertId;
  const contact = async (n, name, { email = null, orgId = null } = {}) => {
    const id = (await db('INSERT INTO contacts (display_name, email, organization_id) VALUES (?, ?, ?)', [name, email, orgId])).insertId;
    await db("INSERT INTO contact_identities (value, contact_id, kind, label) VALUES (?, ?, 'discord', ?)", [M(n), id, name]);
    return id;
  };
  const ticket = async (n, { status = 'open', orgId = null, grade: v = null, subject = 'x' } = {}) => (await db('INSERT INTO tickets (channel_id, owner_id, owner_tag, subject, status, organization_id, visibility_grade_id, closed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [`cc-${n}-${Math.random().toString(36).slice(2, 10)}`, M(n), `client${n}`, subject, status, orgId, v, status === 'closed' ? new Date() : null])).insertId;

  const alpha = await org('CC Alpha', { manager: F, visibility: 'manager' }), beta = await org('CC Beta'), gone = await org('CC Gamma', { manager: '100000000000002099' });
  const a = await contact(1, 'Jeanne Doublon', { email: 'jeanne@cc-double.example' }), b = await contact(2, 'jd', { email: 'Jeanne@cc-double.example' });
  const n1 = await contact(3, 'Paul Homonyme', { orgId: alpha }), n2 = await contact(4, 'Paul Homonyme'), n3 = await contact(5, 'Paul Homonyme', { orgId: beta });
  const solo = await contact(6, 'Prénom'); await contact(7, 'Prénom');
  const secret = await contact(8, 'Lea Secrete', { email: 'lea@cc-secret.example' }), secret2 = await contact(9, 'Lea Secrete', { email: 'lea@cc-secret.example' });
  for (const n of [1, 2, 3, 4, 5, 6, 7]) await ticket(n, { orgId: n === 3 ? alpha : null, subject: `sujet ${n}` });
  await ticket(3, { status: 'closed', orgId: alpha }); await ticket(8, { grade: hidden }); await ticket(9, { grade: hidden });
  const pairs = body => (body.duplicates || []).map(p => [p.a.id, p.b.id].sort((x, y) => x - y).join('-'));
  const key = (x, y) => [x, y].sort((p, q) => p - q).join('-');

  // ── Who may read what ──
  const denied = [(await req('GET', '/api/clients')).status, (await ro('PUT', '/api/clients/apart', { a, b, apart: true })).status, (await s('GET', `/api/organizations/${alpha}/overview`)).status, (await s('GET', `/api/organizations/${alpha}/domain-effect`)).status, (await s('GET', '/api/portal-home/overview')).status];
  check(P + 'sans connexion 401 ; séparer demande de répondre aux tickets, les organisations et l espace client de gérer les paramètres', denied.join() === '401,403,403,403,403', denied.join());
  const all = (await f('GET', '/api/clients')).body, seen = (await s('GET', '/api/clients')).body;
  check(P + 'qui ne gère pas les paramètres ne reçoit ni organisations ni historique', all.organizations && Array.isArray(all.recent) && seen.organizations === null && seen.recent.length === 0 && !JSON.stringify(seen).includes('CC Gamma'), JSON.stringify(seen).slice(0, 300));
  check(P + 'même adresse (majuscules comprises) et même nom complet : des doublons ; un prénom seul ou deux organisations : non', pairs(all).includes(key(a, b)) && pairs(all).includes(key(n1, n2)) && pairs(all).includes(key(n2, n3)) && !pairs(all).includes(key(n1, n3)) && !pairs(all).some(k => k.split('-').includes(String(solo))), JSON.stringify(pairs(all)));
  const card = all.duplicates.find(p => key(p.a.id, p.b.id) === key(n1, n2)), one = card && [card.a, card.b].find(c => c.id === n1);
  check(P + 'chaque fiche dit ses tickets et son organisation', one?.tickets === 2 && one?.open === 1 && one?.organization === 'CC Alpha' && card.why === 'name', JSON.stringify(card));
  check(P + 'une fiche dont les tickets sont cachés n est pas révélée', pairs(all).includes(key(secret, secret2)) && !pairs(seen).includes(key(secret, secret2)) && !JSON.stringify(seen).includes('Lea Secrete') && (await s('GET', `/api/clients/duplicates/${secret}`)).body.duplicates.length === 0
    && (await s('PUT', '/api/clients/apart', { a: secret, b: secret2 })).status === 404, JSON.stringify(pairs(seen)));

  // ── « These are two people », and back ──
  const set = await s('PUT', '/api/clients/apart', { a: n2, b: n1, apart: true }), after = (await f('GET', '/api/clients')).body;
  const back = await s('PUT', '/api/clients/apart', { a: n1, b: n2, apart: false }), again = (await f('GET', '/api/clients')).body;
  const wrong = [(await f('PUT', '/api/clients/apart', { a: n1, b: n1 })).status, (await f('PUT', '/api/clients/apart', { a: n1, b: 'x' })).status, (await f('PUT', '/api/clients/apart', {})).status];
  check(P + 'deux personnes : la paire quitte la liste, se retrouve à part, et peut revenir', set.status === 200 && !pairs(after).includes(key(n1, n2)) && after.apart.some(p => key(p.a.id, p.b.id) === key(n1, n2) && p.by) && back.status === 200 && pairs(again).includes(key(n1, n2)) && !again.apart.length, JSON.stringify([set.body, after.apart]));
  check(P + 'une paire impossible est refusée', wrong.join() === '404,404,404', wrong.join());
  check(P + 'la décision est au journal, avec le nom du contact', after.recent.some(x => x.action === 'contact_not_duplicate' && x.name === 'Paul Homonyme' && x.href), JSON.stringify(after.recent.slice(0, 3)));
  const own = (await s('GET', `/api/clients/duplicates/${a}`)).body.duplicates;
  const merged = await s('POST', `/api/profiles/${M(1)}/merge`, { other: M(2) });
  check(P + 'la fiche montre son doublon ; réunies, il n y en a plus', own.length === 1 && own[0].why === 'email' && merged.status === 200 && !pairs((await f('GET', '/api/clients')).body).includes(key(a, b)), JSON.stringify([own.length, merged.body]));

  // ── What is missing on the organisations ──
  await contact(10, 'Ana Loose', { email: 'ana@cc-loose.example' }); await contact(11, 'Bob Loose', { email: 'bob@cc-loose.example' });
  await contact(12, 'Cid Mail', { email: 'cid@gmail.com' }); await contact(13, 'Dan Mail', { email: 'dan@gmail.com' });
  await db("INSERT INTO contracts (organization_id, name, kind, quota, starts_on, ends_on, alert_percent, alert_days) VALUES (?, 'CC fin proche', 'unlimited', NULL, CURDATE() - INTERVAL 1 DAY, CURDATE() + INTERVAL 5 DAY, 80, 30), (?, 'CC tranquille', 'unlimited', NULL, CURDATE() - INTERVAL 1 DAY, CURDATE() + INTERVAL 300 DAY, 80, 30)", [alpha, beta]);
  let o = (await f('GET', '/api/clients')).body.organizations;
  const ids = l => l.map(x => x.id);
  check(P + 'sans responsable, ou confiée à quelqu un qui est parti', ids(o.unmanaged).includes(beta) && o.unmanaged.find(x => x.id === gone)?.gone === true && !ids(o.unmanaged).includes(alpha), JSON.stringify(o.unmanaged));
  check(P + 'réservée à ses responsables sans personne ; vide', ids(o.unread).includes(alpha) && !ids(o.unread).includes(beta) && ids(o.empty).includes(gone) && !ids(o.empty).includes(alpha), JSON.stringify([o.unread, o.empty]));
  check(P + 'une société à réunir par son domaine, jamais une messagerie publique', o.domains.find(d => d.domain === 'cc-loose.example')?.contacts === 2 && !o.domains.some(d => d.domain === 'gmail.com'), JSON.stringify(o.domains));
  check(P + 'le contrat qui finit bientôt, pas l autre', o.contracts.some(c => c.name === 'CC fin proche' && c.days === 5) && !o.contracts.some(c => c.name === 'CC tranquille'), JSON.stringify(o.contracts));

  // ── The effect of a domain is told before, and is the one that follows ──
  const effect = (await f('GET', `/api/organizations/${beta}/domain-effect`, undefined, { domains: '@CC-loose.example, gmail.com' })).body;
  const saved = await f('PATCH', `/api/organizations/${beta}`, { domains: 'cc-loose.example' });
  const [{ n: joined }] = await db('SELECT COUNT(*) AS n FROM contacts WHERE organization_id = ? AND org_manual = 0 AND email LIKE ?', [beta, '%@cc-loose.example']);
  const taken = (await f('GET', `/api/organizations/${alpha}/domain-effect`, undefined, { domains: 'cc-loose.example' })).body, leave = (await f('GET', `/api/organizations/${beta}/domain-effect`, undefined, { domains: '' })).body;
  check(P + 'ce qu un domaine change est annoncé avant, puis se produit', effect.publicOnes.join() === 'gmail.com' && effect.join >= 2 && saved.status === 200 && Number(joined) === 2 && taken.taken[0]?.organization === 'CC Beta' && leave.leave >= 2, JSON.stringify([effect, Number(joined), taken, leave]));

  // ── An organisation at a glance ──
  const hid = await ticket(3, { orgId: alpha, grade: hidden });
  const g1 = (await f('GET', `/api/organizations/${alpha}/overview`)).body, none = await f('GET', '/api/organizations/999999/overview');
  check(P + 'fiche organisation : tickets, contrat, personne pour lire', g1.figures.open === 2 && g1.tickets.length === 2 && g1.contract?.name === 'CC fin proche' && g1.unread === true && g1.people.length === 0 && none.status === 404, JSON.stringify(g1));
  await db('INSERT INTO grade_permissions VALUES (?, ?)', [gs, 'manage_settings']);
  await app('./utils/gradePermissions').invalidateGradeCache?.(G);
  const g2 = await s('GET', `/api/organizations/${alpha}/overview`);
  check(P + 'un ticket réservé à un grade n y est ni listé ni compté', g2.status === 200 && g2.body.figures.open === 1 && !g2.body.tickets.some(t => t.id === hid), JSON.stringify(g2.body));
  const named = await f('PUT', `/api/profiles/${M(3)}/organization`, { portalManager: true }), g3 = (await f('GET', `/api/organizations/${alpha}/overview`)).body, list = (await f('GET', `/api/organizations/${alpha}/contacts`)).body;
  check(P + 'une personne désignée est nommée, et l alerte s éteint', named.status === 200 && g3.unread === false && g3.people[0]?.manager === true && Number(list.find(c => c.id === n1)?.org_portal_manager) === 1, JSON.stringify([g3.people, list]));

  // ── What a contact sees: the answer to the team is the one of the member space ──
  await redis.set(`memberguilds:${M(3)}`, JSON.stringify([{ id: G, name: 'G' }]));
  await mkSession('CCM', { member: { id: M(3), username: 'client3', avatar: null } });
  const mate = await contact(14, 'Zoe Collegue', { orgId: alpha }), shared = await ticket(14, { orgId: alpha, subject: 'collègue' });
  const m = as('CCM'), view = (await f('GET', `/api/profiles/${M(3)}/portal`)).body, way = view.ways?.find(w => w.way === 'discord');
  const real = (await m('GET', '/api/member/tickets')).body.find(x => x.guild.id === G);
  check(P + 'ce qu un contact trouve : comme dans son espace', !!way && way.readsOrg === true && way.orgTickets === real.orgTickets.length && way.tickets === real.tickets.length && way.open === real.tickets.filter(t => t.status === 'open').length && real.orgTickets.some(t => t.id === shared), JSON.stringify([way, real.tickets.length, real.orgTickets.length]));
  const mine = (await f('GET', `/api/profiles/${M(14)}/portal`)).body.ways[0];
  check(P + 'une collègue sans rôle ne lit que les siens, et c est dit', !!mate && mine.readsOrg === false && mine.orgTickets === 0 && mine.tickets === 1 && mine.admin === false, JSON.stringify(mine));
  const byMail = (await f('GET', `/api/profiles/${M(10)}/portal`)).body.ways.find(w => w.way === 'email');
  await db('UPDATE guild_config SET portal_email_open = 1 WHERE id = 1');
  const byMail2 = (await f('GET', `/api/profiles/${M(10)}/portal`)).body.ways.find(w => w.way === 'email');
  check(P + 'par e-mail : ouvrir un ticket dépend du réglage', byMail?.opens === null && byMail2?.opens === 'emailOpen' && webOwnerIdFor('ana@cc-loose.example').length > 0, JSON.stringify([byMail, byMail2]));
  check(P + 'aucun sujet de ticket dans cette vue', !JSON.stringify(view).includes('sujet 3') && !JSON.stringify(view).includes('collègue'));

  // ── The latest news of a request ──
  const t3 = real.tickets.find(t => t.subject === 'sujet 3').id;
  const say = (source, author, at) => db('INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source, created_at) VALUES (?, ?, ?, ?, ?, ?)', [t3, author, 'x', 'texte', source, at]);
  const lastOf = async () => (await m('GET', '/api/member/tickets')).body.find(x => x.guild.id === G).tickets.find(t => t.id === t3).last;
  const l0 = await lastOf(); await say('user', M(3), new Date(Date.now() - 7200e3)); const l1 = await lastOf(); await say('web', S, new Date(Date.now() - 5400e3)); const inner = await lastOf(); await say('reply', S, new Date(Date.now() - 3600e3)); const l2 = await lastOf();
  check(P + 'dernière nouvelle : rien, le client, puis le support ; jamais une note interne', l0 === null && l1?.from === 'client' && String(inner.at) === String(l1.at) && l2?.from === 'support' && new Date(l2.at) > new Date(l1.at), JSON.stringify([l0, l1, l2]));
  const orgSide = (await m('GET', `/api/member/guilds/${G}/organization`)).body.organizations?.find(x => x.id === alpha);
  check(P + 'mon organisation : le vrai état des tickets, sans ticket réservé ni action à faire', orgSide?.tickets.length > 0 && orgSide.tickets.every(t => 'stage' in t && t.todo === null) && !orgSide.tickets.some(t => t.id === hid), JSON.stringify(orgSide?.tickets?.[0]));

  // ── The settings of the member space at a glance ──
  await db('UPDATE guild_config SET member_portal_enabled = 0 WHERE id = 1');
  const off = (await f('GET', '/api/portal-home/overview')).body;
  await db('UPDATE guild_config SET member_portal_enabled = 1 WHERE id = 1');
  const on = (await f('GET', '/api/portal-home/overview')).body, line = on.organizations?.find(x => x.id === alpha);
  check(P + 'réglages : ouvert ou fermé, ce que chaque organisation a de particulier', off.enabled === false && on.enabled === true && line?.visibility === 'manager' && line.managers === 1 && !on.organizations.some(x => x.id === gone) && !!on.brand?.spaceName, JSON.stringify([off.enabled, on.organizations]));
  await f('PUT', `/api/organizations/${alpha}/portal`, { name: 'Support Alpha', color: '#123456' });
  const look = (await f('GET', `/api/organizations/${alpha}/portal`)).body;
  check(P + 'apparence d une organisation : la sienne, et celle qui vaut quand elle ne dit rien', look.portal.name === 'Support Alpha' && look.under && look.under.name !== 'Support Alpha' && !!look.under.spaceName, JSON.stringify(look.under));

  // ── Left as found ──
  for (const id of [alpha, beta, gone]) await app('./utils/organizations').deleteOrg(db, id);
  const people = Array.from({ length: 14 }, (_, i) => M(i + 1));
  await db('DELETE FROM tickets WHERE owner_id IN (?)', [people]);
  await db('DELETE c FROM contacts c JOIN contact_identities i ON i.contact_id = c.id WHERE i.value IN (?)', [people]);
  await db('DELETE FROM user_grades WHERE user_id IN (?)', [[S, R]]); await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[S, R]]); await db('DELETE FROM grades WHERE id IN (?)', [[gs, gr, hidden]]);
  await db('UPDATE guild_config SET member_portal_enabled = ?, portal_email_open = ? WHERE id = 1', [cfg0.member_portal_enabled, cfg0.portal_email_open]);
};
