// The team and its access (v20.2, utils/teamCare.js): through the real routes. What a preview announces is
// compared with what the server applies once the change is made.
module.exports.testTeamCare = async function testTeamCare({ check, req, app, db, gq, G, sessions, mkSession }) {
  const P = 'équipe et accès v20.2: ';
  const F = '100000000000202001', A = '100000000000202002', B = '100000000000202003', N = '100000000000202004', M = '100000000000202005', E = 'u_0123456789abcdef01202006', F2 = '100000000000202007';
  const all = [F, A, B, N, M, E, F2], say = r => JSON.stringify([r.status, r.body]).slice(0, 1200);
  const { canUserSeeTicket } = app('./utils/gradePermissions');
  for (const [id, name, role] of [[F, 'eq fondateur', 'fondateur'], [A, 'eq a', 'support'], [B, 'eq b', 'support'], [N, 'eq nouveau', 'nouveau'], [M, 'eq rh', 'support'], [E, 'eq email', 'support'], [F2, 'eq autre fondateur', 'fondateur']]) await db('INSERT INTO dashboard_users (user_id, username, role, first_login, last_login) VALUES (?, ?, ?, NOW(), NOW())', [id, name, role]);
  await db('UPDATE dashboard_users SET last_login = NOW() - INTERVAL 120 DAY WHERE user_id = ?', [E]);
  for (const [k, id, role] of [['EQF', F, 'fondateur'], ['EQA', A, 'support'], ['EQM', M, 'support']]) await mkSession(k, { user: { id, username: k, role }, currentGuildId: G });
  const as = who => (method, path, body, query) => req(method, path, { sid: sessions[who], body, query });
  const f = as('EQF'), a = as('EQA'), m = as('EQM');
  const grade = async (name, permissions, parent_id = null) => (await f('POST', '/api/grades', { name, permissions, parent_id })).body.id;
  const top = await grade('EQ haut', ['view_tickets', 'close_ticket']), low = await grade('EQ bas', ['view_tickets', 'reply_ticket'], top), rh = await grade('EQ rh', ['manage_users']);
  for (const [u, g] of [[A, low], [B, top], [M, rh]]) await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, ?, "eq")', [u, g, F]);
  const tag = (await db('INSERT INTO ticket_tags (name, color) VALUES ("eq paie", "#ff0000")')).insertId;
  const mk = async (vis, tagged) => { const t = (await db("INSERT INTO tickets (channel_id, owner_id, owner_tag, subject, status, visibility_grade_id) VALUES (CONCAT('eq-', UUID_SHORT()), '200000000000202009', 'c', 'eq sujet', 'open', ?)", [vis])).insertId; if (tagged) await db('INSERT INTO ticket_tag_assignments (ticket_id, tag_id) VALUES (?, ?)', [t, tag]); return t; };
  const free = await mk(null), forTop = await mk(top), forLow = await mk(low), secret = await mk(-1), paid = await mk(null, true);
  const mine = [free, forTop, forLow, secret, paid];
  const visN = async id => { const rows = await db("SELECT id, visibility_grade_id FROM tickets WHERE status = 'open' AND deleted_at IS NULL"); let n = 0; for (const t of rows) if (await canUserSeeTicket(db, id, t)) n++; return n; };

  // ── The overview ──
  let r = await f('GET', '/api/team-care');
  const has = (list, id) => (list || []).some(x => x.id === id);
  check(P + 'vue d ensemble : qui attend, qui n a aucun droit, qui ne vient plus', r.status === 200 && has(r.body.waiting, N) && has(r.body.noGrade, E) && !has(r.body.noGrade, A) && has(r.body.idle, E) && !has(r.body.idle, A), say(r));
  check(P + 'comptes sans double authentification : dits aux fondateurs', has(r.body.unsafe, A) && has(r.body.unsafe, F), say(r));
  await gq('INSERT INTO user_totp (user_id, totp_secret, totp_enabled) VALUES (?, "x", 1), (?, "x", 1) ON DUPLICATE KEY UPDATE totp_enabled = 1', [A, F]);
  const [policy] = await db('SELECT require_2fa FROM guild_config WHERE id = 1');
  await db("UPDATE guild_config SET require_2fa = 'founders' WHERE id = 1");
  r = await f('GET', '/api/team-care');
  check(P + 'avec un second facteur, la personne sort de la liste ; un fondateur sans est signalé comme bloqué', r.status === 200 && !has(r.body.unsafe, A) && r.body.unsafe.find(x => x.id === F2)?.blocked === true && r.body.unsafe.find(x => x.id === B)?.blocked === false, say(r));
  await db('UPDATE guild_config SET require_2fa = ? WHERE id = 1', [policy.require_2fa]);
  await gq('DELETE FROM user_totp WHERE user_id IN (?)', [[A, F]]);
  const [rm, ra] = [await m('GET', '/api/team-care'), await a('GET', '/api/team-care')];
  check(P + 'vue réservée à qui gère les utilisateurs, sans ce qui appartient aux fondateurs', rm.status === 200 && has(rm.body.waiting, N) && rm.body.unsafe === undefined && rm.body.groups === undefined && rm.body.guests === undefined && ra.status === 403, `${say(rm)} ${ra.status}`);

  // ── A person: tried, then done ──
  const before = await visN(A);
  r = await f('POST', `/api/team-care/people/${A}/preview`, { grades: [low, top] });
  check(P + 'aperçu d un grade en plus : ce qu il ouvre, sans rien changer', r.status === 200 && r.body.gains.join() === 'close_ticket' && !r.body.losses.length && r.body.ticketsMore === 1 && r.body.openBefore === before && await visN(A) === before, say(r));
  const promised = r.body.openAfter;
  await f('POST', `/api/users/${A}/grades`, { grade_id: top });
  check(P + 'le grade donné, la personne voit exactement ce que l aperçu disait', await visN(A) === promised, `${await visN(A)} ${promised}`);
  r = await f('POST', `/api/team-care/people/${A}/preview`, { grades: [] });
  check(P + 'aperçu sans aucun grade : tout est perdu', r.body.openAfter === 0 && r.body.losses.sort().join() === 'close_ticket,reply_ticket,view_tickets', say(r));
  await f('DELETE', `/api/users/${A}/grades/${top}`);
  r = await m('POST', `/api/team-care/people/${N}/preview`, { grades: [low] });
  check(P + 'donner un grade à qui attend le fait entrer : c est dit', r.body.role?.from === 'nouveau' && r.body.role.to === 'support' && r.body.openAfter > 0, say(r));
  const [role, denied, none] = [await m('POST', `/api/team-care/people/${A}/preview`, { role: 'fondateur' }), await a('POST', `/api/team-care/people/${A}/preview`, { grades: [] }), await f('POST', '/api/team-care/people/1/preview', { grades: [] })];
  check(P + 'aperçu d un rôle : fondateurs ; d un grade : qui gère les utilisateurs', role.status === 403 && denied.status === 403 && none.status === 404, [role.status, denied.status, none.status].join());

  // ── Why a ticket is seen, or not ──
  const why = async (u, t, who = f) => (await who('GET', `/api/team-care/people/${u}/tickets/${t}`)).body;
  const same = [];
  for (const u of [A, B, N, M, F]) for (const t of mine) { const w = await why(u, t), [row] = await db('SELECT id, visibility_grade_id FROM tickets WHERE id = ?', [t]); if (w.sees !== await canUserSeeTicket(db, u, row)) same.push(`${u}/${t}`); }
  check(P + 'la réponse est celle du contrôle du serveur, pour chaque personne et chaque ticket', !same.length, same.join());
  let w = await why(A, forTop);
  check(P + 'ticket d un autre grade : la raison est dite, avec le grade', w.sees === false && w.why.find(c => !c.ok)?.id === 'grade' && w.why.find(c => !c.ok).grade === 'EQ haut', JSON.stringify(w));
  check(P + 'ticket confidentiel et droit manquant : la raison est dite', (await why(B, secret)).why.some(c => c.id === 'confidential' && !c.ok) && (await why(M, free)).why.some(c => c.id === 'permission' && !c.ok), '');
  await db('INSERT INTO grade_permissions VALUES (?, "view_tickets")', [rh]);
  const [hidden, shown] = [await m('GET', `/api/team-care/people/${B}/tickets/${forTop}`), await m('GET', `/api/team-care/people/${B}/tickets/${free}`)];
  check(P + 'un ticket que l on ne voit pas soi-même reste introuvable', hidden.status === 404 && !JSON.stringify(hidden.body).includes('eq sujet') && shown.status === 200, `${say(hidden)} ${say(shown)}`);

  // ── A group of « Accès par tag » ──
  r = await f('POST', '/api/team-care/groups/preview', { userIds: [B], tagIds: [tag] });
  const of = id => r.body.people?.find(p => p.userId === id);
  check(P + 'nouveau groupe : qui ne verra plus ses tickets, rien n est créé', r.status === 200 && r.body.tickets === 1 && of(A)?.ticketsLess === 1 && !of(B) && !of(F) && r.body.alone === false && !(await db("SELECT 1 FROM access_roles WHERE name LIKE 'EQ%'")).length, say(r));
  r = await f('POST', '/api/team-care/groups/preview', { userIds: [], tagIds: [tag] });
  check(P + 'groupe sans personne : seuls les fondateurs verraient, c est dit', r.body.alone === true && of(B)?.ticketsLess === 1, say(r));
  const group = (await f('POST', '/api/roles', { name: 'EQ paie' })).body.id;
  await f('PUT', `/api/roles/${group}/members`, { userIds: [B, E] }); await f('PUT', `/api/roles/${group}/tags`, { tagIds: [tag] });
  const members = (await db('SELECT user_id FROM access_role_members WHERE role_id = ? ORDER BY user_id', [group])).map(x => x.user_id).join();
  check(P + 'un compte ouvert par e-mail entre dans un groupe comme les autres', members === [B, E].sort().join(), members);
  w = await why(A, paid);
  check(P + 'ticket d un groupe : la raison est dite, avec le groupe', w.sees === false && w.why.find(c => c.id === 'group')?.groups.join() === 'EQ paie' && (await why(B, paid)).sees === true, JSON.stringify(w));
  r = await f('POST', '/api/team-care/groups/preview', { id: group, remove: true });
  check(P + 'supprimer un groupe : qui verrait des tickets cachés', of(A)?.ticketsMore === 1 && !of(B), say(r));
  const [gm, gn] = [await m('POST', '/api/team-care/groups/preview', { id: group }), await f('POST', '/api/team-care/groups/preview', { id: 999999 })];
  check(P + 'aperçu d un groupe : fondateurs seulement', gm.status === 403 && gn.status === 404, `${gm.status} ${gn.status}`);
  await f('PUT', `/api/roles/${group}/members`, { userIds: [] });
  r = await f('GET', '/api/team-care');
  check(P + 'un groupe vidé est signalé', r.body.groups?.find(g => g.id === group)?.problem === 'people', say(r));

  // ── The history ──
  await f('PUT', `/api/grades/${low}/permissions`, { permissions: ['view_tickets', 'claim_ticket'] });
  await f('PATCH', `/api/users/${B}/role`, { role: 'nouveau' }); await f('PATCH', `/api/users/${B}/role`, { role: 'support' });
  r = await f('GET', '/api/team-care/history');
  const e = action => r.body.entries?.find(x => x.action === action);
  check(P + 'historique : permissions ajoutées et retirées, rôle d avant et d après', e('grade_permissions_update')?.name === 'EQ bas' && e('grade_permissions_update').added.join() === 'claim_ticket' && e('grade_permissions_update').removed.join() === 'reply_ticket' && e('user_role_change')?.from === 'nouveau' && e('user_role_change').to === 'support' && e('user_role_change').who.name === 'eq b', say(r));
  check(P + 'historique : qui a quitté un groupe, par son nom', e('access_role_members')?.removed.sort().join() === 'eq b,eq email', JSON.stringify(e('access_role_members')));
  r = await f('GET', '/api/team-care/history', undefined, { user: B });
  check(P + 'historique d une personne : ses droits et les groupes quittés, rien des autres', r.body.entries?.length >= 4 && r.body.entries.some(x => x.action === 'access_role_members') && r.body.entries.every(x => x.action === 'access_role_members' || x.who?.id === B), say(r));
  r = await f('GET', '/api/team-care/history', undefined, { kind: 'grades' });
  check(P + 'historique par sujet', r.body.entries?.length > 0 && r.body.entries.every(x => /^grade_/.test(x.action) && !['grade_assign', 'grade_remove'].includes(x.action)), say(r));
  r = await m('GET', '/api/team-care/history');
  check(P + 'historique : avec le droit de lire le journal', r.status === 403, say(r));

  // ── An absence of an account opened with an e-mail address ──
  r = await f('POST', '/api/absences', { userId: E, startsAt: new Date(Date.now() + 864e5), endsAt: new Date(Date.now() + 2 * 864e5), reason: 'eq' });
  const soon = (await f('GET', '/api/team-care')).body.absences?.find(x => x.userId === E);
  check(P + 'absence prévue, montrée dans la vue d ensemble', r.status === 200 && soon?.active === false && soon.open === 0, `${say(r)} ${JSON.stringify(soon)}`);

  // ── An invitation sent again ──
  const invite = async (role, left) => (await db("INSERT INTO team_invitations (email, role, token_hash, invited_by_id, invited_by_tag, expires_at) VALUES (?, ?, SHA2(UUID(), 256), ?, 'eq', NOW() + INTERVAL ? DAY)", [`eq-${role}${left}@example.com`, role, F, left])).insertId;
  const lapsed = await invite('support', -1), chief = await invite('fondateur', 3);
  r = await f('GET', '/api/team-care');
  check(P + 'invitations : en attente et restées sans réponse', has(r.body.invitations?.expired, lapsed) && has(r.body.invitations.pending, chief) && !has(r.body.invitations.pending, lapsed), JSON.stringify(r.body.invitations));
  const [notMine, gone] = [await m('POST', `/api/invitations/${chief}/resend`), await f('POST', '/api/invitations/999999/resend')];
  check(P + 'renvoyer une invitation de fondateur : fondateurs seulement', notMine.status === 403 && gone.status === 404, `${notMine.status} ${gone.status}`);
  await db('UPDATE team_invitations SET accepted_at = NOW() WHERE id = ?', [chief]);
  r = await f('POST', `/api/invitations/${chief}/resend`);
  check(P + 'une invitation acceptée ne repart pas', r.status === 409, say(r));

  await db("DELETE FROM team_invitations WHERE email LIKE 'eq-%@example.com'"); await db('DELETE FROM staff_absences WHERE user_id = ?', [E]);
  await db('DELETE FROM tickets WHERE id IN (?)', [mine]); await db('DELETE FROM access_roles WHERE id = ?', [group]); await db('DELETE FROM ticket_tags WHERE id = ?', [tag]);
  await db('DELETE FROM user_grades WHERE user_id IN (?)', [all]); await db('DELETE FROM grades WHERE id IN (?)', [[low, top, rh]]); await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [all]);
};
