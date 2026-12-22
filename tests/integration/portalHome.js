// Home page of the member space (v14, utils/portalHome.js): through the real routes of the team and of the member.
module.exports.testPortalHome = async function testPortalHome({ check, req, app, db, G, sessions, redis, mkSession }) {
  const P = 'accueil client v14: ';
  const F = '100000000000000001', S = '100000000000000781', M1 = '200000000000000781', M2 = '200000000000000782', M3 = '200000000000000783';
  const H = app('./utils/portalHome'), Transfer = app('./utils/configTransfer');
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  let r;
  const [cfg0] = await db('SELECT member_portal_enabled, status_page_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET member_portal_enabled = 1, status_page_enabled = 1 WHERE id = 1');
  const g = (await db("INSERT INTO grades (name) VALUES ('Accueil lecture')")).insertId;
  await db("INSERT INTO grade_permissions VALUES (?, 'view_tickets')", [g]);
  await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'ph1', 'support')", [S]);
  await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [S, g]);
  await mkSession('PHF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('PHS', { user: { id: S, username: 'ph1', role: 'support' }, currentGuildId: G });
  // M1: a subsidiary of a group · M2: another organisation · M3: none
  const mkOrg = async (name, parent = null) => (await db('INSERT INTO organizations (name, parent_id) VALUES (?, ?)', [name, parent])).insertId;
  const group = await mkOrg('Accueil Groupe'), sub = await mkOrg('Accueil Filiale', group), other = await mkOrg('Accueil Autre');
  for (const [m, org] of [[M1, sub], [M2, other], [M3, null]]) {
    const id = (await db('INSERT INTO contacts (display_name, organization_id) VALUES (?, ?)', [`Client ${m.slice(-1)}`, org])).insertId;
    await db("INSERT INTO contact_identities (value, contact_id, kind) VALUES (?, ?, 'discord')", [m, id]);
    await redis.set(`memberguilds:${m}`, JSON.stringify([{ id: G, name: 'G' }])); // which spaces a member sees is checked elsewhere
    await mkSession(`PH${m.slice(-1)}`, { member: { id: m, username: `client${m.slice(-1)}`, avatar: null } });
  }
  const as = who => (method, path, body, query) => req(method, path, { sid: sessions[who], body, query });
  const f = as('PHF'), s = as('PHS');
  const home = async n => { const x = await as(`PH${n}`)('GET', `/api/member/guilds/${G}/home`); return x.status === 200 ? x.body.home : { status: x.status }; };
  const put = (body, org) => f('PUT', '/api/portal-home', body, org ? { org } : undefined);
  const text = t => ({ enabled: true, page: { blocks: [{ type: 'text', title: t, text: t }] } });
  const titleOf = h => h?.page?.blocks[0]?.title ?? null;

  // ── Rights, and nothing before a page is turned on ──
  const denied = [(await s('GET', '/api/portal-home')).status, (await s('PUT', '/api/portal-home', text('x'))).status, (await s('DELETE', '/api/portal-home')).status, (await as('PH1')('GET', '/api/portal-home')).status, (await req('GET', `/api/member/guilds/${G}/home`)).status];
  check(P + 'réglée par qui gère les paramètres seulement ; un client doit être connecté', JSON.stringify(denied) === JSON.stringify([403, 403, 403, 401, 401]), JSON.stringify(denied));
  const none = await home(1);
  r = await f('GET', '/api/portal-home', undefined, { lang: 'de' });
  check(P + 'sans page en ligne, la liste des tickets reste ; un modèle de départ est proposé dans la langue demandée', none === null && r.status === 200 && r.body.home === null && r.body.starter.blocks.map(b => b.type).join() === 'banner,search,services,tickets,articles' && /helfen/.test(r.body.starter.blocks[0].title), JSON.stringify([none, r.body]).slice(0, 900));
  const draft = await put({ enabled: false, page: r.body.starter }), hiddenDraft = await home(1);
  const empty = await put({ enabled: true, page: { blocks: [] } });
  check(P + 'un brouillon n est pas montré ; une page vide ne se met pas en ligne', draft.status === 200 && draft.body.home.enabled === false && draft.body.home.page.blocks.length === 5 && hiddenDraft === null && empty.status === 400, JSON.stringify([draft.status, hiddenDraft, empty.body]));

  // ── What is refused, what is cleaned ──
  const bad = [];
  for (const blocks of [[{ type: 'html', html: '<b>' }], [{ type: 'constructor' }], [{ type: 'banner', image: 'data:image/svg+xml;base64,PHN2Zz4=' }], [{ type: 'banner', image: 'data:image/png;base64,PHN2Zz4=' }], [{ type: 'banner', image: 'https://exemple.test/x.png' }],
    [{ type: 'banner', to: 'javascript:alert(1)' }], [{ type: 'links', items: [{ label: 'a', to: 'http://exemple.test' }] }], [{ type: 'links', items: [{ label: '', to: 'https://exemple.test' }] }], [{ type: 'links', items: [{ label: 'a', to: 'https://u:p@exemple.test' }] }],
    Array.from({ length: 21 }, () => ({ type: 'text', text: 'x' })), Array.from({ length: 4 }, () => ({ type: 'banner', image: PNG })), 'x', null]) bad.push((await put({ enabled: true, page: { blocks } })).status);
  bad.push((await put({ enabled: true })).status, (await put(text('x'), 999999)).status, (await put(text('x'), '1 OR 1')).status);
  check(P + 'bloc inconnu, fausse image, adresse dangereuse, trop de blocs : refusés', bad.slice(0, 14).every(x => x === 400) && bad[14] === 404 && bad[15] === 404, JSON.stringify(bad));
  r = await put({ enabled: true, page: { width: 'x', extra: 1, blocks: [
    { id: 'a', type: 'banner', title: '  Bon\njour  ', text: '<script>x</script>', image: PNG, color: 'red', size: 'huge', to: 'service:12', onclick: 'x' },
    { id: 'a', type: 'services', ids: [3, 3, -1, 'x', 4], columns: 99 }, { type: 'links', items: [{ label: 'Aide', to: 'help' }, { label: 'Site', to: 'https://exemple.test/a', description: 'd' }] }] } });
  const page = (await home(1))?.page, [b1, b2, b3] = page?.blocks || [];
  check(P + 'le client reçoit une page complète et propre', r.status === 200 && page.width === 'normal' && !('extra' in page) && b1.title === 'Bon jour' && b1.image === PNG && b1.color === null && b1.size === 'medium' && b1.to === 'service:12' && !('onclick' in b1)
    && b2.id !== b1.id && b2.ids.join() === '3,4' && b2.columns === 4 && b3.items.map(i => i.to).join() === 'help,https://exemple.test/a', JSON.stringify(page));
  await db('UPDATE portal_homes SET page = ? WHERE organization_id = 0', [JSON.stringify({ blocks: [{ type: 'banner', title: 'ok', to: 'javascript:alert(1)', image: 'https://x.test/a.png' }, { type: 'links', items: [{ label: 'x', to: 'javascript:alert(1)' }] }, { type: 'script' }] })]);
  const dirty = await home(1);
  check(P + 'une page abîmée en base est nettoyée avant d être montrée', dirty.page.blocks.length === 2 && dirty.page.blocks[0].to === 'new' && dirty.page.blocks[0].image === null && dirty.page.blocks[1].items.length === 0, JSON.stringify(dirty));

  // ── Whose page: the organisation, its parent, the space ──
  await put(text('Espace'));
  const s1 = [titleOf(await home(1)), titleOf(await home(2)), titleOf(await home(3))];
  await put(text('Groupe'), group);
  const s2 = [titleOf(await home(1)), titleOf(await home(2)), titleOf(await home(3))];
  await put(text('Filiale'), sub);
  const s3 = [titleOf(await home(1)), titleOf(await home(2)), titleOf(await home(3))];
  await put({ ...text('Filiale'), enabled: false }, sub);
  const s4 = titleOf(await home(1));
  check(P + 'page de l organisation, sinon de sa maison mère, sinon de l espace ; jamais celle d une autre', s1.join() === 'Espace,Espace,Espace' && s2.join() === 'Groupe,Espace,Espace' && s3.join() === 'Filiale,Espace,Espace' && s4 === 'Groupe', JSON.stringify([s1, s2, s3, s4]));
  r = await f('GET', '/api/portal-home', undefined, { org: sub });
  check(P + 'l éditeur connaît les pages propres aux organisations', r.body.pages.length === 3 && r.body.home.enabled === false && r.body.pages.find(p => p.organizationId === group)?.enabled === true, JSON.stringify(r.body.pages));
  await f('DELETE', '/api/portal-home', undefined, { org: sub });
  const [{ n: left }] = await db('SELECT COUNT(*) AS n FROM portal_homes WHERE organization_id = ?', [sub]);
  await app('./utils/organizations').deleteOrg(db, group);
  const [{ n: gone }] = await db('SELECT COUNT(*) AS n FROM portal_homes WHERE organization_id = ?', [group]);
  check(P + 'page retirée, ou partie avec son organisation', Number(left) === 0 && Number(gone) === 0 && titleOf(await home(1)) === 'Espace', JSON.stringify([left, gone]));
  const [log] = await db("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'portal_home'").catch(e => [{ n: e.message }]);
  check(P + 'chaque changement est au journal, un refus n y est pas', Number(log.n) === 7, JSON.stringify(log));

  // ── What the preview offers is what this organisation may see ──
  const svc = async (name, orgs) => (await db('INSERT INTO catalog_services (name, active, fields, organization_ids) VALUES (?, 1, "[]", ?)', [name, orgs ? JSON.stringify(orgs) : null])).insertId;
  const open = await svc('Accueil ouvert', null), kept = await svc('Accueil réservé', [other]);
  const art = async (question, visibility, org = null) => (await db("INSERT INTO faq_entries (question, answer, keywords, visibility, organization_id) VALUES (?, 'x', '', ?, ?)", [question, visibility, org])).insertId;
  await art('Accueil article membres', 'members'); await art('Accueil article interne', 'staff'); await art('Accueil article autre', 'organization', other);
  const seen = async org => { const x = (await f('GET', '/api/portal-home', undefined, org ? { org } : undefined)).body; return [x.services.some(y => y.id === open), x.services.some(y => y.id === kept), ...['membres', 'interne', 'autre'].map(n => x.articles.some(a => a.question === `Accueil article ${n}`))]; };
  const all = await seen(), forOther = await seen(other);
  check(P + 'aperçu : services et articles de cette organisation, jamais les articles internes', all.join() === 'true,false,true,false,false' && forOther.join() === 'true,true,true,false,true', JSON.stringify([all, forOther]));

  // ── State of the services ──
  const comp = (await db("INSERT INTO status_components (name, status) VALUES ('Accueil web', 'partial_outage')")).insertId;
  const before = await home(3);
  await put({ enabled: true, page: { blocks: [{ type: 'status' }] } });
  const st = await home(3);
  await db('UPDATE guild_config SET status_page_enabled = 0 WHERE id = 1');
  const off = await home(3);
  check(P + 'état des services joint seulement s il est affiché et publié', !('status' in before) && st.status.components.some(c => c.name === 'Accueil web' && c.status === 'partial_outage') && ['partial_outage', 'major_outage'].includes(st.status.status) && off.status === null, JSON.stringify([before, st, off]).slice(0, 900));

  // ── Configuration: services by name ──
  await put({ enabled: true, page: { blocks: [{ type: 'banner', title: 'B', button: 'Go', to: `service:${open}` }, { type: 'services', ids: [open, kept] }, { type: 'links', items: [{ label: 'S', to: `service:${kept}` }, { label: 'T', to: 'tickets' }] }] } });
  const file = JSON.parse(JSON.stringify(await Transfer.exportConfig(db)));
  const exported = JSON.stringify(file.homePages);
  await db('DELETE FROM catalog_services WHERE id = ?', [kept]);
  await db('DELETE FROM portal_homes');
  const report = await Transfer.importConfig(db, { format: file.format, version: file.version, homePages: file.homePages }, { applyConfig: async () => ({ ok: true, count: 0 }) }).catch(e => e.message);
  const back = await H.get(db, H.SPACE);
  check(P + 'exportée et importée par nom de service, sans ceux qui n existent plus', exported.includes('service:Accueil ouvert') && back?.enabled && back.page.blocks[0].to === `service:${open}` && back.page.blocks[1].ids.join() === String(open) && back.page.blocks[2].items.map(i => i.to).join() === 'tickets', JSON.stringify([exported, report, back]).slice(0, 1200));
  // A file with pictures passes the import, and only there
  const heavy = 'x'.repeat(900_000);
  const sizes = [(await f('POST', '/api/config/import', { data: { heavy } })).status, (await f('PATCH', '/api/config', { heavy })).status];
  check(P + 'un import avec des images est lu ; les autres réglages gardent leur limite', sizes[0] === 400 && sizes[1] === 413, JSON.stringify(sizes));
  await db('DELETE FROM catalog_services WHERE id = ?', [open]);
  await db('DELETE FROM portal_homes');
  await Transfer.importConfig(db, { format: file.format, version: file.version, homePages: file.homePages }, { applyConfig: async () => ({ ok: true, count: 0 }) }).catch(() => null);
  const lost = await H.get(db, H.SPACE);
  check(P + 'un choix de services dont aucun n existe ici ne devient pas « tous »', lost?.page.blocks.map(b => b.type).join() === 'banner,links' && lost.page.blocks[0].to === 'new', JSON.stringify(lost));

  await redis.del(...[M1, M2, M3].map(m => `memberguilds:${m}`));
  await db('DELETE FROM portal_homes');
  await db('DELETE FROM status_components WHERE id = ?', [comp]);
  await db("DELETE FROM faq_entries WHERE question LIKE 'Accueil article%'");
  await db('DELETE ci, c FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id WHERE ci.value IN (?)', [[M1, M2, M3]]);
  await db('DELETE FROM organizations WHERE id IN (?)', [[sub, other]]);
  await db('DELETE FROM user_grades WHERE user_id = ?', [S]); await db('DELETE FROM dashboard_users WHERE user_id = ?', [S]);
  await db('DELETE FROM grade_permissions WHERE grade_id = ?', [g]); await db('DELETE FROM grades WHERE id = ?', [g]);
  await db('UPDATE guild_config SET member_portal_enabled = ?, status_page_enabled = ? WHERE id = 1', [cfg0.member_portal_enabled, cfg0.status_page_enabled]);
};
