// v21.1 « Recherche »: one search for every type, with the rights of each page — what a person may not
// see is neither in the results, nor in the counters, nor in the words proposed
module.exports.testSearchPage = async function testSearchPage({ check, req, app, db, G, sessions, mkSession }) {
  const P = 'recherche v21.1: ';
  const F = '100000000000000001', S = '100000000000000811', X = '100000000000000812', M = '200000000000000811', M2 = '200000000000000812';
  const [cfg] = await db('SELECT assets_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET assets_enabled = 1 WHERE id = 1');
  const grade = (await db("INSERT INTO grades (name) VALUES ('Recherche v21')")).insertId, hidden = (await db("INSERT INTO grades (name) VALUES ('Caché recherche')")).insertId;
  await db("INSERT INTO grade_permissions VALUES (?, 'view_tickets')", [grade]);
  for (const [u, n] of [[S, 'cherche'], [X, 'sansdroit21']]) await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, 'support')", [u, n]);
  await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [S, grade]);
  await mkSession('RF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('RS', { user: { id: S, username: 'cherche', role: 'support' }, currentGuildId: G });
  await mkSession('RX', { user: { id: X, username: 'sansdroit21', role: 'support' }, currentGuildId: G });
  await mkSession('RD', { user: { id: X, username: 'demo', role: 'support', demo: true }, currentGuildId: G });
  const as = who => async (q, query = {}) => (await req('GET', '/api/search/results', { sid: sessions[who], query: { q, ...query } })).body;
  const s = as('RS'), x = as('RX'), f = as('RF');
  const g = (r, type) => r.groups?.find(y => y.type === type);
  const ids = [];
  const ticket = async (subject, o = {}) => {
    const t = { owner_id: M, owner_tag: 'nadia', channel_id: `cherche-${ids.length}`, status: 'open', subject, ...o };
    const id = (await db(`INSERT INTO tickets (${Object.keys(t).join(', ')}) VALUES (${Object.keys(t).map(() => '?').join(', ')})`, Object.values(t))).insertId;
    ids.push(id); return id;
  };
  const note = (id, content, source = 'user', at = new Date()) => db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source, created_at) VALUES (?, ?, 'nadia', ?, ?, ?)", [id, M, content, source, at]);
  const team = (await db("INSERT INTO teams (name) VALUES ('Recherche N1')")).insertId, other = (await db("INSERT INTO teams (name) VALUES ('Recherche N2')")).insertId;

  // The same word everywhere, seen and unseen
  const W = 'zzquetzal';
  const seen = await ticket(`Le ${W} bleu en panne`, { team_id: team }), hid = await ticket(`${W} caché`, { visibility_grade_id: hidden, owner_id: M2, owner_tag: 'zzfantome' }), conf = await ticket(`${W} confidentiel`, { visibility_grade_id: 0, owner_id: M2, owner_tag: 'zzfantome' }), trash = await ticket(`${W} jeté`, { deleted_at: new Date() });
  const old = await ticket(`${W} ancien`, { status: 'closed', created_at: new Date(Date.now() - 60 * 864e5) });
  const talk = await ticket('Autre sujet');
  await note(talk, `J'ai perdu mon ${W} hier`); await note(talk, `note sur le ${W}`, 'web'); await note(hid, `encore ${W} caché`); await note(conf, `encore ${W} confidentiel`); await note(old, `vieux ${W}`, 'reply', new Date(Date.now() - 60 * 864e5));
  const contact = async (name, seed) => { await db('DELETE FROM contact_identities WHERE value = ?', [seed]); const id = (await db('INSERT INTO contacts (display_name, email, seed) VALUES (?, ?, ?)', [name, `${name.split(' ')[0]}@quetzal.test`, seed])).insertId; await db("INSERT INTO contact_identities (value, contact_id, kind) VALUES (?, ?, 'discord')", [seed, id]); return id; };
  const c1 = await contact(`Nadia ${W}`, M), c2 = await contact(`Fantome ${W}`, M2);
  const org = (await db('INSERT INTO organizations (name, notes) VALUES (?, ?)', [`${W} SARL`, 'zzsecretnotes'])).insertId;
  const faq = async (question, o = {}) => { const a = { question, answer: 'texte', keywords: '', visibility: 'public', status: 'published', active: 1, created_by_tag: 'F', ...o }; return (await db(`INSERT INTO faq_entries (${Object.keys(a).join(', ')}) VALUES (${Object.keys(a).map(() => '?').join(', ')})`, Object.values(a))).insertId; };
  const a1 = await faq(`Nourrir un ${W}`), a2 = await faq('Réponse seule', { answer: `Le ${W} mange des fruits.` }), a3 = await faq(`${W} autre équipe`, { visibility: 'team', team_id: other }), a4 = await faq(`${W} grades`, { visibility: 'grades', view_grade_ids: JSON.stringify([hidden]) });
  const type = (await db("INSERT INTO asset_types (name) VALUES ('Portable v21')")).insertId, asset = (await db('INSERT INTO assets (type_id, name, serial) VALUES (?, ?, ?)', [type, `Poste ${W}`, 'ZZ-SN-2100'])).insertId;
  const otype = async (name, grades) => (await req('POST', '/api/objects/types', { sid: sessions.RF, body: { name, plural: name, gradeIds: grades, fields: [] } })).body;
  await otype('Zzouvert', []); await otype('Zzreserve', [hidden]);
  const types = await db("SELECT id, name FROM object_types WHERE name IN ('Zzouvert', 'Zzreserve') ORDER BY name");
  for (const t of types) await db('INSERT INTO custom_objects (type_id, name, fields) VALUES (?, ?, ?)', [t.id, `${t.name} ${W}`, '{}']);

  const total = (r, t) => g(r, t)?.total, has = (r, t, id) => !!g(r, t)?.items.some(i => String(i.id) === String(id));
  let r = await s(W);
  check(P + 'chaque type avec son compte, sans ce que la personne ne voit pas', r.groups?.map(y => `${y.type}:${y.total}`).join() === 'tickets:2,messages:2,contacts:1,articles:2,organizations:1,assets:1,objects:1', JSON.stringify(r).slice(0, 1200));
  check(P + 'ticket caché, confidentiel, jeté : ni ligne, ni compte, ni mot', !/caché|confidentiel|jeté|fantome/i.test(JSON.stringify(r)), JSON.stringify(r).slice(0, 1200));
  check(P + 'article d une autre équipe ou d un autre grade', has(r, 'articles', a1) && has(r, 'articles', a2) && !has(r, 'articles', a3) && !has(r, 'articles', a4) && g(r, 'articles').items[0].id === a1 && g(r, 'articles').items[1].excerpt.includes('fruits'), JSON.stringify(g(r, 'articles')));
  check(P + 'objet d un type réservé', g(r, 'objects').items.map(o => o.type).join() === 'Zzouvert', JSON.stringify(g(r, 'objects')));
  check(P + 'contact : ses tickets visibles', g(r, 'contacts').items[0].id === M && g(r, 'contacts').items[0].tickets === 4 - 1, JSON.stringify(g(r, 'contacts')));
  check(P + 'message : l extrait et son auteur', g(r, 'messages').items.find(m => m.id === talk)?.hits === 2 && g(r, 'messages').items.find(m => m.id === talk).match.snippet.includes(W), JSON.stringify(g(r, 'messages')));
  r = await f(W);
  check(P + 'fondateur : tout, sauf la corbeille', total(r, 'tickets') === 4 && total(r, 'messages') === 4 && total(r, 'contacts') === 2 && total(r, 'articles') === 4 && total(r, 'objects') === 2 && !has(r, 'tickets', trash), JSON.stringify(r.groups?.map(y => [y.type, y.total])));
  r = await x(W);
  check(P + 'sans droit sur les tickets : ni tickets, ni messages, ni contacts, même à zéro', r.groups?.map(y => y.type).join() === 'articles,organizations,assets,objects', JSON.stringify(r.groups?.map(y => [y.type, y.total])));
  const forced = [await x(W, { type: 'tickets' }), await x(W, { type: 'messages' }), await x(W, { type: 'contacts' })];
  check(P + 'demander le type n y change rien', forced.every(y => y.groups.length === 0) && (await s(W, { type: 'tickets' })).groups[0].total === 2, JSON.stringify(forced));
  check(P + 'les notes d une organisation ne se cherchent pas', total(await s('zzsecretnotes'), 'organizations') === 0, '');
  await db('UPDATE guild_config SET assets_enabled = 0 WHERE id = 1');
  check(P + 'parc coupé : le type disparaît', !g(await s(W), 'assets') && (await s(W, { type: 'assets' })).groups.length === 0, '');
  await db('UPDATE guild_config SET assets_enabled = 1 WHERE id = 1');

  // Reserved field
  const field = async (label, o = {}) => { const a = { label, type: 'text', active: 1, ...o }; return (await db(`INSERT INTO ticket_fields (${Object.keys(a).join(', ')}) VALUES (${Object.keys(a).map(() => '?').join(', ')})`, Object.values(a))).insertId; };
  const open = await field('Commande v21'), reserved = await field('Marge v21', { view_access: 'founders' });
  await db('INSERT INTO ticket_field_values (ticket_id, field_id, value) VALUES (?, ?, ?), (?, ?, ?), (?, ?, ?)', [talk, open, 'ZZCMD-77', talk, reserved, 'ZZMARGE-9', hid, open, 'ZZCMD-78']);
  r = await s('ZZCMD');
  check(P + 'valeur d un champ : le ticket, et pourquoi', total(r, 'tickets') === 1 && g(r, 'tickets').items[0].id === talk && g(r, 'tickets').items[0].field?.label === 'Commande v21' && g(r, 'tickets').items[0].field.value === 'ZZCMD-77', JSON.stringify(g(r, 'tickets')));
  const [mine, boss] = [await s('ZZMARGE'), await f('ZZMARGE')];
  check(P + 'champ réservé : rien trouvé, rien compté ; le fondateur, oui', total(mine, 'tickets') === 0 && !JSON.stringify(mine).includes('MARGE-9') && total(boss, 'tickets') === 1, JSON.stringify([mine, boss]).slice(0, 900));

  // Filters, order of the words, number, pages
  const n = async (q, query) => total(await s(q, query), 'tickets'), m = async (q, query) => total(await s(q, query), 'messages');
  check(P + 'filtres des tickets et des messages', await n(W, { status: 'closed' }) === 1 && await n(W, { days: 30 }) === 1 && await n(W, { team }) === 1 && await n(W, { priority: 'urgent' }) === 0 && await m(W, { days: 30 }) === 1 && await m(W, { status: 'closed' }) === 1 && await m(W, { source: 'notes' }) === 1, '');
  check(P + 'les mots dans n importe quel ordre', await n(`panne ${W}`) === 1 && await n(`${W} introuvable`) === 0, '');
  r = await s(`#${seen}`);
  check(P + 'un numéro : le ticket d abord ; celui que l on ne voit pas, jamais', g(r, 'tickets').items[0].id === seen && !has(await s(`#${hid}`), 'tickets', hid), JSON.stringify(g(r, 'tickets')));
  for (let i = 0; i < 23; i++) await ticket(`zzpagination numéro ${i}`);
  const p1 = g(await s('zzpagination', { type: 'tickets' }), 'tickets'), p2 = g(await s('zzpagination', { type: 'tickets', page: 2 }), 'tickets'), short = g(await s('zzpagination'), 'tickets');
  check(P + 'cinq par type, puis page par page', short.items.length === 5 && short.total === 23 && p1.items.length === 20 && p2.items.length === 3 && p2.total === 23 && new Set([...p1.items, ...p2.items].map(i => i.id)).size === 23, JSON.stringify([short.total, p1.items.length, p2]).slice(0, 400));
  check(P + 'l un des caractères % ou _ se cherche tel quel', await n('zzpagination%numéro') === 0 && await n('zz_agination') === 0, '');
  const codes = [];
  for (const query of [{ q: W, type: 'users' }, { q: W, status: 'x' }, { q: W, days: '1' }, { q: W, source: '__proto__' }, { q: 'a' }]) { const y = await req('GET', '/api/search/results', { sid: sessions.RS, query }); codes.push(y.status, y.body.groups?.length ?? '-'); }
  check(P + 'filtre inconnu refusé, recherche trop courte vide', codes.join() === '400,-,400,-,400,-,400,-,200,0', codes.join());

  // A space too big to read every subject in time: the index, with the same rights
  {
    const E = app('./utils/globalSearch'), seenBy = { view: true, guildId: G, vis: { sql: 'tickets.deleted_at IS NULL AND tickets.visibility_grade_id IS NULL', params: [] }, visT: { sql: 't.visibility_grade_id IS NULL', params: [] }, faqFilter: { sql: '1=1', params: [] }, objectTypes: [], fields: [] };
    let stopped = 0;
    const slow = (sql, params) => (/FROM tickets WHERE/.test(sql) && /subject LIKE/.test(sql) ? (stopped++, Promise.reject(Object.assign(new Error('max_statement_time'), { errno: 1969 }))) : db(sql, params));
    const big = g(await E.find(slow, W, seenBy, { types: ['tickets'] }), 'tickets'), byNumber = g(await E.find(slow, `#${seen}`, seenBy, { types: ['tickets'] }), 'tickets');
    check(P + 'lecture trop longue : reprise par l index, mêmes droits', stopped === 2 && !big.broad && big.items.map(i => i.id).sort().join() === [seen, old].sort().join() && byNumber.items[0]?.id === seen, JSON.stringify([stopped, big, byNumber]));
    const never = (sql, params) => (/max_statement_time/.test(sql) ? Promise.reject(Object.assign(new Error('max_statement_time'), { errno: 1969 })) : db(sql, params));
    const none = await E.find(never, W, seenBy);
    check(P + 'trop de résultats : dit par type, sans erreur', none.groups.find(y => y.type === 'messages').broad && none.groups.find(y => y.type === 'tickets').broad, JSON.stringify(none).slice(0, 400));
  }

  // A typing mistake: only words the person sees are proposed
  r = await s('zzquetzla');
  check(P + 'faute de frappe corrigée, et dite', r.corrected === W && total(r, 'tickets') === 2 && !(await s('zzquetzla', { exact: 1 })).corrected, JSON.stringify([r.corrected, r.groups?.map(y => y.total)]));
  r = await s('zzfantomme');
  check(P + 'un mot d un ticket caché n est jamais proposé', !r.corrected && r.groups.every(y => y.total === 0) && (await f('zzfantomme')).corrected === 'zzfantome', JSON.stringify(r).slice(0, 400));

  // The pickers (GET /api/search) use the same engine, their answer is what it was
  r = (await req('GET', '/api/search', { sid: sessions.RS, query: { q: W } })).body;
  check(P + 'GET /api/search inchangé : ses listes, articles pour qui les gère', Object.keys(r).join() === 'tickets,articles,organizations,assets,objects' && r.tickets.length === 2 && r.articles.length === 0 && Object.keys(r.tickets[0]).join() === 'id,subject,status,owner_tag' && r.assets[0].serial === 'ZZ-SN-2100', JSON.stringify(r).slice(0, 700));

  // Last searches: mine alone, erased one by one or all
  const rec = (method, who, body) => req(method, '/api/search/recent', { sid: sessions[who], ...(body ? { body } : {}) });
  for (let i = 0; i < 12; i++) await rec('POST', 'RS', { q: `recherche ${i}` });
  await rec('POST', 'RS', { q: '  Recherche   5 ' });
  r = (await rec('GET', 'RS')).body;
  check(P + 'dix dernières, la plus récente d abord, sans doublon', r.length === 10 && r[0] === 'Recherche 5' && r.filter(q => /^recherche 5$/i.test(q)).length === 1 && !r.includes('recherche 1'), JSON.stringify(r));
  check(P + 'celles d un autre ne se lisent pas', (await rec('GET', 'RX')).body.length === 0 && (await rec('GET', 'RF')).body.every(q => !/^recherche \d/i.test(q)), '');
  await rec('POST', 'RX', { q: 'à moi' });
  r = (await rec('DELETE', 'RS', { q: 'Recherche 5' })).body;
  check(P + 'une effacée', r.length === 9 && !r.includes('Recherche 5'), JSON.stringify(r));
  r = (await rec('DELETE', 'RS')).body;
  check(P + 'toutes effacées, les miennes seulement', r.length === 0 && (await rec('GET', 'RX')).body.join() === 'à moi', JSON.stringify(r));
  check(P + 'rien n est gardé dans la démonstration, trop court refusé', (await rec('POST', 'RD', { q: 'visiteur' })).status !== 500 && (await rec('GET', 'RX')).body.join() === 'à moi' && (await rec('POST', 'RS', { q: 'a' })).status === 400, '');

  await db('DELETE FROM recent_searches WHERE user_id IN (?)', [[S, X]]);
  await db('DELETE FROM custom_objects WHERE type_id IN (?)', [types.map(t => t.id)]); await db('DELETE FROM object_types WHERE id IN (?)', [types.map(t => t.id)]);
  await db('DELETE FROM assets WHERE id = ?', [asset]); await db('DELETE FROM asset_types WHERE id = ?', [type]);
  await db('DELETE FROM faq_entries WHERE id IN (?)', [[a1, a2, a3, a4]]);
  await db('DELETE FROM tickets WHERE id IN (?)', [ids]);
  await db('DELETE FROM ticket_fields WHERE id IN (?)', [[open, reserved]]);
  await db('DELETE FROM contact_identities WHERE contact_id IN (?)', [[c1, c2]]); await db('DELETE FROM contacts WHERE id IN (?)', [[c1, c2]]);
  await db('DELETE FROM organizations WHERE id = ?', [org]);
  await db('DELETE FROM teams WHERE id IN (?)', [[team, other]]);
  await db('DELETE FROM user_grades WHERE user_id = ?', [S]); await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[S, X]]);
  await db('DELETE FROM grade_permissions WHERE grade_id = ?', [grade]); await db('DELETE FROM grades WHERE id IN (?)', [[grade, hidden]]);
  await db('UPDATE guild_config SET assets_enabled = ? WHERE id = 1', [cfg.assets_enabled]);
};
