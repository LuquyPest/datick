// Boards, wall screens and costs (v21.4): what a shared board gives to each reader, the tickets behind a
// counter, versions, wall screens and their team, the rate taken and why, time without a rate, rates tried
// before they are saved, their history. The other modules write here too: figures are compared on a team
// and an organisation of its own, or before and after.
async function testBoardsCosts({ check, req, db, G, sessions, mkSession }) {
  const P = 'tableaux v21.4: ', C = 'coûts v21.4: ';
  const F = { sid: sessions.F }, S1 = { sid: sessions.S1 }, S2 = { sid: sessions.S2 };
  const who = async s => String((await req('GET', '/api/auth/me', s)).body.id);
  const [id1, id2] = [await who(S1), await who(S2)];
  const teamRow = async (name, members) => (await req('POST', '/api/teams', { ...F, body: { name, members } })).body.find(t => t.name === name).id;
  const team = await teamRow('V214 A', [id1, id2]), other = await teamRow('V214 B', []);
  const org = (await req('POST', '/api/organizations', { ...F, body: { name: 'V214 client' } })).body.id;
  const mk = async o => (await db(`INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, ticket_type, team_id, organization_id, visibility_grade_id) VALUES ('200000000000000214', 'v214', ?, ?, ?, ?, ?, ?, ?)`,
    [`v214-${Math.random().toString(36).slice(2, 9)}`, o.status || 'open', o.subject || 'V214', o.type || 'request', o.team === undefined ? team : o.team, org, o.vis ?? null])).insertId;
  const a = await mk({ type: 'incident', subject: 'V214 panne' }), b = await mk({}), secret = await mk({ vis: -1, subject: 'V214 secret' }), alone = await mk({ team: null });
  const block = (o = {}) => ({ kind: 'count', metric: 'open', filters: { team, days: 30, ...o } });
  let r;
  try {
    // ── A shared board: settings only; each reader their figures ──
    r = await req('POST', '/api/dashboards', { ...F, body: { name: 'V214 partagé', description: 'Pour le point du lundi', sharing: 'team', teamId: team, widgets: [{ ...block(), size: 2, title: 'Ouverts' }, { kind: 'list', limit: 25, filters: { team } }] } });
    const shared = r.body.id, mine = r.body.boards?.find(x => x.id === shared);
    check(P + 'largeur, description et date gardées, rien à corriger', r.status === 200 && mine.widgets[0].size === 2 && mine.description === 'Pour le point du lundi' && mine.updatedAt && mine.issues.length === 0, JSON.stringify(mine));
    r = await req('GET', '/api/dashboards', S1);
    const seen = r.body.boards.find(x => x.id === shared);
    check(P + 'le tableau partagé ne transporte que ses réglages', !!seen && !seen.mine && seen.issues === undefined && !JSON.stringify(seen).includes('V214 secret'), JSON.stringify(seen));
    const figures = async s => (await req('POST', '/api/dashboards/data', { ...s, body: { widgets: seen.widgets } })).body.data;
    const [df, d1] = [await figures(F), await figures(S1)];
    check(P + 'chacun ses chiffres : le ticket caché n est ni compté ni listé', df[0].count === 3 && d1[0].count === 2 && df[1].tickets.some(t => t.id === secret) && !d1[1].tickets.some(t => t.id === secret), JSON.stringify([df[0], d1[0], d1[1].tickets.map(t => t.id)]));
    // ── The tickets behind a counter ──
    const behind = async (s, w) => (await req('POST', '/api/dashboards/tickets', { ...s, body: { widget: w } }));
    const [bf, b1] = [await behind(F, block()), await behind(S1, block())];
    check(P + 'les tickets derrière un compteur : autant que le compteur, sans le ticket caché', bf.body.total === 3 && b1.body.total === 2 && b1.body.tickets.length === 2 && !JSON.stringify(b1.body).includes('V214 secret'), JSON.stringify(b1.body));
    r = await behind(S1, block({ type: 'incident' }));
    check(P + 'filtre par type de ticket', r.body.total === 1 && r.body.tickets[0].id === a, JSON.stringify(r.body));
    check(P + 'seul un compteur mène à ses tickets', (await behind(S1, { kind: 'chart', filters: {} })).status === 400);
    // ── Rights and versions ──
    r = await req('POST', '/api/dashboards', { ...S1, body: { name: 'V214 staff', sharing: 'space', widgets: [] } });
    check(P + 'partager avec tout le staff : fondateurs', r.status === 403, r.status);
    r = await req('PUT', `/api/dashboards/${shared}`, { ...F, body: { name: 'V214 partagé', description: '', sharing: 'team', teamId: team, widgets: [block()] } });
    r = await req('GET', `/api/dashboards/${shared}/versions`, F);
    check(P + 'une version par enregistrement, la plus récente en tête', r.status === 200 && r.body.versions.length === 2 && r.body.versions[0].widgets.length === 1 && r.body.versions[1].widgets.length === 2, JSON.stringify(r.body).slice(0, 300));
    check(P + 'les versions sont à l auteur', (await req('GET', `/api/dashboards/${shared}/versions`, S1)).status === 404);
    // A board from before the versions: its first change keeps what it was
    const old = (await db("INSERT INTO dashboards (owner_id, name, widgets) VALUES (?, 'V214 ancien', ?)", [id1, JSON.stringify([block()])])).insertId;
    await req('PUT', `/api/dashboards/${old}`, { ...S1, body: { name: 'V214 ancien', widgets: [] } });
    r = await req('GET', `/api/dashboards/${old}/versions`, S1);
    check(P + 'un tableau d avant garde son contenu au premier changement', r.body.versions.length === 2 && r.body.versions[1].widgets.length === 1, JSON.stringify(r.body));
    // ── What has to be corrected ──
    await req('PUT', `/api/dashboards/${old}`, { ...S1, body: { name: 'V214 ancien', widgets: [{ ...block(), filters: { team: other } }] } });
    // ── Wall screens ──
    const base = (await req('GET', '/api/analytics/noc', S1)).body, one = (await req('GET', '/api/analytics/noc', { ...S1, query: { team } })).body, oneF = (await req('GET', '/api/analytics/noc', { ...F, query: { team } })).body;
    check(P + 'écran mural d une équipe : ses tickets seulement, à travers la visibilité', one.open === 2 && oneF.open === 3 && base.open >= 3 && one.teams.length === 1 && one.teams[0].id === team && one.oldest.every(t => t.id !== secret && t.id !== alone), JSON.stringify([base.open, one.open, oneF.open, one.teams]));
    const screen = (o = {}) => ({ name: 'V214 mur', sharing: 'team', teamId: team, settings: { views: [{ name: '', team, blocks: ['open', 'nope', 'breached', 'open'] }, { name: 'Tableau', board: shared }], seconds: 3, size: 'huge', levels: { open: { warn: 5, bad: 10 } }, hideSubjects: true, ...o } });
    r = await req('POST', '/api/dashboards/screens', { ...F, body: screen() });
    const wall = r.body.id, w = r.body.screens?.find(x => x.id === wall);
    check(P + 'écran enregistré : blocs connus une fois, rotation d au moins 10 s, seuils', r.status === 200 && w.settings.views[0].blocks.join() === 'open,breached' && w.settings.seconds === 10 && w.settings.levels.open.bad === 10 && w.settings.hideSubjects === true && w.issues.length === 0, JSON.stringify(r.body).slice(0, 400));
    check(P + 'un écran n est pas un tableau, et l inverse', !(await req('GET', '/api/dashboards', F)).body.boards.some(x => x.id === wall) && (await req('DELETE', `/api/dashboards/${wall}`, F)).status === 404 && (await req('DELETE', `/api/dashboards/screens/${shared}`, F)).status === 404);
    r = await req('GET', '/api/dashboards/screens', S1);
    check(P + 'écran partagé avec l équipe, réglé par son auteur seul', r.body.screens.some(x => x.id === wall && !x.mine) && (await req('PUT', `/api/dashboards/screens/${wall}`, { ...S1, body: screen() })).status === 404);
    const refused = [];
    for (const o of [{ views: [] }, { views: [{ blocks: [] }] }, { levels: { open: { warn: 9, bad: 2 } } }, { levels: { open: { warn: 'x' } } }]) refused.push((await req('POST', '/api/dashboards/screens', { ...F, body: screen(o) })).status);
    check(P + 'écran sans vue, vue vide ou seuils à l envers refusés', refused.every(s => s === 400), refused.join());
    r = await req('POST', '/api/dashboards/screens', { ...S1, body: { name: 'V214 vol', settings: { views: [{ board: (await req('POST', '/api/dashboards', { ...F, body: { name: 'V214 privé', widgets: [] } })).body.id }] } } });
    check(P + 'un écran ne prend pas le tableau privé d un autre', r.status === 400, JSON.stringify(r.body));
    await req('PUT', `/api/dashboards/${shared}`, { ...F, body: { name: 'V214 partagé', sharing: 'private', widgets: [block()] } });
    await req('DELETE', `/api/teams/${other}`, F);
    const issues = [(await req('GET', '/api/dashboards/screens', F)).body.screens.find(x => x.id === wall).issues, (await req('GET', '/api/dashboards', S1)).body.boards.find(x => x.id === old).issues];
    check(P + 'à corriger : tableau caché aux autres, équipe supprimée', issues[0].some(i => i.what === 'board-hidden' && i.view === 1) && issues[1].some(i => i.what === 'team' && i.block === 0), JSON.stringify(issues));

    // ── Costs ──
    const start = (await req('GET', '/api/costs/settings', F)).body, count = async () => (await req('GET', '/api/costs/settings/history', F)).body.history.length;
    const put = body => req('PUT', '/api/costs/settings', { ...F, body });
    const none = { currency: 'EUR', defaultRateCents: 0, fixedCents: 0, userRates: {}, teamRates: {} };
    await put(none);
    await db("INSERT INTO ticket_time (ticket_id, user_id, user_tag, source, started_at, ended_at, seconds, note) VALUES (?, ?, 'S1', 'manual', NOW(), NOW(), 3600, 'sur place'), (?, ?, 'S2', 'timer', NOW(), NOW(), 1800, NULL), (?, ?, 'S2', 'timer', NOW(), NOW(), 3600, NULL)", [a, id1, a, id2, secret, id2]);
    const period = { from: new Date(Date.now() - 864e5).toISOString(), to: new Date(Date.now() + 864e5).toISOString() };
    const rep = async (s, q) => (await req('GET', '/api/costs/report', { ...s, query: { ...period, ...q } })).body;
    r = await rep(F, { by: 'ticket', in: `organization:${org}` });
    check(C + 'temps sans taux signalé, avec les personnes', r.sums.unratedSeconds === 9000 && r.totalCents === 0 && r.unrated.length === 2 && r.unrated.find(u => u.userId === id2).tickets === 2, JSON.stringify(r));
    r = await req('GET', `/api/costs/tickets/${a}`, F);
    check(C + 'aucun taux : dit, et compté zéro', r.body.time.every(t => t.source === 'none' && t.cents === 0) && r.body.time.find(t => t.userId === id1).entries[0].note === 'sur place', JSON.stringify(r.body.time));
    // Tried first: nothing is written
    const next = { currency: 'EUR', defaultRateCents: 3000, fixedCents: 100, userRates: { [id1]: 6000 }, teamRates: { [team]: 4000 } };
    const tried = await count();
    r = await req('POST', '/api/costs/settings/try', { ...F, body: { settings: next, ticketId: a } });
    const after = (await req('GET', '/api/costs/settings', F)).body;
    check(C + 'essai : avant, après, le ticket ligne par ligne, sans rien enregistrer', r.status === 200 && r.body.ticket.before.totalCents === 0 && r.body.ticket.after.totalCents === 6000 + 2000 + 100 && r.body.people.find(p => p.key === id1).after >= 6000 && r.body.after.unratedSeconds === 0 && after.defaultRateCents === 0 && Object.keys(after.userRates).length === 0 && await count() === tried, JSON.stringify(r.body).slice(0, 500));
    check(C + 'essai refusé : taux faux, ticket inconnu', (await req('POST', '/api/costs/settings/try', { ...F, body: { settings: { ...next, defaultRateCents: -1 } } })).status === 400 && (await req('POST', '/api/costs/settings/try', { ...F, body: { settings: next, ticketId: 99999999 } })).status === 404);
    const h1 = await count();
    await put(next); await put(next);
    r = (await req('GET', '/api/costs/settings/history', F)).body.history;
    check(C + 'historique : une ligne par vrai changement, avec l ancien et le nouveau', r.length === h1 + 1 && r[0].changes.some(x => x.what === 'user' && x.id === id1 && x.from === null && x.to === 6000) && r[0].changes.some(x => x.what === 'default' && x.from === 0 && x.to === 3000) && r[0].by, JSON.stringify(r[0]));
    r = (await req('GET', `/api/costs/tickets/${a}`, F)).body;
    const t1 = r.time.find(t => t.userId === id1), t2 = r.time.find(t => t.userId === id2);
    check(C + 'le taux retenu et ceux qui ne l ont pas été', t1.source === 'user' && t1.rates.user === 6000 && t1.rates.team === 4000 && t1.rates.space === 3000 && t2.source === 'team' && t2.rates.user === null && t2.cents === 2000 && r.ticket.team === 'V214 A', JSON.stringify(r.time));
    await put({ ...next, userRates: { [id1]: 0 } });
    r = (await req('GET', `/api/costs/tickets/${a}`, F)).body.time.find(t => t.userId === id1);
    check(C + 'un taux de zéro choisi n est pas un oubli', r.source === 'user' && r.cents === 0 && (await rep(F, { by: 'ticket', in: `organization:${org}` })).sums.unratedSeconds === 0, JSON.stringify(r));
    // ── Rights: reads with the permission, rates to the founders, hidden tickets stay hidden ──
    const reader = '390000000000000214';
    const grade = (await db("INSERT INTO grades (name) VALUES ('V214 coûts')")).insertId;
    for (const p of ['view_tickets', 'manage_costs']) await db('INSERT INTO grade_permissions VALUES (?, ?)', [grade, p]);
    await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'v214lecteur', 'support')", [reader]);
    await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [reader, grade]);
    await mkSession('V214L', { user: { id: reader, username: 'v214lecteur', role: 'support' }, currentGuildId: G });
    const L = { sid: sessions.V214L };
    const st = [];
    for (const [m, u, body] of [['GET', '/api/costs/settings/history'], ['GET', '/api/costs/report'], ['PUT', '/api/costs/settings', none], ['POST', '/api/costs/settings/try', { settings: next }], ['GET', `/api/costs/tickets/${secret}`]]) st.push((await req(m, u, { ...L, ...(body ? { body } : {}) })).status);
    const lr = await rep(L, { by: 'ticket', in: `organization:${org}` });
    check(C + 'permission Coûts : lire, sans changer ni essayer un taux ; le ticket caché reste caché', st.join() === '200,200,403,403,404' && !lr.rows.some(x => x.key === String(secret)) && lr.rows.some(x => x.key === String(a)), JSON.stringify([st, lr.rows]));
    const no = [];
    for (const [m, u] of [['GET', '/api/costs/settings/history'], ['POST', '/api/costs/settings/try'], ['GET', '/api/costs/report']]) no.push((await req(m, u, { ...S1, ...(m === 'POST' ? { body: {} } : {}) })).status);
    check(C + 'sans la permission : rien', no.every(s => s === 403), no.join());
    // Somebody who left keeps the rate their past hours had
    await put({ ...next, userRates: { [reader]: 1500 } });
    await db("UPDATE dashboard_users SET role = 'nouveau' WHERE user_id = ?", [reader]);
    r = await put({ ...next, userRates: { [reader]: 1500 }, defaultRateCents: 3100 });
    check(C + 'le taux d une personne partie se garde', r.status === 200 && r.body.userRates[reader] === 1500 && r.body.people[reader] === 'v214lecteur', JSON.stringify(r.body));
    await put(none);
    await db('DELETE FROM user_grades WHERE user_id = ?', [reader]); await db('DELETE FROM grades WHERE id = ?', [grade]); await db('DELETE FROM dashboard_users WHERE user_id = ?', [reader]);
    await put({ currency: start.currency, defaultRateCents: start.defaultRateCents, fixedCents: start.fixedCents, userRates: start.userRates, teamRates: start.teamRates });
  } finally {
    await db('DELETE FROM tickets WHERE id IN (?)', [[a, b, secret, alone]]);
    await db("DELETE FROM dashboards WHERE name LIKE 'V214%'");
    await req('DELETE', `/api/teams/${team}`, F); await req('DELETE', `/api/teams/${other}`, F); await req('DELETE', `/api/organizations/${org}`, F);
  }
}
module.exports = { testBoardsCosts };
