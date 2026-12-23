// v15.1: record pages of organisations and problems (one value at a time, « Activité » tab)
module.exports.testRecords = async function testRecords({ check, req, db, G, sessions, mkSession }) {
  const P = 'fiches v15.1: ';
  const F = '100000000000000001', S = '100000000000000781';
  const grade = (await db("INSERT INTO grades (name) VALUES ('Fiches')")).insertId;
  for (const p of ['view_tickets', 'reply_ticket']) await db('INSERT INTO grade_permissions VALUES (?, ?)', [grade, p]);
  await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'fiche', 'support')", [S]);
  await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [S, grade]);
  await mkSession('RF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('RS', { user: { id: S, username: 'fiche', role: 'support' }, currentGuildId: G });
  const as = who => (method, path, body) => req(method, path, { sid: sessions[who], body });
  const f = as('RF'), s = as('RS');

  // ── Organisation ──
  const made = await f('POST', '/api/organizations', { name: 'Fiche SARL', domains: 'fiche.example', notes: 'gardée', fields: { Contrat: 'Or' }, portalVisibility: 'all' });
  const id = made.body.id, of = r => r.body.organizations?.find(o => o.id === id);
  let r = await f('PATCH', `/api/organizations/${id}`, { managerId: F });
  let o = of(r);
  check(P + 'une valeur changée, les autres gardées', r.status === 200 && o?.managerId === F && o.name === 'Fiche SARL' && o.domains[0] === 'fiche.example' && o.notes === 'gardée' && o.fields.Contrat === 'Or' && o.portalVisibility === 'all', JSON.stringify([r.status, o]));
  r = await f('PATCH', `/api/organizations/${id}`, { managerId: null, notes: '' });
  o = of(r);
  check(P + 'une valeur vidée', r.status === 200 && o?.managerId === null && o.notes === '' && o.fields.Contrat === 'Or', JSON.stringify([r.status, o]));
  r = await f('PATCH', `/api/organizations/${id}`, { domains: 'gmail.com' });
  const [kept] = await db('SELECT domain FROM organization_domains WHERE organization_id = ?', [id]);
  check(P + 'valeur refusée : rien ne change', r.status === 400 && kept?.domain === 'fiche.example', JSON.stringify([r.status, r.body, kept]));
  const denied = [await s('PATCH', `/api/organizations/${id}`, { notes: 'x' }), await s('GET', `/api/organizations/${id}/activity`), await f('PATCH', '/api/organizations/99999999', { notes: 'x' })].map(x => x.status);
  check(P + 'modification et activité réservées à qui gère les paramètres', denied.join() === '403,403,404', denied.join());
  r = await f('GET', `/api/organizations/${id}/activity`);
  check(P + 'activité : qui, quoi, quand, sans les détails du journal', r.status === 200 && r.body.length >= 2 && r.body.every(e => e.actor && e.label === 'Organisation enregistrée' && e.at && !('details' in e)), JSON.stringify([r.status, r.body]));

  // ── Problem ──
  const [cfg] = await db('SELECT problems_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET problems_enabled = 1 WHERE id = 1');
  const pid = (await f('POST', '/api/problems', { title: 'Fiche problème' })).body.id;
  const other = (await f('POST', '/api/problems', { title: 'Autre fiche' })).body.id;
  await s('PATCH', `/api/problems/${pid}`, { cause: 'câble' });
  r = await s('GET', `/api/problems/${pid}/activity`);
  const o2 = await s('GET', `/api/problems/${other}/activity`);
  check(P + 'activité d un problème, et de lui seul', r.status === 200 && r.body.some(e => e.action === 'problem_update') && r.body.some(e => e.action === 'problem_create') && !o2.body.some(e => e.action === 'problem_update'), JSON.stringify([r.body, o2.body]));

  await db('DELETE FROM problems WHERE id IN (?)', [[pid, other]]);
  await db('UPDATE guild_config SET problems_enabled = ? WHERE id = 1', [cfg.problems_enabled]);
  await db('DELETE FROM organization_domains WHERE organization_id = ?', [id]);
  await db('DELETE FROM organizations WHERE id = ?', [id]);
  await db('DELETE FROM user_grades WHERE user_id = ?', [S]);
  await db('DELETE FROM dashboard_users WHERE user_id = ?', [S]);
  await db('DELETE FROM grade_permissions WHERE grade_id = ?', [grade]);
  await db('DELETE FROM grades WHERE id = ?', [grade]);
};
