// v15.5: the knowledge base read by the team (who sees what), and the member space: what is left to do and
// where a request stands, without anything internal (utils/memberTodo.js), through the real routes.
module.exports.testKnowledgePortal = async function testKnowledgePortal({ check, req, app, db, G, sessions, redis, mkSession }) {
  const P = 'base et portail v15.5: ';
  const F = '100000000000000001', S = '100000000000000791', M1 = '200000000000000791', M2 = '200000000000000792', M3 = 'web:kp3';
  const [cfg0] = await db('SELECT member_portal_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET member_portal_enabled = 1 WHERE id = 1');
  const g = (await db("INSERT INTO grades (name) VALUES ('KP lecture')")).insertId;
  await db("INSERT INTO grade_permissions VALUES (?, 'view_tickets')", [g]);
  await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'kp1', 'support')", [S]);
  await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [S, g]);
  await mkSession('KPF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('KPS', { user: { id: S, username: 'kp1', role: 'support' }, currentGuildId: G });
  const as = who => (method, path, body) => req(method, path, { sid: sessions[who], body });
  const f = as('KPF'), s = as('KPS');

  // ── The knowledge base: an article of a team stays with that team, on every route ──
  const team = (await db("INSERT INTO teams (name) VALUES ('KP équipe')")).insertId;
  const open = (await f('POST', '/api/faq', { question: 'KP ouvert', answer: 'Texte 1', visibility: 'members' })).body.id;
  const kept = (await f('POST', '/api/faq', { question: 'KP réservé', answer: 'SECRETKP', visibility: 'team', team_id: team, review_at: '2020-01-01' })).body.id;
  await f('PATCH', `/api/faq/${open}`, { answer: 'Texte 2', review_at: '2020-01-01' });
  for (const id of [open, kept]) await db("INSERT INTO faq_feedback (faq_id, helpful, comment) VALUES (?, 0, ?)", [id, `avis KP ${id}`]);
  await db('UPDATE faq_entries SET helpful_no = 1 WHERE id IN (?)', [[open, kept]]);
  const own = await s('GET', `/api/faq/${open}/feedback`), log = await s('GET', `/api/faq/${open}/activity`);
  check(P + 'avis et activité d un article', own.status === 200 && own.body.length === 1 && own.body[0].comment === `avis KP ${open}` && log.status === 200 && log.body.length === 2 && log.body.every(a => a.label && a.at && !('details' in a)), JSON.stringify([own.body, log.body]).slice(0, 600));
  const closed = [];
  for (const p of ['feedback', 'activity', 'revisions', 'markdown']) closed.push((await s('GET', `/api/faq/${kept}/${p}`)).status);
  const insights = await s('GET', '/api/faq/insights'), all = await f('GET', '/api/faq/insights');
  check(P + 'l article d une autre équipe reste caché : avis, activité, versions, à relire', closed.every(x => x === 404) && JSON.stringify(insights.body).includes('KP ouvert') && !/KP réservé|avis KP/.test(JSON.stringify(insights.body).replaceAll(`avis KP ${open}`, '')) && JSON.stringify(all.body).includes('KP réservé'), JSON.stringify([closed, insights.body]).slice(0, 700));

  // ── The public page: written by the server, without any way in for HTML ──
  const { markdownToHtml, markdownToText } = app('./utils/emailFormat');
  const evil = '# <script>a</script>\n| <img src=x onerror=1> | b |\n| --- | --- |\n| [x](javascript:alert(1)) | <b>c</b> |\n> [!TIP]\n> <iframe src=x>\n![x](https://pisteur.test/a.png)';
  const html = markdownToHtml(evil, { article: true });
  check(P + 'titres, tableaux et alertes rendus, tout le reste échappé', /<h2>/.test(html) && /<table/.test(html) && /role="note"/.test(html) && !/<(script|img|iframe|b)[\s>]/i.test(html) && !/href="javascript/i.test(html), html.slice(0, 900));
  check(P + 'les e-mails gardent leur mise en forme ; le texte simple n a plus de signes', !/<table|role="note"/.test(markdownToHtml(evil)) && !/\[!TIP\]|---/.test(markdownToText(evil)) && /Astuce/.test(markdownToText(evil)), markdownToText(evil));
  const { withLang } = app('./utils/i18n');
  const german = withLang('de', () => [markdownToHtml('> [!CAUTION]\n> x', { article: true }), markdownToText('> [!NOTE]\n> x')]);
  check(P + 'le nom d un bloc d alerte suit la langue du lecteur', german[0].includes('<strong>Wichtig</strong>') && german[1].includes('Gut zu wissen') && !/À savoir|Important</.test(german.join()), german.join('\n'));

  // ── The member space ──
  const other = 'julie.kp@exemple.test', mine = 'marc.kp@exemple.test';
  await mkSession('KP1', { member: { id: M1, username: 'client1', avatar: null } });
  await mkSession('KP2', { member: { id: M2, username: 'client2', avatar: null } });
  await mkSession('KP3', { member: { id: M3, username: mine, avatar: null, email: mine } });
  for (const m of [M1, M2, M3]) await redis.set(`memberguilds:${m}`, JSON.stringify([{ id: G, name: 'G' }]));
  const stage = (await db("INSERT INTO ticket_stages (label, color, kind) VALUES ('KP attente du juriste interne', '#888888', 'waiting')")).insertId;
  const ticket = async (owner, subject, extra = {}) => { const id = (await db('INSERT INTO tickets (channel_id, owner_id, owner_tag, subject, last_message_at) VALUES (?, ?, ?, ?, NOW())', [`9000000000007${Math.floor(Math.random() * 90000 + 10000)}`, owner, `tag-${owner}`, subject])).insertId; for (const [k, v] of Object.entries(extra)) await db(`UPDATE tickets SET ${k} = ? WHERE id = ?`, [v, id]); return id; };
  const note = (id, source, content, author = 'x') => db('INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, ?, ?, ?, ?)', [id, author, author, content, source]);
  const ask = await ticket(M1, 'KP réponse attendue', { stage: `s_${stage}` });
  await note(ask, 'user', 'Bonjour', M1); await note(ask, 'reply', 'Quelle version ?'); await note(ask, 'web', 'NOTEINTERNE KP'); await note(ask, 'system', '🛂 NOTEINTERNE système KP');
  const held = await ticket(M1, 'KP fournisseur', { stage: 'waiting' });
  await note(held, 'reply', 'On regarde'); await note(held, 'user', 'Merci', M1);
  const solved = await ticket(M1, 'KP résolu', { stage: 'in_progress', resolved_at: new Date() });
  const busy = await ticket(M1, 'KP en cours', { stage: 'in_progress' });
  const foreign = await ticket(M2, 'KP AUTRECLIENT', { stage: 'waiting' });
  await note(foreign, 'reply', 'Et vous ?');
  const list = await as('KP1')('GET', '/api/member/tickets'), group = (list.body || []).find(x => x.guild.id === G);
  const todo = Object.fromEntries((group?.tickets || []).map(t => [t.id, t.todo]));
  check(P + 'à faire : répondre, confirmer ; rien quand le support attend autre chose', todo[ask] === 'reply' && todo[held] === null && todo[solved] === 'confirm' && todo[busy] === null, JSON.stringify(todo));
  const one = await as('KP1')('GET', `/api/member/tickets/${G}/${ask}`), hold = await as('KP1')('GET', `/api/member/tickets/${G}/${held}`);
  check(P + 'la page d un ticket dit la même chose', one.body.ticket?.todo === 'reply' && one.body.ticket.stage === 'waiting' && hold.body.ticket?.todo === null, JSON.stringify(one.body.ticket));
  const read = JSON.stringify([list.body, one.body, hold.body]);
  check(P + 'ni note interne, ni nom de statut, ni autre client dans ce que lit le client', list.status === 200 && !/NOTEINTERNE|juriste|AUTRECLIENT/.test(read) && !read.includes(`s_${stage}`) && (await as('KP1')('GET', `/api/member/tickets/${G}/${foreign}`)).status === 404, read.slice(0, 900));

  // ── An agreement asked by e-mail, given from the member space ──
  const approval = async (id, email, expires = 'NOW() + INTERVAL 1 DAY') => (await db(`INSERT INTO ticket_approvals (ticket_id, approver_email, approver_name, reason, requested_by_id, requested_by_tag, expires_at) VALUES (?, ?, 'Marc', 'Achat KP', '1', 'Lina', ${expires})`, [id, email])).insertId;
  const a1 = await approval(ask, mine), a2 = await approval(held, other), a3 = await approval(busy, mine, 'NOW() - INTERVAL 1 DAY');
  const asked = await as('KP3')('GET', '/api/member/approvals'), text = JSON.stringify(asked.body);
  check(P + 'seuls les accords demandés à cette adresse, encore valables', asked.status === 200 && asked.body.map(a => a.id).join() === String(a1) && Object.keys(asked.body[0]).sort().join() === 'by,createdAt,guild,id,reason,requester,subject,ticketId' && !/NOTEINTERNE|juriste|Quelle version|exemple\.test/.test(text), text);
  const without = [(await req('GET', '/api/member/approvals', {})).status, (await as('KP1')('GET', '/api/member/approvals')).body.length];
  const decide = (who, id, body = { decision: 'approved', comment: 'ok' }) => as(who)('POST', `/api/member/guilds/${G}/approvals/${id}/decide`, body);
  const no = [(await decide('KP1', a1)).status, (await decide('KP3', a2)).status, (await decide('KP3', a3)).status, (await decide('KP3', a1, { decision: 'x' })).status];
  check(P + 'personne d autre ne répond à sa place, ni après la date', JSON.stringify(without) === '[401,0]' && JSON.stringify(no) === '[404,404,404,400]', JSON.stringify([without, no]));
  const yes = await decide('KP3', a1), twice = await decide('KP3', a1);
  const [row] = await db('SELECT status, decision_comment, decided_by_tag FROM ticket_approvals WHERE id = ?', [a1]);
  const journal = await db("SELECT 1 FROM audit_log WHERE action = 'approval_approved' AND ticket_id = ?", [ask]);
  check(P + 'l accord est enregistré une seule fois, au journal', yes.status === 200 && twice.status === 404 && row.status === 'approved' && row.decision_comment === 'ok' && row.decided_by_tag === 'Marc' && journal.length === 1 && (await as('KP3')('GET', '/api/member/approvals')).body.length === 0, JSON.stringify([yes.body, twice.status, row]));

  const ids = [ask, held, solved, busy, foreign];
  for (const t of ['ticket_approvals', 'ticket_notes']) await db(`DELETE FROM ${t} WHERE ticket_id IN (?)`, [ids]);
  await db('DELETE FROM tickets WHERE id IN (?)', [ids]); await db('DELETE FROM ticket_stages WHERE id = ?', [stage]);
  await db('DELETE FROM faq_feedback WHERE faq_id IN (?)', [[open, kept]]); await db('DELETE FROM faq_revisions WHERE faq_id IN (?)', [[open, kept]]); await db('DELETE FROM faq_entries WHERE id IN (?)', [[open, kept]]);
  await db('DELETE FROM teams WHERE id = ?', [team]); await db('DELETE FROM user_grades WHERE user_id = ?', [S]); await db('DELETE FROM grade_permissions WHERE grade_id = ?', [g]); await db('DELETE FROM grades WHERE id = ?', [g]); await db('DELETE FROM dashboard_users WHERE user_id = ?', [S]);
  await db('UPDATE guild_config SET member_portal_enabled = ? WHERE id = 1', [cfg0.member_portal_enabled]);
  for (const m of [M1, M2, M3]) await redis.del(`memberguilds:${m}`);
};
