// v18.0: everything the space does on its own, in one list (utils/automations.js)
module.exports.testAutomations = async function testAutomations({ check, req, app, db, G, sessions, mkSession, fakeClient }) {
  const P = 'automatisations v18.0: ', J = JSON.stringify, F = '100000000000000001', S = '100000000000001801';
  await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'v18s', 'support') ON DUPLICATE KEY UPDATE role = 'support'", [S]);
  await mkSession('V18F', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('V18S', { user: { id: S, username: 'v18s', role: 'support' }, currentGuildId: G });
  const get = sid => req('GET', '/api/automations', { sid: sessions[sid] });
  const E = app('./utils/ruleEngine'), recurring = app('./utils/recurring');
  const made = [], tickets = [], [before] = await db('SELECT staff_reminder_enabled, resolution_enabled, resolution_autoclose_days FROM guild_config WHERE id = 1');
  const rule = async (name, more) => { const r = await E.saveRule(db, null, { name, match: 'all', conditions: [], actions: [{ type: 'priority', value: 'urgent' }], active: true, ...more }, { canGrade: true }); made.push(r.id); return r.id; };
  const extra = [];
  let policy, rec;
  try {
    const open = await rule('V18 ouverture', { triggers: ['created', 'member_reply'] }), late = await rule('V18 temps', { triggers: ['time'], timer: { basis: 'created', minutes: 60, direction: 'after', businessHours: false }, active: false }), hook = await rule('V18 appel', { triggers: ['webhook'] });
    await E.saveDraft(db, open, { name: 'V18 brouillon', triggers: ['created'], match: 'all', conditions: [], actions: [{ type: 'priority', value: 'low' }], active: true }, { canGrade: true });
    await E.noteFailure(db, hook, { action: 'priority', ticketId: 1, reason: 'essai' });
    const ticket = async (owner = '200000000000001801') => { const id = (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, priority) VALUES (?, 'v18', ?, 'open', 'V18', 'normal')", [owner, `v18-${Math.random().toString(36).slice(2, 10)}`])).insertId; tickets.push(id); return id; };
    const [a, b, c] = [await ticket(), await ticket(), await ticket()];
    // Two tickets this week, one long ago: 2 in the last 7 days
    await db('INSERT INTO ticket_rule_runs (rule_id, ticket_id, runs, last_run_at) VALUES (?, ?, 3, NOW()), (?, ?, 1, NOW() - INTERVAL 2 DAY), (?, ?, 1, NOW() - INTERVAL 20 DAY)', [open, a, open, b, open, c]);
    policy = (await db("INSERT INTO sla_policies (name, ttr_minutes) VALUES ('V18 objectif', 60)")).insertId;
    const levels = [];
    for (const percent of [80, 120]) levels.push((await db("INSERT INTO sla_escalations (policy_id, objective, percent, actions) VALUES (?, 'ttr', ?, '{\"notify\":true}')", [policy, percent])).insertId);
    // The two levels on the same ticket: one ticket
    for (const l of levels) await db('INSERT INTO sla_escalation_fired (ticket_id, escalation_id) VALUES (?, ?)', [a, l]);
    rec = (await db("INSERT INTO recurring_tickets (name, content, frequency, run_time, weekday, monthday, timezone, active, next_run_at) VALUES ('V18 lundi', 'x', 'weekly', '08:00', 1, 1, 'Europe/Paris', 1, NOW() + INTERVAL 1 DAY)")).insertId;
    await ticket(recurring.ownerOf(G, rec));
    await db('UPDATE guild_config SET staff_reminder_enabled = 1, resolution_enabled = 1, resolution_autoclose_days = 5 WHERE id = 1');

    const r = await get('V18F'), of = id => r.body.automations?.find(x => x.id === id);
    const o = of(`rule:${open}`), t = of(`rule:${late}`), h = of(`rule:${hook}`);
    check(P + 'règles rangées par moment, brouillon, échec et état', r.status === 200 && o?.moment === 'open' && o.draft === true && o.name === 'V18 ouverture' && t?.moment === 'time' && t.active === false && h?.moment === 'during' && h.failures === 1 && h.lastFailure.action === 'priority', J([r.status, o, t, h]));
    check(P + 'tickets touchés dans les 7 derniers jours', o?.week === 2 && !!o.lastAt && h?.week === 0 && h.lastAt === null, J([o?.week, h?.week]));
    const p = of(`sla:${policy}`), m = of(`recurring:${rec}`);
    check(P + 'escalade SLA et ticket récurrent', p?.levels === 2 && p.week === 1 && p.href === `/reglages/objectifs-sla/${policy}` && m?.moment === 'date' && m.week === 1 && !!m.nextAt && m.href === `/reglages/recurrents/${rec}`, J([p, m]));
    check(P + 'réglages de l\'espace : rappel, fermeture des résolus', of('reminder')?.active === true && of('resolved')?.active === true && of('resolved').days === 5 && of('survey')?.moment === 'closed', J([of('reminder'), of('resolved')]));
    // Neither the address of a rule's webhook nor the identities of the schedules
    const [{ hook_secret: secret }] = await db('SELECT hook_secret FROM ticket_rules WHERE id = ?', [hook]);
    const text = J(r.body);
    check(P + 'aucun secret dans la liste', !!secret && !text.includes(secret) && !text.includes('hookSecret') && !text.includes(recurring.ownerOf(G, rec)), String(text.length));
    // v18.3: the journal of what they did
    const Journal = app('./utils/automationJournal'), Flows = app('./utils/ruleFlows');
    const runs = async (query = '') => (await req('GET', `/api/automations/runs${query}`, { sid: sessions.V18F })).body;
    const act = async (id, ticketId, more = {}) => E.runRules({ db, client: fakeClient, guildId: G, ticketId, trigger: 'webhook', only: [(await E.listRules(db)).find(x => x.id === id)], actor: { id: 'webhook', source: 'webhook' }, ...more });
    const words = { field: 'text', not: false, values: ['imprimante'] }, note = value => ({ type: 'note', value });
    const [k1, k2, k3] = [await ticket(), await ticket(), await ticket()];
    const once = await rule('V18 journal', { triggers: ['webhook'], conditions: [words, { match: 'any', conditions: [{ field: 'requester', not: false, values: ['personne@ailleurs.test'] }, { field: 'channel', not: true, values: ['phone'] }] }], actions: [{ type: 'priority', value: 'urgent' }, note('secret du message')], maxRuns: 1 });
    await act(once, k1); await act(once, k1, { message: 'mon imprimante' }); await act(once, k1, { message: 'mon imprimante' });
    const j = await runs(`?automation=rule:${once}`);
    check(P + 'journal : fait, ignoré faute de conditions, puis limite atteinte', j.total === 3 && j.rows.map(x => x.result).join() === 'skipped,done,skipped' && j.rows[0].detail.why === 'max' && j.rows[1].detail.done.join() === 'priority,note' && j.rows[2].detail.why === 'conditions' && j.rows[2].detail.unmet.join() === 'text' && j.rows[1].subject === 'V18' && j.rows[1].href === `/reglages/regles/${once}`, J(j));
    const same = await rule('V18 rien', { triggers: ['webhook'], actions: [{ type: 'priority', value: 'urgent' }] }), mail = await rule('V18 échec', { triggers: ['webhook'], actions: [note('x'), { type: 'approval', value: { approverId: S, reason: 'accord' } }] });
    await db('DELETE FROM dashboard_users WHERE user_id = ?', [S]); // no longer in the team
    await act(same, k1); await act(mail, k1);
    await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'v18s', 'support')", [S]);
    const [none, bad] = [(await runs(`?automation=rule:${same}`)).rows[0], (await runs(`?automation=rule:${mail}`)).rows[0]];
    check(P + 'journal : rien à changer, et l\'étape qui a échoué', none?.result === 'skipped' && none.detail.why === 'nothing' && bad?.result === 'failed' && bad.detail.done.join() === 'note' && bad.detail.failed[0]?.action === 'approval' && bad.detail.failed[0].step === 'actions:1' && bad.detail.failed[0].reason === null /* a raw error is never written */, J([none, bad]));
    // A rule that waits: in progress, then done with what followed; another stopped with its reason
    const flow = await rule('V18 attente', { triggers: ['webhook'], actions: [note('avant'), { type: 'wait', value: { for: 'delay', minutes: 30, businessHours: false } }, { type: 'priority', value: 'low' }] });
    await act(flow, k2); await act(flow, k2); await act(flow, k3);
    const waiting = await runs(`?automation=rule:${flow}&result=waiting`);
    await db("UPDATE tickets SET status = 'closed' WHERE id = ?", [k3]);
    await Flows.runForGuild({ db, client: fakeClient, guildId: G }, Date.now() + 40 * 60000);
    const after = (await runs(`?automation=rule:${flow}`)).rows, at = id => after.filter(x => x.ticketId === id);
    check(P + 'journal : une règle qui attend, finie ou arrêtée avec sa raison', waiting.total === 2 && at(k2).map(x => x.result).join() === 'skipped,done' && at(k2)[0].detail.why === 'running' && at(k2)[1].detail.done.join() === 'note,priority' && at(k3)[0].result === 'stopped' && at(k3)[0].detail.reason === 'ticket fermé', J([waiting.total, after]));
    const [byTicket, byWord, byResult, other, wild] = [await runs(`?q=%23${k2}`), await runs('?q=V18%20journal'), await runs(`?automation=rule:${once}&result=done&days=1`), await runs('?automation=x:1'), await runs('?q=%25')];
    check(P + 'journal : cherché par ticket, nom, résultat et période', byTicket.total === 2 && byTicket.rows.every(x => x.ticketId === k2) && byWord.total === 3 && byResult.total === 1 && other.total === 0 && wild.total === 0 && (await runs('?limit=2')).rows.length === 2, J([byTicket.total, byWord.total, byResult.total, other.total, wild.total]));
    check(P + 'journal : ni texte de message, ni raison de validation gardés', !/secret du message|accord|imprimante/.test(J(await db('SELECT detail FROM automation_runs WHERE ref_id IN (?)', [[once, same, mail, flow]]))));
    // An SLA level, a schedule whose previous ticket is still open
    const esc = app('./utils/slaEscalation');
    const [policyRow] = [await db('UPDATE sla_policies SET active = 1, business_hours = 0 WHERE id = ?', [policy])], late1 = await ticket();
    await db('UPDATE tickets SET sla_policy_id = ?, created_at = NOW() - INTERVAL 50 MINUTE WHERE id = ?', [policy, late1]);
    await esc.runForGuild({ db, client: fakeClient, guildId: G });
    const sla = await runs(`?automation=sla:${policy}`);
    await db('UPDATE recurring_tickets SET next_run_at = NOW() - INTERVAL 1 MINUTE, skip_if_open = 1, last_ticket_id = ? WHERE id = ?', [k1, rec]);
    await recurring.runForGuild({ db, client: fakeClient, guildId: G });
    const rep = await runs(`?automation=recurring:${rec}`);
    check(P + 'journal : escalade SLA et ticket récurrent passé', !!policyRow && sla.total === 1 && sla.rows[0].ticketId === late1 && sla.rows[0].name === 'V18 objectif' && sla.rows[0].detail.percent === 80 && sla.rows[0].detail.done.join() === 'notify' && rep.total === 1 && rep.rows[0].result === 'skipped' && rep.rows[0].detail.why === 'previous', J([sla, rep]));
    // Kept 30 days, 7 for what was ignored; gone with its ticket
    await db('UPDATE automation_runs SET created_at = NOW() - INTERVAL 10 DAY WHERE ref_id = ? AND kind = ?', [once, 'rule']);
    await Journal.purge(db, `${G}-essai`);
    const kept = (await runs(`?automation=rule:${once}`)).rows.map(x => x.result).join();
    await db('UPDATE automation_runs SET created_at = NOW() - INTERVAL 31 DAY WHERE ref_id = ? AND kind = ?', [once, 'rule']);
    await Journal.purge(db, `${G}-essai2`);
    const gone = (await runs(`?automation=rule:${once}`)).total;
    await db('DELETE FROM tickets WHERE id = ?', [k2]);
    check(P + 'journal : durée de conservation, et effacé avec le ticket', kept === 'done' && gone === 0 && (await runs(`?q=${k2}`)).total === 0, J([kept, gone]));
    check(P + 'journal : réservé aux fondateurs', (await req('GET', '/api/automations/runs', { sid: sessions.V18S })).status === 403);

    // v18.2: each template, its blanks filled in, is a rule the server accepts, and refuses before that
    const { TEMPLATES, templateOf } = await import('../../dashboard/src/components/rules/templates.js');
    const team = (await db("INSERT INTO teams (name) VALUES ('V18 équipe')")).insertId, tag = (await db("INSERT INTO ticket_tags (name, color) VALUES ('V18 tag', '#6366f1')")).insertId, tasks = (await db("INSERT INTO task_templates (name, tasks) VALUES ('V18 tâches', '[]')")).insertId;
    extra.push(['teams', team], ['ticket_tags', tag], ['task_templates', tasks]);
    const fillStep = a => (a.type === 'parallel' ? { ...a, value: { branches: a.value.branches.map(b => ({ ...b, actions: b.actions.map(fillStep) })) } }
      : a.type === 'approval' ? { ...a, value: { ...a.value, approverId: S } } : a.type === 'notify' ? { ...a, value: [S] } : { ...a, value: a.value === '' ? { team, tagAdd: tag, assign: S, tasks }[a.type] : a.value });
    const wrong = [], rules = TEMPLATES.filter(x => x.make);
    for (const x of rules) {
      const blank = x.make(v => v), full = { ...blank, conditions: blank.conditions.map(c => (c.values.length ? c : { ...c, values: ['V18 valeur'] })), actions: blank.actions.map(fillStep) };
      const refused = await E.saveRule(db, null, blank, { canGrade: true }), saved = await E.saveRule(db, null, full, { canGrade: true });
      for (const r of [refused, saved]) if (r.id) made.push(r.id);
      if (!saved.ok || saved.value.active || J(saved.value.actions) !== J(full.actions) || (!refused.error && x.id !== 'relance')) wrong.push([x.id, saved.error, refused.error]);
    }
    check(P + 'modèles : chacun donne une règle acceptée une fois complétée, éteinte', rules.length === 7 && TEMPLATES.length === 9 && !wrong.length, J(wrong));

    // v18.4: the escalation of a status, from the page « Statuts et workflow »
    const query = (statut, heures) => new URLSearchParams({ statut, heures }), up = templateOf('statut').make(v => v, query('in_progress', '8')), odd = templateOf('statut').make(v => v, query("x' OR 1", '99999'));
    const lasts = await E.saveRule(db, null, { ...up, actions: up.actions.map(fillStep) }, { canGrade: true }); if (lasts.id) made.push(lasts.id);
    check(P + 'escalade d un statut : règle acceptée une fois complétée, adresse fantaisiste ignorée', lasts.ok && !lasts.value.active && lasts.value.timer.basis === 'stage' && lasts.value.timer.minutes === 480 && J(lasts.value.conditions[0].values) === '["in_progress"]'
      && odd.conditions[0].values[0] === 'waiting' && odd.timer.minutes === 43200, J([lasts, odd]));
    const wf = await req('GET', '/api/workflow', { sid: sessions.V18F });
    check(P + 'workflow : chaque statut avec sa couleur, son délai et ce que voit le demandeur', wf.status === 200 && wf.body.stages.length >= 3 && wf.body.stages.every(x => x.color && x.kind && Number.isInteger(x.slaHours)), J(wf.body.stages));

    const s = await get('V18S');
    check(P + 'réservé aux fondateurs', s.status === 403, String(s.status));
  } finally {
    if (made.length) await db('DELETE FROM automation_runs WHERE ref_id IN (?)', [made]);
    for (const id of made) await E.deleteRule(db, id);
    if (tickets.length) await db('DELETE FROM tickets WHERE id IN (?)', [tickets]);
    for (const [table, id] of extra) await db(`DELETE FROM ${table} WHERE id = ?`, [id]);
    if (policy) { await db('DELETE FROM sla_escalations WHERE policy_id = ?', [policy]); await db('DELETE FROM sla_policies WHERE id = ?', [policy]); }
    if (rec) await db('DELETE FROM recurring_tickets WHERE id = ?', [rec]);
    await db('UPDATE guild_config SET staff_reminder_enabled = ?, resolution_enabled = ?, resolution_autoclose_days = ? WHERE id = 1', Object.values(before));
  }
};
