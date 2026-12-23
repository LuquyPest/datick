// v17: the Kanban board by person, team or priority, its limits, and a scheduled message changed before it leaves
module.exports.testBoards = async function testBoards({ check, req, db, G, sessions, mkSession }) {
  const P = 'v17: ';
  const F = '100000000000170001', A = '100000000000170002', B = '100000000000170003', N = '100000000000170004', say = r => JSON.stringify([r.status, r.body]).slice(0, 600);
  for (const [id, name, role] of [[F, 'v17f', 'fondateur'], [A, 'v17a', 'support'], [B, 'v17b', 'support'], [N, 'v17n', 'support']]) await db('INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, ?)', [id, name, role]);
  const as = {};
  for (const [k, id, name, role] of [['F', F, 'v17f', 'fondateur'], ['A', A, 'v17a', 'support'], ['N', N, 'v17n', 'support']]) { await mkSession(`V17${k}`, { user: { id, username: name, role }, currentGuildId: G }); as[k] = (method, path, body) => req(method, path, { sid: sessions[`V17${k}`], body }); }
  const { F: f, A: a, N: n } = as;
  const gid = (await db("INSERT INTO grades (name) VALUES ('Grade v17')")).insertId;
  for (const p of ['view_tickets', 'reply_ticket', 'claim_ticket']) await db('INSERT INTO grade_permissions (grade_id, permission) VALUES (?, ?)', [gid, p]);
  await db("INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, 'x', 'x')", [A, gid]);
  const [limitsBefore] = await db('SELECT board_limits FROM guild_config WHERE id = 1');
  const team = (await db("INSERT INTO teams (name) VALUES ('Équipe v17')")).insertId;
  let k = 0;
  const ticket = async (o = {}) => (await db('INSERT INTO tickets (owner_id, owner_tag, channel_id, subject, status, stage, priority, team_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', ['200000000000170001', 'v17m', `17000000000000${1000 + ++k}`, 'Tableau v17', o.status || 'open', o.stage || 'open', o.priority || 'normal', o.team || null])).insertId;
  const give = (t, ...who) => Promise.all(who.map(u => db("INSERT INTO ticket_assignees (ticket_id, user_id, assigned_by_id) VALUES (?, ?, 'x')", [t, u]).catch(() => db('INSERT INTO ticket_assignees (ticket_id, user_id) VALUES (?, ?)', [t, u]))));
  const board = (who, qs = '') => who('GET', `/api/tickets/board?subject=Tableau%20v17${qs}`);
  const col = (r, key) => r.body.columns?.find(c => c.key === String(key)), sizes = r => Object.fromEntries((r.body.columns || []).filter(c => c.total).map(c => [c.key, c.total]));
  try {
    const t1 = await ticket({ priority: 'urgent', team }), t2 = await ticket({ stage: 'waiting' }), t3 = await ticket({ priority: 'low' }), t4 = await ticket({ status: 'closed', priority: 'urgent', team });
    await give(t1, A); await give(t2, A, B); await give(t4, A);

    // ── Groupings ──
    let r = await board(f, '&group=priority');
    check(P + 'par priorité : les tickets ouverts seulement, dans l ordre', r.status === 200 && r.body.columns.map(c => c.key).join() === 'urgent,normal,low' && JSON.stringify(sizes(r)) === '{"urgent":1,"normal":1,"low":1}', say(r));
    r = await board(f, '&group=team');
    check(P + 'par équipe : chacune avec son nom, et sans équipe', col(r, team)?.total === 1 && col(r, team).label === 'Équipe v17' && col(r, 'none').total === 2, say(r));
    r = await board(a, '&group=assignee');
    check(P + 'par personne : un ticket à deux compte chez chacune, moi en premier, sans personne à part', col(r, A)?.total === 2 && col(r, B)?.total === 1 && col(r, 'none')?.total === 1 && r.body.columns[1].key === A && r.body.columns[1].me === true, say(r));
    check(P + 'par personne : celles sans ticket attendent d être demandées', !col(r, N) && r.body.hidden > 0 && !!col(await board(a, '&group=assignee&empty=1'), N), JSON.stringify(r.body.hidden));
    r = await board(f, `&group=assignee&column=${A}&offset=1`);
    check(P + 'par personne : la suite d une colonne', r.body.columns?.length === 1 && col(r, A).total === 2 && col(r, A).tickets.length === 1, say(r));
    r = await board(f, '&group=assignee&stage=waiting');
    check(P + 'le filtre de statut vaut pour les autres regroupements', JSON.stringify(sizes(r)) === JSON.stringify({ [A]: 1, [B]: 1 }), say(r));
    r = await board(f, '&stage=waiting');
    check(P + 'sans regroupement, les colonnes d avant, fermés compris', col(r, 'closed')?.total === 1 && col(r, 'open')?.total === 2 && col(r, 'waiting')?.total === 1, say(r));
    r = await Promise.all([board(f, '&group=client'), board(f, '&group=team&column=999999'), n('GET', '/api/tickets/board?group=team')]);
    check(P + 'regroupement ou colonne inconnus, personne sans droit : refusés', r.map(x => x.status).join() === '400,400,403', r.map(say).join());

    // ── Limits ──
    r = await f('PUT', '/api/tickets/board/limit', { group: 'priority', column: 'urgent', limit: 1 });
    const t5 = await ticket({ priority: 'urgent' });
    let b = await board(f, '&group=priority&team=' + team);
    check(P + 'limite d une colonne : comptée sur tous ses tickets, malgré les filtres', r.status === 200 && col(b, 'urgent').total === 1 && col(b, 'urgent').limit === 1 && col(b, 'urgent').all >= 2, say(b));
    r = await a('PATCH', `/api/tickets/${t3}/priority`, { priority: 'urgent' });
    check(P + 'limite dépassée : rien n est bloqué', r.status === 200, say(r));
    r = await Promise.all([a('PUT', '/api/tickets/board/limit', { group: 'priority', column: 'urgent', limit: 5 }), f('PUT', '/api/tickets/board/limit', { group: 'priority', column: 'urgent', limit: -1 }), f('PUT', '/api/tickets/board/limit', { group: 'stage', column: 'closed', limit: 3 }), f('PUT', '/api/tickets/board/limit', { group: 'team', column: '999999', limit: 3 })]);
    check(P + 'limite : droit « Paramètres », nombre et colonne vérifiés', r.map(x => x.status).join() === '403,400,400,400', r.map(say).join());
    await f('PUT', '/api/tickets/board/limit', { group: 'priority', column: 'urgent', limit: null });
    b = await board(f, '&group=priority');
    const [log] = await db("SELECT details FROM audit_log WHERE actor_id = ? AND action = 'config_update' ORDER BY id DESC LIMIT 1", [F]);
    check(P + 'limite retirée, et au journal', !col(b, 'urgent').limit && String(typeof log?.details === 'string' ? log.details : JSON.stringify(log?.details)).includes('board_limits'), say(b));

    // ── Scheduled messages ──
    const at = h => new Date(Math.round(Date.now() / 1000) * 1000 + h * 3600e3).toISOString();
    r = await a('POST', '/api/messages', { ticket_id: t1, content: 'Bonjour', send_at: at(2) });
    const id = r.body.id, row = async () => (await db('SELECT * FROM scheduled_messages WHERE id = ?', [id]))[0];
    r = await a('PATCH', `/api/messages/${id}`, { content: ' Bonsoir ', send_at: at(5) });
    check(P + 'message programmé : texte et heure changés avant l envoi', r.status === 200 && (await row()).content === 'Bonsoir' && Math.abs(new Date((await row()).send_at) - new Date(at(5))) < 5000, say(r));
    r = [await a('PATCH', `/api/messages/${id}`, { content: 'Bonsoir' }), await a('PATCH', `/api/messages/${id}`, { content: '  ' }), await a('PATCH', `/api/messages/${id}`, { send_at: at(-1) }), await n('PATCH', `/api/messages/${id}`, { content: 'x' })];
    check(P + 'message programmé : rien à changer accepté ; vide, heure passée, sans droit refusés', r.map(x => x.status).join() === '200,400,400,403' && (await row()).content === 'Bonsoir', r.map(say).join());
    const other = (await f('POST', '/api/messages', { ticket_id: t1, content: 'Du fondateur', send_at: at(3) })).body.id;
    const list = await a('GET', '/api/messages?state=pending');
    r = await a('PATCH', `/api/messages/${other}`, { content: 'Pris' });
    check(P + 'message d une autre personne : lisible, pas modifiable', r.status === 403 && list.body.find(m => m.id === other)?.editable === false && list.body.find(m => m.id === id)?.editable === true && list.body.find(m => m.id === id).subject === 'Tableau v17', say(r));
    const SM = require('../../utils/scheduledMessages'), closed = (await f('POST', '/api/messages', { ticket_id: t5, content: 'Trop tard', send_at: at(1) })).body.id;
    await db("UPDATE tickets SET status = 'closed' WHERE id = ?", [t5]);
    await db('UPDATE scheduled_messages SET send_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE id IN (?)', [[id, closed]]);
    await SM.processPending({ channels: { fetch: async () => null }, users: { fetch: async () => null } });
    const sent = (await a('GET', '/api/messages?state=sent')).body, notes = await db("SELECT ticket_id, content FROM ticket_notes WHERE ticket_id IN (?) AND source = 'scheduled'", [[t1, t5]]);
    check(P + 'envoyé avec le texte changé ; ticket fermé entre-temps : rien ne part, et cela se voit', notes.length === 1 && notes[0].content === 'Bonsoir' && !!sent.find(m => m.id === id)?.sent_at && sent.find(m => m.id === closed)?.sent_at === null, JSON.stringify([notes, sent.map(m => [m.id, m.sent_at])]));
    r = await a('PATCH', `/api/messages/${id}`, { content: 'Après coup' });
    check(P + 'message déjà parti : plus modifiable', r.status === 409 && (await row()).content === 'Bonsoir', say(r));
    const [j] = await db("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'scheduled_update' AND target_id = ?", [String(id)]);
    check(P + 'modification au journal', j.n >= 1, String(j.n));
  } finally {
    await db('UPDATE guild_config SET board_limits = ? WHERE id = 1', [limitsBefore.board_limits]);
    await db("DELETE FROM tickets WHERE subject = 'Tableau v17'"); await db('DELETE FROM teams WHERE id = ?', [team]); await db('DELETE FROM grades WHERE id = ?', [gid]);
    await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[F, A, B, N]]);
  }
};
