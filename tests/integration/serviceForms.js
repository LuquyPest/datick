// Richer forms of the catalogue (v14, utils/catalog.js): steps, new kinds of fields, conditions with
// several rules, no free message; and the page of the form deciding the same as the server.
module.exports.testServiceForms = async function testServiceForms({ check, req, app, db, G, sessions, redis, mkSession }) {
  const P = 'formulaires v14: ';
  const F = '100000000000000001', M = '200000000000000096', X = '200000000000000098';
  const C = app('./utils/catalog'), Transfer = app('./utils/configTransfer');
  const Page = await import('../../dashboard/src/utils/serviceForm.js');
  let r;
  const [cfg0] = await db('SELECT member_portal_enabled, max_tickets_per_day FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET member_portal_enabled = 1, max_tickets_per_day = 50 WHERE id = 1');
  await mkSession('SFF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await redis.set(`memberguilds:${M}`, JSON.stringify([{ id: G, name: 'G' }]));
  await mkSession('SFM', { member: { id: M, username: 'membre81', avatar: null } });
  const f = (method, path, body) => req(method, path, { sid: sessions.SFF, body }), m = (method, path, body) => req(method, path, { sid: sessions.SFM, body });
  const mkOrg = async name => (await db('INSERT INTO organizations (name) VALUES (?)', [name])).insertId;
  const org = await mkOrg('Forme SARL'), other = await mkOrg('Forme Autre');
  const contact = async (value, name, o) => { const id = (await db('INSERT INTO contacts (display_name, email, organization_id) VALUES (?, ?, ?)', [name, `${name.toLowerCase().replace(/\W/g, '')}@forme.test`, o])).insertId; await db("INSERT INTO contact_identities (value, contact_id, kind) VALUES (?, ?, 'discord')", [value, id]); return id; };
  const me = await contact(M, 'Forme Moi', org), mate = await contact('200000000000000097', 'Forme Collègue', org), stranger = await contact(X, 'Forme Étranger', other);

  // ── What a form accepts ──
  const base = [{ key: 'a', label: 'A', type: 'radio', choices: ['x', 'y'] }, { key: 'n', label: 'N', type: 'number' }, { key: 't', label: 'T', type: 'text' }, { key: 'i', label: 'I', type: 'info', help: 'lis' }];
  const field = (showIf, extra = {}) => [...base, { key: 'z', label: 'Z', type: 'text', showIf, ...extra }];
  const rules = (...l) => ({ match: 'any', rules: l });
  const bad = [
    field(rules({ key: 'i', op: 'filled' })), field(rules({ key: 'z', op: 'filled' })), field(rules({ key: 'a', op: 'gt', value: '1' })), field(rules({ key: 'a', op: 'is', value: 'w' })), field(rules({ key: 'n', op: 'gt', value: 'beaucoup' })),
    field(rules({ key: 't', op: 'constructor', value: '' })), field(rules(...Array.from({ length: 6 }, () => ({ key: 't', op: 'filled' })))), [{ label: 'M', type: 'multi', choices: ['seul'] }], Array.from({ length: 4 }, (_, i) => ({ key: `f${i}x`, label: 'F', type: 'file' })), Array.from({ length: 61 }, (_, i) => ({ key: `f${i}x`, label: 'F' })),
  ].map(l => C.cleanFields(l).error);
  check(P + 'conditions et champs mal formés refusés', bad.every(Boolean), JSON.stringify(bad));
  const kept = C.cleanFields(field({ key: 'a', equals: 'x' }, { default: 'd', help: 'aide' })).value, multi = C.cleanFields(field(rules({ key: 'a', op: 'not', value: 'x' }, { key: 'n', op: 'gt', value: '3' }))).value;
  check(P + 'une condition d avant garde sa forme ; une étiquette n est jamais obligatoire', JSON.stringify(kept[4].showIf) === '{"key":"a","equals":"x"}' && kept[4].default === 'd' && kept[4].help === 'aide' && multi[4].showIf.rules.length === 2
    && C.cleanFields([{ label: 'I', type: 'info', required: true }]).value[0].required === false, JSON.stringify([kept[4], multi[4]]));

  // ── The page and the server show the same fields ──
  const fields = C.cleanFields([
    { key: 'kind', label: 'Quoi', type: 'multi', choices: ['PC', 'Écran', 'Autre'] }, { key: 'n', label: 'Combien', type: 'number' }, { key: 'ok', label: 'Ok', type: 'checkbox' }, { key: 'txt', label: 'Texte', type: 'text' },
    { key: 's2', label: 'Étape PC', type: 'step', showIf: rules({ key: 'kind', op: 'is', value: 'PC' }, { key: 'n', op: 'gt', value: '10' }) },
    { key: 'pc', label: 'Modèle', type: 'text', required: true }, { key: 'pc2', label: 'Détail', type: 'text', showIf: { match: 'all', rules: [{ key: 'pc', op: 'contains', value: 'think' }, { key: 'ok', op: 'is', value: 'oui' }] } },
    { key: 's3', label: 'Fin', type: 'step' }, { key: 'e', label: 'E', type: 'text', showIf: rules({ key: 'txt', op: 'empty' }) }, { key: 'd', label: 'D', type: 'text', showIf: rules({ key: 'pc2', op: 'empty' }) }, { key: 'l', label: 'L', type: 'text', showIf: rules({ key: 'n', op: 'lt', value: '2,5' }) }, { key: 'v', label: 'V', type: 'text', showIf: rules({ key: 'kind', op: 'not', value: 'Autre' }) },
  ]).value;
  const cases = [];
  for (const kind of [undefined, ['PC'], ['Écran', 'Autre'], 'PC']) for (const n of ['', '2', '2.4', '11']) for (const ok of [undefined, true, 'true']) for (const txt of ['', 'a']) for (const pc of ['', 'ThinkPad']) cases.push({ kind, n, ok, txt, pc });
  const visible = (fn, a) => fields.filter(x => fn(x, a, fields)).map(x => x.key).join();
  const differ = cases.filter(a => visible(C.shown, a) !== visible(Page.shownField, a));
  check(P + 'le serveur et la page montrent les mêmes champs', differ.length === 0 && new Set(cases.map(a => visible(C.shown, a))).size > 10, JSON.stringify(differ.slice(0, 3)));
  const at = a => visible(C.shown, a);
  check(P + '« et », « ou », contient, plus grand, vide ; une étape cachée cache ses champs, et un champ caché n ouvre rien', at({ kind: ['Écran'] }) === 'kind,n,ok,txt,s3,e,v' && at({ n: '11', txt: 'a' }) === 'kind,n,ok,txt,s2,pc,s3,v'
    && at({ kind: ['PC', 'Autre'], ok: true, pc: 'ThinkPad', txt: 'a' }) === 'kind,n,ok,txt,s2,pc,pc2,s3,d' && at({ kind: ['Écran'], pc: 'ThinkPad', ok: true, n: '2,4', txt: 'a' }) === 'kind,n,ok,txt,s3,l,v', JSON.stringify([at({ kind: ['Écran'] }), at({ n: '11', txt: 'a' }), at({ kind: ['PC', 'Autre'], ok: true, pc: 'ThinkPad', txt: 'a' }), at({ kind: ['Écran'], pc: 'ThinkPad', ok: true, n: '2,4', txt: 'a' })]));
  const screens = Page.screensOf(fields, { kind: ['PC'] });
  check(P + 'une étape fait un écran', screens.map(x => x.step?.key || '-').join() === '-,s2,s3' && screens[1].fields.map(x => x.key).join() === 'pc', JSON.stringify(screens).slice(0, 300));

  // ── Answers ──
  const one = (type, extra = {}) => ({ fields: C.cleanFields([{ key: 'q', label: 'Q', type, required: true, ...extra }]).value });
  const why = (type, v, extra, own) => C.checkAnswers(one(type, extra), { q: v }, own).error?.reason || C.checkAnswers(one(type, extra), { q: v }, own).value[0].text;
  const ch = { choices: ['x', 'y', 'z'] }, own = { people: [{ id: 5, name: 'Léa' }], assets: [{ id: 7, name: 'PC-7' }] };
  const got = [why('radio', 'x', ch), why('radio', 'w', ch), why('multi', ['z', 'x'], ch), why('multi', ['x', 'w'], ch), why('multi', [], ch), why('email', 'a@b.fr'), why('email', 'a@b'), why('email', '<a@b.fr>'), why('phone', '+33 6 11 11 00 01'), why('phone', 'appelle'), why('file', ['a.pdf', { x: 1 }]), why('file', []),
    why('person', '5', {}, own), why('person', '6', {}, own), why('asset', '7', {}, own), why('asset', '5', {}, own), why('text', { toString: 'x' })];
  check(P + 'chaque type de réponse est vérifié', got.join('|') === 'x|choice|x, z|choice|required|a@b.fr|email|email|+33 6 11 11 00 01|phone|a.pdf|required|Léa|choice|PC-7|choice|required', got.join('|'));
  check(P + 'un champ fichier ne bloque pas un espace qui n en reçoit pas', !C.checkAnswers(one('file'), {}, { files: false }).error, '');

  // ── A whole request, without a free message ──
  const [type] = await db('SELECT id FROM asset_types LIMIT 1');
  const typeId = type?.id || (await db("INSERT INTO asset_types (name) VALUES ('Forme type')")).insertId;
  const asset = async (name, owner) => (await db('INSERT INTO assets (name, type_id, owner_contact_id) VALUES (?, ?, ?)', [name, typeId, owner])).insertId;
  const mine = await asset('FORME-PC', me), theirs = await asset('FORME-AUTRE', stranger);
  const [cfgA] = await db('SELECT * FROM guild_config WHERE id = 1');
  if ('assets_enabled' in cfgA) await db('UPDATE guild_config SET assets_enabled = 1 WHERE id = 1');
  const noMsg = await f('POST', '/api/catalog', { name: 'Forme vide', askMessage: false, fields: [{ key: 'q', label: 'Q', type: 'text' }] });
  r = await f('POST', '/api/catalog', { name: 'Forme arrivée', askMessage: false, fields: [{ key: 'who', label: 'Pour qui', type: 'person', required: true }, { key: 'st', label: 'Matériel', type: 'step' }, { key: 'pc', label: 'Poste', type: 'asset' }, { key: 'opt', label: 'Options', type: 'multi', choices: ['Sac', 'Souris'] }, { key: 'st2', label: 'Rien ici', type: 'step' }, { key: 'x', label: 'X', type: 'text' }] });
  const sid = r.body.id;
  check(P + 'sans message libre, il faut au moins un champ obligatoire', noMsg.status === 400 && r.status === 200 && r.body.services.find(s => s.id === sid)?.askMessage === false, JSON.stringify([noMsg.body, r.status]));
  const cat = (await m('GET', `/api/member/guilds/${G}/catalog`)).body;
  check(P + 'les collègues : ceux de son organisation, par leur nom seul', cat.people.map(p => p.id).sort().join() === [me, mate].sort().join() && !JSON.stringify(cat.people).includes('@') && cat.services.find(s => s.id === sid).askMessage === false, JSON.stringify(cat.people));
  const open = async catalog => { for (const k of await redis.keys('*burst:webopen:*')) await redis.del(k); return m('POST', `/api/member/guilds/${G}/tickets`, { serviceId: sid, catalog, content: '' }); };
  const ko = [(await open({ who: String(stranger) })).status, (await open({ who: String(mate), pc: String(theirs) })).status, (await open({})).status];
  r = await open({ who: String(mate), pc: String(mine), opt: ['Souris', 'Sac'] });
  const [note] = r.body.ticketId ? await db("SELECT content FROM ticket_notes WHERE ticket_id = ? AND source = 'user' ORDER BY id LIMIT 1", [r.body.ticketId]) : [];
  const links = r.body.ticketId ? await db("SELECT * FROM asset_links WHERE asset_id = ?", [mine]) : [];
  check(P + 'la personne et le matériel d un autre refusés', ko.join() === '400,400,400', JSON.stringify(ko));
  check(P + 'ticket ouvert sans message, étape titrée, étape vide tue, matériel relié', r.status === 200 && /Pour qui\*\* : Forme Collègue/.test(note?.content) && /__Matériel__/.test(note.content) && /Options\*\* : Sac, Souris/.test(note.content) && !/Rien ici/.test(note.content) && links.length === 1, JSON.stringify([r.body, note, links]));
  const plain = (await f('POST', '/api/catalog', { name: 'Forme message', fields: [] })).body.id;
  const need = await m('POST', `/api/member/guilds/${G}/tickets`, { serviceId: plain, catalog: {}, content: ' ' });
  check(P + 'le message reste demandé par les autres formulaires', need.status === 400, JSON.stringify(need.body));

  const file = JSON.parse(JSON.stringify(await Transfer.exportConfig(db)));
  await db('DELETE FROM catalog_services WHERE id = ?', [sid]);
  await Transfer.importConfig(db, { format: file.format, version: file.version, services: file.services.filter(s => s.name === 'Forme arrivée') }, { applyConfig: async () => ({ ok: true, count: 0 }) });
  const back = (await C.listServices(db)).find(s => s.name === 'Forme arrivée');
  check(P + 'exporté et importé en entier', back?.askMessage === false && back.fields.length === 6 && back.fields[3].choices.length === 2, JSON.stringify(back));

  if (r.body.ticketId) await db("UPDATE tickets SET status = 'closed' WHERE id = ?", [r.body.ticketId]);
  await db('DELETE FROM asset_links WHERE asset_id IN (?)', [[mine, theirs]]); await db('DELETE FROM assets WHERE id IN (?)', [[mine, theirs]]);
  await db("DELETE FROM catalog_services WHERE name LIKE 'Forme %'");
  await db('DELETE ci, c FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id WHERE c.id IN (?)', [[me, mate, stranger]]);
  await db('DELETE FROM organizations WHERE id IN (?)', [[org, other]]);
  await redis.del(`memberguilds:${M}`);
  if ('assets_enabled' in cfgA) await db('UPDATE guild_config SET assets_enabled = ? WHERE id = 1', [cfgA.assets_enabled]);
  await db('UPDATE guild_config SET member_portal_enabled = ?, max_tickets_per_day = ? WHERE id = 1', [cfg0.member_portal_enabled, cfg0.max_tickets_per_day]);
};
