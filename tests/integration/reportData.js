// Read-only feed for Power BI and Excel (v14.5, web/routes/odata.js), the SQL views (scripts/bi-views.js)
// and the tickets behind a figure of the reports (utils/drill.js)
module.exports.testReportData = async function testReportData({ check, req, app, db, G, sessions, mkSession }) {
  const P = 'données v14.5: ', C = 'chiffres v14.5: ';
  const F = '100000000000000001', S = '100000000000000094';
  await mkSession('RDF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'Lecteur chiffres', 'support') ON DUPLICATE KEY UPDATE role = 'support'", [S]);
  const grade = (await db("INSERT INTO grades (name) VALUES ('Chiffres')")).insertId;
  for (const p of ['view_tickets', 'view_analytics']) await db('INSERT INTO grade_permissions VALUES (?, ?)', [grade, p]);
  await db("INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, 'x', 'x')", [S, grade]);
  await mkSession('RDS', { user: { id: S, username: 'Lecteur chiffres', role: 'support' }, currentGuildId: G });
  const f = (p, query) => req('GET', p, { sid: sessions.RDF, query }), s = (p, query) => req('GET', p, { sid: sessions.RDS, query });
  let r;

  // ── Tickets to count ──
  const team = (await db("INSERT INTO teams (name) VALUES ('Équipe chiffres')")).insertId;
  const mk = async (subject, x = {}) => (await db(`INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, team_id, visibility_grade_id, created_at, first_response_at, closed_at, tto_due_at, deleted_at, merged_into)
    VALUES ('mail:secretclient', 'client-secret@x.test', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [`db-bi-${Math.random().toString(36).slice(2, 11)}`, x.closed ? 'closed' : 'open', subject, team, x.grade ?? null,
    x.at || new Date(), x.first || null, x.closed || null, x.due || null, x.deleted || null, x.merged || null])).insertId;
  const now = Date.now(), h = n => new Date(now - n * 3600000);
  const A = await mk('BI › Un', { at: h(5), first: h(4), closed: h(1), due: h(4.5) });
  const B = await mk('BI › Deux', { at: h(3), first: h(2.9), due: h(1) });
  const secret = await mk('BI › Secret', { grade: -1 }), binned = await mk('BI › Corbeille', { deleted: new Date(), closed: h(1) }), merged = await mk('BI › Fusionné', { merged: A, closed: h(1) });
  const graded = await mk('BI › Réservé', { grade: (await db("INSERT INTO grades (name) VALUES ('Autre grade chiffres')")).insertId });
  await db("INSERT INTO ticket_ratings (ticket_id, owner_id, rating) VALUES (?, 'mail:secretclient', 4)", [A]);
  const field = (await db("INSERT INTO ticket_fields (label, type) VALUES ('Site BI', 'text')")).insertId, hiddenField = (await db("INSERT INTO ticket_fields (label, type, view_access) VALUES ('Marge BI', 'text', 'founders')")).insertId;
  await db('INSERT INTO ticket_field_values (ticket_id, field_id, value) VALUES (?, ?, ?), (?, ?, ?)', [A, field, 'Lyon', A, hiddenField, 'MARGE-SECRETE']);

  // ── The feed: who may read ──
  await db('UPDATE guild_config SET api_keys_enabled = 1 WHERE id = 1');
  const key = async permissions => (await req('POST', '/api/api-keys', { sid: sessions.RDF, body: { name: 'BI', permissions } })).body.key;
  const good = await key(['read_reports']), other = await key(['read_tickets', 'read_stats']);
  const basic = k => ({ Authorization: 'Basic ' + Buffer.from(`datick:${k}`).toString('base64') });
  const od = (p, headers = basic(good), method = 'GET') => req(method, '/api/odata' + p, { headers });
  const none = await od('/tickets', {}), wrong = await od('/tickets', basic('tb_' + G + '_' + '0'.repeat(64))), noPerm = await od('/tickets', basic(other)), session = await f('/api/odata/tickets');
  check(P + 'sans clé, fausse clé, session du dashboard : refusés, avec de quoi demander la clé', [none, wrong, session].every(x => x.status === 401 && /^Basic /.test(x.headers['www-authenticate'] || '')) && noPerm.status === 403, JSON.stringify([none.status, wrong.status, session.status, noPerm.status]));
  check(P + 'la clé des rapports ne lit rien d autre', (await req('GET', '/api/v3/tickets', { headers: { Authorization: `Bearer ${good}` } })).status === 403);
  const writes = await Promise.all(['POST', 'PUT', 'PATCH', 'DELETE'].map(m => req(m, '/api/odata/tickets', { headers: { ...basic(good), 'X-Requested-With': 'XMLHttpRequest' } })));
  check(P + 'aucune écriture', writes.every(x => x.status === 405), writes.map(x => x.status).join());

  // ── The feed: what it says ──
  const service = await od('/'), meta = await od('/$metadata');
  const { TABLES } = app('./utils/biData');
  check(P + 'liste des tables et description lisibles par Power BI', service.body.value?.length === Object.keys(TABLES).length && /<EntityType Name="tickets"><Key><PropertyRef Name="id"\/>/.test(meta.body) && /Type="Edm.DateTimeOffset"/.test(meta.body) && /xml/.test(meta.headers['content-type']) && meta.headers['odata-version'] === '4.0');
  const every = await Promise.all(Object.entries(TABLES).map(async ([t, d]) => { const x = await od('/' + t); const row = x.body.value?.[0]; return x.status === 200 && Array.isArray(x.body.value) && (!row || Object.keys(row).join() === d.columns.map(c => c[0]).join()) ? null : [t, x.status]; }));
  check(P + 'chaque table se lit, avec ses colonnes annoncées', every.every(x => !x), JSON.stringify(every.filter(Boolean)));
  const only = `$filter=team_id eq ${team}`.replace(/ /g, '%20');
  r = await od(`/tickets?${only}&$count=true`);
  const rows = r.body.value || [], a = rows.find(x => x.id === A);
  check(P + 'ni confidentiel, ni corbeille, ni fusionné', rows.map(x => x.id).join() === [A, B, graded].join() && r.body['@odata.count'] === 3 && ![secret, binned, merged].some(x => rows.some(y => y.id === x)), JSON.stringify(rows.map(x => x.id)));
  check(P + 'durées, note, catégorie et dates', a?.first_response_minutes === 60 && a.resolution_minutes === 240 && a.rating === 4 && a.category === 'BI' && a.channel === 'email' && a.created_at.endsWith('Z') && a.organization_id === null, JSON.stringify(a));
  const all = JSON.stringify(await Promise.all(Object.keys(TABLES).map(async t => (await od(`/${t}`)).body)));
  check(P + 'rien du demandeur, ni d un champ restreint', !/secretclient|client-secret/.test(all) && !all.includes('MARGE-SECRETE') && all.includes('Lyon'));

  // ── The feed: what the tools ask ──
  const q = async (table, params) => od(`/${table}?` + Object.entries(params).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&'));
  const T = `team_id eq ${team}`;
  const ids = async params => (await q('tickets', params)).body.value?.map(x => x.id).join();
  check(P + 'filtre : période, texte, vide, ou, sauf', await ids({ $filter: `${T} and created_at ge ${h(4).toISOString()} and created_at lt ${h(1).toISOString()}` }) === String(B)
    && await ids({ $filter: `${T} and subject eq 'BI › Un'` }) === String(A) && await ids({ $filter: `${T} and closed_at ne null` }) === String(A)
    && await ids({ $filter: `(id eq ${A} or id eq ${B}) and not (status eq 'closed')` }) === String(B) && await ids({ $filter: `${T} and status ne 'closed'` }) === [B, graded].join());
  check(P + 'colonnes, tri, début et nombre', JSON.stringify((await q('tickets', { $filter: T, $select: 'subject,id', $orderby: 'id desc', $top: '1', $skip: '1' })).body.value) === JSON.stringify([{ subject: 'BI › Deux', id: B }])
    && (await od(`/tickets/$count?${only}`)).body === 3);
  const bad = [];
  for (const p of [{ $filter: "id eq 1; DROP TABLE tickets" }, { $filter: "owner_id eq 'x'" }, { $filter: "id eq 'x'" }, { $filter: '(id eq 1' }, { $filter: "contains(subject,'x')" }, { $filter: 'constructor eq 1' }, { $select: 'id,owner_tag' }, { $orderby: 'id desc, (select 1)' }, { $top: '-1' }, { $skiptoken: 'x', $orderby: 'id' }]) bad.push((await q('tickets', p)).status);
  check(P + 'demande invalide ou colonne inconnue : 400, sans erreur du serveur', bad.every(x => x === 400) && (await q('tickets', { $expand: 'team' })).status === 501 && (await od('/audit_log')).status === 404 && (await od('/constructor')).status === 404, bad.join());
  // Pages: a small one, then the links followed to the end
  const Bi = app('./utils/biData');
  const total = await Bi.count(db, 'tickets');
  const pages = [];
  let after = null;
  for (let i = 0; i < 1000; i++) { const page = await Bi.read(db, 'tickets', { limit: 50, after }); if (!page.length) break; pages.push(...page.map(x => x.key)); after = page[page.length - 1].key; }
  check(P + 'page après page : chaque ticket une fois', pages.length === total && new Set(pages).size === total, `${pages.length} / ${total}`);
  const csv = await q('tickets', { $filter: T, $format: 'csv', $select: 'id,subject' });
  check(P + 'le même en CSV', /text\/csv/.test(csv.headers['content-type']) && String(csv.body).split('\r\n').length === 4 && String(csv.body).includes(`${A},`), String(csv.body).slice(0, 200));

  // ── The SQL views, for Metabase and the others ──
  const { execFileSync } = require('child_process');
  const sql = execFileSync(process.execPath, [require('path').join(__dirname, '../../scripts/bi-views.js'), G], { encoding: 'utf8' });
  check(P + 'vues SQL : une base à part, un utilisateur qui ne lit qu elle', /CREATE DATABASE IF NOT EXISTS `datick_bi_\d+`/.test(sql) && /GRANT SELECT ON `datick\\_bi\\_\d+`\.\* TO/.test(sql) && (sql.match(/GRANT/g) || []).length === 1 && (sql.match(/CREATE OR REPLACE SQL SECURITY DEFINER VIEW/g) || []).length === Object.keys(TABLES).length);
  // The test's user has no right to create that database: the views are created in the space's own, under another name
  const views = Bi.viewsSql(`ticketbot_guild_${G}`, `ticketbot_guild_${G}`).map(x => x.replace(/(VIEW `[^`]+`\.`)(\w+)`/, '$1bi_$2`').replace(/;$/, ''));
  const broken = [];
  for (const v of views) await db(v).catch(e => broken.push(e.message.slice(0, 200)));
  const viaView = broken.length ? [] : await db('SELECT id, first_response_minutes FROM bi_tickets WHERE team_id = ? ORDER BY id', [team]);
  check(P + 'chaque vue se crée et donne les mêmes lignes que le flux', !broken.length && viaView.map(x => x.id).join() === [A, B, graded].join() && Number(viaView[0].first_response_minutes) === 60, JSON.stringify(broken));
  for (const t of Object.keys(TABLES)) await db(`DROP VIEW IF EXISTS bi_${t}`);
  let refused = 0;
  for (const args of [[], ['1; DROP'], [G, "x' OR 1"]]) try { execFileSync(process.execPath, [require('path').join(__dirname, '../../scripts/bi-views.js'), ...args], { stdio: 'pipe' }); } catch { refused++; }
  check(P + 'identifiant ou mot de passe douteux : refusé', refused === 3);

  // ── The tickets behind a figure ──
  const behind = async (query, who = f) => { const x = await who('/api/analytics/tickets', query); return x.status === 200 ? x.body.tickets.map(t => t.id).sort((x1, y) => x1 - y).join() : x.status; };
  const cell = { kind: 'cell', rows: 'team', row: String(team), days: 1 };
  const table = (await f('/api/analytics/builder', { rows: 'team', measures: 'opened,closed,stillOpen,avgRating,ttoMetPct', days: 1 })).body.lines.find(l => l.key === String(team)).total;
  const lists = {};
  for (const m of ['opened', 'closed', 'stillOpen', 'avgRating', 'ttoMetPct']) lists[m] = await behind({ ...cell, measure: m });
  // A founder sees the restricted and confidential ones in the figures: the list says the same
  const len = v => (v ? String(v).split(',').length : 0);
  check(C + 'une case du tableau ouvre exactement ses tickets', len(lists.opened) === table.opened && len(lists.closed) === table.closed && len(lists.stillOpen) === table.stillOpen && lists.avgRating === String(A) && table.ttoMetPct === 50 && lists.ttoMetPct === String(A), JSON.stringify([table, lists]));
  const cross = (await f('/api/analytics/builder', { rows: 'team', cols: 'status', measures: 'opened', days: 1 })).body;
  const line = cross.lines.find(l => l.key === String(team));
  check(C + 'tableau croisé : ligne et colonne', len(await behind({ ...cell, cols: 'status', col: 'closed', measure: 'opened' })) === line.cells.closed.opened && len(await behind({ kind: 'cell', rows: 'team', cols: 'status', col: 'closed', measure: 'opened', days: 1 })) === Math.min(200, cross.grand.cells.closed.opened), JSON.stringify(line.cells));
  const seen = await behind({ ...cell, measure: 'opened' }, s);
  check(C + 'jamais un ticket que la personne ne voit pas', !String(seen).split(',').some(x => [secret, graded].includes(Number(x))) && String(seen).split(',').includes(String(A)), String(seen));
  const day = (await db("SELECT DATE_FORMAT(closed_at, '%Y-%m-%d') AS d, HOUR(created_at) AS h FROM tickets WHERE id = ?", [A]))[0];
  check(C + 'jour, heure, sujet', String(await behind({ kind: 'day', day: day.d, event: 'closed' })).split(',').includes(String(A)) && String(await behind({ kind: 'hour', hour: day.h, days: 1 })).split(',').includes(String(A))
    && await behind({ kind: 'subject', key: 'BI › Deux', days: 1 }) === String(B));
  const cmp = (await f('/api/analytics/compare', { period: '30d' })).body.current;
  const cmpList = async event => (await f('/api/analytics/tickets', { kind: 'compare', period: '30d', event })).body.total;
  check(C + 'comparaison : reçus, fermés et réouverts', await cmpList('opened') === cmp.opened && await cmpList('closed') === cmp.closed && await cmpList('reopened') === cmp.reopened, JSON.stringify(cmp));
  await db("INSERT INTO audit_log (actor_id, actor_tag, action, ticket_id, created_at) VALUES (?, 'F', 'ticket_close', ?, ?), (?, 'F', 'ticket_reopen', ?, ?)", [F, A, h(0.9), F, A, h(0.8)]);
  check(C + 'réouvertures : par sujet et par personne', await behind({ kind: 'reopens', by: 'subject', key: 'BI › Un', event: 'reopened', days: 1 }) === String(A) && String(await behind({ kind: 'reopens', by: 'agent', key: F, event: 'reopened', days: 1 })).split(',').includes(String(A)));
  check(C + 'les fermetures d une autre personne : pas sans la permission', await behind({ kind: 'reopens', by: 'agent', key: F, event: 'closures', days: 1 }, s) === 403);
  const odd = [];
  for (const x of [{}, { kind: 'cell', rows: 'x', measure: 'opened' }, { kind: 'cell', rows: 'team', measure: 'constructor' }, { kind: 'day', day: '2026-99-99', event: 'opened' }, { kind: 'hour', hour: 'x' }, { kind: 'compare', event: 'x' }, { kind: 'reopens', by: 'x' }]) odd.push(await behind(x));
  check(C + 'demande invalide : 400', odd.every(x => x === 400), odd.join());

  await db('DELETE FROM api_keys WHERE name = ?', ['BI']);
};
