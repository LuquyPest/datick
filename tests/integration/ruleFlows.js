// Rules that wait, and steps in parallel (v14.7, utils/ruleFlows.js)
module.exports.testRuleFlows = async function testRuleFlows({ check, req, app, db, G, sessions, mkSession, fakeClient }) {
  const P = 'enchaînements v14.7: ', MIN = 60000;
  const F = '100000000000000001', S = '100000000000014701', R = '100000000000014702';
  const E = app('./utils/ruleEngine'), Flows = app('./utils/ruleFlows'), Appr = app('./utils/approvals'), T = app('./utils/configTransfer');
  await mkSession('RFF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  for (const [id, name] of [[S, 'Valideur flux'], [R, 'Lecteur flux']]) await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, 'support') ON DUPLICATE KEY UPDATE role = 'support'", [id, name]);
  const grade = (await db("INSERT INTO grades (name) VALUES ('Lecture flux')")).insertId;
  await db("INSERT INTO grade_permissions VALUES (?, 'view_tickets')", [grade]);
  for (const id of [S, R]) await db("INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, 'x', 'x')", [id, grade]);
  await mkSession('RFR', { user: { id: R, username: 'Lecteur flux', role: 'support' }, currentGuildId: G });
  const f = (m, p, body) => req(m, p, { sid: sessions.RFF, body }), reader = (m, p, body) => req(m, p, { sid: sessions.RFR, body });
  const base = { name: 'Flux', triggers: ['created'], match: 'all', conditions: [], elseActions: [], stop: false, active: false };
  const note = value => ({ type: 'note', value }), wait = value => ({ type: 'wait', value }), par = (...lists) => ({ type: 'parallel', value: { branches: lists.map((actions, i) => ({ name: `B${i + 1}`, actions })) } });
  const mkTicket = async subject => (await db('INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, claimed_by) VALUES (?, ?, ?, ?, ?, NULL)', ['200000000000014701', 'demandeur', `db-flux-${Math.random().toString(36).slice(2, 10)}`, 'open', subject])).insertId;
  const made = [];
  const mkRule = async (actions, x = {}) => {
    const r = await f('POST', '/api/rules', { ...base, name: `Flux ${made.length + 1}`, active: true, triggers: ['webhook'], actions, ...x });
    if (r.body?.id) made.push(r.body.id);
    return { status: r.status, error: r.body?.error, rule: (await E.listRules(db)).find(x2 => x2.id === r.body?.id) };
  };
  const go = (rule, ticketId) => E.runRules({ db, client: fakeClient, guildId: G, ticketId, trigger: rule.triggers[0], only: [rule], actor: { id: 'webhook', source: 'webhook' } });
  const notes = async id => (await db("SELECT content FROM ticket_notes WHERE ticket_id = ? AND source = 'system' ORDER BY id", [id])).map(n => n.content);
  const pass = now => Flows.runForGuild({ db, client: fakeClient, guildId: G }, now);
  const flow = async id => (await db('SELECT * FROM rule_flows WHERE ticket_id = ? ORDER BY id DESC LIMIT 1', [id]))[0];
  let r;

  // ── What can be written ──
  const refused = [];
  for (const actions of [[wait({ for: 'delay' })], [wait({ for: 'delay', minutes: 0 })], [wait({ for: 'reply', minutes: 1.5 })], [wait({ for: 'lune', minutes: 5 })], [wait()], [par([note('a')])], [par([note('a')], [])], [par(...Array(6).fill([note('a')]))],
    [par([note('a')], [par([note('b')], [note('c')])])], [par(Array(10).fill(note('a')), Array(10).fill(note('b')))], [{ type: 'parallel' }], [{ type: 'approval', value: { approverId: '999', reason: 'x' } }], [{ type: 'approval', value: { approverId: S, reason: ' ' } }]]) refused.push((await mkRule(actions)).status);
  check(P + 'attente sans durée, inconnue, une seule branche, branche vide, trop de branches ou d actions, blocs l un dans l autre, validation sans personne ou sans texte : refusés', refused.every(x => x === 400), JSON.stringify(refused));

  // ── A delay ──
  let a = await mkRule([note('avant'), wait({ for: 'delay', minutes: 30 }), note('après')]);
  const t1 = await mkTicket('Délai');
  r = await go(a.rule, t1);
  check(P + 'ce qui précède l attente est fait tout de suite, la suite attend', JSON.stringify(await notes(t1)) === '["avant"]' && r[0]?.flow === 'waiting', JSON.stringify([a, r]));
  await go(a.rule, t1);
  check(P + 'un seul enchaînement de la même règle à la fois sur un ticket', (await db('SELECT COUNT(*) AS n FROM rule_flows WHERE ticket_id = ?', [t1]))[0].n == 1 && (await notes(t1)).length === 1);
  await pass(Date.now() + 29 * MIN);
  const early = (await notes(t1)).length;
  await pass(Date.now() + 31 * MIN);
  check(P + 'la suite part une fois le délai passé, pas avant', early === 1 && JSON.stringify(await notes(t1)) === '["avant","après"]' && (await flow(t1)).status === 'done', JSON.stringify([early, await flow(t1)]));
  await pass(Date.now() + 99 * MIN);
  check(P + 'fini : plus rien ne se passe', (await notes(t1)).length === 2);

  // ── Business hours: a closed calendar does not count ──
  a = await mkRule([wait({ for: 'delay', minutes: 60, businessHours: true }), note('ouvré')]);
  check(P + 'heures d ouverture gardées', a.rule.actions[0].value.businessHours === true);

  // ── In parallel: everything waits for the slowest branch ──
  a = await mkRule([par([note('b1'), wait({ for: 'delay', minutes: 10 }), note('b1 fin')], [note('b2'), wait({ for: 'reply' }), note('b2 fin')]), note('ensemble')]);
  const t2 = await mkTicket('Parallèle');
  await go(a.rule, t2);
  check(P + 'les branches commencent ensemble', JSON.stringify(await notes(t2)) === '["b1","b2"]', JSON.stringify(await notes(t2)));
  await pass(Date.now() + 11 * MIN);
  check(P + 'une branche avance seule, la suite attend l autre', JSON.stringify(await notes(t2)) === '["b1","b2","b1 fin"]', JSON.stringify(await notes(t2)));
  r = await f('GET', `/api/tickets/${t2}/flows`);
  const seen = r.body?.flows?.[0];
  check(P + 'la fiche montre où en est chaque branche', r.status === 200 && seen?.status === 'running' && seen.steps[0].state === 'current' && seen.steps[0].branches[0].steps.every(x => x.state === 'done') && seen.steps[0].branches[1].steps.map(x => x.state).join() === 'done,current,todo' && seen.steps[1].state === 'todo', JSON.stringify(r.body));
  check(P + 'la fiche ne donne pas les textes des actions', !JSON.stringify(r.body).includes('ensemble'));
  await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, '200000000000014701', 'demandeur', 'oui', 'user')", [t2]);
  E.emit({ db, client: fakeClient, guildId: G, ticketId: t2, trigger: 'member_reply', actor: { id: '200000000000014701', source: 'member' }, message: 'oui' });
  for (let i = 0; i < 40 && (await flow(t2)).status === 'running'; i++) await new Promise(ok => setTimeout(ok, 50));
  check(P + 'la réponse du demandeur réveille la règle aussitôt ; toutes les branches finies, la suite part une fois', JSON.stringify(await notes(t2)) === '["b1","b2","b1 fin","b2 fin","ensemble"]' && (await flow(t2)).status === 'done', JSON.stringify(await notes(t2)));

  // ── Tasks added by the flow ──
  const tpl = (await db('INSERT INTO task_templates (name, tasks) VALUES (?, ?)', ['Flux tâches', JSON.stringify([{ title: 'Un' }, { title: 'Deux' }])])).insertId;
  a = await mkRule([{ type: 'tasks', value: tpl }, wait({ for: 'tasks' }), note('tâches finies')]);
  const t3 = await mkTicket('Tâches');
  await db("INSERT INTO ticket_tasks (ticket_id, title) VALUES (?, 'Une autre, jamais faite')", [t3]);
  await go(a.rule, t3);
  await db("UPDATE ticket_tasks SET state = 'done' WHERE ticket_id = ? AND title = 'Un'", [t3]); await pass();
  const half = (await notes(t3)).length;
  await db("UPDATE ticket_tasks SET state = 'done' WHERE ticket_id = ? AND title = 'Deux'", [t3]); await pass();
  check(P + 'attend la fin des tâches ajoutées par la règle, pas des autres', half === 0 && JSON.stringify(await notes(t3)) === '["tâches finies"]', JSON.stringify([a, half, await notes(t3)]));

  // ── Approval ──
  a = await mkRule([{ type: 'approval', value: { approverId: S, reason: 'Achat pour #{id}' } }, wait({ for: 'approval' }), note('accordé')]);
  const answer = async (id, decision) => {
    const [ap] = await db("SELECT * FROM ticket_approvals WHERE ticket_id = ? AND status = 'pending'", [id]);
    if (ap) await Appr.decide({ db, client: fakeClient, guildId: G, approval: ap, decision, decider: { id: S, tag: 'Valideur flux' } });
    await pass();
    return ap;
  };
  const t4 = await mkTicket('Accord'), t5 = await mkTicket('Refus');
  await go(a.rule, t4); await go(a.rule, t5); await pass();
  const quiet = !(await notes(t4)).includes('accordé');
  const ap4 = await answer(t4, 'approved'); await answer(t5, 'rejected');
  check(P + 'la validation demandée est attendue ; accordée, la suite part', quiet && ap4?.reason === `Achat pour #${t4}` && (await notes(t4)).includes('accordé'), JSON.stringify([a, ap4, await notes(t4)]));
  const f5 = await flow(t5);
  check(P + 'refusée, la règle s arrête et le dit', !(await notes(t5)).includes('accordé') && f5.status === 'stopped' && /refusée/.test(f5.reason), JSON.stringify(f5));
  a = await mkRule([wait({ for: 'approval' }), note('sans demande')]);
  const t6 = await mkTicket('Aucune demande');
  await go(a.rule, t6); await pass(Date.now() + 9999 * MIN);
  check(P + 'une validation jamais demandée n est pas tenue pour accordée', (await notes(t6)).length === 0 && (await flow(t6)).status === 'running');

  // ── A limit to the wait ──
  a = await mkRule([wait({ for: 'reply', minutes: 5, then: 'stop' }), note('jamais')]);
  const b = await mkRule([wait({ for: 'reply', minutes: 5, then: 'continue' }), note('quand même')]);
  const t7 = await mkTicket('Limite');
  await go(a.rule, t7); await go(b.rule, t7); await pass(Date.now() + 6 * MIN);
  check(P + 'limite atteinte : la règle s arrête, ou continue, selon le choix', JSON.stringify(await notes(t7)) === '["quand même"]', JSON.stringify(await notes(t7)));

  // ── What ends a flow ──
  a = await mkRule([wait({ for: 'delay', minutes: 5 }), note('trop tard')]);
  const t8 = await mkTicket('Fermé'), t9 = await mkTicket('À la main'), t10 = await mkTicket('Règle coupée');
  for (const t of [t8, t9, t10]) await go(a.rule, t);
  await db("UPDATE tickets SET status = 'closed' WHERE id = ?", [t8]);
  const f9 = await flow(t9);
  const denied = (await reader('POST', `/api/tickets/${t9}/flows/${f9.id}/stop`)).status, wrong = (await f('POST', `/api/tickets/${t10}/flows/${f9.id}/stop`)).status;
  r = await f('POST', `/api/tickets/${t9}/flows/${f9.id}/stop`);
  check(P + 'arrêt à la main : permission Répondre, et par le ticket de l enchaînement', denied === 403 && wrong === 404 && r.status === 200 && r.body.flows[0].status === 'stopped' && (await f('POST', `/api/tickets/${t9}/flows/${f9.id}/stop`)).status === 409, JSON.stringify([denied, wrong, r.body]));
  r = (await f('GET', '/api/rules')).body.rules.find(x => x.id === a.rule.id);
  check(P + 'la liste des règles dit combien d enchaînements sont en cours', r?.running === 2, JSON.stringify(r?.running));
  await db('UPDATE ticket_rules SET active = 0 WHERE id = ?', [a.rule.id]);
  await pass(Date.now() + 6 * MIN);
  check(P + 'ticket fermé, arrêt à la main ou règle coupée : la suite ne part jamais', (await Promise.all([t8, t9, t10].map(notes))).every(x => !x.length) && (await Promise.all([t8, t9, t10].map(flow))).map(x => x.reason).join() === 'ticket fermé,arrêté à la main,règle désactivée', JSON.stringify([await Promise.all([t8, t9, t10].map(notes)), await Promise.all([t8, t9, t10].map(flow))]));

  // ── Two processes at once, and a crash ──
  a = await mkRule([wait({ for: 'delay', minutes: 1 }), note('une fois')]);
  const t11 = await mkTicket('Deux à la fois');
  await go(a.rule, t11);
  const id11 = (await flow(t11)).id, later = Date.now() + 2 * MIN;
  await Promise.all([1, 2, 3, 4].map(() => Flows.run({ db, client: fakeClient, guildId: G, id: id11, now: later })));
  check(P + 'plusieurs processus à la fois : la suite part une seule fois', (await notes(t11)).length === 1, JSON.stringify(await notes(t11)));

  // ── Its journal, a simulation, and the configuration taken elsewhere ──
  const log = await db("SELECT action, details FROM audit_log WHERE ticket_id = ? AND action IN ('ticket_rule', 'ticket_rule_flow') ORDER BY id", [t1]);
  check(P + 'chaque étape et la fin sont au journal du ticket', log.filter(x => x.action === 'ticket_rule').length === 2 && log.at(-1)?.action === 'ticket_rule_flow', JSON.stringify(log));
  r = await f('POST', '/api/rules/test', { ticketId: t2, rule: { ...base, actions: [par([note('x')], [{ type: 'approval', value: { approverId: S, reason: 'y' } }]), wait({ for: 'delay', minutes: 5 })] } });
  check(P + 'le test d une règle décrit ses étapes sans rien lancer', r.status === 200 && r.body.actions.length === 2 && /En parallèle/.test(r.body.actions[0]) && (await db('SELECT COUNT(*) AS n FROM rule_flows WHERE ticket_id = ?', [t2]))[0].n == 1, JSON.stringify(r.body));
  const tag = (await db("INSERT INTO ticket_tags (name) VALUES ('Flux étiquette')")).insertId;
  a = await mkRule([par([{ type: 'tagAdd', value: tag }], [{ type: 'approval', value: { approverId: S, reason: 'x' } }, note('seule')])], { name: 'Flux export' });
  const file = await T.exportConfig(db), out = file.rules?.find(x => x.name === 'Flux export');
  check(P + 'export : les noms à la place des numéros dans les branches, sans les personnes', out?.actions?.[0]?.value?.branches?.[0]?.actions[0].value === 'Flux étiquette' && !JSON.stringify(out).includes(S), JSON.stringify(out));

  // Rules restricting to a grade, hidden in a branch or in « Sinon »: only for those who manage grades
  await db("INSERT IGNORE INTO grade_permissions VALUES (?, 'manage_rules')", [grade]);
  await mkSession('RFR', { user: { id: R, username: 'Lecteur flux', role: 'support' }, currentGuildId: G });
  const inBranch = par([{ type: 'grade', value: grade }], [note('x')]);
  a = await mkRule([inBranch]);
  const c = await mkRule([note('x')], { conditions: [{ field: 'priority', values: ['urgent'] }], elseActions: [{ type: 'grade', value: grade }] });
  const no = [(await reader('POST', '/api/rules', { ...base, name: 'Flux grade', actions: [inBranch] })).status, (await reader('DELETE', `/api/rules/${a.rule.id}`)).status, (await reader('PUT', `/api/rules/${c.rule.id}`, { ...base, actions: [note('x')] })).status];
  check(P + 'restreindre à un grade depuis une branche ou « Sinon » demande aussi la permission des grades', no.every(x => x === 403), JSON.stringify(no));

  const id12 = await mkTicket('Règle supprimée');
  const d = await mkRule([wait({ for: 'delay', minutes: 5 }), note('non')]);
  await go(d.rule, id12); await f('DELETE', `/api/rules/${d.rule.id}`);
  check(P + 'règle supprimée : ses enchaînements s arrêtent', (await flow(id12)).status === 'stopped');
  for (const id of made) await E.deleteRule(db, id);
};
