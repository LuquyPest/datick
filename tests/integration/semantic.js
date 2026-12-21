// Search by meaning in the knowledge base (v12, ROADMAP 5.2), through the real routes. The service is a local
// server that knows a few ideas: two texts about the same idea get close vectors, whatever their words.
const http = require('http');

const rand = () => require('crypto').randomBytes(8).toString('hex');
const PW = `Aa9!${rand()}`, KEY1 = `sens-${rand()}`, MAIL = 'lina.martin@exemple.fr';
const IDEAS = [/entrer|acc[eè]s refus|mot de passe|identifiant/i, /colis|livraison|exp[eé]dition/i, /charged|invoice|refund|payer|abonnement/i, /print|printer/i, /ordinateur|portable/i];
const vectorOf = text => [1, ...IDEAS.map(re => (re.test(text) ? 2 : 0)), 0.1];

module.exports.testSemantic = async function testSemantic({ check, req, app, db, G, sessions, channels, mkChannel, redis, mkSession, globalQuery }) {
  const P = 'sens v12: ';
  const got = [];
  let answer = null; // (request) → { status, body, wait }
  const mock = http.createServer((q, s) => { let b = ''; q.on('data', d => { b += d; }); q.on('end', async () => {
    const r = { url: q.url, headers: q.headers, raw: b, body: JSON.parse(b || '{}') };
    got.push(r);
    // Given back in the wrong order: the index says which text each vector belongs to
    const a = { body: { data: (r.body.input || []).map((t, index) => ({ index, embedding: vectorOf(t) })).reverse() }, ...(answer ? answer(r) : {}) };
    if (a.wait) await a.wait;
    s.writeHead(a.status || 200, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(a.body));
  }); });
  await new Promise(res => mock.listen(0, '127.0.0.1', res));
  const url = `http://127.0.0.1:${mock.address().port}/v1`;
  const envBefore = process.env.AI_ALLOW_PRIVATE_HOSTS;
  const S = app('./utils/kbSemantic');
  const put = (body, sid = sessions.OWN) => req('PUT', '/api/instance/ai/search', { sid, body });
  const enable = (v, sid = sessions.FV) => req('PATCH', '/api/config', { sid, body: { kbSemantic: v } });
  const status = async () => (await req('GET', '/api/ai/search', { sid: sessions.FV })).body;
  const refresh = (sid = sessions.FV) => req('POST', '/api/ai/search/refresh', { sid, body: {} });
  const find = async (q, sid = sessions.FV) => (await req('GET', `/api/faq/search?q=${encodeURIComponent(q)}`, { sid })).body.ids;
  const up = () => redis.del(`ai:search:down:${G}`);
  const faqIds = [], tickets = [];
  const art = async (question, answerText, more = {}) => {
    const f = { question, answer: answerText, visibility: 'members', active: 1, status: 'published', ...more };
    const id = Number((await db(`INSERT INTO faq_entries (${Object.keys(f).join(', ')}) VALUES (${Object.keys(f).map(() => '?').join(', ')})`, Object.values(f))).insertId);
    faqIds.push(id); return id;
  };
  let seq = 900000000000000520n, r;
  const mk = async (subject, content, vis = null) => {
    const ch = String(++seq); channels.set(ch, mkChannel(ch, G));
    const id = Number((await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, visibility_grade_id) VALUES ('200000000000000090', 'Lina90', ?, 'open', ?, ?)", [ch, subject, vis])).insertId);
    tickets.push(id);
    if (content) await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, '200000000000000090', 'x', ?, 'user')", [id, content]);
    return id;
  };
  const suggested = async (id, sid = sessions.FV) => (await req('GET', `/api/tickets/${id}/kb-suggestions`, { sid })).body.map(a => a.id);
  const others = (await db('SELECT id, active FROM faq_entries')).filter(a => a.active).map(a => a.id);
  if (others.length) await db('UPDATE faq_entries SET active = 0 WHERE id IN (?)', [others]);
  const gTop = Number((await db("INSERT INTO grades (name) VALUES ('Sens réservé')")).insertId);
  const sid = { id: '100000000000000520' };
  const gRO = Number((await db("INSERT INTO grades (name) VALUES ('Lecture sens')")).insertId);
  await db("INSERT INTO grade_permissions VALUES (?, 'view_tickets')", [gRO]);
  await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'RO520', 'support')", [sid.id]);
  await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [sid.id, gRO]);
  await mkSession('RO520', { user: { id: sid.id, username: 'RO520', role: null }, currentGuildId: G });
  try {
    const aPass = await art('Réinitialiser ses identifiants', `Ouvre Sécurité. Ancien mot de passe : ${PW}, écris à ${MAIL}.`, { visibility: 'public', keywords: 'zqcle' });
    const aShip = await art('Suivre une livraison', 'Le numéro figure dans la confirmation.');
    const aDraft = await art('Brouillon sur les identifiants ZQBROUILLON', 'x', { status: 'draft' });
    const aGrade = await art('Identifiants des chefs ZQGRADE', 'x', { visibility: 'grades', view_grade_ids: JSON.stringify([gTop]) });
    await art('Identifiants de l équipe ZQEQUIPE', 'x', { visibility: 'team' });
    await art('Vieux identifiants ZQVIEUX', 'x', { active: 0 });
    const lost = 'Je n\'arrive plus à entrer';

    // ── Off by default: the word search alone ──
    r = await status();
    check(P + 'éteinte par défaut, rien ne part', r.available === false && r.ready === false && (await find(lost)).length === 0 && got.length === 0, JSON.stringify(r));
    check(P + 'recherche par mots de la page : question, texte, mots-clés, brouillons, meilleurs d abord', (await find('livraison')).join() === String(aShip) && (await find('zqcle')).join() === String(aPass) && (await find('ZQBROUILLON')).join() === String(aDraft) && (await find('')).length === 0, '');
    check(P + 'recherche par mots : jamais un article réservé à d autres', !(await find('ZQGRADE', sessions.RO520)).length && !(await find('ZQEQUIPE', sessions.RO520)).length && (await find('ZQGRADE')).join() === String(aGrade), '');

    // ── The service: the owner alone, tried before it is kept ──
    const rNo = await put({ url, model: 'm1' }, sessions.S1);
    delete process.env.AI_ALLOW_PRIVATE_HOSTS;
    const rHttp = await put({ url, model: 'm1' });
    const rPriv = await put({ url: 'https://127.0.0.1:1/v1', model: 'm1' });
    check(P + 'propriétaire seul ; réseau local refusé sans le réglage du serveur', [401, 403].includes(rNo.status) && rHttp.status === 400 && rPriv.status === 400 && /AI_ALLOW_PRIVATE_HOSTS/.test(rPriv.body.error) && got.length === 0, JSON.stringify([rNo.status, rHttp.body, rPriv.body]));
    process.env.AI_ALLOW_PRIVATE_HOSTS = 'true';
    const rModel = await put({ url, model: '' });
    answer = q => ({ body: { data: q.body.input.map((t, index) => ({ index, embedding: [1, 0.5, 0.2] })) } });
    const rFlat = await put({ url, model: 'm1' });
    answer = () => ({ body: { choices: [] } }); const rForm = await put({ url, model: 'm1' });
    answer = q => ({ body: { data: q.body.input.map((t, index) => ({ index, embedding: [0, 0, 0] })) } }); const rZero = await put({ url, model: 'm1' });
    answer = () => ({ status: 401, body: { error: { message: `fuite ${KEY1}` } } }); const rKey = await put({ url, model: 'm1', token: KEY1 });
    answer = null;
    check(P + 'essai avant d enregistrer : mauvais modèle, mauvaise réponse ou mauvaise clé, rien n est gardé', [rModel, rFlat, rForm, rZero, rKey].every(x => x.status === 400 && x.body.error && !JSON.stringify(x.body).includes(KEY1)) && new Set([rModel, rFlat, rForm, rKey].map(x => x.body.error)).size === 4 && (await status()).available === false, JSON.stringify([rModel, rFlat, rForm, rZero, rKey].map(x => x.body)));
    r = await put({ url: `${url}/`, model: 'm1', token: KEY1, dailyLimit: 500 });
    const [raw] = await globalQuery("SELECT v FROM instance_settings WHERE k = 'ai_search'");
    const conf = typeof raw.v === 'string' ? JSON.parse(raw.v) : raw.v;
    check(P + 'service gardé, clé chiffrée et jamais renvoyée', r.status === 200 && r.body.tokenSet && r.body.url === url && !JSON.stringify(r.body).includes(KEY1) && !JSON.stringify(raw).includes(KEY1) && got.at(-1).url === '/v1/embeddings' && got.at(-1).headers.authorization === `Bearer ${KEY1}`, JSON.stringify(r.body));
    check(P + 'seuil étalonné sur le modèle', conf.threshold > 0.2 && conf.threshold < 0.9, conf.threshold);
    await new Promise(res => setTimeout(res, 200));
    const [ia] = await globalQuery("SELECT details FROM instance_audit_log WHERE action = 'ai_search_update' ORDER BY id DESC LIMIT 1");
    check(P + 'changement au journal de l instance, sans la clé', !!ia && !JSON.stringify(ia.details).includes(KEY1), JSON.stringify(ia));

    // ── The space ──
    let n = got.length;
    await S.runSync(); await find(lost);
    const rS = await enable(true, sessions.S1);
    check(P + 'service réglé mais espace éteint : rien ne part ; un fondateur l autorise', got.length === n && rS.status === 403 && (await enable(true)).status === 200, rS.status);
    r = await status();
    const rRef = await refresh(sessions.S1);
    check(P + 'articles à préparer comptés, mise à jour réservée aux fondateurs', r.ready && r.total === 2 && r.indexed === 0 && rRef.status === 403 && got.length === n, JSON.stringify(r));
    r = await refresh();
    const sent = got.slice(n).map(x => x.raw).join('');
    check(P + 'articles publiés envoyés, nettoyés', r.status === 200 && r.body.indexed === 2 && sent.includes('Suivre une livraison') && !sent.includes(PW) && !sent.includes(MAIL), sent);
    check(P + 'jamais envoyés : brouillon, article désactivé, réservé à une équipe ou à des grades', !/ZQBROUILLON|ZQVIEUX|ZQGRADE|ZQEQUIPE/.test(sent), sent);
    n = got.length;
    await S.runSync();
    check(P + 'rien de changé : rien n est renvoyé', got.length === n, got.length - n);

    // ── Searching ──
    check(P + 'trouvé par le sens, sans un mot commun', (await find(lost)).join() === String(aPass), '');
    check(P + 'hors sujet : rien', (await find('La recette de la tarte aux pommes')).length === 0, '');
    n = got.length;
    await find(lost);
    const cached = await redis.keys('ai:search:q:*');
    check(P + 'même question : pas renvoyée, son texte n est pas gardé', got.length === n && cached.length > 0 && !cached.some(k => /entrer/.test(k)), cached.join());
    await find(`entrer avec le mot de passe : ${PW} ${MAIL}`);
    check(P + 'recherche du staff nettoyée', got.length === n + 1 && !got.at(-1).raw.includes(PW) && !got.at(-1).raw.includes(MAIL), got.at(-1).raw);
    const aBoth = await art('Entrer dans le bâtiment : accès refusé', 'Présente ton badge à l accueil.');
    await S.runSync();
    const both = await find('Plus moyen d\'entrer, accès refusé');
    check(P + 'trouvé par les mots et par le sens : en premier', both[0] === aBoth && both.includes(aPass), both.join());

    const t = await mk('Bonjour', `Lina90 : je n'arrive plus à entrer, écris à ${MAIL}, secret : mot de passe : ${PW}`);
    n = got.length;
    const sug = (await req('GET', `/api/tickets/${t}/kb-suggestions`, { sid: sessions.FV })).body;
    check(P + 'ticket : article suggéré par le sens, avec son lien public', sug.some(a => a.id === aPass && a.url && a.excerpt && !('answer' in a)), JSON.stringify(sug));
    check(P + 'ticket : ni secret, ni adresse, ni nom du demandeur', got.length === n + 1 && ![PW, MAIL, 'Lina90'].some(x => got.at(-1).raw.includes(x)), got.at(-1).raw);
    await suggested(t);
    check(P + 'ticket rouvert : rien n est renvoyé', got.length === n + 1, got.length - n);
    const tConf = await mk('ZQCONF entrer', 'ZQCONF', app('./utils/gradePermissions').CONFIDENTIAL);
    const tAnon = await mk('ZQANON entrer', 'ZQANON'); await db('UPDATE tickets SET anonymized_at = NOW() WHERE id = ?', [tAnon]);
    const tDel = await mk('Bonsoir', 'ZQEFFACE entrer'); await db('UPDATE ticket_notes SET deleted_at = NOW() WHERE ticket_id = ?', [tDel]);
    for (const id of [tConf, tAnon, tDel]) await suggested(id);
    check(P + 'ticket confidentiel, anonymisé ou message effacé : rien ne part', !got.some(x => /ZQCONF|ZQANON|ZQEFFACE/.test(x.raw)), '');

    // ── Reading rights hold, even for an article that had a vector before being reserved ──
    await db("UPDATE faq_entries SET visibility = 'grades', view_grade_ids = ? WHERE id = ?", [JSON.stringify([gTop]), aPass]);
    check(P + 'article devenu réservé : plus trouvé par le sens, même avant la mise à jour', !(await find(lost)).includes(aPass) && !(await suggested(t, sessions.RO520)).includes(aPass), '');
    await S.runSync();
    const [gone] = await db('SELECT COUNT(*) AS n FROM faq_embeddings WHERE faq_id = ?', [aPass]);
    await db("UPDATE faq_entries SET visibility = 'public', view_grade_ids = NULL WHERE id = ?", [aPass]);
    n = got.length;
    await db("UPDATE faq_entries SET question = 'Réparer un ordinateur ou un portable', answer = 'ZQMODIF' WHERE id = ?", [aShip]);
    await S.runSync();
    check(P + 'index à jour : vecteur effacé, article modifié renvoyé seul avec le revenu', Number(gone.n) === 0 && got.length === n + 1 && got.at(-1).body.input.length === 2 && got.at(-1).raw.includes('ZQMODIF') && (await find('mon portable rame')).includes(aShip), JSON.stringify([gone, got.at(-1).body]));
    await db('DELETE FROM faq_entries WHERE id = ?', [aBoth]);
    check(P + 'article supprimé : son vecteur part avec lui', Number((await db('SELECT COUNT(*) AS n FROM faq_embeddings WHERE faq_id = ?', [aBoth]))[0].n) === 0, '');

    // ── The writing help picks its articles the same way, public ones only ──
    const sugPub = await app('./utils/kbSuggest').suggest(db, G, { id: t, subject: 'Bonjour', owner_tag: 'Lina90' }, { limit: 3, filter: { sql: "visibility = 'members'", params: [] } });
    check(P + 'filtre de l appelant respecté par le sens', !sugPub.some(a => a.id === aPass), JSON.stringify(sugPub));

    // ── The service fails: the page still answers, and is not slowed down again and again ──
    n = got.length;
    answer = () => ({ status: 500, body: {} });
    const f1 = await find('identifiants : impossible d\'entrer ce matin'), f2 = await find('identifiants : impossible d\'entrer ce soir');
    check(P + 'service en panne : recherche par mots, sans le rappeler à chaque fois', f1.includes(aPass) && f2.includes(aPass) && got.length === n + 1, JSON.stringify([f1, f2, got.length - n]));
    await db("UPDATE faq_entries SET answer = 'autre' WHERE id = ?", [aShip]);
    const rErr = await refresh();
    answer = null;
    check(P + 'mise à jour en échec : dite au fondateur', rErr.status === 502 && !!rErr.body.error, JSON.stringify(rErr.body));
    await up(); await S.runSync();
    check(P + 'mise à jour suivante : rattrapée', (await status()).indexed === 2, JSON.stringify(await status()));

    // ── Two updates at once, the limit of the day ──
    await db("UPDATE faq_entries SET answer = 'encore' WHERE id = ?", [aShip]);
    n = got.length;
    let free; const gate = new Promise(res => { free = res; });
    answer = () => ({ wait: gate });
    const first = refresh();
    for (let i = 0; i < 100 && got.length === n; i++) await new Promise(res => setTimeout(res, 20));
    const second = await refresh();
    free(); answer = null;
    check(P + 'une mise à jour à la fois', second.status === 429 && (await first).status === 200 && got.length === n + 1, second.status);
    const used = (await status()).used;
    await put({ url, model: 'm1', dailyLimit: used + 1 });
    n = got.length;
    await find('entrer un'); await find('entrer deux');
    r = await status();
    check(P + 'limite du jour : la suite par mots, rien ne part', got.length === n + 1 && r.used === used + 1 && r.limit === used + 1, JSON.stringify([got.length - n, r]));
    await up();

    // ── Another model, another address ──
    await put({ url, model: 'm2', dailyLimit: 5000 });
    n = got.length;
    r = await status();
    const stale = await find('entrer trois');
    check(P + 'autre modèle : les anciens vecteurs ne servent plus', r.indexed === 0 && got.length === n && !stale.length, JSON.stringify([r, stale]));
    await S.runSync();
    check(P + 'autre modèle : articles refaits, clé gardée pour la même adresse', (await status()).indexed === 2 && (await find('entrer trois')).includes(aPass) && got.at(-1).headers.authorization === `Bearer ${KEY1}`, '');
    await put({ url: url.replace('/v1', '/v2'), model: 'm2' });
    check(P + 'autre adresse : l ancienne clé ne lui est pas envoyée', got.at(-1).url === '/v2/embeddings' && !got.at(-1).headers.authorization, got.at(-1).url);

    const reg = await app('./utils/processingRegister').build(db, G);
    check(P + 'registre des traitements : le service est un destinataire', reg.recipients.some(x => x.includes('recherche par le sens') && x.includes('127.0.0.1')), JSON.stringify(reg.recipients));
    await S.runSync();
    await enable(false);
    n = got.length;
    const kept = Number((await db('SELECT COUNT(*) AS n FROM faq_embeddings'))[0].n);
    const soon = await find('entrer quatre');
    check(P + 'espace éteint : effet immédiat, avant même l effacement des vecteurs', kept > 0 && !soon.length && got.length === n, JSON.stringify([kept, soon, got.length - n]));
    await S.runSync();
    const left = Number((await db('SELECT COUNT(*) AS n FROM faq_embeddings'))[0].n);
    const regOff = await app('./utils/processingRegister').build(db, G);
    check(P + 'espace éteint : vecteurs effacés, rien ne part, registre à jour', left === 0 && (await find(lost)).length === 0 && got.length === n && !regOff.recipients.some(x => x.includes('recherche par le sens')), left);
    r = await put({ url: '' });
    check(P + 'service retiré : clé et adresse oubliées', r.body.url === '' && r.body.tokenSet === false && !JSON.stringify(await app('./utils/instanceSettings').getSetting('ai_search', {})).includes('token'), JSON.stringify(r.body));
  } finally {
    if (envBefore === undefined) delete process.env.AI_ALLOW_PRIVATE_HOSTS; else process.env.AI_ALLOW_PRIVATE_HOSTS = envBefore;
    mock.close(); mock.closeAllConnections?.();
    await globalQuery("DELETE FROM instance_settings WHERE k = 'ai_search'");
    await db('UPDATE guild_config SET kb_semantic = 0 WHERE id = 1');
    await db('DELETE FROM faq_entries WHERE id IN (?)', [faqIds]);
    if (others.length) await db('UPDATE faq_entries SET active = 1 WHERE id IN (?)', [others]);
    if (tickets.length) await db("UPDATE tickets SET status = 'closed', closed_at = NOW() WHERE id IN (?)", [tickets]);
    const keys = await redis.keys('ai:search:*'); if (keys.length) await redis.del(...keys);
    await db('DELETE FROM user_grades WHERE user_id = ?', [sid.id]); await db('DELETE FROM grades WHERE id IN (?)', [[gRO, gTop]]); await db('DELETE FROM dashboard_users WHERE user_id = ?', [sid.id]);
  }
};
