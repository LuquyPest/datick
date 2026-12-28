// Satisfaction in one place (v22.2): the survey and its versions, a trial that counts nowhere, the answers
// read with the rights of the reader, what is done about the low ratings. The other modules write ratings
// too: every figure is compared with the one read at the start.
module.exports.testSatisfaction = async function testSatisfaction({ check, req, app, db, G, sessions, mkSession, fakeClient, memberDms }) {
  const P = 'satisfaction v22.2: ', say = (...x) => JSON.stringify(x.map(r => (r?.status && 'body' in r ? [r.status, r.body] : r))).slice(0, 1500);
  const F = '100000000000222001', U = '100000000000000001', A = '100000000000222002', B = '100000000000222003', N = '100000000000222004', OWNER = '200000000000222001';
  const people = [[F, 'sa fondateur', 'fondateur'], [A, 'sa a', 'support'], [B, 'sa b', 'support'], [N, 'sa sans droit', 'support']], all = people.map(p => p[0]);
  for (const [id, name, role] of people) await db('INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, ?)', [id, name, role]);
  for (const [k, id, role] of [['SAF', F, 'fondateur'], ['SAA', A, 'support'], ['SAB', B, 'support'], ['SAN', N, 'support']]) await mkSession(k, { user: { id, username: people.find(p => p[0] === id)[1], role }, currentGuildId: G });
  await mkSession('SAU', { user: { id: U, username: 'F', role: 'fondateur' }, currentGuildId: G }); // the only founder the fake Discord can write to
  const grade = async (name, perms, who) => { const id = (await db('INSERT INTO grades (name) VALUES (?)', [name])).insertId; for (const p of perms) await db('INSERT INTO grade_permissions VALUES (?, ?)', [id, p]); for (const u of who) await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, ?, "sa")', [u, id, F]); return id; };
  const g = await grade('SA suivi', ['view_tickets', 'reply_ticket'], [A]), g2 = await grade('SA lecture', ['view_tickets'], [B]), hidden = await grade('SA caché', [], []);
  let n = 0;
  const as = who => (method, path, body, query) => req(method, path, { sid: sessions[who], body, query, headers: { 'X-Forwarded-For': `10.222.0.${++n % 250}` } });
  const f = as('SAF'), a = as('SAA'), b = as('SAB'), none = as('SAN'), u = as('SAU');
  const [cfg0] = await db('SELECT survey_delay_minutes, survey_mode, survey_external_url, survey_questions, survey_version, low_rating_threshold FROM guild_config WHERE id = 1');
  const versions0 = (await db('SELECT number FROM survey_versions')).map(v => v.number), tickets = [];
  const ticket = async (subject, o = {}) => { const id = (await db("INSERT INTO tickets (channel_id, owner_id, owner_tag, subject, status, closed_at, claimed_by, closed_by_id, closed_by_tag, visibility_grade_id) VALUES (?, ?, 'sa demandeur', ?, 'closed', NOW(), ?, ?, ?, ?)", [`sa-${subject}`, o.owner || OWNER, subject, o.claimed || null, o.closed || null, o.closed ? 'sa b' : null, o.grade || null])).insertId; tickets.push(id); return id; };
  const link = async (id, version) => { const [t] = await db('SELECT * FROM tickets WHERE id = ?', [id]); const token = require('crypto').randomBytes(24).toString('base64url');
    await db('INSERT INTO survey_requests (ticket_id, owner_id, token_hash, send_at, sent_at, expires_at, version) VALUES (?, ?, ?, NOW(), NOW(), NOW() + INTERVAL 1 DAY, ?)', [id, t.owner_id, require('crypto').createHash('sha256').update(token).digest('hex'), version]); return `${G}.${token}`; };
  const settings = (questions, o = {}) => ({ delayMinutes: 0, mode: 'builtin', externalUrl: '', questions, ...o });
  const until = async fn => { for (let i = 0; i < 40; i++) { if (await fn()) return true; await new Promise(ok => setTimeout(ok, 50)); } return false; };
  try {
    await db('UPDATE guild_config SET low_rating_threshold = 2 WHERE id = 1');
    // ── The survey: versions, two people at once ──
    let r = await f('GET', '/api/surveys/settings'); const v0 = r.body.version;
    r = await f('PUT', '/api/surveys/settings', { ...settings([{ label: 'SA clair ?', type: 'yesno' }]), expected: v0 }); const v1 = r.body.version;
    check(P + 'chaque enregistrement donne une version', r.status === 200 && v1 === v0 + 1 && r.body.questions[0].label === 'SA clair ?', say(r));
    const late = await f('PUT', '/api/surveys/settings', { ...settings([{ label: 'SA écrasée', type: 'text' }]), expected: v0 });
    check(P + 'une version enregistrée entre-temps : 409 avec ce qui est en place, rien d écrasé', late.status === 409 && late.body.conflict.current.version === v1 && late.body.conflict.by === 'sa fondateur' && (await f('GET', '/api/surveys/settings')).body.questions[0].label === 'SA clair ?', say(late));
    r = await f('PUT', '/api/surveys/settings', { ...settings([{ label: 'SA clair ?', type: 'yesno' }]), expected: v1 });
    check(P + 'enregistrer sans rien changer ne crée pas de version', r.status === 200 && r.body.version === v1, say(r));
    const two = await Promise.all(['x', 'y'].map(x => f('PUT', '/api/surveys/settings', { ...settings([{ label: 'SA clair ?', type: 'yesno' }, { label: `SA ${x}`, type: 'text' }]), expected: v1 })));
    check(P + 'deux enregistrements au même moment : un seul passe', two.map(x => x.status).sort().join() === '200,409', say(...two));
    r = await f('GET', '/api/surveys/versions'); const denied = await a('GET', '/api/surveys/versions');
    check(P + 'versions lues par qui règle l enquête, avec la première gardée', r.body.current === v1 + 1 && r.body.versions[0].number === v1 + 1 && r.body.versions[0].by === 'sa fondateur' && r.body.versions.some(v => v.number === 0 && v.at === null) && denied.status === 403, say(r, denied));

    // ── A question changed afterwards: neither what was asked nor what was answered changes ──
    const t1 = await ticket('SA un', { claimed: A, closed: B }), t2 = await ticket('SA deux', { closed: B }), l1 = await link(t1, v1), l2 = await link(t2, v1 + 1);
    await f('PUT', '/api/surveys/settings', settings([{ label: 'SA rapide ?', type: 'yesno' }])); const v3 = (await f('GET', '/api/surveys/settings')).body.version;
    const t3 = await ticket('SA trois'), l3 = await link(t3, v3);
    r = await f('POST', '/api/survey/link', { token: l1 });
    check(P + 'le client répond aux questions envoyées avec son lien', r.body.questions.length === 1 && r.body.questions[0].label === 'SA clair ?' && !('trial' in r.body), say(r));
    const stats0 = (await db('SELECT COUNT(*) AS n FROM admin_stats WHERE admin_id = ?', [A]))[0].n;
    r = [await f('POST', '/api/survey/answer', { token: l1, rating: 1, comment: 'SA trop long', answers: { q1: 'no' } }), await f('POST', '/api/survey/answer', { token: l2, rating: 5, answers: { q1: 'yes' } }), await f('POST', '/api/survey/answer', { token: l3, rating: 2, answers: { q1: 'yes' } })];
    const q = (await f('GET', '/api/surveys/stats', undefined, { days: 1 })).body.questions, old = q.find(x => x.label === 'SA clair ?'), now = q.find(x => x.label === 'SA rapide ?');
    check(P + 'les réponses gardent la question à laquelle elles répondent', r.every(x => x.status === 200) && old?.past === true && old.answers === 2 && old.yesPct === 50 && now && !now.past && now.answers === 1 && now.yesPct === 100, say(q));
    const [credit] = await db('SELECT closed_by_id FROM ticket_ratings WHERE ticket_id = ?', [t1]), [st] = await db('SELECT total_ratings FROM admin_stats WHERE admin_id = ?', [A]);
    check(P + 'une note donnée par la page compte comme par Discord : pour qui a pris le ticket', credit.closed_by_id === A && Number(stats0) === 0 && Number(st?.total_ratings) === 1, say(credit, st));
    check(P + 'et une note basse prévient les mêmes personnes', await until(async () => (await db("SELECT COUNT(*) AS n FROM staff_notifications WHERE user_id = ? AND event = 'low_rating' AND ticket_id = ?", [F, t1]))[0].n > 0), say(await db('SELECT user_id, event, ticket_id FROM staff_notifications WHERE user_id = ?', [F])));

    // ── A trial to oneself ──
    const counts = async () => JSON.stringify(await Promise.all(['ticket_ratings', 'survey_requests', 'survey_responses', 'survey_versions'].map(async x => Number((await db(`SELECT COUNT(*) AS n FROM ${x}`))[0].n))));
    const before = await counts(); memberDms.length = 0;
    r = await u('POST', '/api/surveys/trial', settings([{ label: 'SA pas encore enregistrée', type: 'nps' }]));
    const token = String(r.body.link).split('#')[1], page = await f('POST', '/api/survey/link', { token }), sentAnswer = await f('POST', '/api/survey/answer', { token, rating: 1, answers: { q1: 0 } });
    check(P + 'l essai arrive à soi, montre ce qui est écrit, et n entre nulle part', r.body.sent === 'discord' && memberDms.length === 1 && memberDms[0].id === U && page.body.trial === true && page.body.questions[0].label === 'SA pas encore enregistrée' && page.body.ticketId === null && sentAnswer.body.trial === true && await counts() === before, say(r, page, sentAnswer, before, await counts()));
    r = [await a('POST', '/api/surveys/trial', settings([])), await f('POST', '/api/surveys/trial', settings([{ label: '', type: 'text' }])), await f('POST', '/api/survey/link', { token: `essai-${G}.${'x'.repeat(32)}` })];
    check(P + 'essai : refusé sans le droit, avec une question vide, ou avec un lien inventé', r.map(x => x.status).join() === '403,400,410', say(...r));

    // ── The answers: who reads what ──
    const t4 = await ticket('SA caché', { grade: hidden }), secret = (await db("INSERT INTO ticket_ratings (ticket_id, owner_id, rating, comment) VALUES (?, ?, 1, 'SA secret')", [t4, OWNER])).insertId;
    const idOf = async t => (await db('SELECT id FROM ticket_ratings WHERE ticket_id = ?', [t]))[0].id, [i1, i2, i3] = [await idOf(t1), await idOf(t2), await idOf(t3)];
    r = [await f('GET', '/api/surveys/responses', undefined, { q: 'SA ' }), await b('GET', '/api/surveys/responses', undefined, { q: 'SA ' }), await none('GET', '/api/surveys/responses'), await b('GET', `/api/surveys/responses/${secret}`), await none('GET', `/api/surveys/responses/${i1}`)];
    check(P + 'chacun lit les réponses des tickets qu il peut ouvrir', r[0].body.total === 4 && r[1].body.total === 3 && r[2].status === 403 && r[3].status === 404 && r[4].status === 403, say(...r));
    r = await Promise.all([{ note: '1' }, { note: 'basse' }, { commentaire: 'avec' }, { equipier: A }, { sort: 'rating:desc' }, { sort: 'x; DROP:asc' }, { q: `#${t2}` }, { from: '2020-01-01', to: '2020-01-31' }].map(x => b('GET', '/api/surveys/responses', undefined, { q: 'SA ', ...x })));
    check(P + 'filtres par note, commentaire, équipier, période ; un ordre inconnu ne change rien', r.map(x => x.body.total).join() === '1,2,1,1,3,3,1,0' && r[4].body.rows[0].rating === 5, say(...r.map(x => x.body.total)));
    const [bigF, bigB] = [await f('GET', '/api/surveys/responses', undefined, { limit: 500 }), await b('GET', '/api/surveys/responses', undefined, { limit: 500 })], total = bigF.body.total;
    check(P + 'lecture par grands lots (export) : fondateurs et « voir le journal », comme les rapports', bigF.body.rows.length === Math.min(500, total) && bigB.body.rows.length === Math.min(50, bigB.body.total), say(total, bigB.body.rows.length));
    r = (await b('GET', `/api/surveys/responses/${i1}`)).body;
    check(P + 'une réponse se lit avec les mots de sa question, et les autres notes de la personne sans le ticket caché', r.answers[0].label === 'SA clair ?' && r.answers[0].value === false && r.version === v1 && r.others.map(o => o.id).sort().join() === [i2, i3].sort().join(), say(r));

    // ── What is done about a low rating ──
    const over = async who => (await who('GET', '/api/surveys/overview', undefined, { days: 1 })).body, w0 = await over(f);
    r = [await over(none), await over(b)];
    check(P + 'chiffres pour tous comme dans les rapports ; ce qui attend, pour qui voit les tickets', r[0].waiting === null && r[0].total === r[1].total && r[1].waiting.new === w0.waiting.new - 1 && w0.total === r[1].total + 1, say(...r, w0));
    r = [await b('PATCH', `/api/surveys/responses/${i1}/followup`, { assigneeId: B, expected: 0 }), await a('PATCH', `/api/surveys/responses/${i1}/followup`, { assigneeId: N, expected: 0 }), await a('PATCH', `/api/surveys/responses/${secret}/followup`, { done: true, expected: 0 }), await a('PATCH', `/api/surveys/responses/${i1}/followup`, { done: true })];
    check(P + 'suivi : « répondre » exigé, une personne qui peut ouvrir le ticket, un ticket visible, la version affichée', r.map(x => x.status).join() === '403,400,404,400', say(...r));
    r = await a('PATCH', `/api/surveys/responses/${i1}/followup`, { assigneeId: B, note: 'SA à rappeler', expected: 0 });
    check(P + 'confiée à quelqu un, avec une note, et cette personne est prévenue', r.status === 200 && r.body.state === 'taken' && r.body.assignee === 'sa b' && r.body.note === 'SA à rappeler' && r.body.rev === 1 && await until(async () => (await db("SELECT COUNT(*) AS n FROM staff_notifications WHERE user_id = ?", [B]))[0].n > 0), say(r));
    const [log] = await db("SELECT details FROM audit_log WHERE action = 'rating_followup' AND ticket_id = ?", [t1]);
    check(P + 'le journal dit qu une note a été écrite, sans son texte', !!log && !JSON.stringify(log.details).includes('rappeler') && r.body.history[0].assignee === 'sa b', say(log));
    r = await Promise.all([f, a].map((x, i) => x('PATCH', `/api/surveys/responses/${i1}/followup`, { note: `SA note ${i}`, expected: 1 })));
    const lost = r.find(x => x.status === 409), won = r.find(x => x.status === 200);
    check(P + 'deux personnes en même temps : une seule passe, l autre voit ce qui a été écrit', !!lost && !!won && lost.body.conflict.note === won.body.note && lost.body.conflict.rev === 2, say(...r));
    r = await b('GET', '/api/surveys/responses', undefined, { basses: '1', suivi: 'moi', q: 'SA ' });
    check(P + 'chacun retrouve les notes qu on lui a confiées', r.body.total === 1 && r.body.rows[0].id === i1, say(r));
    await db('UPDATE tickets SET followup_at = NOW() + INTERVAL 1 SECOND, followup_by_tag = ? WHERE id = ?', ['sa a', t3]);
    const done = await a('PATCH', `/api/surveys/responses/${i1}/followup`, { done: true, expected: 2 }), contacted = (await a('GET', `/api/surveys/responses/${i3}`)).body, w1 = await over(f);
    check(P + 'traitée ou client recontacté : plus en attente', done.body.state === 'done' && done.body.doneBy === 'sa a' && contacted.state === 'contacted' && contacted.contactedBy === 'sa a' && w1.waiting.new === w0.waiting.new - 2 && w1.waiting.contacted === w0.waiting.contacted + 1, say(done, contacted, w0.waiting, w1.waiting));
    r = await a('PATCH', `/api/surveys/responses/${i1}/followup`, { done: false, expected: 3 });
    check(P + 'une note traitée se rouvre', r.body.state === 'taken' && r.body.doneAt === null, say(r));
    // ── Retention: what may name the requester goes ──
    await app('./utils/ticketRetention').anonymize(db, [t1]);
    const [left] = await db('SELECT f.note, r.comment FROM rating_followups f JOIN ticket_ratings r ON r.id = f.rating_id WHERE f.rating_id = ?', [i1]);
    check(P + 'anonymisation : la note de suivi part avec le commentaire', left && left.note === null && left.comment === null, say(left));
  } finally {
    await db('DELETE FROM tickets WHERE id IN (?)', [tickets.length ? tickets : [0]]);
    await db('DELETE FROM survey_versions WHERE number NOT IN (?)', [versions0.length ? versions0 : [-1]]);
    await db('UPDATE guild_config SET survey_delay_minutes = ?, survey_mode = ?, survey_external_url = ?, survey_questions = ?, survey_version = ?, low_rating_threshold = ? WHERE id = 1', [cfg0.survey_delay_minutes, cfg0.survey_mode, cfg0.survey_external_url, typeof cfg0.survey_questions === 'string' || cfg0.survey_questions === null ? cfg0.survey_questions : JSON.stringify(cfg0.survey_questions), cfg0.survey_version, cfg0.low_rating_threshold]);
    await db('DELETE FROM admin_stats WHERE admin_id IN (?)', [all]); await db('DELETE FROM user_grades WHERE user_id IN (?)', [all]);
    await db('DELETE FROM grade_permissions WHERE grade_id IN (?)', [[g, g2, hidden]]); await db('DELETE FROM grades WHERE id IN (?)', [[g, g2, hidden]]);
    await db('DELETE FROM staff_notifications WHERE user_id IN (?)', [all]); await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [all]);
  }
};
