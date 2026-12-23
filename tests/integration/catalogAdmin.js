// The catalogue for those who write it (v19.2, utils/catalogAdmin.js): draft and versions, agreement,
// tasks, SLA objective and custom fields of a request, overview, requests received, and a try.
module.exports.testCatalogAdmin = async function testCatalogAdmin({ check, req, app, db, G, sessions, redis, mkSession }) {
  const P = 'catalogue v19.2: ';
  const F = '100000000000000001', A = '100000000000001921', L = '100000000000001922', M = '200000000000000043', N = '200000000000000044';
  const Transfer = app('./utils/configTransfer'), approvals = app('./utils/approvals'), Recurring = app('./utils/recurring');
  const say = r => `${r.status} ${JSON.stringify(r.body).slice(0, 400)}`;
  let r;
  const [cfg0] = await db('SELECT member_portal_enabled, max_tickets_per_day, ticket_subjects FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET member_portal_enabled = 1, max_tickets_per_day = 50, ticket_subjects = ? WHERE id = 1', [JSON.stringify([{ label: 'Matériel v192' }])]);
  for (const [k, id, name, role] of [['V192F', F, 'v192f', 'fondateur'], ['V192A', A, 'v192a', 'support'], ['V192L', L, 'v192l', 'support']]) {
    await db('INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE role = VALUES(role)', [id, name, role]);
    await mkSession(k, { user: { id, username: name, role }, currentGuildId: G });
  }
  for (const [k, id, name] of [['V192M', M, 'membre192'], ['V192N', N, 'membre192n']]) { await redis.set(`memberguilds:${id}`, JSON.stringify([{ id: G, name: 'G' }])); await mkSession(k, { member: { id, username: name, avatar: null } }); }
  const as = k => (method, path, body) => req(method, path, { sid: sessions[k], body });
  const f = as('V192F'), a = as('V192A'), l = as('V192L'), m = as('V192M'), n = as('V192N');
  const grade = (await f('POST', '/api/grades', { name: 'Réglages v192', permissions: ['manage_settings'], parent_id: null })).body.id;
  await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, ?, ?)', [A, grade, F, 'v192f']);
  const team = (await db("INSERT INTO teams (name) VALUES ('Postes v192')")).insertId;
  const tasks = (await db('INSERT INTO task_templates (name, tasks) VALUES (?, ?)', ['Préparer v192', JSON.stringify([{ title: 'Commander' }, { title: 'Installer' }])])).insertId;
  const sla = (await db("INSERT INTO sla_policies (name, ttr_minutes, conditions, active, position) VALUES ('Matériel v192', 4000, '{}', 1, 999)")).insertId;
  const cf = (await db("INSERT INTO ticket_fields (label, type) VALUES ('Modèle v192', 'text')")).insertId, num = (await db("INSERT INTO ticket_fields (label, type) VALUES ('Quantité v192', 'number')")).insertId;
  const body = (extra = {}) => ({
    name: 'Matériel v192', description: 'Un poste', icon: '💻', category: 'Cat v192', askMessage: false, active: true, delayDays: 5, taskTemplateId: tasks, slaPolicyId: sla,
    fields: [{ key: 'model', label: 'Modèle voulu', type: 'text', required: true, fieldId: cf }, { key: 'qty', label: 'Combien', type: 'number', fieldId: num }], template: { subject: 'Matériel v192', type: 'request', teamId: team, priority: 'urgent' }, ...extra,
  });
  const service = (res, id) => res.body.services.find(s => s.id === id);

  // ── Rights ──
  const wall = await Promise.all([l('GET', '/api/catalog/overview'), l('GET', '/api/catalog/requests'), l('POST', '/api/catalog/try', { service: body() }), l('PUT', '/api/catalog/order', { ids: [] }), l('PUT', '/api/catalog/1/draft', body()), l('PATCH', '/api/catalog/1', { active: false }), l('GET', '/api/catalog/1/versions'), l('POST', '/api/catalog/1/versions/1/restore')]);
  check(P + 'tout ce qui prépare le catalogue demande la permission Paramètres', wall.every(x => x.status === 403), wall.map(x => x.status).join());

  // ── What a service accepts ──
  const bad = [];
  for (const x of [{ delayDays: 0 }, { delayDays: 91 }, { delayDays: 1.5 }, { taskTemplateId: 999999 }, { slaPolicyId: 999999 }, { approverId: '42' }, { approverId: F, orgApproval: true }, { approverId: F, extraTickets: [{ title: 'x' }] }, { fields: [{ label: 'A', required: true, fieldId: 999999 }] }, { fields: [{ label: 'A', required: true, fieldId: cf }, { label: 'B', fieldId: cf }] }]) bad.push((await f('POST', '/api/catalog', body(x))).status);
  check(P + 'délai, tâches, objectif SLA, accord et champs personnalisés vérifiés', bad.every(s => s === 400), bad.join());

  // ── Draft: what is offered does not move ──
  r = await f('POST', '/api/catalog', body({ active: false }));
  const id = r.body.id;
  check(P + 'un service créé hors ligne n a jamais été proposé', r.status === 200 && service(r, id).active === false && !service(r, id).publishedAt && (await m('GET', `/api/member/guilds/${G}/catalog`)).body.services.every(s => s.id !== id), say(r));
  r = await a('PATCH', `/api/catalog/${id}`, { active: true });
  check(P + 'proposé en un geste, première version gardée', service(r, id).active && !!service(r, id).publishedAt && (await a('GET', `/api/catalog/${id}/versions`)).body.versions.length === 1, say(r));
  r = await a('PUT', `/api/catalog/${id}/draft`, body({ name: 'Matériel v192 bis', delayDays: 9 }));
  const seen = async (who = m) => (await who('GET', `/api/member/guilds/${G}/catalog`)).body.services.find(s => s.id === id);
  check(P + 'le brouillon attend à côté du service proposé', r.status === 200 && service(r, id).name === 'Matériel v192' && service(r, id).draft?.name === 'Matériel v192 bis' && service(r, id).draftBy === 'v192a' && (await seen()).name === 'Matériel v192', say(r));
  r = await l('GET', '/api/catalog');
  check(P + 'le brouillon n est pas montré à qui ne prépare pas le catalogue', r.status === 200 && service(r, id)?.draft === null && !JSON.stringify(r.body).includes('v192 bis'), say(r));
  r = await a('PUT', `/api/catalog/${id}/draft`, body({ name: '' }));
  check(P + 'un brouillon est vérifié comme le reste', r.status === 400 && (await a('PUT', '/api/catalog/999999/draft', body())).status === 404, say(r));
  r = await a('DELETE', `/api/catalog/${id}/draft`);
  check(P + 'brouillon abandonné', service(r, id).draft === null && service(r, id).name === 'Matériel v192', say(r));
  await a('PUT', `/api/catalog/${id}/draft`, body({ name: 'Matériel v192 bis' }));
  r = await a('PUT', `/api/catalog/${id}`, body({ name: 'Matériel v192 bis' }));
  const vs = (await a('GET', `/api/catalog/${id}/versions`)).body.versions;
  check(P + 'publier remplace, vide le brouillon et garde la version', service(r, id).name === 'Matériel v192 bis' && service(r, id).draft === null && vs.map(v => v.service.name).join() === 'Matériel v192 bis,Matériel v192' && vs[0].by === 'v192a', JSON.stringify(vs).slice(0, 300));
  await a('PUT', `/api/catalog/${id}/draft`, body({ name: 'En attente v192' }));
  r = await a('POST', `/api/catalog/${id}/versions/${vs[1].id}/restore`);
  check(P + 'revenir à une version, sans perdre le brouillon', service(r, id).name === 'Matériel v192' && service(r, id).draft?.name === 'En attente v192' && (await a('POST', `/api/catalog/${id}/versions/999999/restore`)).status === 404, say(r));
  await a('DELETE', `/api/catalog/${id}/draft`);
  for (let i = 0; i < 21; i++) await a('PUT', `/api/catalog/${id}`, body());
  check(P + 'vingt versions au plus', (await a('GET', `/api/catalog/${id}/versions`)).body.versions.length === 20, '');
  // A service from before v19.2 has no version: what was offered until now is kept at the first change
  const old = (await db("INSERT INTO catalog_services (name, active, published_at, position) VALUES ('Ancien v192', 1, NOW(), 5000)")).insertId;
  await a('PUT', `/api/catalog/${old}`, { name: 'Ancien v192 changé', active: true });
  check(P + 'un service d avant garde ce qu il était', (await a('GET', `/api/catalog/${old}/versions`)).body.versions.map(v => v.service.name).join() === 'Ancien v192 changé,Ancien v192', '');

  // ── Order ──
  const all = (await a('GET', '/api/catalog')).body.services.map(s => s.id), turned = [...all].reverse();
  r = await a('PUT', '/api/catalog/order', { ids: turned });
  const at = await db('SELECT id FROM catalog_services ORDER BY position');
  check(P + 'ordre choisi ; une liste incomplète est refusée', r.status === 200 && at.map(x => x.id).join() === turned.join() && (await a('PUT', '/api/catalog/order', { ids: all.slice(1) })).status === 409 && (await a('PUT', '/api/catalog/order', { ids: all.map(() => all[0]) })).status === 409, say(r));

  // ── A custom field its author may not fill ──
  const locked = (await db("INSERT INTO ticket_fields (label, type, edit_access) VALUES ('Réservé v192', 'text', 'founders')")).insertId;
  r = await a('POST', '/api/catalog', body({ name: 'Interdit v192', active: false, fields: [{ label: 'X', required: true, fieldId: locked }] }));
  check(P + 'un champ que l auteur ne peut pas remplir est refusé', r.status === 403, say(r));

  // ── A request: tasks, objective, custom fields, delay ──
  const open = (who, sid, catalog) => who('POST', `/api/member/guilds/${G}/tickets`, { serviceId: sid, catalog, content: '' });
  const shown = await seen();
  check(P + 'le demandeur lit le délai, jamais ce que devient sa demande', shown.delayDays === 5 && shown.approval === null && !/fieldId|teamId|taskTemplateId|slaPolicyId|approverId/.test(JSON.stringify(shown)), JSON.stringify(shown));
  r = await open(m, id, { model: 'ThinkPad', qty: '2,5' });
  const t1 = r.body.ticketId;
  const [k1] = await db('SELECT * FROM tickets WHERE id = ?', [t1]);
  const titles = async t => (await db('SELECT title FROM ticket_tasks WHERE ticket_id = ? ORDER BY id', [t])).map(x => x.title).join(), values = await db('SELECT field_id, value FROM ticket_field_values WHERE ticket_id = ? ORDER BY field_id', [t1]);
  check(P + 'tâches ajoutées, objectif SLA posé', r.status === 200 && await titles(t1) === 'Commander,Installer' && k1.sla_policy_id === sla && !!Number(k1.sla_forced) && !!k1.ttr_due_at, `${say(r)} ${await titles(t1)}`);
  check(P + 'les réponses remplissent les champs personnalisés', values.find(v => v.field_id === cf)?.value === 'ThinkPad' && values.find(v => v.field_id === num)?.value === '2,5', JSON.stringify(values));
  r = await m('GET', `/api/member/tickets/${G}/${t1}`);
  check(P + 'le délai annoncé suit la demande', r.body.ticket?.service?.delayDays === 5 && r.body.ticket.service.asked === false, say(r));

  // ── The agreement of someone of the staff ──
  await a('PUT', `/api/catalog/${id}`, body({ approverId: F }));
  check(P + 'le demandeur sait qu un accord est demandé, pas à qui', (await seen()).approval === 'service' && !JSON.stringify(await seen()).includes(F), '');
  const ask = async who => { const x = await open(who, id, { model: 'Dell' }); const t = x.body.ticketId; const [p] = await db('SELECT * FROM ticket_approvals WHERE ticket_id = ?', [t]); return { t, p }; };
  const yes = await ask(m), no = await ask(n);
  r = await m('GET', `/api/member/tickets/${G}/${yes.t}`);
  check(P + 'la demande attend l accord, et son travail aussi', yes.p?.kind === 'service' && yes.p.approver_id === F && yes.p.status === 'pending' && await titles(yes.t) === '' && r.body.ticket.service.asked === true, `${JSON.stringify(yes.p)} ${say(r)}`);
  r = await a('GET', '/api/catalog/overview');
  check(P + 'qui ne voit pas les tickets n en lit pas le nombre', r.status === 200 && r.body.services.every(s => s.total === 0) && (await a('GET', '/api/catalog/requests')).status === 403, say(r));
  r = await f('GET', '/api/catalog/overview');
  let u = r.body.services.find(s => s.id === id);
  check(P + 'usage : reçues, en cours, à prendre, en attente d accord', r.body.portal === true && u.total === 3 && u.month === 3 && u.before === 0 && u.open === 3 && u.asked === 2 && u.untaken === 1 && !!u.lastAt && u.problems.length === 0, JSON.stringify(u));
  const ticketRow = async t => (await db('SELECT * FROM ticket_approvals WHERE ticket_id = ?', [t]))[0];
  const tm = app('./utils/ticketManager').createManager(db, null, G);
  await approvals.decide({ db, client: null, guildId: G, approval: yes.p, decision: 'approved', comment: '', decider: { id: F, tag: 'v192f' }, tm });
  await approvals.decide({ db, client: null, guildId: G, approval: no.p, decision: 'rejected', comment: 'Pas ce trimestre', decider: { id: F, tag: 'v192f' }, tm });
  const [kn] = await db('SELECT status FROM tickets WHERE id = ?', [no.t]);
  check(P + 'accord donné : le travail commence ; refusé : la demande est fermée sans tâche', await titles(yes.t) === 'Commander,Installer' && (await ticketRow(yes.t)).status === 'approved' && kn.status === 'closed' && await titles(no.t) === '', `${await titles(yes.t)} ${kn.status}`);

  // ── The requests received ──
  await db('UPDATE tickets SET visibility_grade_id = -1 WHERE id = ?', [yes.t]);
  const child = (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, catalog_service_id) VALUES (?, 'membre192', 'v192-child', 'open', 'Enfant v192', ?)", [M, id])).insertId;
  await db("INSERT INTO ticket_links (ticket_a, ticket_b, created_by_tag, kind, from_id) VALUES (?, ?, 'x', 'parent', ?)", [t1, child, t1]);
  const rec = (await db("INSERT INTO recurring_tickets (name, content, frequency, run_time) VALUES ('Rec v192', 'x', 'daily', '09:00')")).insertId;
  const planned = rec ? (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, catalog_service_id) VALUES (?, 'planning', 'v192-rec', 'open', 'Planifié v192', ?)", [Recurring.ownerOf(G, rec), id])).insertId : 0;
  const got = async (q = '') => (await f('GET', `/api/catalog/requests?service=${id}${q}`)).body;
  let g = await got();
  check(P + 'demandes reçues : une ligne par demande, ni les tickets enfants ni les tickets planifiés', !!planned && g.rows.every(x => ![child, planned].includes(x.id)) && g.rows.some(x => x.id === t1 && x.service.id === id && x.state === 'untaken'), JSON.stringify(g).slice(0, 500));
  await db("INSERT INTO grade_permissions (grade_id, permission) VALUES (?, 'view_tickets')", [grade]);
  const limited = (await a('GET', `/api/catalog/requests?service=${id}`)).body, part = (await a('GET', '/api/catalog/overview')).body.services.find(s => s.id === id);
  check(P + 'un ticket limité ne se lit ni ne se compte', g.rows.some(x => x.id === yes.t) && limited.rows?.length === g.rows.length - 1 && limited.rows.every(x => x.id !== yes.t) && part.total === g.total - 1, JSON.stringify([limited, part]).slice(0, 400));
  check(P + 'filtres : état, recherche, numéro, page', (await got('&state=closed')).rows.map(x => x.id).join() === String(no.t) && (await got(`&q=%23${t1}`)).rows.map(x => x.id).join() === String(t1) && (await got('&q=member44')).total === 1 && (await got('&limit=1')).rows.length === 1 && (await got('&state=constructor')).total === g.total, '');
  g = await f('GET', '/api/catalog/overview'); u = g.body.services.find(s => s.id === id);
  check(P + 'la vue d ensemble compte les mêmes demandes', u.total === (await got()).total, `${u.total} ${(await got()).total}`);

  // ── What is wrong ──
  await db('DELETE FROM task_templates WHERE id = ?', [tasks]); await db('UPDATE sla_policies SET active = 0 WHERE id = ?', [sla]); await db('DELETE FROM dashboard_users WHERE user_id = ?', [L]);
  await db('UPDATE catalog_services SET approver_id = ? WHERE id = ?', [L, id]);
  u = (await f('GET', '/api/catalog/overview')).body.services.find(s => s.id === id);
  check(P + 'ce qui cloche est dit : tâches, objectif et personne disparus', u.problems.sort().join() === 'approver,sla,tasks', JSON.stringify(u.problems));

  // ── A try writes nothing ──
  const tpl2 = (await db('INSERT INTO task_templates (name, tasks) VALUES (?, ?)', ['Essai v192', JSON.stringify([{ title: 'Vérifier' }])])).insertId;
  const count = async () => JSON.stringify(await db('SELECT (SELECT COUNT(*) FROM tickets) AS t, (SELECT COUNT(*) FROM catalog_services) AS s, (SELECT COUNT(*) FROM ticket_approvals) AS a, (SELECT COUNT(*) FROM ticket_tasks) AS k'));
  const before = await count(), tried = body({ taskTemplateId: tpl2, extraTickets: [{ title: 'Badge v192', teamId: team, showIf: { key: 'qty', op: 'gt', value: '1', rules: [{ key: 'qty', op: 'gt', value: '1' }] } }] });
  const no1 = await a('POST', '/api/catalog/try', { service: tried, answers: {} }), one = await a('POST', '/api/catalog/try', { service: tried, answers: { model: 'X1', qty: '1' } }), two = await a('POST', '/api/catalog/try', { service: tried, answers: { model: 'X1', qty: '2' } });
  check(P + 'essai : une réponse manquante est dite', no1.body.ok === false && /Modèle voulu/.test(no1.body.refused), say(no1));
  check(P + 'essai : le ticket, son équipe, ses tâches, son objectif, ses champs, ses autres tickets', two.body.ok && two.body.ticket.subject === 'Matériel v192' && two.body.ticket.team === 'Postes v192' && two.body.ticket.tasks.titles.join() === 'Vérifier' && two.body.sla === 'Matériel v192' && two.body.delayDays === 5
    && two.body.fields.map(x => x.label).join() === 'Modèle v192,Quantité v192' && one.body.extra.length === 0 && two.body.extra[0]?.subject === 'Badge v192', say(two));
  check(P + 'essai : rien n est écrit', await count() === before, `${before} ${await count()}`);

  // ── Templates of tasks: used by; export and import ──
  r = await a('POST', '/api/catalog', body({ name: 'Exporté v192', taskTemplateId: tpl2, approverId: F, active: true }));
  const exp = r.body.id;
  const used = (await a('GET', '/api/task-templates')).body.templates.find(t => t.id === tpl2)?.usedBy, unseen = (await l('GET', '/api/task-templates')).body.templates?.find(t => t.id === tpl2)?.usedBy;
  check(P + 'un modèle de tâches dit où il sert', used?.some(x => x.kind === 'service' && x.id === exp) && unseen === undefined, JSON.stringify([used, unseen]));
  const file = JSON.parse(JSON.stringify(await Transfer.exportConfig(db))), out = (file.services || []).find(s => s.name === 'Exporté v192');
  check(P + 'export : des noms, ni numéro ni personne', out?.taskTemplate === 'Essai v192' && out.slaPolicy === 'Matériel v192' && out.delayDays === 5 && out.fields[0].customField === 'Modèle v192' && out.fields[0].fieldId === undefined && !JSON.stringify(out).includes(F), JSON.stringify(out));
  await db('DELETE FROM catalog_services WHERE id = ?', [exp]);
  await Transfer.importConfig(db, { format: file.format, version: file.version, services: [out] }, { applyConfig: async () => ({ ok: true, count: 0 }) }).catch(e => check(P + 'import', false, e.stack));
  const back = (await a('GET', '/api/catalog')).body.services.find(s => s.name === 'Exporté v192');
  check(P + 'import : tâches, objectif, délai et champs retrouvés par leur nom, sans accord', back?.taskTemplateId === tpl2 && back.slaPolicyId === sla && back.delayDays === 5 && back.fields[0].fieldId === cf && back.approverId === null, JSON.stringify(back)?.slice(0, 500));
  const events = (await db("SELECT DISTINCT action FROM audit_log WHERE action LIKE 'catalog%'")).map(x => x.action);
  check(P + 'chaque geste au journal', ['catalog_active', 'catalog_draft', 'catalog_draft_drop', 'catalog_order', 'catalog_restore', 'catalog_save'].every(x => events.includes(x)), events.join());

  await db("DELETE FROM catalog_service_versions WHERE service_id IN (SELECT id FROM catalog_services WHERE name LIKE '%v192%')"); await db("DELETE FROM catalog_services WHERE name LIKE '%v192%'");
  await db('DELETE FROM ticket_links WHERE ticket_a = ? OR ticket_b = ?', [child, child]); await db("UPDATE tickets SET status = 'closed', catalog_service_id = NULL WHERE catalog_service_id = ?", [id]);
  if (rec) await db('DELETE FROM recurring_tickets WHERE id = ?', [rec]);
  await db("DELETE FROM ticket_fields WHERE label LIKE '%v192'"); await db("DELETE FROM task_templates WHERE name LIKE '%v192'"); await db('DELETE FROM sla_policies WHERE id = ?', [sla]); await db('DELETE FROM teams WHERE id = ?', [team]);
  await db('DELETE FROM user_grades WHERE user_id = ?', [A]); await f('DELETE', `/api/grades/${grade}`); await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[A, L]]);
  await redis.del(`memberguilds:${M}`); await redis.del(`memberguilds:${N}`);
  await db('UPDATE guild_config SET member_portal_enabled = ?, max_tickets_per_day = ?, ticket_subjects = ? WHERE id = 1', [cfg0.member_portal_enabled, cfg0.max_tickets_per_day, typeof cfg0.ticket_subjects === 'string' || cfg0.ticket_subjects === null ? cfg0.ticket_subjects : JSON.stringify(cfg0.ticket_subjects)]);
};
