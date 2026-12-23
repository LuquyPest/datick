// v15.4: calendar, conflicts and risk of the changes, one value at a time of a board meeting, what awaits
// a member's opinion, named roles and single timeline of an incident
module.exports.testChangesPages = async function testChangesPages({ check, req, db, G, sessions, mkSession }) {
  const P = 'changements v15.4: ';
  const F = '100000000000000001', S = '100000000000000782', V = '100000000000000783';
  const mkGrade = async (name, perms) => { const g = (await db('INSERT INTO grades (name) VALUES (?)', [name])).insertId; for (const p of perms) await db('INSERT INTO grade_permissions VALUES (?, ?)', [g, p]); return g; };
  const grades = [await mkGrade('Chg écrit', ['view_tickets', 'reply_ticket']), await mkGrade('Chg lit', ['view_tickets'])];
  for (const [u, name, g] of [[S, 'chgS', grades[0]], [V, 'chgV', grades[1]]]) {
    await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, 'support')", [u, name]);
    await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [u, g]);
  }
  await mkSession('CF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('CS', { user: { id: S, username: 'chgS', role: 'support' }, currentGuildId: G });
  await mkSession('CV', { user: { id: V, username: 'chgV', role: 'support' }, currentGuildId: G });
  const as = who => (method, path, body, query) => req(method, path, { sid: sessions[who], body, query });
  const f = as('CF'), s = as('CS'), v = as('CV');
  const [cfg] = await db('SELECT changes_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET changes_enabled = 1 WHERE id = 1');
  // Far from what the other modules plan
  const at = (day, h) => `2031-03-${String(day).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00.000Z`;
  const make = async (title, day, a, b) => (await f('POST', '/api/changes', { title, startsAt: at(day, a), endsAt: at(day, b), reason: `raison ${title}` })).body.id;

  // ── Conflicts ──
  const a = await make('Conflit A', 10, 20, 22), b = await make('Conflit B', 10, 21, 23), c = (await f('POST', '/api/changes', { title: 'Juste après', startsAt: at(10, 23), endsAt: '2031-03-10T23:30:00.000Z' })).body.id, d = await make('Annulé', 10, 20, 23);
  await f('POST', `/api/changes/${d}/status`, { status: 'cancelled' });
  let r = await f('GET', `/api/changes/${a}`);
  check(P + 'fiche : raison, et le seul changement en même temps', r.body.reason === 'raison Conflit A' && r.body.conflicts?.map(x => x.id).join() === String(b), JSON.stringify([r.status, r.body.reason, r.body.conflicts]));
  r = await f('GET', `/api/changes/${b}`);
  check(P + 'un créneau qui commence à la fin d un autre ne le croise pas', r.body.conflicts?.map(x => x.id).join() === String(a), JSON.stringify(r.body.conflicts));
  const of = (list, id) => list?.find(x => x.id === id);
  r = await f('GET', '/api/changes');
  check(P + 'liste : conflits, annulé ignoré', of(r.body.changes, a)?.conflicts.join() === String(b) && of(r.body.changes, d)?.conflicts.length === 0 && of(r.body.changes, c)?.conflicts.length === 0, JSON.stringify([a, b, c, d].map(id => of(r.body.changes, id)?.conflicts)));

  // ── Calendar ──
  const bl = (await f('POST', '/api/changes/blackouts', { title: 'Gel v15.4', startsAt: at(12, 0), endsAt: at(14, 0) })).body.blackouts?.find(x => x.title === 'Gel v15.4')?.id;
  r = await v('GET', '/api/changes/calendar', undefined, { from: at(1, 0), to: '2031-04-01T00:00:00.000Z' });
  check(P + 'calendrier : changements, conflits et périodes bloquées, sans les annulés', r.status === 200 && [a, b, c].every(id => of(r.body.changes, id)) && !of(r.body.changes, d) && of(r.body.changes, a).conflicts.join() === String(b) && r.body.blackouts.some(x => x.id === bl), JSON.stringify([r.status, r.body]));
  r = await f('GET', '/api/changes/calendar', undefined, { from: at(20, 0), to: at(27, 0) });
  const bad = [await f('GET', '/api/changes/calendar'), await f('GET', '/api/changes/calendar', undefined, { from: at(1, 0), to: '2032-03-01T00:00:00.000Z' }), await f('GET', '/api/changes/calendar', undefined, { from: at(5, 0), to: at(4, 0) })].map(x => x.status);
  check(P + 'calendrier : une autre semaine est vide, une période invalide est refusée', !of(r.body.changes, a) && bad.join() === '400,400,400', JSON.stringify([r.body.changes?.length, bad]));

  // ── Risk ──
  const low = { reach: 0, downtime: 0, rollback: 0, tested: 0, known: 0 };
  r = await s('PATCH', `/api/changes/${a}`, { riskAnswers: { ...low, reach: 2, tested: 2 } });
  check(P + 'risque proposé d après les réponses', r.status === 200 && r.body.risk === 'high' && r.body.riskSuggested === 'high' && r.body.riskAnswers?.tested === 2, JSON.stringify([r.status, r.body.risk, r.body.riskSuggested, r.body.riskAnswers]));
  const seen = [];
  for (const x of [low, { ...low, rollback: 2 }, { ...low, downtime: 2, known: 2 }, { reach: 1, downtime: 2, rollback: 1, tested: 1, known: 2 }]) seen.push((await s('PATCH', `/api/changes/${a}`, { riskAnswers: x })).body.risk);
  check(P + 'faible, moyen sans retour arrière, moyen, élevé', seen.join() === 'low,medium,medium,high', seen.join());
  r = await s('PATCH', `/api/changes/${a}`, { risk: 'medium' });
  check(P + 'le niveau reste choisi par la personne', r.body.risk === 'medium' && r.body.riskSuggested === 'high', JSON.stringify([r.body.risk, r.body.riskSuggested]));
  const refused = [await s('PATCH', `/api/changes/${a}`, { riskAnswers: { reach: 1 } }), await s('PATCH', `/api/changes/${a}`, { riskAnswers: { ...low, known: 3 } }), await v('PATCH', `/api/changes/${a}`, { riskAnswers: low })].map(x => x.status);
  check(P + 'questionnaire incomplet, réponse inconnue, lecteur : refusés', refused.join() === '400,400,403', refused.join());

  // ── Approvals: how far, whose turn; frozen once approved ──
  await f('POST', `/api/changes/${a}/approvers`, { userId: S });
  await f('POST', `/api/changes/${a}/status`, { status: 'pending' });
  const [mine, notMine] = [of((await s('GET', '/api/changes')).body.changes, a), of((await v('GET', '/api/changes')).body.changes, a)];
  check(P + 'liste : validation attendue de la bonne personne', mine?.awaitsMe === true && notMine?.awaitsMe === false && mine.approvals.total === 1 && mine.approvals.approved === 0, JSON.stringify([mine, notMine]));
  await s('POST', `/api/changes/${a}/decide`, { decision: 'approved' });
  const frozen = [await f('PATCH', `/api/changes/${a}`, { riskAnswers: low }), await f('PATCH', `/api/changes/${a}`, { risk: 'low' }), await f('PATCH', `/api/changes/${a}`, { rollbackPlan: 'x' }), await f('PATCH', `/api/changes/${a}`, { reason: 'précisée' })].map(x => x.status);
  r = await f('GET', `/api/changes/${a}`);
  check(P + 'validé : plans, risque et questionnaire figés, le reste modifiable', frozen.join() === '409,409,409,200' && r.body.risk === 'medium' && r.body.riskAnswers.known === 2 && r.body.reason === 'précisée', JSON.stringify([frozen, r.body.risk, r.body.riskAnswers]));
  r = await v('GET', `/api/changes/${a}/activity`);
  check(P + 'activité du changement', r.status === 200 && ['change_create', 'change_status', 'change_approval'].every(x => r.body.some(e => e.action === x)) && r.body.every(e => !('details' in e)), JSON.stringify(r.body));

  // ── Release ──
  const rel = (await f('POST', '/api/releases', { title: 'MEP v15.4' })).body.id;
  const step = (await f('POST', `/api/releases/${rel}/steps`, { stage: 'preparation', title: 'Point 1' })).body.steps[0].id;
  await f('POST', `/api/releases/${rel}/steps`, { stage: 'test', title: 'Point 2' });
  await f('PATCH', `/api/releases/${rel}/steps/${step}`, { done: true });
  r = await v('GET', '/api/releases');
  const act = await v('GET', `/api/releases/${rel}/activity`);
  check(P + 'mise en production : points comptés dans la liste, activité', JSON.stringify(of(r.body.releases, rel)?.steps) === '{"total":2,"done":1}' && act.body.some?.(e => e.action === 'release_create'), JSON.stringify([of(r.body.releases, rel), act.body]));

  // ── Board ──
  const before = await db('SELECT user_id FROM cab_members');
  await f('PUT', '/api/cab/members', { members: [S] });
  const m = (await s('POST', '/api/cab/meetings', { title: 'Comité v15.4', startsAt: at(9, 14) })).body.id;
  await s('POST', `/api/cab/meetings/${m}/agenda`, { changeId: b });
  const waits = async who => (await who('GET', '/api/cab')).body.waiting?.filter(w => w.meetingId === m).map(w => w.changeId).join();
  const w1 = await waits(s), w2 = await waits(v);
  await s('POST', `/api/cab/meetings/${m}/agenda/${b}/vote`, { vote: 'for' });
  check(P + 'comité : ce qui attend l avis du membre, plus rien une fois donné', w1 === String(b) && w2 === '' && await waits(s) === '', JSON.stringify([w1, w2]));
  r = await s('PATCH', `/api/cab/meetings/${m}`, { notes: 'Compte rendu' });
  const r2 = await s('PATCH', `/api/cab/meetings/${m}`, { title: 'Comité renommé' });
  check(P + 'réunion : une valeur changée, les autres gardées', r.status === 200 && r2.body.title === 'Comité renommé' && r2.body.notes === 'Compte rendu' && r2.body.status === 'planned' && new Date(r2.body.startsAt).toISOString() === at(9, 14), JSON.stringify(r2.body));
  const cab = [await s('PATCH', `/api/cab/meetings/${m}`, { title: ' ' }), await v('PATCH', `/api/cab/meetings/${m}`, { notes: 'x' }), await f('PATCH', '/api/cab/meetings/99999999', { notes: 'x' })].map(x => x.status);
  check(P + 'réunion : valeur vide, non-membre, inconnue refusés', cab.join() === '400,403,404', cab.join());

  // ── Incident ──
  const inc = (await f('POST', '/api/incidents', { title: 'Panne v15.4', message: 'En panne' })).body.id;
  const role = (who, k, userId, id = inc) => who('PUT', `/api/incidents/${id}/roles/${k}`, { userId });
  await role(f, 'lead', S);
  await role(f, 'lead', S); // the same again: no second line
  const roles = [await role(f, 'chef', S), await role(f, 'constructor', S), await role(f, 'tech', '999'), await role(s, 'tech', S), await role(f, 'lead', S, 99999999)].map(x => x.status);
  check(P + 'rôle inconnu, personne hors du staff, sans permission, incident inconnu : refusés', roles.join() === '400,400,400,403,404', roles.join());
  await f('PATCH', `/api/incidents/${inc}`, { state: 'identified' });
  await f('POST', `/api/incidents/${inc}/updates`, { message: 'Cause trouvée' });
  r = await v('GET', `/api/incidents/${inc}`);
  check(P + 'incident : rôle nommé, une seule chronologie, la plus récente d abord', r.body.roles?.lead?.name === 'chgS' && r.body.updates.map(u => u.kind).join() === 'update,state,role,opened' && r.body.updates[2].propagated.name === 'chgS', JSON.stringify([r.body.roles, r.body.updates]));
  r = await v('GET', '/api/incidents');
  check(P + 'liste des incidents : dernière mise à jour et pilote', of(r.body, inc)?.lastUpdate?.message === 'Cause trouvée' && of(r.body, inc).roles.lead?.userId === S && of(r.body, inc).reviewed === false, JSON.stringify(of(r.body, inc)));
  await role(f, 'lead', null);
  await f('POST', `/api/incidents/${inc}/resolve`, {});
  const late = await role(f, 'lead', S);
  await f('POST', `/api/incidents/${inc}/actions`, { title: 'Doubler le lien', ownerId: S });
  const kinds = async who => (await who('GET', `/api/incidents/${inc}`)).body.updates.map(u => u.kind);
  const hidden = await kinds(v), shown = await kinds(f);
  await f('PUT', `/api/incidents/${inc}/review`, { summary: 'x', cause: 'y', published: true });
  const [actionId] = (await f('GET', `/api/incidents/${inc}/review`)).body.actions;
  await f('PATCH', `/api/incidents/${inc}/actions/${actionId.id}`, { done: true });
  const pub = await kinds(v);
  check(P + 'incident résolu : rôles figés ; actions dans la chronologie, cachées tant que la revue est un brouillon', late.status === 400 && !hidden.includes('action') && shown.includes('action') && pub.includes('action') && pub.includes('action_done') && of((await v('GET', '/api/incidents')).body, inc).reviewed === true, JSON.stringify([late.status, hidden, shown, pub]));

  await db('DELETE FROM incidents WHERE id = ?', [inc]);
  await db('DELETE FROM cab_meetings WHERE id = ?', [m]);
  await db('DELETE FROM cab_members');
  for (const x of before) await db('INSERT INTO cab_members (user_id) VALUES (?)', [x.user_id]);
  await db('DELETE FROM releases WHERE id = ?', [rel]);
  await db('DELETE FROM change_blackouts WHERE id = ?', [bl]);
  await db('DELETE FROM changes WHERE id IN (?)', [[a, b, c, d]]);
  await db('UPDATE guild_config SET changes_enabled = ? WHERE id = 1', [cfg.changes_enabled]);
  await db('DELETE FROM user_grades WHERE user_id IN (?)', [[S, V]]);
  await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[S, V]]);
  await db('DELETE FROM grade_permissions WHERE grade_id IN (?)', [grades]);
  await db('DELETE FROM grades WHERE id IN (?)', [grades]);
};
