// v21.0 « Accueil » and « Mon activité »: what the day holds, what moved on my tickets, my figures next to
// the period before, my target, and two people changing the same thing of a ticket at the same moment
module.exports.testHomeDay = async function testHomeDay({ check, req, db, G, sessions, mkSession }) {
  const P = 'accueil v21: ';
  const F = '100000000000000001', S = '100000000000000801', X = '100000000000000802', C = '100000000000000803', M = '200000000000000801';
  const [cfg] = await db('SELECT changes_enabled, monthly_goals_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET changes_enabled = 1, monthly_goals_enabled = 1 WHERE id = 1');
  const grade = (await db("INSERT INTO grades (name) VALUES ('Accueil v21')")).insertId, hidden = (await db("INSERT INTO grades (name) VALUES ('Caché v21')")).insertId;
  for (const p of ['view_tickets', 'reply_ticket', 'claim_ticket']) await db('INSERT INTO grade_permissions VALUES (?, ?)', [grade, p]);
  for (const [u, n] of [[S, 'accueil'], [X, 'sansdroit'], [C, 'collegue']]) await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, 'support')", [u, n]);
  await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [S, grade]);
  await mkSession('HF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('HS', { user: { id: S, username: 'accueil', role: 'support' }, currentGuildId: G });
  await mkSession('HX', { user: { id: X, username: 'sansdroit', role: 'support' }, currentGuildId: G });
  await mkSession('HD', { user: { id: S, username: 'accueil', role: 'support', demo: true }, currentGuildId: G });
  const as = who => (method, path, o = {}) => req(method, path, { sid: sessions[who], ...o });
  const s = as('HS'), x = as('HX'), f = as('HF');
  const ago = (d, h = 0) => new Date(Date.now() - d * 864e5 - h * 36e5), later = m => new Date(Date.now() + m * 6e4);
  const ids = [];
  const ticket = async (subject, o = {}) => {
    const t = { owner_id: M, owner_tag: 'nadia', channel_id: `accueil-${ids.length}`, status: 'open', subject, ...o };
    const id = (await db(`INSERT INTO tickets (${Object.keys(t).join(', ')}) VALUES (${Object.keys(t).map(() => '?').join(', ')})`, Object.values(t))).insertId;
    ids.push(id); return id;
  };
  const mine = async id => { await db('INSERT INTO ticket_assignees (ticket_id, user_id) VALUES (?, ?)', [id, S]); return id; };
  const note = (id, author, source, at = new Date(), tag = 'nadia') => db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source, created_at) VALUES (?, ?, ?, 'zz texte jamais montré', ?, ?)", [id, author, tag, source, at]);
  const team = (await db("INSERT INTO teams (name, level) VALUES ('Accueil N1', 1)")).insertId, t2 = (await db("INSERT INTO teams (name, level) VALUES ('Accueil N2', 2)")).insertId, t3 = (await db("INSERT INTO teams (name, level) VALUES ('Accueil N3', 3)")).insertId;
  for (const u of [S, C]) await db('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', [team, u]);

  // ── The day ──
  const a = await mine(await ticket('zzjour visible', { ttr_due_at: later(50) })), secret = await mine(await ticket('zzjour caché', { visibility_grade_id: hidden, ttr_due_at: later(51) })), conf = await mine(await ticket('zzjour confidentiel', { visibility_grade_id: 0, ttr_due_at: later(52) }));
  for (const id of [a, secret, conf]) {
    await db('INSERT INTO ticket_tasks (ticket_id, title, assignee_id, due_at, state) VALUES (?, ?, ?, ?, ?)', [id, `zz tâche ${id}`, S, later(10), 'todo']);
    await db('INSERT INTO ticket_reminders (ticket_id, user_id, remind_at, note) VALUES (?, ?, ?, ?)', [id, S, later(20), `zz rappel ${id}`]);
    await db("INSERT INTO scheduled_messages (ticket_id, sender_id, sender_tag, content, send_at) VALUES (?, ?, 'accueil', 'zz texte jamais montré', ?)", [id, S, later(30)]);
  }
  await db("INSERT INTO ticket_tasks (ticket_id, title, assignee_id, due_at, state) VALUES (?, 'zz après', ?, ?, 'todo')", [a, S, later(180)]);
  await db("INSERT INTO ticket_tasks (ticket_id, title, assignee_id, due_at, state) VALUES (?, 'zz de quelqu un', ?, ?, 'todo')", [a, C, later(10)]);
  await db("INSERT INTO staff_absences (user_id, starts_at, ends_at, reason, state, created_by_id, created_by_tag) VALUES (?, ?, ?, 'zz motif', 'active', 'x', 'x')", [C, ago(1), later(2880)]);
  const until = later(60).toISOString();
  let r = await s('GET', '/api/dashboard/today', { query: { until } });
  check(P + 'journée : tâche, rappel, message programmé, échéance, dans l ordre des heures', r.status === 200 && r.body.items.map(i => i.kind).join() === 'task,reminder,message,deadline' && r.body.items.every(i => i.ticketId === a) && r.body.next === null, JSON.stringify(r.body));
  check(P + 'journée : ni ticket caché, ni confidentiel, ni texte d un message, ni motif d absence', !/caché|confidentiel|jamais montré|zz motif|zz de quelqu/.test(JSON.stringify(r.body)) && r.body.away.map(y => y.username).join() === 'collegue', JSON.stringify(r.body));
  r = await s('GET', '/api/dashboard/today', { query: { until: later(5).toISOString() } });
  check(P + 'journée vide : la prochaine chose prévue', r.body.items.length === 0 && r.body.next?.kind === 'task', JSON.stringify(r.body));
  r = await x('GET', '/api/dashboard/today', { query: { until: ['a', 'b'] } });
  check(P + 'journée sans droit de lire les tickets : rien des tickets', r.status === 200 && r.body.items.length === 0, JSON.stringify(r.body));

  // ── What moved ──
  for (const id of [a, secret, conf]) {
    await note(id, M, 'user'); await note(id, M, 'user'); await note(id, C, 'web', new Date(), 'collegue'); await note(id, S, 'reply', new Date(), 'accueil');
    await db("INSERT INTO audit_log (actor_id, actor_tag, action, ticket_id) VALUES (?, 'collegue', 'ticket_priority', ?), (?, 'accueil', 'ticket_subject', ?)", [C, id, S, id]);
  }
  const old = await mine(await ticket('zzjour ancien')); await note(old, M, 'user', ago(5));
  r = await s('GET', '/api/dashboard/moves');
  const w = r.body.items?.[0]?.what || [];
  check(P + 'ce qui a bougé : par les autres, sur mes tickets, depuis trois jours', r.body.total === 1 && r.body.items[0].id === a && w.find(y => y.kind === 'message')?.n === 2 && w.find(y => y.kind === 'note')?.actor === 'collegue' && w.some(y => y.action === 'ticket_priority') && !w.some(y => y.action === 'ticket_subject' || y.kind === 'reply'), JSON.stringify(r.body));
  check(P + 'ce qui a bougé : jamais le texte', !JSON.stringify(r.body).includes('jamais montré'), JSON.stringify(r.body));
  r = await x('GET', '/api/dashboard/moves');
  check(P + 'ce qui a bougé : rien sans droit', r.status === 200 && r.body.total === 0, JSON.stringify(r.body));

  // ── « À faire maintenant »: without any new message for four hours ──
  const quiet = await ticket('zzjour silencieux', { claimed_by: S, last_message_at: ago(0, 6) }), fresh = await ticket('zzjour récent', { claimed_by: S, last_message_at: ago(0, 1) });
  const quietHidden = await ticket('zzjour silencieux caché', { claimed_by: S, last_message_at: ago(0, 6), visibility_grade_id: hidden });
  r = await s('GET', '/api/dashboard/todo');
  const q = r.body.groups.find(g => g.key === 'quiet');
  check(P + 'sans nouveau message depuis 4 h', q?.ids.includes(quiet) && !q.ids.includes(fresh) && !q.ids.includes(quietHidden) && !!q.items[0].since, JSON.stringify(q));
  check(P + 'ce qui vient plus tard dans la journée n est pas « à faire maintenant »', r.body.groups.find(g => g.key === 'tasks').total === 0 && r.body.groups.find(g => g.key === 'reminders').total === 0, JSON.stringify(r.body.groups));
  r = await f('GET', '/api/dashboard/todo');
  check(P + 'fondateur : pas ce groupe, comme avant', !r.body.groups.some(g => g.key === 'quiet'), JSON.stringify(r.body.groups.map(g => g.key)));

  // ── « Mon activité »: a period, the one before it ──
  const act = async (period, who = s) => (await who('GET', '/api/staff/me/activity', { query: { period } })).body;
  const base = await act('7');
  const closed = async (at, stars, extra = {}) => { const id = await ticket('zzjour fermé', { status: 'closed', closed_by_id: S, closed_at: at, ...extra }); await db('INSERT INTO ticket_ratings (ticket_id, owner_id, closed_by_id, rating, comment, rated_at) VALUES (?, ?, ?, ?, ?, ?)', [id, M, S, stars, `zz avis ${id}`, at]); return id; };
  const c1 = await closed(ago(1), 5, { first_response_at: new Date() }), c2 = await closed(ago(2), 3, { visibility_grade_id: hidden }), c3 = await closed(ago(9), 1);
  for (let i = 0; i < 3; i++) await note(c1, S, 'reply', ago(1), 'accueil');
  await note(c3, S, 'reply', ago(9), 'accueil'); await note(c2, S, 'web', ago(2), 'accueil');
  r = await act('7');
  const d = k => r.figures[k] - base.figures[k], p = k => r.previous[k] - base.previous[k];
  check(P + 'activité sur 7 jours : fermés, réponses, notes', d('closed') === 2 && d('replies') === 3 && d('notes') === 1 && r.figures.rating === 4 && r.figures.ratings === 2, JSON.stringify(r.figures));
  check(P + 'activité : les 7 jours d avant, à part', p('closed') === 1 && p('replies') === 1 && r.previous.rating === 1, JSON.stringify(r.previous));
  check(P + 'activité : répartition des notes, 56 jours, 12 semaines', r.distribution.map(y => y.count).join() === '0,0,1,0,1' && r.days.length === 56 && r.weekly.length === 12 && r.days.reduce((n, y) => n + y.count, 0) >= 8, JSON.stringify([r.distribution, r.days.slice(-10)]));
  const com = id => r.comments.find(y => y.ticketId === id);
  check(P + 'activité : un ticket devenu invisible n est ni nommé ni ouvert', com(c1).readable && !com(c2).readable && r.recent.some(t => t.id === c1) && ![c2, secret, conf].some(id => r.recent.some(t => t.id === id)), JSON.stringify([r.comments, r.recent]));
  const all = await act('all'), month = await act('month');
  check(P + 'activité : depuis le début et ce mois-ci', all.previous === null && all.from === null && month.previous && new Date(month.from).getDate() === 1, JSON.stringify([all.figures, month.from]));
  const line = (await f('GET', '/api/staff', { query: { period: 'month' } })).body.find(y => y.admin_id === S), n = month.figures;
  check(P + 'activité : mêmes chiffres que les statistiques de l équipe', !!line && line.tickets_closed === n.closed && line.tickets_claimed === n.claimed && n.claimed > 0 && line.total_ratings === n.ratings && Number(line.avgResponseSeconds) === n.responseMean && n.responses === 1, JSON.stringify([line, n]));
  r = await s('GET', '/api/staff/me/activity', { query: { days: 7 } });
  check(P + 'activité : ?days= répond comme avant', r.body.days === 7 && r.body.firstResponse && r.body.rating.count === 2 && r.body.weekly.length === 12, JSON.stringify(r.body));

  // ── The target ──
  r = await s('GET', '/api/goals');
  check(P + 'objectif : celui de l espace au départ', r.body.target === 50 && r.body.own === null && r.body.daysLeft >= 1, JSON.stringify(r.body));
  r = await s('PUT', '/api/goals', { body: { target: 12 } });
  const other = (await f('GET', '/api/goals')).body;
  check(P + 'objectif : le mien, pour moi seul', r.body.target === 12 && r.body.own === 12 && other.own !== 12 && !JSON.stringify((await f('GET', '/api/staff')).body).includes('monthly_target'), JSON.stringify([r.body, other]));
  const bad = [];
  for (const target of [0, -3, 5001, 2.5, '12', [3], undefined]) bad.push((await s('PUT', '/api/goals', { body: { target } })).status);
  check(P + 'objectif : valeurs refusées', bad.every(c => c === 400) && (await s('GET', '/api/goals')).body.own === 12, bad.join());
  check(P + 'objectif : pas dans la démonstration', (await as('HD')('PUT', '/api/goals', { body: { target: 9 } })).status === 403, '');
  r = await s('PUT', '/api/goals', { body: { target: null } });
  check(P + 'objectif : retour à celui de l espace', r.body.own === null && r.body.target === 50, JSON.stringify(r.body));
  await db('UPDATE guild_config SET monthly_goals_enabled = 0 WHERE id = 1');
  check(P + 'objectif : refusé quand l espace n en a pas', (await s('PUT', '/api/goals', { body: { target: 9 } })).status === 400 && (await s('GET', '/api/goals')).body.enabled === false, '');

  // ── Two people at the same moment: the second one is told, nothing is overwritten ──
  const Q = 'même moment v21: ';
  const both = async (one, two) => { const l = await Promise.all([one(), two()]); return { codes: l.map(y => y.status).sort().join(), ok: l.find(y => y.status === 200), no: l.find(y => y.status === 409), raw: JSON.stringify(l.map(y => [y.status, y.body])).slice(0, 700) }; };
  const k = await ticket('zzjour concurrence', { team_id: team });
  const tag = async n => (await db('INSERT INTO ticket_tags (name) VALUES (?)', [`zzv21 ${n}`])).insertId;
  const g1 = await tag('un'), g2 = await tag('deux'), g3 = await tag('trois');
  const tagsOf = async () => (await db('SELECT tag_id FROM ticket_tag_assignments WHERE ticket_id = ?', [k])).map(y => y.tag_id).sort((m, n) => m - n).join();
  let b = await both(() => f('POST', `/api/tags/ticket/${k}`, { body: { tag_id: g1, expected: [] } }), () => s('POST', `/api/tags/ticket/${k}`, { body: { tag_id: g2, expected: [] } }));
  check(Q + 'deux tags ajoutés depuis la même liste : un seul passe', b.codes === '200,409' && (await tagsOf()).split(',').length === 1, b.raw);
  check(Q + 'le refus dit la liste de maintenant', b.no?.body.conflict?.field === 'tags' && b.no.body.conflict.current.map(y => y.id).join() === await tagsOf() && !!b.no.body.error, b.raw);
  const has = Number(await tagsOf());
  b = await both(() => f('DELETE', `/api/tags/ticket/${k}/${has}`, { body: { expected: [has] } }), () => s('POST', `/api/tags/ticket/${k}`, { body: { tag_id: g3, expected: [has] } }));
  check(Q + 'retirer et ajouter un tag', b.codes === '200,409' && ['', [has, g3].join()].includes(await tagsOf()), b.raw);
  await db('DELETE FROM ticket_tag_assignments WHERE ticket_id = ?', [k]);
  const free = await Promise.all([f('POST', `/api/tags/ticket/${k}`, { body: { tag_id: g1 } }), s('POST', `/api/tags/ticket/${k}`, { body: { tag_id: g2 } })]);
  check(Q + 'sans valeur attendue (API) : les deux passent, comme avant', free.every(y => y.status === 200) && await tagsOf() === [g1, g2].join(), free.map(y => y.status).join());
  r = await s('POST', `/api/tags/ticket/${k}`, { body: { tag_id: g3, expected: [g2, g1] } });
  check(Q + 'l ordre de la liste ne compte pas, le verrou est rendu', r.status === 200, JSON.stringify(r.body));

  b = await both(() => f('POST', `/api/tickets/${k}/escalate`, { body: { reason: 'zz un', expected: team } }), () => s('POST', `/api/tickets/${k}/escalate`, { body: { reason: 'zz deux', expected: team } }));
  const steps = async () => Number((await db("SELECT COUNT(*) AS n FROM audit_log WHERE ticket_id = ? AND action = 'level_escalate'", [k]))[0].n);
  check(Q + 'deux escalades : une seule, d un seul niveau', b.codes === '200,409' && (await db('SELECT team_id FROM tickets WHERE id = ?', [k]))[0].team_id === t2 && await steps() === 1 && Number(b.no.body.conflict.current) === t2, `${b.raw} ${await steps()}`);
  r = await f('POST', `/api/tickets/${k}/escalate`, { body: { reason: 'zz trois' } });
  check(Q + 'escalade sans valeur attendue : comme avant', r.status === 200 && (await db('SELECT team_id FROM tickets WHERE id = ?', [k]))[0].team_id === t3, JSON.stringify(r.body));

  const sk = [];
  for (const n of ['un', 'deux']) sk.push((await db('INSERT INTO skills (name) VALUES (?)', [`zzv21 ${n}`])).insertId);
  b = await both(() => f('PUT', `/api/tickets/${k}/skills`, { body: { skillIds: [sk[0]], expected: [] } }), () => s('PUT', `/api/tickets/${k}/skills`, { body: { skillIds: [sk[1]], expected: [] } }));
  check(Q + 'compétences', b.codes === '200,409' && (await db('SELECT skill_id FROM ticket_skills WHERE ticket_id = ?', [k])).length === 1 && b.no.body.conflict.field === 'skills', b.raw);

  const field = (await db("INSERT INTO ticket_fields (label, type) VALUES ('zzv21 champ', 'text')")).insertId;
  b = await both(() => f('PUT', `/api/tickets/${k}/fields`, { body: { values: { [field]: 'un' }, expected: { [field]: '' } } }), () => s('PUT', `/api/tickets/${k}/fields`, { body: { values: { [field]: 'deux' }, expected: { [field]: '' } } }));
  const [kept] = await db('SELECT value FROM ticket_field_values WHERE ticket_id = ? AND field_id = ?', [k, field]);
  check(Q + 'champs personnalisés : la valeur gardée est celle du premier', b.codes === '200,409' && b.no.body.conflict.items[0].current === kept.value, `${b.raw} ${kept?.value}`);

  b = await both(() => f('PATCH', `/api/tickets/${k}/visibility`, { body: { visibility_grade_id: grade, expected: null } }), () => f('PATCH', `/api/tickets/${k}/visibility`, { body: { visibility_grade_id: hidden, expected: null } }));
  check(Q + 'visibilité', b.codes === '200,409' && b.no.body.conflict.field === 'visibility', b.raw);

  // v21.5.1: urgency × impact (either grade may have won just above: both people see the ticket again)
  await db('UPDATE tickets SET visibility_grade_id = NULL WHERE id = ?', [k]);
  const [mx] = await db('SELECT priority_matrix_enabled, priority_matrix FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET priority_matrix_enabled = 1, priority_matrix = NULL WHERE id = 1');
  const prio = async () => { const [y] = await db('SELECT urgency, impact, priority_level AS level, priority_forced FROM tickets WHERE id = ?', [k]); return { urgency: y.urgency, impact: y.impact, level: y.level, forced: !!y.priority_forced }; };
  const setPrio = (who, body) => () => who('PATCH', `/api/tickets/${k}/priority-matrix`, { body });
  let was = await prio();
  b = await both(setPrio(f, { urgency: 5, level: null, expected: was }), setPrio(s, { impact: 5, level: null, expected: was }));
  let now_ = await prio();
  check(Q + 'urgence et impact : un seul passe', b.codes === '200,409' && (now_.urgency === 5) !== (now_.impact === 5), `${b.raw} ${JSON.stringify(now_)}`);
  check(Q + 'priorité : le refus dit les valeurs de maintenant', b.no?.body.conflict?.field === 'matrix' && JSON.stringify(b.no.body.conflict.current) === JSON.stringify(now_), b.raw);
  r = await setPrio(s, { urgency: 5, impact: 5, level: null, expected: now_ })();
  check(Q + 'priorité : avec les valeurs à jour, le changement passe et le niveau suit', r.status === 200 && r.body.priority_level === 5 && (await prio()).level === 5, JSON.stringify(r.body));
  was = await prio();
  b = await both(setPrio(f, { level: 6, expected: was }), setPrio(s, { urgency: 1, level: null, expected: was }));
  check(Q + 'priorité forcée pendant un changement d urgence : un seul passe', b.codes === '200,409' && JSON.stringify(await prio()) === JSON.stringify(b.no.body.conflict.current), b.raw);
  r = await Promise.all([setPrio(f, { urgency: 2, level: null })(), setPrio(s, { urgency: 2, level: null })()]);
  check(Q + 'priorité sans valeur attendue (API) : comme avant', r.every(y => y.status === 200), r.map(y => y.status).join());
  r = await setPrio(x, { urgency: 3, level: null, expected: {} })();
  check(Q + 'priorité sans droit sur le ticket : refusée sans dire les valeurs', r.status === 403 && !r.body.conflict, JSON.stringify(r.body));
  await db('UPDATE guild_config SET priority_matrix_enabled = ?, priority_matrix = ? WHERE id = 1', [mx.priority_matrix_enabled, mx.priority_matrix == null || typeof mx.priority_matrix === 'string' ? mx.priority_matrix : JSON.stringify(mx.priority_matrix)]);

  r = await x('POST', `/api/tags/ticket/${k}`, { body: { tag_id: g1, expected: [] } });
  check(Q + 'sans droit sur le ticket : refusé avant tout, sans dire la liste', r.status === 403 && !r.body.conflict, JSON.stringify(r.body));

  await db('UPDATE guild_config SET changes_enabled = ?, monthly_goals_enabled = ? WHERE id = 1', [cfg.changes_enabled, cfg.monthly_goals_enabled]);
  await db('DELETE FROM tickets WHERE id IN (?)', [ids]);
  await db('DELETE FROM ticket_tags WHERE id IN (?)', [[g1, g2, g3]]);
  await db('DELETE FROM skills WHERE id IN (?)', [sk]);
  await db('DELETE FROM ticket_fields WHERE id = ?', [field]);
  await db('DELETE FROM staff_absences WHERE user_id = ?', [C]);
  await db('DELETE FROM team_members WHERE team_id = ?', [team]);
  await db('DELETE FROM teams WHERE id IN (?)', [[team, t2, t3]]);
  await db('DELETE FROM user_grades WHERE user_id = ?', [S]);
  await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[S, X, C]]);
  await db('DELETE FROM grade_permissions WHERE grade_id = ?', [grade]);
  await db('DELETE FROM grades WHERE id IN (?)', [[grade, hidden]]);
};
