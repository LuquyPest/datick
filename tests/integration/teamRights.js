// v16.3: what a person may really do and see and where it comes from, who a change of a grade affects,
// the figures of a month next to the one before
module.exports.testTeamRights = async function testTeamRights({ check, req, db, G, sessions, mkSession }) {
  const P = 'v16.3: ';
  const F = '100000000000163001', A = '100000000000163002', B = '100000000000163003', N = '100000000000163004', MG = '100000000000163005';
  const all = [F, A, B, N, MG], say = r => JSON.stringify([r.status, r.body]).slice(0, 900);
  for (const [id, name, role] of [[F, 'v163f', 'fondateur'], [A, 'v163a', 'support'], [B, 'v163b', 'support'], [N, 'v163n', 'nouveau'], [MG, 'v163m', 'support']]) await db('INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, ?)', [id, name, role]);
  for (const [k, id, name, role] of [['V163F', F, 'v163f', 'fondateur'], ['V163A', A, 'v163a', 'support'], ['V163M', MG, 'v163m', 'support']]) await mkSession(k, { user: { id, username: name, role }, currentGuildId: G });
  const as = who => (method, path, body) => req(method, path, { sid: sessions[who], body });
  const f = as('V163F'), a = as('V163A'), m = as('V163M');
  const grade = async (name, permissions, parent_id = null) => (await f('POST', '/api/grades', { name, permissions, parent_id })).body.id;
  const top = await grade('Haut v163', ['view_tickets', 'close_ticket']), mid = await grade('Milieu v163', ['view_tickets', 'reply_ticket'], top), low = await grade('Bas v163', ['claim_ticket'], mid), users = await grade('RH v163', ['manage_users']);
  for (const [u, g] of [[A, mid], [B, mid], [B, top], [N, low], [MG, users]]) await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, ?, ?)', [u, g, F, 'v163f']);
  const tag = (await db('INSERT INTO ticket_tags (name, color) VALUES (?, ?)', ['v163', '#ff0000'])).insertId;
  const group = (await db('INSERT INTO access_roles (name, color) VALUES (?, ?)', ['Groupe v163', '#ff0000'])).insertId;
  await db('INSERT INTO access_role_tags (role_id, tag_id) VALUES (?, ?)', [group, tag]);
  await db('INSERT INTO access_role_members (role_id, user_id) VALUES (?, ?)', [group, B]);

  // ── One person ──
  let r = await f('GET', `/api/users/${B}`);
  const right = (body, id) => body.rights?.permissions.find(p => p.id === id), sees = (body, id) => body.rights?.grades.find(g => g.id === id);
  check(P + 'droits réels : chaque droit avec le ou les grades qui le donnent', r.status === 200 && right(r.body, 'view_tickets').from.map(g => g.id).sort().join() === [top, mid].sort().join() && right(r.body, 'close_ticket').from.length === 1 && right(r.body, 'manage_users').has === false, say(r));
  check(P + 'tickets limités : son grade et ceux d en dessous, son groupe de tag', sees(r.body, low).sees && !sees(r.body, low).own && sees(r.body, mid).own && !sees(r.body, users).sees && r.body.rights.groups.find(g => g.id === group)?.sees === true, say(r));
  r = await f('GET', `/api/users/${A}`);
  check(P + 'le grade du dessus et le groupe d un autre ne sont pas annoncés comme vus', !sees(r.body, top).sees && sees(r.body, low).sees && r.body.rights.groups.find(g => g.id === group)?.sees === false, say(r));
  // What is announced is what the server really applies
  const { getUserPermissions, getVisibleGradeIds } = require('../../utils/gradePermissions');
  const real = [...await getUserPermissions(A, db)].sort().join(), realSeen = (await getVisibleGradeIds(A, db)).sort().join();
  check(P + 'la fiche dit la même chose que les contrôles du serveur', real === r.body.rights.permissions.filter(p => p.has).map(p => p.id).sort().join() && realSeen === r.body.rights.grades.filter(g => g.sees).map(g => g.id).sort().join(), JSON.stringify([real, realSeen]));
  r = await f('GET', `/api/users/${N}`);
  check(P + 'compte en attente : aucun droit, même avec un grade', r.body.rights?.reason === 'pending' && r.body.rights.permissions.every(p => !p.has) && r.body.rights.grades.every(g => !g.sees), say(r));
  r = await f('GET', `/api/users/${F}`);
  check(P + 'fondateur : tous les droits, sans grade', r.body.rights?.reason === 'founder' && r.body.rights.permissions.every(p => p.has && !p.from.length), say(r));
  const [refused, allowed, missing] = [await a('GET', `/api/users/${B}`), await m('GET', `/api/users/${B}`), await f('GET', '/api/users/1')];
  check(P + 'fiche réservée à qui gère les utilisateurs', refused.status === 403 && allowed.status === 200 && missing.status === 404, [refused.status, allowed.status, missing.status].join());

  // ── Before saving a grade ──
  const impact = async (id, body) => (await f('POST', `/api/grades/${id}/impact`, body)).body.people || [];
  let list = await impact(mid, { permissions: ['reply_ticket', 'view_audit'] });
  const of = id => list.find(p => p.userId === id);
  check(P + 'qui gagne et qui perd : un droit donné aussi par un autre grade n est pas perdu', of(A)?.gains.join() === 'view_audit' && of(A).losses.join() === 'view_tickets' && of(B)?.gains.join() === 'view_audit' && !of(B).losses.length && list.length === 2, JSON.stringify(list));
  list = await impact(low, { parent_id: top });
  check(P + 'hiérarchie : qui verrait moins de tickets', of(A)?.seesLess.join() === 'Bas v163' && !of(B), JSON.stringify(list));
  list = await impact(mid, { remove: true });
  check(P + 'suppression d un grade : droits perdus et tickets qui ne seraient plus vus', of(A)?.losses.sort().join() === 'reply_ticket,view_tickets' && of(A).seesLess.join() === 'Bas v163' && of(B)?.losses.join() === 'reply_ticket', JSON.stringify(list));
  const perms = (await db('SELECT permission FROM grade_permissions WHERE grade_id = ? ORDER BY permission', [mid])).map(p => p.permission).join();
  r = await a('POST', `/api/grades/${mid}/impact`, {});
  check(P + 'l aperçu ne change rien et demande le droit de gérer les grades', perms === 'reply_ticket,view_tickets' && r.status === 403, `${perms} ${r.status}`);

  // ── Figures ──
  const { monthBounds, teamFigures } = require('../../utils/teamInsight');
  const b = monthBounds('month', new Date(2026, 2, 31, 12)), l = monthBounds('last', new Date(2026, 0, 5));
  check(P + 'mois en cours comparé aux mêmes jours du mois d avant, sans déborder', b.from.getTime() === new Date(2026, 2, 1).getTime() && b.prevFrom.getTime() === new Date(2026, 1, 1).getTime() && b.prevTo.getTime() === new Date(2026, 2, 1).getTime() && l.from.getTime() === new Date(2025, 11, 1).getTime() && l.prevFrom.getTime() === new Date(2025, 10, 1).getTime(), JSON.stringify([b, l]));
  const tickets = [], now = new Date(2031, 4, 20, 12);
  const closed = async (by, at) => { const t = (await db("INSERT INTO tickets (channel_id, owner_id, owner_tag, status, closed_by_id, closed_by_tag, closed_at, created_at, first_response_at) VALUES (CONCAT('v163-', UUID_SHORT()), '200000000000163009', 'c', 'closed', ?, 'x', ?, ?, ?)", [by, at, new Date(at - 7200000), new Date(at - 3600000)])).insertId; tickets.push(t); await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source, created_at) VALUES (?, ?, 'x', 'r', 'reply', ?)", [t, by, new Date(at - 3600000)]); return t; };
  for (const d of [2, 3, 4]) await closed(A, new Date(2031, 4, d, 10));
  await closed(B, new Date(2031, 4, 5, 10)); await closed(A, new Date(2031, 3, 5, 10)); await closed(A, new Date(2031, 3, 28, 10));
  const rated = await closed(B, new Date(2031, 3, 6, 10));
  await db('INSERT INTO ticket_ratings (ticket_id, owner_id, closed_by_id, rating, rated_at) VALUES (?, ?, ?, 4, ?)', [rated, '200000000000163009', B, new Date(2031, 3, 7)]);
  const rows = await teamFigures(db, 'month', now), rowA = rows.find(x => x.admin_id === A), rowB = rows.find(x => x.admin_id === B);
  check(P + 'chiffres du mois et du mois d avant, sur les mêmes jours', rowA?.tickets_closed === 3 && rowA.previous.tickets_closed === 1 && rowB?.tickets_closed === 1 && rowB.previous.tickets_closed === 1 && rowB.previous.avgRating === '4.0' && rowA.avgResponseSeconds === 3600 && !rows.some(x => x.admin_id === MG), JSON.stringify([rowA, rowB]));
  await db('UPDATE tickets SET closed_at = NOW() WHERE id = ?', [tickets[0]]);
  const [mine, team] = [await a('GET', '/api/staff?period=month'), await f('GET', '/api/staff?period=month')];
  check(P + '« Ce mois » : chacun ne lit que sa ligne, un fondateur lit toute l équipe', mine.status === 200 && mine.body.length === 1 && mine.body[0].admin_id === A && mine.body[0].tickets_closed === 1 && team.body.some(x => x.admin_id === A), say(mine));

  await db('DELETE FROM tickets WHERE id IN (?)', [tickets]);
  await db('DELETE FROM access_roles WHERE id = ?', [group]); await db('DELETE FROM ticket_tags WHERE id = ?', [tag]);
  await db('DELETE FROM grades WHERE id IN (?)', [[low, mid, top, users]]);
  await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [all]);
};
