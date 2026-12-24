// v19.0: SLA and hours in one place (utils/slaBoard.js, slaExplain.js, calendars.js preview, teams.js updateOla)
module.exports.testSlaBoard = async function testSlaBoard({ check, req, app, db, G, sessions, mkSession, fakeClient }) {
  const P = 'SLA et horaires v19.0: ', J = JSON.stringify, F = '100000000000000001', S = '100000000000001901', MIN = 60000;
  await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'v19s', 'support') ON DUPLICATE KEY UPDATE role = 'support'", [S]);
  await mkSession('V19F', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('V19S', { user: { id: S, username: 'v19s', role: 'support' }, currentGuildId: G });
  const f = (m, p, body) => req(m, p, { sid: sessions.V19F, body }), s = (m, p, body) => req(m, p, { sid: sessions.V19S, body });
  const SLA = app('./utils/slaPolicies'), ESC = app('./utils/slaEscalation'), CAL = app('./utils/calendars');
  const before = (await db('SELECT id FROM sla_policies WHERE active = 1')).map(p => p.id);
  if (before.length) await db('UPDATE sla_policies SET active = 0 WHERE id IN (?)', [before]);
  const [cfg] = await db('SELECT calendar_id, sla_open_hours, subject_sla FROM guild_config WHERE id = 1');
  const tickets = [], cals = [], teams = [], orgs = [], made = [];
  const ticket = async (more = {}) => {
    const o = { owner_id: '200000000000001901', owner_tag: 'v19', channel_id: `v19-${Math.random().toString(36).slice(2, 10)}`, status: 'open', stage: 'open', subject: 'V19 divers', priority: 'normal', ...more };
    const id = (await db(`INSERT INTO tickets (${Object.keys(o).join(', ')}) VALUES (${Object.keys(o).map(() => '?').join(', ')})`, Object.values(o))).insertId;
    tickets.push(id); await SLA.refreshSla(db, id); return id;
  };
  const policy = async (name, more = {}) => { const r = await f('POST', '/api/sla-policies', { name, ttoMinutes: 60, ttrMinutes: 480, businessHours: false, conditions: {}, escalations: [], ...more }); const p = r.body.policies?.find(x => x.name === name); if (p) made.push(p.id); return p; };
  const ago = m => new Date(Date.now() - m * MIN), near = (a, b, ms = 3000) => Math.abs(new Date(a) - new Date(b)) < ms;
  const overview = async () => (await f('GET', '/api/sla/overview')).body;
  try {
    await db('UPDATE guild_config SET calendar_id = NULL, sla_open_hours = 0, subject_sla = NULL WHERE id = 1');
    const asks = o => o.attention.map(a => a.kind);
    check(P + 'aucun objectif : c est dit', asks(await overview()).includes('none'), J(asks(await overview())));

    // ── Preview of a calendar, saved or not ──
    const office = { name: '', timezone: 'Europe/Paris', hours: { ...CAL.DEFAULT_HOURS, mon: [['09:00', '12:00'], ['14:00', '18:00']] }, closed: [{ from: '2026-12-25', to: '2026-12-25', label: 'Noël' }] };
    let r = await f('POST', '/api/calendars/preview', { calendar: office, month: '2026-12', from: '2026-12-24T17:00', minutes: 120 });
    const d = n => r.body.days?.find(x => x.date === `2026-12-${n}`);
    // Thursday 24 at 17:00, two hours: one left that day, Christmas closed, the week-end, then Monday at 10:00
    check(P + 'aperçu : mois, jour fermé, plages et échéance', r.status === 200 && r.body.days.length === 31 && d('25').closed === 'Noël' && !d('25').ranges.length && d('26').closed === null && !d('26').ranges.length && d('28').ranges.length === 2 && r.body.weekMinutes === 4 * 540 + 420
      && r.body.due.dueAt === '2026-12-28T09:00:00.000Z' && r.body.due.startsAt === '2026-12-24T16:00:00.000Z', J([r.status, r.body.due, d('25'), r.body.weekMinutes]));
    r = await f('POST', '/api/calendars/preview', { calendar: office, from: '2026-12-26T10:00', minutes: 60 });
    check(P + 'aperçu : ouvert un jour fermé, le temps compte à la réouverture', r.body.due?.countsFrom === '2026-12-28T08:00:00.000Z' && r.body.due.dueAt === '2026-12-28T09:00:00.000Z', J(r.body.due));
    const bad = [await f('POST', '/api/calendars/preview', { calendar: { ...office, timezone: 'Nulle/Part' } }), await s('POST', '/api/calendars/preview', { calendar: office })].map(x => x.status).join();
    check(P + 'aperçu : fuseau inconnu refusé, réservé aux fondateurs', bad === '400,403' && !(await db("SELECT id FROM calendars WHERE name = '-'")).length, bad);
    r = await f('POST', '/api/calendars', { ...office, name: 'V19 bureau' }); const bureau = r.body.id; cals.push(bureau);
    r = await f('POST', '/api/calendars', { ...office, name: 'V19 équipe', hours: { ...CAL.DEFAULT_HOURS, mon: [['08:00', '20:00']] }, closed: [{ from: '2099-01-01', to: '2099-01-01', label: 'x' }] }); const soir = r.body.id; cals.push(soir);
    await db('UPDATE guild_config SET calendar_id = ? WHERE id = 1', [bureau]);

    // ── The internal limit of a team alone ──
    const team = (await db("INSERT INTO teams (name, subjects, max_open) VALUES ('V19 équipe', '[\"V19 paie\"]', 7)")).insertId; teams.push(team);
    await db('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', [team, S]);
    r = await f('PUT', `/api/teams/${team}/ola`, { olaMinutes: 240, calendarId: soir, escalations: [{ objective: 'ola', percent: 50, notify: true }] });
    let t = r.body.find?.(x => x.id === team);
    check(P + 'délai interne enregistré, l équipe intacte', r.status === 200 && t.olaMinutes === 240 && t.calendarId === soir && t.escalations.length === 1 && t.maxOpen === 7 && t.members.length === 1 && t.subjects.join() === 'V19 paie', J([r.status, t]));
    r = await f('PUT', `/api/teams/${team}/ola`, { olaMinutes: 300, escalations: [] }); t = r.body.find?.(x => x.id === team);
    const refused = [await s('PUT', `/api/teams/${team}/ola`, { olaMinutes: 5 }), await f('PUT', '/api/teams/99999999/ola', { olaMinutes: 5 }), await f('PUT', `/api/teams/${team}/ola`, { olaMinutes: -4 }), await f('PUT', `/api/teams/${team}/ola`, { olaMinutes: 5, escalations: [{ objective: 'ola', percent: 100, teamId: team }] })].map(x => x.status).join();
    check(P + 'horaires non envoyés : gardés ; droits et valeurs', t.calendarId === soir && t.olaMinutes === 300 && !t.escalations.length && refused === '403,404,400,400', J([t, refused]));
    r = await f('GET', '/api/calendars'); const uses = id => r.body.calendars.find(c => c.id === id)?.usedBy;
    check(P + 'où sert chaque calendrier', uses(bureau)?.space === true && uses(soir)?.space === false && uses(soir).teams.join() === 'V19 équipe' && r.body.calendars.find(c => c.id === bureau).weekMinutes === 2580, J([uses(bureau), uses(soir)]));

    // ── Which objective, with what deadlines, and why ──
    const all = await policy('V19 tous', { ttoMinutes: 600, ttrMinutes: 6000 }), urgent = await policy('V19 urgents', { conditions: { priorities: ['urgent'] }, escalations: [{ objective: 'ttr', percent: 50, notify: true }] });
    const twin = await policy('V19 urgents bis', { conditions: { priorities: ['urgent'] } }), paid = await policy('V19 paie', { businessHours: true, conditions: { subjects: ['V19 paie'], types: ['incident'] } }), off = await policy('V19 éteint', { active: false });
    const test = async body => { const x = await f('POST', '/api/sla/test', body); return x.body.ticket ? x.body : { error: x.status, ...x.body }; };
    const stateOf = (x, p) => x.policies?.find(y => y.id === p.id)?.state;
    let e = await test({ ticket: { priority: 'urgent', openedAt: '2026-12-21T10:00:00Z' } });
    check(P + 'essai : le plus précis, puis le premier de la liste, et pourquoi pas les autres', e.policy?.id === urgent.id && e.via === 'criteria' && [all, urgent, twin, paid, off].map(p => stateOf(e, p)).join() === 'less_precise,chosen,later,unmet,inactive'
      && e.policies.find(p => p.id === paid.id).criteria.map(c => `${c.field}:${c.ok}`).join() === 'types:false,subjects:false', J([e.policy, e.policies]));
    const ttr = e.delays?.find(x => x.objective === 'ttr');
    check(P + 'essai : échéances et niveaux en continu', ttr?.dueAt === '2026-12-21T18:00:00.000Z' && ttr.levels[0]?.at === '2026-12-21T14:00:00.000Z' && e.calendar === null, J(ttr));
    // Opened Monday at 17:30, one hour: 30 minutes that day at 18:00 (space), or 18:30 on the hours of the team
    e = await test({ ticket: { type: 'incident', subject: 'V19 paie', openedAt: '2026-12-21T16:30:00Z' } });
    check(P + 'essai : équipe du sujet, ses horaires, son délai interne', e.policy?.id === paid.id && e.ticket.team === 'V19 équipe' && e.calendar?.from === 'team' && e.calendar.id === soir && e.delays[0].dueAt === '2026-12-21T17:30:00.000Z' && e.teamDelay?.minutes === 300 && e.teamDelay.dueAt === '2026-12-22T10:30:00.000Z', J([e.policy, e.calendar, e.delays?.[0], e.teamDelay]));
    // The internal limit of the team as written: 30 minutes on the hours of the space, half of them for a level
    e = await test({ ticket: { type: 'incident', subject: 'V19 paie', openedAt: '2026-12-21T16:30:00Z' }, team: { id: team, olaMinutes: 30, calendarId: bureau, escalations: [{ objective: 'ola', percent: 50, notify: true }] } });
    const none = await test({ ticket: { type: 'incident', subject: 'V19 paie' }, team: { id: team, olaMinutes: null, calendarId: null, escalations: [] } });
    check(P + 'essai : le délai interne écrit sans être enregistré', e.teamDelay?.dueAt === '2026-12-21T17:00:00.000Z' && e.teamDelay.levels[0]?.at === '2026-12-21T16:45:00.000Z' && e.teamDelay.calendar === 'V19 bureau' && none.ticket && none.teamDelay === null && (await db('SELECT ola_minutes AS n FROM teams WHERE id = ?', [team]))[0].n === 300, J([e.teamDelay, none.teamDelay]));
    // An objective not saved: in the place of the saved one, or last
    e = await test({ ticket: { priority: 'urgent' }, policy: { ...urgent, conditions: { priorities: ['low'] } } });
    const e2 = await test({ ticket: { priority: 'urgent' }, policy: { name: 'Essai', ttoMinutes: 5, conditions: { priorities: ['urgent'], channels: ['discord'] } } });
    check(P + 'essai : un objectif écrit sans être enregistré', e.policy?.id === twin.id && stateOf(e, urgent) === 'unmet' && e2.policy?.id === 'draft' && e2.delays[0].minutes === 5 && !(await db("SELECT id FROM sla_policies WHERE name = 'Essai'")).length && (await SLA.listPolicies(db)).find(p => p.id === urgent.id).conditions.priorities.join() === 'urgent', J([e.policy, e2.policy]));
    // The contract of its organisation comes before the criteria
    const org = (await db("INSERT INTO organizations (name) VALUES ('V19 client')")).insertId; orgs.push(org);
    await db("INSERT INTO contracts (organization_id, name, kind, starts_on, sla_policy_id) VALUES (?, 'V19 contrat', 'unlimited', '2026-01-01', ?)", [org, all.id]);
    e = await test({ ticket: { priority: 'urgent', organizationId: org } });
    check(P + 'essai : l objectif du contrat passe avant les critères', e.via === 'contract' && e.policy.id === all.id && e.contract.name === 'V19 contrat' && stateOf(e, urgent) === 'other', J([e.via, e.contract, e.policies]));
    // A real ticket: the answer is what the ticket really carries, and nothing moves
    const real = await ticket({ priority: 'urgent', created_at: ago(300), first_response_at: ago(280) });
    const row = async id => (await db('SELECT * FROM tickets WHERE id = ?', [id]))[0], had = await row(real);
    e = await test({ ticketId: real });
    check(P + 'essai sur un ticket : les mêmes échéances que sa fiche, rien n est écrit', e.policy?.id === had.sla_policy_id && e.delays[0].dueAt === had.tto_due_at.toISOString() && e.delays[0].state === 'met' && e.delays[1].dueAt === had.ttr_due_at.toISOString() && J(await row(real)) === J(had), J([e.delays, had.ttr_due_at]));
    await SLA.forcePolicy(db, real, twin.id);
    const imposed = await test({ ticketId: real });
    const wrong = [await f('POST', '/api/sla/test', { ticketId: 99999999 }), await f('POST', '/api/sla/test', { ticket: { teamId: 99999999 } }), await f('POST', '/api/sla/test', { ticket: { openedAt: 'demain' } }), await f('POST', '/api/sla/test', { ticket: {}, policy: { name: 'x' } }), await s('POST', '/api/sla/test', { ticketId: real })].map(x => x.status).join();
    check(P + 'essai : objectif imposé par une règle ; refus', imposed.via === 'rule' && imposed.policy.id === twin.id && wrong === '404,400,400,400,403', J([imposed.via, wrong]));

    // ── Overview ──
    const [o0] = [await overview()], in0 = o0.policies.find(p => p.id === urgent.id);
    const late = await ticket({ priority: 'urgent', subject: 'V19 en retard', created_at: ago(900) }), soon = await ticket({ priority: 'urgent', subject: 'V19 bientôt', created_at: ago(400), first_response_at: ago(390) });
    await ticket({ priority: 'urgent', created_at: ago(5) });
    const held = await ticket({ priority: 'urgent', created_at: ago(500), first_response_at: ago(490) });
    await db("UPDATE tickets SET resolved_at = ? WHERE id = ?", [ago(300), held]);
    await db("INSERT INTO ticket_assignees (ticket_id, user_id, user_tag) VALUES (?, ?, 'v19s')", [soon, S]).catch(() => db('INSERT INTO ticket_assignees (ticket_id, user_id) VALUES (?, ?)', [soon, S]));
    let o = await overview(); const now1 = o.policies.find(p => p.id === urgent.id), w = id => o.watch.find(x => x.id === id);
    check(P + 'vue d ensemble : ouverts, bientôt et dépassés par objectif', now1.open - in0.open === 3 && now1.soon - in0.soon === 1 && now1.late - in0.late === 1 && now1.levels === 1 && o.total.late > o0.total.late, J([in0, now1]));
    check(P + 'vue d ensemble : tenus et dépassés sur 30 jours', now1.month.met - in0.month.met === 3 && now1.month.missed - in0.month.missed === 2 && now1.month.rate === Math.round(now1.month.met / (now1.month.met + now1.month.missed) * 1000) / 10, J([in0.month, now1.month]));
    check(P + 'vue d ensemble : les tickets à regarder, bientôt d abord', w(late)?.state === 'breached' && w(soon)?.state === 'warning' && w(soon).objective === 'ttr' && Math.abs(w(soon).minutes - 80) < 2 && w(soon).people.join() === 'v19s' && o.watch.findIndex(x => x.id === soon) < o.watch.findIndex(x => x.id === late), J(o.watch));
    const kinds = o.attention.map(a => `${a.kind}:${a.name || ''}`);
    check(P + 'à décider : jours fermés à venir, même critères qu un autre', kinds.includes('holidays:V19 bureau') === (new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10) > '2026-12-25') && !kinds.includes('holidays:V19 équipe') && o.attention.find(a => a.kind === 'shadowed')?.by === 'V19 urgents' && !kinds.includes('none:') && !kinds.includes('no_calendar:'), J(kinds));
    check(P + 'délai interne et calendrier de l espace', o.teams.find(x => x.id === team)?.olaMinutes === 300 && o.calendar?.name === 'V19 bureau', J([o.teams, o.calendar]));
    await db('UPDATE guild_config SET calendar_id = NULL, sla_open_hours = 6, subject_sla = \'{"V19 divers":2}\' WHERE id = 1');
    const bare = await ticket({ priority: 'normal', stage_changed_at: ago(200), created_at: ago(200) });
    await db('UPDATE sla_policies SET active = 0 WHERE id = ?', [all.id]); await SLA.refreshSla(db, bare);
    o = await overview(); e = await test({ ticketId: bare });
    check(P + 'délais par statut et par sujet, ticket sans objectif, heures sans calendrier', o.statuses.find(x => x.key === 'open')?.hours === 6 && o.subjects.some(x => x.subject === 'V19 divers' && x.hours === 2) && w(bare)?.objective === 'status' && w(bare).state === 'breached' && ['uncovered', 'no_calendar'].every(k => asks(o).includes(k)) && e.via === null && e.status?.from === 'subject' && e.status.hours === 2 && e.status.state === 'breached', J([o.statuses, o.subjects, asks(o), e.status]));
    const rules = (await db("SELECT id FROM notification_rules WHERE active = 1 AND event = 'sla_breached'").catch(() => [])).length;
    await db('DELETE FROM sla_escalations WHERE policy_id = ?', [urgent.id]);
    check(P + 'dépassé sans que personne ne soit prévenu', !!(await overview()).attention.find(a => a.kind === 'silent' && a.id === urgent.id) === !rules, J([rules]));

    // ── History ──
    await db("INSERT INTO sla_escalations (policy_id, objective, percent, actions) VALUES (?, 'ttr', 80, '{\"notify\":true}')", [urgent.id]);
    await ESC.runForGuild({ db, client: fakeClient, guildId: G }); await ESC.runForGuild({ db, client: fakeClient, guildId: G });
    const hist = async (q = '') => (await f('GET', `/api/sla/history${q}`)).body;
    let h = await hist(`?q=%23${late}`); const up = h.rows?.find(x => x.kind === 'escalation'), miss = h.rows?.find(x => x.kind === 'breach' && x.objective === 'ttr');
    check(P + 'historique : dépassements et escalade d un ticket, une fois', h.total === 3 && up?.percent === 80 && up.done.join() === 'notify' && up.policy === 'V19 urgents' && miss?.running === true && Math.abs(miss.lateMinutes - 420) < 2 && near(miss.at, ago(420), 90000), J(h));
    await db('UPDATE tickets SET first_response_at = ? WHERE id = ?', [ago(800), late]);
    const tto = (await hist(`?q=${late}&objective=tto`)).rows[0];
    check(P + 'historique : retard arrêté à la réponse', tto?.running === false && Math.abs(tto.lateMinutes - 40) < 2, J(tto));
    r = await f('PUT', `/api/tickets/${late}/sla/events/${miss.eventId}/justification`, { reason: 'Panne du fournisseur' });
    const [just, open, esc, byName, days, other, byTeam] = [await hist(`?q=${late}&state=justified`), await hist(`?q=${late}&state=open`), await hist(`?q=${late}&kind=escalation`), await hist('?q=V19%20urgents'), await hist(`?q=${late}&days=1`), await hist(`?policy=${twin.id}&q=${late}`), await hist(`?policy=equipe-${team}`)];
    check(P + 'historique : justifié, à justifier, nature, nom, période, objectif', r.status === 200 && just.total === 1 && just.rows[0].justification === 'Panne du fournisseur' && open.total === 1 && esc.total === 1 && byName.total >= 3 && days.total === 3 && other.total === 0 && byTeam.total === 0 && (await hist('?limit=1')).rows.length === 1 && (await hist('?q=%25')).total === 0, J([just.total, open.total, esc.total, byName.total, days.total, other.total, byTeam.total]));
    check(P + 'réservé aux fondateurs', (await s('GET', '/api/sla/overview')).status === 403 && (await s('GET', '/api/sla/history')).status === 403);
    await db('UPDATE tickets SET deleted_at = NOW() WHERE id = ?', [late]);
    const hidden = (await hist(`?q=${late}`)).total;
    await db('DELETE FROM tickets WHERE id = ?', [late]);
    check(P + 'historique : rien d un ticket à la corbeille, effacé avec lui', hidden === 0 && !(await db('SELECT id FROM sla_escalation_log WHERE ticket_id = ?', [late])).length, String(hidden));
    r = await f('GET', '/api/automations');
    check(P + 'une escalade mène à la fiche de son objectif', r.body.automations?.find(x => x.id === `sla:${urgent.id}`)?.href === `/reglages/objectifs-sla/${urgent.id}`, J(r.body.automations?.filter(x => x.kind === 'sla')));

    // Every ready-made start is an objective, or a calendar, the server accepts
    const { TEMPLATES, CALENDARS, TABLES } = await import('../../dashboard/src/components/sla/templates.js');
    const no = [];
    for (const x of TEMPLATES.filter(y => y.make)) { const v = x.make(y => y), full = { ...v, conditions: { ...v.conditions, ...(x.needs ? { [x.needs]: x.needs === 'organizations' ? [org] : ['V19 paie'] } : {}) } }; const y = await SLA.savePolicy(db, null, full); if (y.id) { made.push(y.id); if (y.error || (await SLA.listPolicies(db)).find(z => z.id === y.id).active !== true) no.push(x.id); } else no.push([x.id, y.error]); }
    for (const x of CALENDARS) { const y = CAL.clean(x.make(z => z)); if (y.error) no.push([x.id, y.error]); }
    check(P + 'modèles : objectifs, tableaux et horaires acceptés', !no.length && TEMPLATES.length >= 6 && CALENDARS.length >= 4 && Object.values(TABLES).every(x => ['urgent', 'normal', 'low', 'all'].every(k => x[k].ttrMinutes > x[k].ttoMinutes)), J(no));
  } finally {
    await db('UPDATE guild_config SET calendar_id = ?, sla_open_hours = ?, subject_sla = ? WHERE id = 1', [cfg.calendar_id, cfg.sla_open_hours, cfg.subject_sla === null || typeof cfg.subject_sla === 'string' ? cfg.subject_sla : J(cfg.subject_sla)]);
    if (tickets.length) await db('DELETE FROM tickets WHERE id IN (?)', [tickets]);
    for (const id of made) await SLA.deletePolicy(db, id);
    for (const id of teams) await app('./utils/teams').deleteTeam(db, id);
    if (orgs.length) { await db('DELETE FROM contracts WHERE organization_id IN (?)', [orgs]); await db('DELETE FROM organizations WHERE id IN (?)', [orgs]); }
    if (cals.length) await db('DELETE FROM calendars WHERE id IN (?)', [cals]);
    if (before.length) await db('UPDATE sla_policies SET active = 1 WHERE id IN (?)', [before]);
    await db('DELETE FROM dashboard_users WHERE user_id = ?', [S]);
  }
};
