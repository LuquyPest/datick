// v15.2 « Traiter »: the home page's « À faire maintenant », the numbers of a list, the requester seen
// from a ticket, the articles offered in the reply box — each within the reader's visibility
module.exports.testTodo = async function testTodo({ check, req, db, G, sessions, mkSession }) {
  const P = 'traiter v15.2: ';
  const F = '100000000000000001', S = '100000000000000791', X = '100000000000000792', M = '200000000000000791';
  const grade = (await db("INSERT INTO grades (name) VALUES ('Traiter')")).insertId, hidden = (await db("INSERT INTO grades (name) VALUES ('Caché')")).insertId;
  for (const p of ['view_tickets', 'reply_ticket']) await db('INSERT INTO grade_permissions VALUES (?, ?)', [grade, p]);
  for (const [u, n] of [[S, 'traite'], [X, 'rien']]) await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, 'support')", [u, n]);
  await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [S, grade]);
  await mkSession('TF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('TS', { user: { id: S, username: 'traite', role: 'support' }, currentGuildId: G });
  await mkSession('TX', { user: { id: X, username: 'rien', role: 'support' }, currentGuildId: G });
  const as = who => (method, path, query) => req(method, path, { sid: sessions[who], query });
  const s = as('TS'), x = as('TX'), f = as('TF');
  const team = (await db("INSERT INTO teams (name) VALUES ('Traiter N1')")).insertId, other = (await db("INSERT INTO teams (name) VALUES ('Traiter N2')")).insertId;
  await db('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', [team, S]);
  let n = 0;
  const ids = [];
  const ticket = async (subject, o = {}) => {
    const t = { owner_id: M, owner_tag: 'nadia', channel_id: `traiter-${++n}`, status: 'open', subject, ...o };
    const id = (await db(`INSERT INTO tickets (${Object.keys(t).join(', ')}) VALUES (${Object.keys(t).map(() => '?').join(', ')})`, Object.values(t))).insertId;
    ids.push(id); return id;
  };
  const mine = async id => { await db('INSERT INTO ticket_assignees (ticket_id, user_id) VALUES (?, ?)', [id, S]); return id; };
  const wrote = id => db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, ?, 'nadia', 'toujours là ?', 'user')", [id, M]);

  // Late (response objective passed) and waiting: once only, in the first group
  const late = await mine(await ticket('zztraiter retard', { sla_policy_id: 1, tto_due_at: new Date(Date.now() - 3600e3) })); await wrote(late);
  const waiting = await mine(await ticket('zztraiter attente')); await wrote(waiting);
  await mine(await ticket('zztraiter calme'));
  const secret = await mine(await ticket('zztraiter secret', { visibility_grade_id: hidden, sla_policy_id: 1, tto_due_at: new Date(Date.now() - 3600e3) })); await wrote(secret);
  const free = await ticket('zztraiter libre', { team_id: team }), elsewhere = await ticket('zztraiter ailleurs', { team_id: other });
  const closed = await ticket('zztraiter fermé', { status: 'closed', owner_id: 'mail:0123456789abcdef01234791' });
  const task = (title, tid, due, state = 'todo') => db('INSERT INTO ticket_tasks (ticket_id, title, assignee_id, due_at, state) VALUES (?, ?, ?, ?, ?)', [tid, title, S, due, state]);
  await task('zz en retard', waiting, new Date(Date.now() - 86400e3)); await task('zz plus tard', waiting, new Date(Date.now() + 3 * 86400e3)); await task('zz faite', waiting, new Date(Date.now() - 86400e3), 'done'); await task('zz cachée', secret, new Date(Date.now() - 86400e3));
  const approve = tid => db("INSERT INTO ticket_approvals (ticket_id, approver_id, approver_name, reason, requested_by_tag) VALUES (?, ?, 'traite', 'zz geste', 'F')", [tid, S]);
  await approve(free); await approve(secret);
  await db("INSERT INTO ticket_reminders (ticket_id, user_id, remind_at, note) VALUES (?, ?, NOW(), 'zz rappeler')", [waiting, S]);
  const [cfg] = await db('SELECT changes_enabled, kb_public FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET changes_enabled = 1, kb_public = 1 WHERE id = 1');
  const change = (await db("INSERT INTO changes (title, status) VALUES ('zz bascule', 'pending')")).insertId;
  await db("INSERT INTO change_approvals (change_id, approver_id) VALUES (?, ?)", [change, S]);

  let r = await s('GET', '/api/dashboard/todo');
  const g = k => r.body.groups?.find(y => y.key === k) || { items: [], ids: [] };
  check(P + 'en retard, puis ceux qui attendent, chacun une fois', r.status === 200 && g('late').ids.join() === String(late) && g('waiting').ids.join() === String(waiting) && g('late').items[0].reasons.some(y => y.type === 'breached'), JSON.stringify([r.status, r.body]));
  check(P + 'non attribués de mes équipes seulement', g('unassigned').teams === true && g('unassigned').ids.includes(free) && !g('unassigned').ids.includes(elsewhere), JSON.stringify(g('unassigned')));
  check(P + 'validations : ticket visible et changement', g('approvals').items.map(y => y.path).join() === `/tickets/${free}?onglet=travail,/changements/${change}`, JSON.stringify(g('approvals')));
  check(P + 'tâches du jour ou en retard, à faire, d un ticket visible', g('tasks').items.map(y => y.title).join() === 'zz en retard' && g('tasks').items[0].late, JSON.stringify(g('tasks')));
  check(P + 'rappels du jour', g('reminders').items.map(y => y.title).join() === 'zz rappeler', JSON.stringify(g('reminders')));
  check(P + 'aucun ticket invisible nulle part', !JSON.stringify(r.body).includes('zztraiter secret'), JSON.stringify(r.body));
  await db('UPDATE guild_config SET changes_enabled = 0 WHERE id = 1');
  r = await s('GET', '/api/dashboard/todo');
  check(P + 'module coupé : rien des changements', g('approvals').items.every(y => y.kind === 'ticket') && g('approvals').total === 1, JSON.stringify(g('approvals')));
  r = await x('GET', '/api/dashboard/todo');
  check(P + 'sans droit de lire les tickets : aucun groupe de tickets', r.status === 200 && r.body.groups.map(y => y.key).join() === 'approvals', JSON.stringify(r.body));

  // ── The numbers of a list ──
  r = await s('GET', '/api/tickets/ids', { subject: 'zztraiter', status: 'open', sort: 'id:asc' });
  const list = await s('GET', '/api/tickets', { subject: 'zztraiter', status: 'open', sort: 'id:asc' });
  check(P + 'numéros d une liste : mêmes filtres, même ordre, même visibilité', r.status === 200 && r.body.ids.length === 5 && r.body.total === 5 && r.body.ids.join() === list.body.tickets.map(t => t.id).join() && !r.body.ids.includes(secret), JSON.stringify([r.body, list.body.tickets?.map(t => t.id)]));
  const codes = [await x('GET', '/api/tickets/ids'), await s('GET', '/api/tickets/ids', { status: 'nimporte' }), await s('GET', '/api/tickets/ids', { sort: 'nimporte:asc' })].map(y => y.status);
  check(P + 'numéros : droit requis, filtre ou tri inconnu refusé', codes.join() === '403,400,400', codes.join());

  // ── The requester ──
  const contact = (await db("INSERT INTO contacts (display_name, email, seed) VALUES ('Nadia Traite', 'nadia@traiter.test', ?)", [M])).insertId;
  await db('DELETE FROM contact_identities WHERE value IN (?)', [[M, 'mail:0123456789abcdef01234791']]);
  await db("INSERT INTO contact_identities (value, contact_id, kind) VALUES (?, ?, 'discord'), ('mail:0123456789abcdef01234791', ?, 'email')", [M, contact, contact]);
  r = await s('GET', `/api/tickets/${late}/requester`);
  const seen = r.body.tickets?.map(t => t.id) || [];
  check(P + 'demandeur : son contact et ses autres tickets, quelle que soit l adresse', r.status === 200 && r.body.contact.name === 'Nadia Traite' && r.body.contact.email === 'nadia@traiter.test' && r.body.contact.kinds.length === 2 && seen.includes(waiting) && seen.at(-1) === closed && !seen.includes(late) && r.body.total === 5, JSON.stringify(r.body));
  check(P + 'demandeur : un ticket invisible n est ni montré ni compté', !seen.includes(secret), JSON.stringify(seen));
  r = await f('GET', `/api/tickets/${late}/requester`);
  check(P + 'demandeur : le fondateur les voit tous', r.body.total === 6 && r.body.tickets.some(t => t.id === secret), JSON.stringify(r.body));
  r = await s('GET', `/api/tickets/${late}/history`);
  check(P + 'historique du membre : sans les tickets invisibles', r.status === 200 && r.body.some(t => t.id === closed) && !r.body.some(t => t.id === secret), JSON.stringify(r.body));
  const no = [await s('GET', `/api/tickets/${secret}/requester`), await x('GET', `/api/tickets/${late}/requester`), await s('GET', `/api/tickets/${secret}/kb-search`)].map(y => y.status);
  check(P + 'demandeur et articles : refusés sans droit sur le ticket', no.join() === '403,403,403', no.join());

  // ── Articles in the reply box ──
  const org = (await db("INSERT INTO organizations (name) VALUES ('Traiter SARL')")).insertId;
  const faq = async (question, visibility, extra = {}) => { const a = { question, answer: 'zzarticle texte', keywords: '', visibility, status: 'published', active: 1, created_by_tag: 'F', ...extra }; return (await db(`INSERT INTO faq_entries (${Object.keys(a).join(', ')}) VALUES (${Object.keys(a).map(() => '?').join(', ')})`, Object.values(a))).insertId; };
  const pub = await faq('zzarticle public', 'public'), mem = await faq('zzarticle membres', 'members'), staff = await faq('zzarticle équipe', 'staff'), orga = await faq('zzarticle organisation', 'organization', { organization_id: org }), draft = await faq('zzarticle brouillon', 'public', { status: 'draft' }), foreign = await faq('zzarticle autre équipe', 'team', { team_id: other });
  const find = async query => (await s('GET', `/api/tickets/${late}/kb-search`, query)).body;
  let a = await find({ q: 'zzarticle', mode: 'reply' });
  const got = l => l.map(y => y.id).sort((p, q) => p - q).join();
  check(P + 'réponse : jamais un article que le demandeur ne peut pas lire', got(a) === [pub, mem].join(), JSON.stringify(a));
  check(P + 'réponse : adresse publique, ou texte', a.find(y => y.id === pub)?.url?.includes(`/aide/${G}/${pub}`) && a.find(y => y.id === mem)?.url === null && a.find(y => y.id === mem)?.answer === 'zzarticle texte', JSON.stringify(a));
  await db('UPDATE tickets SET organization_id = ? WHERE id = ?', [org, late]);
  a = await find({ q: 'zzarticle', mode: 'reply' });
  check(P + 'réponse : l article de son organisation', got(a) === [pub, mem, orga].join(), JSON.stringify(a));
  a = await find({ q: 'zzarticle', mode: 'note' });
  check(P + 'note : aussi ceux de l équipe, sans brouillon ni article d une autre équipe', got(a) === [pub, mem, staff, orga].join(), JSON.stringify(a));
  await db('UPDATE guild_config SET kb_public = 0 WHERE id = 1');
  a = await find({ q: 'zzarticle public', mode: 'reply' });
  check(P + 'base publique coupée : pas d adresse morte', a.find(y => y.id === pub)?.url === null, JSON.stringify(a));

  await db('UPDATE guild_config SET changes_enabled = ?, kb_public = ? WHERE id = 1', [cfg.changes_enabled, cfg.kb_public]);
  await db('DELETE FROM faq_entries WHERE id IN (?)', [[pub, mem, staff, orga, draft, foreign]]);
  await db('DELETE FROM changes WHERE id = ?', [change]);
  await db('DELETE FROM tickets WHERE id IN (?)', [ids]);
  await db('DELETE FROM contact_identities WHERE contact_id = ?', [contact]);
  await db('DELETE FROM contacts WHERE id = ?', [contact]);
  await db('DELETE FROM organizations WHERE id = ?', [org]);
  await db('DELETE FROM team_members WHERE user_id = ?', [S]);
  await db('DELETE FROM teams WHERE id IN (?)', [[team, other]]);
  await db('DELETE FROM user_grades WHERE user_id = ?', [S]);
  await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[S, X]]);
  await db('DELETE FROM grade_permissions WHERE grade_id = ?', [grade]);
  await db('DELETE FROM grades WHERE id IN (?)', [[grade, hidden]]);
};
