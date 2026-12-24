// v19.3: the knowledge base seen by those who write it — problems, drafts, authors of the versions, readers'
// comments and searches dealt with, and the member space (reads, feedback, searches), through the real routes.
module.exports.testKbAdmin = async function testKbAdmin({ check, req, db, G, sessions, redis, mkSession }) {
  const P = 'base v19.3: ', say = r => JSON.stringify([r.status, r.body]).slice(0, 700);
  const F = '100000000000000001', W = '100000000000000793', R = '100000000000000794', O = '100000000000000795', M = '200000000000000793', N = '200000000000000794';
  const [cfg0] = await db('SELECT member_portal_enabled, kb_public, kb_approval FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET member_portal_enabled = 1, kb_public = 1, kb_approval = 0 WHERE id = 1');
  const grade = async (name, perms) => { const id = (await db('INSERT INTO grades (name) VALUES (?)', [name])).insertId; for (const p of perms) await db('INSERT INTO grade_permissions VALUES (?, ?)', [id, p]); return id; };
  const gw = await grade('KA écrit', ['view_tickets', 'manage_settings']), gr = await grade('KA lit', ['view_tickets']);
  for (const [id, name, g] of [[W, 'kaw', gw], [R, 'kar', gr], [O, 'kao', gr]]) {
    await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, 'support')", [id, name]);
    await db("INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, 'x', 'x')", [id, g]);
  }
  await mkSession('KAF', { user: { id: F, username: 'kaf', role: 'fondateur' }, currentGuildId: G });
  for (const [k, id, name] of [['KAW', W, 'kaw'], ['KAR', R, 'kar'], ['KAO', O, 'kao']]) await mkSession(k, { user: { id, username: name, role: 'support' }, currentGuildId: G });
  await mkSession('KAM', { member: { id: M, username: 'membreka', avatar: null } });
  await redis.set(`memberguilds:${M}`, JSON.stringify([{ id: G, name: 'G' }])); await redis.set(`memberguilds:${N}`, JSON.stringify([]));
  await mkSession('KAN', { member: { id: N, username: 'dehors', avatar: null } });
  const as = who => (method, path, body) => req(method, path, { sid: sessions[who], body });
  const f = as('KAF'), w = as('KAW'), r = as('KAR'), o = as('KAO'), m = as('KAM');
  const made = [], add = async body => { const x = await f('POST', '/api/faq', { visibility: 'public', category: '', ...body }); made.push(x.body.id); return x.body.id; };
  const row = async id => (await db('SELECT * FROM faq_entries WHERE id = ?', [id]))[0];
  const seen = async (who, id) => (await who('GET', '/api/faq')).body.entries.find(e => e.id === id);

  // ── A draft beside the published text ──
  const a = await add({ question: 'KA suivre un colis', answer: 'Texte publié KA', keywords: 'kacolissimo', owner_id: O });
  let x = await w('PUT', `/api/faq/${a}/draft`, { answer: 'BROUILLONKA', since: null });
  const page = JSON.stringify((await req('GET', `/api/kb/${G}/articles/${a}`)).body), list = JSON.stringify((await req('GET', `/api/kb/${G}`)).body);
  check(P + 'brouillon enregistré, les lecteurs gardent le texte publié', x.status === 200 && x.body.draft?.answer === 'BROUILLONKA' && x.body.draft_by_tag === 'kaw' && page.includes('Texte publié KA') && !/BROUILLONKA/.test(page + list) && (await row(a)).answer === 'Texte publié KA', say(x));
  const hidden = await seen(r, a), shown = await seen(w, a);
  check(P + 'le brouillon n est lu que par les personnes qui écrivent', shown.draft?.answer === 'BROUILLONKA' && hidden.draft === null && hidden.draft_by_tag === null && !JSON.stringify(hidden).includes('BROUILLONKA'), JSON.stringify(hidden).slice(0, 400));
  const lost = await f('PUT', `/api/faq/${a}/draft`, { answer: 'écrase', since: null });
  check(P + 'deux personnes : le brouillon de l autre n est pas écrasé', lost.status === 409 && JSON.parse((await row(a)).draft).answer === 'BROUILLONKA', say(lost));
  const refused = [(await r('PUT', `/api/faq/${a}/draft`, { answer: 'x' })).status, (await r('DELETE', `/api/faq/${a}/draft`)).status, (await w('PUT', `/api/faq/${a}/draft`, { visibility: 'tous', since: shown.draft_at })).status];
  check(P + 'brouillon : droits et valeurs vérifiés', refused.join() === '403,403,400', refused.join());
  x = await w('PATCH', `/api/faq/${a}`, { answer: 'BROUILLONKA', note: '  Nouveau   délai ', fromDraft: true });
  check(P + 'publier le brouillon le fait disparaître', x.status === 200 && x.body.answer === 'BROUILLONKA' && x.body.draft === null && x.body.text_by_tag === 'kaw' && x.body.text_note === 'Nouveau délai', say(x));
  await f('PATCH', `/api/faq/${a}`, { answer: 'Troisième KA' });
  let revs = (await w('GET', `/api/faq/${a}/revisions`)).body;
  check(P + 'chaque version garde son auteur et sa note', revs.length === 2 && revs[0].answer === 'BROUILLONKA' && revs[0].written_by_tag === 'kaw' && revs[0].note === 'Nouveau délai' && revs[1].answer === 'Texte publié KA' && revs[1].written_by_tag === 'kaf' && revs[1].note === null, JSON.stringify(revs));
  x = await w('POST', `/api/faq/${a}/revisions/${revs[1].id}/restore`);
  check(P + 'un retour en arrière est une version, signée et dite', x.body.answer === 'Texte publié KA' && x.body.text_by_tag === 'kaw' && x.body.text_origin === 'restore' && (await w('GET', `/api/faq/${a}/revisions`)).body.length === 3, say(x));
  const plain = await add({ question: 'KA pas publié', answer: 'x', status: 'draft' });
  check(P + 'un article non publié s enregistre directement', (await w('PUT', `/api/faq/${plain}/draft`, { answer: 'y', since: null })).status === 409, '');

  // ── With the validation: the note and the author follow the change ──
  await db('UPDATE guild_config SET kb_approval = 1 WHERE id = 1');
  await w('PUT', `/api/faq/${a}/draft`, { answer: 'À valider KA', since: null });
  x = await w('PATCH', `/api/faq/${a}`, { answer: 'À valider KA', note: 'Relu', fromDraft: true });
  check(P + 'avec la validation, publier un brouillon propose la modification', x.body.answer === 'Texte publié KA' && x.body.pending_changes?.answer === 'À valider KA' && x.body.pending_changes.note === 'Relu' && x.body.draft === null, say(x));
  x = await f('POST', `/api/faq/${a}/approve`);
  check(P + 'validée, la version est signée de son auteur', x.body.answer === 'À valider KA' && x.body.text_by_tag === 'kaw' && x.body.text_note === 'Relu', say(x));
  await db('UPDATE guild_config SET kb_approval = 0 WHERE id = 1');

  // ── What is wrong with an article ──
  const team = (await db("INSERT INTO teams (name) VALUES ('KA équipe')")).insertId;
  const kept = await add({ question: 'KA réservé équipe', answer: 'x', visibility: 'team', team_id: team });
  const bad = await add({ question: 'KA liens', answer: `Voir /aide/${G}/${plain} et ![x](/api/kb/${G}/images/${'0'.repeat(32)})` });
  const good = await add({ question: 'KA lien correct', answer: `Voir https://exemple.test/aide/${G}/${a}` });
  const inside = await add({ question: 'KA lien interne', answer: `Voir /faq/${a}`, visibility: 'members' }), staff = await add({ question: 'KA lien équipe', answer: `Voir /faq/${a}`, visibility: 'staff' });
  const tr = await add({ question: 'KA follow a parcel', answer: 'x', lang: 'en', translation_of: a });
  await db('UPDATE faq_entries SET text_at = NOW() + INTERVAL 1 HOUR WHERE id = ?', [a]);
  let view = (await w('GET', '/api/faq/overview')).body; const of = id => view.articles.find(e => e.id === id);
  check(P + 'à corriger : lien mort, image absente, lien vers l équipe, traduction en retard', of(bad).problems.join() === 'link,image' && of(good).problems.length === 0 && of(inside).problems.join() === 'link' && of(staff).problems.length === 0 && of(tr).problems.join() === 'translation' && of(a).problems.length === 0, JSON.stringify([bad, good, inside, staff, tr, a].map(of)));
  await db('UPDATE faq_entries SET owner_id = ? WHERE id = ?', ['100000000000000999', good]);
  await db('DELETE FROM teams WHERE id = ?', [team]);
  const full = (await f('GET', '/api/faq/overview')).body.articles;
  check(P + 'à corriger : responsable parti, équipe supprimée', full.find(e => e.id === good).problems.join() === 'owner' && full.find(e => e.id === kept).problems.join() === 'target', JSON.stringify(full.filter(e => [good, kept].includes(e.id))));
  check(P + 'l article d une équipe reste caché aux autres', !of(kept) && !(await r('GET', '/api/faq/overview')).body.articles.some(e => e.id === kept), '');

  // ── The member space: reads, feedback, searches ──
  const own = await add({ question: 'KA pour l équipe', answer: 'interne', visibility: 'staff' }), memb = await add({ question: 'KA pour les membres', answer: 'Bonjour', visibility: 'members', keywords: 'kasynonyme', owner_id: O });
  const url = `/api/member/guilds/${G}/faq`;
  await m('POST', `${url}/${memb}/read`); await m('POST', `${url}/${memb}/read`);
  const [reads] = await db('SELECT SUM(n) AS n FROM faq_reads WHERE faq_id = ?', [memb]);
  check(P + 'une lecture par membre et par heure', Number(reads.n) === 1 && Number((await row(memb)).view_count) === 1, JSON.stringify(reads));
  const no = [(await m('POST', `${url}/${own}/read`)).status, (await m('POST', `${url}/${own}/feedback`, { helpful: true })).status, (await as('KAN')('POST', `${url}/${memb}/feedback`, { helpful: true })).status, (await req('POST', `${url}/${memb}/feedback`, { body: { helpful: true } })).status];
  check(P + 'ni article de l équipe, ni autre espace, ni sans connexion', no.join() === '404,404,404,401', no.join());
  x = await m('POST', `${url}/${memb}/feedback`, { helpful: false, comment: 'KA il manque les horaires' });
  const twice = await m('POST', `${url}/${memb}/feedback`, { helpful: false, comment: 'encore' });
  const [fb] = await db('SELECT * FROM faq_feedback WHERE faq_id = ?', [memb]);
  check(P + 'un avis par membre et par jour, sans son nom', x.status === 200 && twice.status === 429 && fb.comment === 'KA il manque les horaires' && Number((await row(memb)).helpful_no) === 1 && !JSON.stringify(fb).includes(M) && !JSON.stringify(fb).includes('membreka'), JSON.stringify(fb));
  view = (await w('GET', '/api/faq/overview')).body;
  check(P + 'lectures et avis à traiter dans la vue d ensemble', of(memb).reads === 1 && of(memb).comments === 1, JSON.stringify(of(memb)));
  const handle = [(await r('PATCH', `/api/faq/feedback/${fb.id}`, { handled: true })).status, (await o('PATCH', `/api/faq/feedback/${fb.id}`, { handled: 'oui' })).status, (await o('PATCH', `/api/faq/feedback/${fb.id}`, { handled: true })).status];
  const seenFb = (await w('GET', `/api/faq/${memb}/feedback`)).body[0], left = (await w('GET', '/api/faq/overview')).body.articles.find(e => e.id === memb).comments;
  check(P + 'un avis se traite par son responsable, pas par n importe qui', handle.join() === '403,400,200' && seenFb.handled_by_tag === 'kao' && seenFb.handled_at && left === 0, JSON.stringify([handle, seenFb, left]));

  const found = await m('POST', `${url}/searches`, { q: 'KASYNONYME' }), publicFound = await req('POST', `/api/kb/${G}/searches`, { body: { q: 'kacolissimo' } });
  check(P + 'une recherche trouve par les mots-clés, sans les montrer', found.body.ids?.join() === String(memb) && publicFound.body.ids?.join() === String(a) && !JSON.stringify((await m('GET', url)).body).includes('kasynonyme') && (await db("SELECT 1 FROM kb_searches WHERE query LIKE 'ka%'")).length === 0, JSON.stringify([found.body, publicFound.body]));
  await m('POST', `${url}/searches`, { q: 'KA introuvable' });
  const search = async () => (await w('GET', '/api/faq/insights')).body.misses.find(s => s.query === 'ka introuvable');
  let s1 = await search();
  check(P + 'une recherche vaine de l espace client est notée', s1?.misses === 1 && s1.state === 'open' && s1.answer === null, JSON.stringify(s1));
  const set = (who, body) => who('PATCH', '/api/faq/insights/searches', { query: 'ka introuvable', ...body });
  const codes = [(await set(r, { state: 'done' })).status, (await set(w, { state: 'fini' })).status, (await set(w, { state: 'done', articleId: kept })).status, (await set(w, { state: 'done', articleId: memb })).status];
  s1 = await search();
  check(P + 'recherche traitée avec son article, droits vérifiés', codes.join() === '403,400,404,200' && s1.state === 'done' && s1.by === 'kaw' && s1.article?.id === memb, JSON.stringify([codes, s1]));
  await db("UPDATE kb_searches SET state_at = NOW() - INTERVAL 1 HOUR WHERE query = 'ka introuvable'"); await m('POST', `${url}/searches`, { q: 'ka introuvable' });
  s1 = await search();
  check(P + 'cherchée de nouveau, elle revient', s1.state === 'open' && s1.again === true && s1.since === 1, JSON.stringify(s1));
  await w('PATCH', `/api/faq/${memb}`, { keywords: 'kasynonyme, ka introuvable' });
  s1 = await search();
  check(P + 'l article qui y répond maintenant est proposé', s1.answer?.id === memb, JSON.stringify(s1));
  await set(w, { state: 'ignored' }); const opened = (await w('GET', '/api/faq/overview')).body.searches; await set(w, { state: 'open' });
  check(P + 'écartée, elle n est plus comptée', (await w('GET', '/api/faq/overview')).body.searches === opened + 1, String(opened));
  const events = (await db("SELECT DISTINCT action FROM audit_log WHERE action IN ('faq_draft', 'faq_feedback_handled', 'kb_search_state')")).map(e => e.action);
  check(P + 'chaque geste au journal', events.length === 3, events.join());
  await f('DELETE', `/api/faq/${memb}`);
  check(P + 'supprimer un article efface ses lectures', (await db('SELECT 1 FROM faq_reads WHERE faq_id = ?', [memb])).length === 0, '');

  for (const t of ['faq_feedback', 'faq_revisions', 'faq_reads']) await db(`DELETE FROM ${t} WHERE faq_id IN (?)`, [made]);
  await db('DELETE FROM faq_entries WHERE id IN (?)', [made]); await db("DELETE FROM kb_searches WHERE query LIKE 'ka%'");
  for (const id of [W, R, O]) { await db('DELETE FROM user_grades WHERE user_id = ?', [id]); await db('DELETE FROM dashboard_users WHERE user_id = ?', [id]); }
  await db('DELETE FROM grade_permissions WHERE grade_id IN (?)', [[gw, gr]]); await db('DELETE FROM grades WHERE id IN (?)', [[gw, gr]]);
  await db('UPDATE guild_config SET member_portal_enabled = ?, kb_public = ?, kb_approval = ? WHERE id = 1', [cfg0.member_portal_enabled, cfg0.kb_public, cfg0.kb_approval]);
  await redis.del(`memberguilds:${M}`); await redis.del(`memberguilds:${N}`);
};
