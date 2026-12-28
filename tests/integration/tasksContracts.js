// v23.4 (conception/v23-taches-contrats.md): tasks that wait for another one, templates with people and a
// chain, the page of the tasks; the page of the contracts, their record and their renewal.
module.exports.testTasksContracts = async function testTasksContracts({ check, req, app, db, G, sessions, mkSession }) {
  const P = 'v23.4: ', say = (...x) => JSON.stringify(x.map(r => (r?.status && 'body' in r ? [r.status, r.body] : r))).slice(0, 1500);
  const F = '100000000000234001', A = '100000000000234002', B = '100000000000234003', M = '100000000000234004', N = '100000000000234005', GONE = '100000000000234006', OWNER = '200000000000234001';
  const people = [[F, 'tc fondateur', 'fondateur'], [A, 'tc anna', 'support'], [B, 'tc bruno', 'support'], [M, 'tc réglages', 'support'], [N, 'tc rien', 'support'], [GONE, 'tc parti', 'support']], as = {};
  for (const [id, name, role] of people) await db('INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, ?)', [id, name, role]);
  for (const [id, name, role] of people) { await mkSession(`TC${id}`, { user: { id, username: name, role }, currentGuildId: G }); as[id] = (method, path, body, query) => req(method, `/api${path}`, { sid: sessions[`TC${id}`], body, query }); }
  const f = as[F], a = as[A], b = as[B], m = as[M], n = as[N], one = async (sql, p) => (await db(sql, p))[0];
  const grades = [], grade = async (name, perms, ...who) => { const id = (await db('INSERT INTO grades (name) VALUES (?)', [name])).insertId; grades.push(id); for (const p of perms) await db('INSERT INTO grade_permissions (grade_id, permission) VALUES (?, ?)', [id, p]); for (const u of who) await db("INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, 'x', 'x')", [u, id]); };
  await grade('TC équipe', ['view_tickets', 'reply_ticket'], A, B, GONE); await grade('TC réglages', ['manage_settings'], M); await grade('TC rien', [], N);
  const team = (await db("INSERT INTO teams (name) VALUES ('TC équipe')")).insertId, lost = (await db("INSERT INTO teams (name) VALUES ('TC équipe supprimée')")).insertId;
  await db('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', [team, A]);
  let k = 0; const tickets = [], tpls = [], orgs = [];
  const ticket = async (o = {}) => { const id = (await db('INSERT INTO tickets (owner_id, owner_tag, channel_id, subject, status, visibility_grade_id, organization_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [OWNER, 'tc demandeur', `tc-${++k}`, o.subject || `TC sujet ${k}`, o.status || 'open', o.vis || null, o.org || null, o.at || new Date()])).insertId; tickets.push(id); return id; };
  // ── What is told is only written down here ──
  const sse = app('./utils/sse'), real = sse.sendToUser, told = [];
  sse.sendToUser = (g, id, event, data) => { if (people.some(p => p[0] === String(id))) told.push([String(id), data.kind, data.title, data.body]); return real(g, id, event, data); };
  const wait = ms => new Promise(ok => { setTimeout(ok, ms); });
  const sent = async () => { for (let last = -1, calm = 0; calm < 4;) { calm = last === told.length ? calm + 1 : 0; last = told.length; await wait(50); } return told.splice(0); };
  let r;
  try {
    // ── A task that waits for another one ──
    const t = await ticket(), url = `/tickets/${t}/tasks`, find = (x, title) => x.body.tasks.find(y => y.title === title);
    const add = async (title, o = {}) => find(await f('POST', url, { title, ...o }), title);
    const t1 = await add('Commander', { assigneeId: B }), t2 = await add('Installer', { assigneeId: A, afterId: t1.id, afterDays: 3 });
    let s = await sent();
    check(`${P}une tâche qui attend est bloquée, sans date, et sa personne n est pas encore prévenue`, t2.blocked === true && t2.afterId === t1.id && t2.afterTitle === 'Commander' && t2.afterDays === 3 && t2.dueAt === null && t1.blocked === false && s.length === 1 && s[0][0] === B, say(t1, t2, s));
    r = await f('PATCH', `${url}/${t2.id}`, { state: 'done' });
    check(`${P}elle ne se termine pas avant celle qu elle attend`, r.status === 409 && r.body.error.includes('Commander'), say(r));
    const loop = [await f('PATCH', `${url}/${t1.id}`, { afterId: t2.id }), await f('PATCH', `${url}/${t1.id}`, { afterId: t1.id })];
    const t3 = await add('Vérifier', { afterId: t2.id }), far = await f('PATCH', `${url}/${t1.id}`, { afterId: t3.id });
    const child = find(await f('POST', url, { title: 'Sous-étape', parentId: t1.id }), 'Sous-étape'), byChild = [await f('PATCH', `${url}/${child.id}`, { afterId: t1.id }), await f('PATCH', `${url}/${child.id}`, { afterId: t3.id }), await f('POST', url, { title: 'Sous-étape 2', parentId: t1.id, afterId: t3.id })];
    check(`${P}aucune boucle, directe, par une suite de tâches ou par une sous-tâche`, [...loop, far, ...byChild].every(x => x.status === 409) && (await one('SELECT after_id FROM ticket_tasks WHERE id = ?', [t1.id])).after_id === null, say(...loop, far, ...byChild));
    const [x1, x2] = [await add('Croisée 1'), await add('Croisée 2')];
    r = await Promise.all([f('PATCH', `${url}/${x1.id}`, { afterId: x2.id }), f('PATCH', `${url}/${x2.id}`, { afterId: x1.id })]);
    check(`${P}deux personnes qui font une boucle à elles deux : une seule passe`, r.map(x => x.status).sort().join() === '200,409', say(...r));
    const other = await ticket(), foreign = find(await f('POST', `/tickets/${other}/tasks`, { title: 'Ailleurs' }), 'Ailleurs');
    r = [await f('PATCH', `${url}/${t3.id}`, { afterId: foreign.id }), await f('PATCH', `${url}/${x1.id}`, { afterId: null }), await f('PATCH', `${url}/${x1.id}`, { afterDays: 2 }), await f('PATCH', `${url}/${t2.id}`, { afterDays: 400 })];
    check(`${P}pas de tâche d un autre ticket, ni de délai sans tâche attendue ou hors limites`, r.map(x => x.status).join() === '404,200,400,400', say(...r));
    await f('PATCH', `${url}/${child.id}`, { state: 'done' }); await sent();
    r = await Promise.all([1, 2].map(() => f('PATCH', `${url}/${t1.id}`, { state: 'done' })));
    s = await sent(); let row = find(r[0].body.tasks ? r[0] : r[1], 'Installer');
    check(`${P}la première finie, deux clics au même moment : la suivante est à faire, datée, et sa personne prévenue une fois`, r.every(x => x.status === 200) && row.blocked === false && Math.abs(new Date(row.dueAt) - Date.now() - 3 * 864e5) < 60000 && s.length === 1 && s[0][0] === A && s[0][3].includes('Commander') && s[0][3].includes('Installer'), say(row, s));
    await f('PATCH', `${url}/${t1.id}`, { state: 'todo' });
    r = find(await f('GET', url), 'Installer'); await f('PATCH', `${url}/${t1.id}`, { state: 'done' }); s = await sent();
    check(`${P}rouverte puis refinie : bloquée entre-temps, mais pas de second message`, r.blocked === true && find(await f('GET', url), 'Installer').blocked === false && s.length === 0, say(r, s));
    r = await f('PATCH', `${url}/${t2.id}`, { dueAt: '2027-03-01T09:00:00Z' });
    check(`${P}une date écrite à la main ne suit plus l autre tâche`, find(r, 'Installer').afterDays === null && find(r, 'Installer').dueAt.startsWith('2027-03-01'), say(find(r, 'Installer')));
    const v = find(r, 'Installer').version, two = [await a('PATCH', `${url}/${t2.id}`, { title: 'Installer le poste', version: v }), await b('PATCH', `${url}/${t2.id}`, { title: 'Écrasé', version: v })];
    check(`${P}deux personnes sur la même tâche : la seconde est refusée, rien n est écrasé`, two[0].status === 200 && two[1].status === 409 && two[1].body.conflict?.field === 'task' && (await one('SELECT title FROM ticket_tasks WHERE id = ?', [t2.id])).title === 'Installer le poste', say(...two));
    await f('PATCH', `${url}/${t3.id}`, { assigneeId: B }); s = await sent();
    r = await f('DELETE', `${url}/${t2.id}`); const s2 = await sent();
    check(`${P}la tâche attendue supprimée : l autre n attend plus, sa personne est prévenue`, s.length === 0 && r.status === 200 && find(r, 'Vérifier').afterId === null && !find(r, 'Vérifier').blocked && s2.length === 1 && s2[0][0] === B, say(r, s, s2));

    // ── Templates ──
    const model = { name: 'TC arrivée', tasks: [{ title: 'M1', assigneeId: A, dueInDays: 1 }, { title: 'M2', assigneeId: GONE, teamId: lost, after: 0, afterDays: 2 }, { title: 'M3', assigneeId: B, teamId: team, after: 1 }, { title: 'M4', assigneeId: A }] };
    r = await f('POST', '/task-templates', model); const tpl = r.body.id; tpls.push(tpl);
    const bad = await Promise.all([[{ title: 'x', after: 1 }, { title: 'y', after: 0 }], [{ title: 'x', after: 0 }], [{ title: 'x', after: 4 }], [{ title: 'x', afterDays: 1 }], [{ title: 'x', assigneeId: OWNER }]].map(tasks => f('POST', '/task-templates', { name: 'TC mauvais', tasks })));
    check(`${P}modèle avec personne, équipe et enchaînement ; boucle, place ou personne inconnue refusées`, r.status === 200 && r.body.templates.find(x => x.id === tpl).tasks[1].after === 0 && bad.every(x => x.status === 400), say(r.body.templates?.find(x => x.id === tpl), ...bad));
    await db('DELETE FROM dashboard_users WHERE user_id = ?', [GONE]); await db('DELETE FROM teams WHERE id = ?', [lost]);
    const secret = await ticket({ vis: -1 }), t4 = await ticket(), u4 = `/tickets/${t4}/tasks`;
    const plan = await a('GET', `${u4}/preview`, undefined, { template: tpl }), hidden = await f('GET', `/tickets/${secret}/tasks/preview`, undefined, { template: tpl }), closed = await Promise.all([a('GET', `/tickets/${secret}/tasks/preview`, undefined, { template: tpl }), n('GET', `${u4}/preview`, undefined, { template: tpl })]);
    check(`${P}aperçu : ce qui sera ajouté, qui est parti, et rien n est écrit`, plan.status === 200 && plan.body.tasks.length === 4 && plan.body.tasks[1].gone === true && plan.body.tasks[1].teamGone === true && plan.body.tasks[2].teamName === 'TC équipe' && plan.body.tasks.every(x => !x.unseen) && Number((await one('SELECT COUNT(*) AS n FROM ticket_tasks WHERE ticket_id = ?', [t4])).n) === 0, say(plan));
    check(`${P}aperçu : dit qui ne voit pas le ticket ; refusé à qui ne peut pas y écrire`, hidden.body.tasks?.[0].unseen === true && closed.every(x => x.status === 403), say(hidden, ...closed));
    await sent();
    r = await Promise.all([1, 2].map(() => f('POST', u4, { templateId: tpl, last: plan.body.last, version: plan.body.template.version })));
    s = await sent(); const list = (await f('GET', u4)).body.tasks;
    check(`${P}deux clics sur « Ajouter » : un seul modèle posé, une personne partie n arrête rien`, r.map(x => x.status).sort().join() === '200,409' && list.length === 4 && list[1].assigneeId === null && list[1].afterId === list[0].id && list[1].afterDays === 2 && list[2].afterId === list[1].id && !!list[0].dueAt, say(...r, list));
    check(`${P}un message par personne, pour ce qui peut commencer seulement`, s.length === 1 && s[0][0] === A && s[0][3].includes('M1') && s[0][3].includes('M4'), say(s));
    r = [await f('PUT', `/task-templates/${tpl}`, { ...model, tasks: [{ title: 'M1' }], version: 1 }), await f('PUT', `/task-templates/${tpl}`, { ...model, name: 'TC écrasé', tasks: [{ title: 'M9' }], version: 1 })];
    check(`${P}deux personnes sur le même modèle : la seconde est refusée`, r[0].status === 200 && r[1].status === 409 && r[1].body.conflict?.field === 'template', say(...r));
    await db('INSERT INTO task_templates (name, tasks) VALUES (?, ?)', ['TC ancien', JSON.stringify([{ title: 'Vieux 1', description: '', teamId: null, plannedMinutes: 10, visible: false, dueInDays: 2 }, { title: 'Vieux 2', description: '', teamId: null, plannedMinutes: null, visible: true, dueInDays: null }])]);
    const oldId = (await one("SELECT id FROM task_templates WHERE name = 'TC ancien'")).id; tpls.push(oldId);
    const t5 = await ticket(); r = await f('POST', `/tickets/${t5}/tasks`, { templateId: oldId });
    check(`${P}un modèle d avant s applique comme avant`, r.status === 200 && r.body.tasks.length === 2 && r.body.tasks.every(x => !x.blocked && x.afterId === null) && Math.abs(new Date(r.body.tasks[0].dueAt) - Date.now() - 2 * 864e5) < 60000 && r.body.tasks[1].visible, say(r));
    await f('PUT', `/task-templates/${tpl}`, { ...model, tasks: [{ title: 'M1', assigneeId: A }, { title: 'M2', after: 0 }] });
    const T = app('./utils/configTransfer'), exported = await T.exportConfig(db, G);
    check(`${P}l export des réglages garde l enchaînement et laisse les personnes`, exported.taskTemplates.find(x => x.name === 'TC arrivée')?.tasks[1].after === 0 && !JSON.stringify(exported.taskTemplates).includes('assigneeId'), say(exported.taskTemplates.find(x => x.name === 'TC arrivée')));

    // ── The page of the tasks ──
    const board = (who, q = {}) => who('GET', '/tasks', undefined, { q: 'TC page', limit: 100, ...q }), titles = x => (x.body.tasks || []).map(y => y.title).sort().join();
    const before = (await f('GET', '/tasks')).body.counts;
    const pg = await ticket({ subject: 'TC page' }), pgSecret = await ticket({ subject: 'TC page', vis: -1 }), pgClosed = await ticket({ subject: 'TC page', status: 'closed' }), put = async (tk, title, o = {}) => find(await f('POST', `/tickets/${tk}/tasks`, { title, ...o }), title);
    const p1 = await put(pg, 'à anna', { assigneeId: A, dueAt: new Date(Date.now() - 864e5) }); await put(pg, 'attend', { assigneeId: B, afterId: p1.id }); await put(pg, 'équipe', { teamId: team, dueAt: new Date(Date.now() + 3 * 864e5) }); await put(pg, 'libre');
    const fin = await put(pg, 'finie', { assigneeId: A }); await f('PATCH', `/tickets/${pg}/tasks/${fin.id}`, { state: 'done' });
    await put(pgSecret, 'secrète', { assigneeId: A }); await db("INSERT INTO ticket_tasks (ticket_id, title, assignee_id) VALUES (?, 'fermée', ?)", [pgClosed, A]);
    r = await Promise.all(['mine', 'team', 'late', 'blocked', 'nobody', 'all'].map(view => board(a, { view })));
    check(`${P}page des tâches : les miennes, mon équipe, en retard, bloquées, sans personne`, r.map(titles).join('|') === ['à anna', 'à anna,équipe', 'à anna', 'attend', 'libre,équipe', 'attend,libre,à anna,équipe'].join('|'), r.map(titles).join('|'));
    const founder = await board(f, { view: 'all' }), refused = await n('GET', '/tasks');
    check(`${P}seulement les tickets ouverts que la personne peut voir`, titles(founder).includes('secrète') && !titles(founder).includes('fermée') && !JSON.stringify(r.map(x => x.body)).includes('secrète') && refused.status === 403, say(founder.body.total, refused));
    const now = (await f('GET', '/tasks')).body.counts, mineOf = (await a('GET', '/tasks')).body;
    check(`${P}les chiffres suivent`, now.late - before.late === 1 && now.blocked - before.blocked === 1 && now.nobody - before.nobody === 2 && now.all - before.all === 5 && mineOf.counts.mine === mineOf.total && mineOf.hasTeam, say(before, now, mineOf.counts));
    r = await Promise.all([{ person: B }, { person: 'none' }, { team }, { due: 'none' }, { due: 'week' }, { state: 'done' }, { q: 'TC page libre' }, { q: `#${pg} attend` }, { q: '100%_' }].map(q => board(a, { view: 'all', ...q })));
    check(`${P}filtres : personne, équipe, échéance, état, recherche`, r.map(titles).join('|') === 'attend|libre,équipe|équipe|attend,libre|à anna,équipe|finie|libre|attend|', r.map(titles).join('|'));
    r = await board(a, { view: 'all', sort: 'due', limit: 1, offset: 1 });
    check(`${P}par page, la plus pressée d abord, sans date à la fin`, r.body.total === 4 && r.body.tasks.length === 1 && r.body.tasks[0].title === 'équipe' && (await board(a, { view: 'all', sort: 'x; DROP', dir: 'y' })).status === 200, say(r));

    // ── Contracts ──
    const day = d => { const x = new Date(); x.setDate(x.getDate() + d); return app('./utils/contracts').ymd(x); }, C = app('./utils/contracts');
    const org = (await db("INSERT INTO organizations (name) VALUES ('TC SARL')")).insertId, sub = (await db("INSERT INTO organizations (name, parent_id) VALUES ('TC SARL Nord', ?)", [org])).insertId; orgs.push(sub, org);
    const contract = async o => { const x = await f('POST', `/organizations/${org}/contracts`, { kind: 'hours', quota: 600, startsOn: day(-70), endsOn: day(20), ...o }); return x.body.contracts?.find(c => c.name === o.name); };
    const c1 = await contract({ name: 'TC heures', notes: 'TC note interne' }), c2 = await contract({ name: 'TC tickets', kind: 'tickets', quota: 3, endsOn: null, alertPercent: 60 }), c3 = await contract({ name: 'TC futur', startsOn: day(40), endsOn: day(80) }), c4 = await contract({ name: 'TC calme', startsOn: day(-5), endsOn: day(300) });
    const tk1 = await ticket({ org, subject: 'TC visible', at: new Date(Date.now() - 40 * 864e5) }), tk2 = await ticket({ org: sub, subject: 'TC cachée', vis: -1 });
    const time = (tk, minutes, ago) => db("INSERT INTO ticket_time (ticket_id, user_id, user_tag, source, started_at, ended_at, seconds) VALUES (?, ?, 'x', 'manual', NOW() - INTERVAL ? DAY, NOW() - INTERVAL ? DAY, ?)", [tk, A, ago, ago, minutes * 60]);
    await time(tk1, 120, 40); await time(tk1, 60, 0); await time(tk2, 90, 0);
    const get = async (who = f) => { const x = await who('GET', '/contracts'); return { ...x, of: name => x.body.contracts?.find(c => c.name === name) }; };
    r = await get(); const flags = name => r.of(name)?.flags.join();
    check(`${P}tous les contrats sur une page, avec ce qui attend`, r.status === 200 && flags('TC heures') === 'ending' && flags('TC tickets') === 'low' && flags('TC futur') === '' && flags('TC calme') === '' && r.of('TC heures').organizationName === 'TC SARL' && r.of('TC heures').daysLeft === 20 && r.of('TC heures').used === 270, say(r.of('TC heures'), r.of('TC tickets')));
    const extra = [await ticket({ org }), await ticket({ org })]; r = await get();
    check(`${P}dépassé : plus que prévu, et non juste au bout`, flags('TC tickets') === 'over' && r.of('TC tickets').used === 4 && extra.length === 2, say(r.of('TC tickets')));
    const reader = await get(a);
    check(`${P}l équipe lit les contrats, sans les notes`, reader.status === 200 && reader.of('TC heures').used === 270 && !JSON.stringify(reader.body).includes('TC note interne') && r.of('TC heures').notes === 'TC note interne' && reader.body.manage === false, say(reader.of('TC heures')));
    const [ra, rf, rn] = await Promise.all([a, f, n].map(who => who('GET', `/contracts/${c1.id}`)));
    check(`${P}fiche : les mois, les tickets qui composent, et un ticket que la personne ne voit pas n est jamais nommé`, ra.body.months.reduce((x, y) => x + y.used, 0) === 270 && ra.body.months.length >= 3 && ra.body.tickets.length === 1 && ra.body.tickets[0].used === 180 && ra.body.hidden === 1 && ra.body.total === 270 && rf.body.tickets.length === 2 && rf.body.hidden === 0 && !JSON.stringify(ra.body).includes('TC cachée'), say(ra, rf.body.tickets));
    check(`${P}fiche : l historique et les notes pour qui règle l espace ; sans droit de lire les tickets, aucun ticket`, ra.body.history === null && !('notes' in ra.body.contract) && rf.body.history?.[0].kind === 'created' && rn.body.tickets.length === 0 && rn.body.hidden === 2 && (await f('GET', '/contracts/999999')).status === 404, say(rn));
    const body = { name: 'TC heures', kind: 'hours', quota: 700, startsOn: day(-70), endsOn: day(20), notes: 'TC autre note', version: c1.version };
    r = [await m('PUT', `/organizations/${org}/contracts/${c1.id}`, body), await f('PUT', `/organizations/${org}/contracts/${c1.id}`, { ...body, quota: 1 })];
    const h = (await f('GET', `/contracts/${c1.id}`)).body;
    check(`${P}deux personnes sur le même contrat : la seconde est refusée ; l historique dit ce qui a changé, jamais la note`, r[0].status === 200 && r[1].status === 409 && r[1].body.conflict?.field === 'contract' && h.contract.quota === 700 && h.history[0].by === 'tc réglages' && h.history[0].detail.changes.some(x => x.field === 'quota' && x.from === 600 && x.to === 700) && !JSON.stringify(h.history).includes('autre note'), say(...r, h.history));
    await db('UPDATE contracts SET quota_alerted_at = NOW() WHERE id = ?', [c1.id]);
    await f('PUT', `/organizations/${org}/contracts/${c1.id}`, { ...body, notes: 'encore', version: undefined }); const still = await one('SELECT quota_alerted_at AS x FROM contracts WHERE id = ?', [c1.id]);
    await f('PUT', `/organizations/${org}/contracts/${c1.id}`, { ...body, quota: 800, version: undefined }); const cleared = await one('SELECT quota_alerted_at AS x FROM contracts WHERE id = ?', [c1.id]);
    check(`${P}une note écrite ne relance pas l alerte ; un forfait changé, oui`, !!still.x && cleared.x === null, say(still, cleared));

    // ── Renewal ──
    r = await Promise.all([a('POST', `/contracts/${c1.id}/renewal`, {}), a('POST', `/contracts/${c1.id}/renew`, {}), f('POST', `/contracts/${c2.id}/renewal`, {}), f('POST', `/contracts/${c1.id}/renewal`, { quota: -1 }), f('POST', `/contracts/${c1.id}/renewal`, { startsOn: 'demain' }), f('POST', '/contracts/999999/renewal', {})]);
    check(`${P}renouveler : réservé à qui règle l espace, avec une fin et des valeurs justes`, r.map(x => x.status).join() === '403,403,400,400,400,404', say(...r));
    const count = async () => Number((await one('SELECT COUNT(*) AS n FROM contracts WHERE organization_id = ?', [org])).n), n0 = await count();
    r = await m('POST', `/contracts/${c1.id}/renewal`, {});
    check(`${P}aperçu : la suite, aussi longue, avec ce qu elle recouvre ; rien n est écrit`, r.status === 200 && r.body.next.startsOn === day(21) && r.body.next.endsOn === day(111) && r.body.next.quota === 800 && r.body.overlaps.map(x => x.name).sort().join() === 'TC calme,TC futur,TC tickets' && r.body.gap === 0 && await count() === n0, say(r));
    const stale = await f('POST', `/contracts/${c1.id}/renew`, { version: 1 }), ver = (await get()).of('TC heures').version;
    await db('UPDATE contracts SET quota_alerted_at = NULL WHERE id = ?', [c1.id]);
    r = await Promise.all([1, 2, 3].map(() => f('POST', `/contracts/${c1.id}/renew`, { version: ver, quota: 900 })));
    check(`${P}trois clics au même moment : un seul contrat de plus, la valeur choisie gardée`, stale.status === 409 && r.map(x => x.status).sort().join() === '200,409,409' && await count() === n0 + 1 && (await one('SELECT quota, renewal_of FROM contracts WHERE id = ?', [r.find(x => x.status === 200).body.id])).quota === 900, say(stale, ...r));
    const after = await f('GET', `/contracts/${c1.id}`), next = await f('GET', `/contracts/${after.body.next?.id}`);
    check(`${P}renouvelé : ne dit plus qu il se termine, et les deux fiches se renvoient l une à l autre`, after.body.contract.flags.join() === '' && after.body.history[0].kind === 'renewed' && next.body.previous?.id === c1.id && next.body.history[0].kind === 'renewal' && next.body.contract.state === 'upcoming', say(after.body.contract, next));
    // The daily task, played by two servers at the same moment
    const auto = await contract({ name: 'TC auto', kind: 'tickets', quota: 50, startsOn: day(-40), endsOn: day(-11), autoRenew: true }), warn = await contract({ name: 'TC alerte', kind: 'tickets', quota: 500, startsOn: day(-9), endsOn: day(5), alertDays: 7 });
    await sent(); await Promise.all([C.checkContracts(db, G), C.checkContracts(db, G)]); await C.checkContracts(db, G); s = await sent();
    const autos = await db('SELECT id FROM contracts WHERE renewal_of = ?', [auto.id]), alerts = await db("SELECT id FROM contract_events WHERE contract_id = ? AND kind = 'alert'", [warn.id]);
    check(`${P}la tâche du jour jouée deux fois au même moment : un renouvellement, une alerte`, autos.length === 1 && alerts.length === 1 && s.filter(x => x[0] === F && x[2].includes('TC alerte')).length === 1 && !s.some(x => x[2].includes('TC heures') && x[2].includes('fin le')), say(autos, alerts, s));
    r = await f('GET', '/clients');
    check(`${P}la vue d ensemble des clients suit la même règle`, r.body.organizations.contracts.some(x => x.id === warn.id) && !r.body.organizations.contracts.some(x => x.id === c1.id), say(r.body.organizations.contracts));
    await f('DELETE', `/organizations/${org}/contracts/${c4.id}`);
    check(`${P}supprimer un contrat emporte son historique`, (await db('SELECT 1 FROM contract_events WHERE contract_id = ?', [c4.id])).length === 0 && !!c3, '');
  } finally {
    sse.sendToUser = real;
    await db('DELETE FROM tickets WHERE id IN (?)', [tickets.length ? tickets : [0]]);
    await db('DELETE FROM organizations WHERE id IN (?)', [orgs.length ? orgs : [0]]);
    await db('DELETE FROM task_templates WHERE id IN (?)', [tpls.length ? tpls : [0]]);
    await db('DELETE FROM teams WHERE id IN (?)', [[team, lost]]); await db('DELETE FROM grades WHERE id IN (?)', [grades]);
    await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [people.map(p => p[0])]);
  }
};
