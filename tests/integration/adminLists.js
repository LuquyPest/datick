// v16.5: tags put together, the journal searched by person, blocks for every way of writing, keys one
// by one, people found by name (conception/v17.md)
module.exports.testAdminLists = async function testAdminLists({ check, req, db, G, sessions, mkSession }) {
  const P = 'v16.5: ', F = '100000000000165001', A = '100000000000165002', C = '200000000000165001';
  const say = r => JSON.stringify([r.status, r.body]).slice(0, 900);
  for (const [id, name, role] of [[F, 'v165f', 'fondateur'], [A, 'v165a', 'support']]) await db('INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, ?)', [id, name, role]);
  for (const [k, id, name, role] of [['V165F', F, 'v165f', 'fondateur'], ['V165A', A, 'v165a', 'support']]) await mkSession(k, { user: { id, username: name, role }, currentGuildId: G });
  const as = who => (method, path, body) => req(method, path, { sid: sessions[who], body });
  const f = as('V165F'), a = as('V165A');
  const ticket = async (owner, tag, ...tags) => { const id = (await db("INSERT INTO tickets (channel_id, owner_id, owner_tag, status) VALUES (CONCAT('v165-', UUID_SHORT()), ?, ?, 'open')", [owner, tag])).insertId; for (const t of tags) await db('INSERT INTO ticket_tag_assignments (ticket_id, tag_id) VALUES (?, ?)', [id, t]); return id; };
  const { ownerIdFor } = require('../../utils/emailTickets'), { webOwnerIdFor } = require('../../utils/webRequesters');
  const mail = 'camille.v165@exemple.test', M = ownerIdFor(mail);

  // ── Tags ──
  const mk = async name => (await f('POST', '/api/tags', { name, color: '#22c55e' })).body.id;
  const [old, keep, closed] = [await mk('Facture v165'), await mk('Facturation v165'), await mk('Réservé v165')];
  const tickets = [await ticket(C, 'camille', old), await ticket(C, 'camille', old, keep), await ticket(M, 'camille', keep)];
  const cond = { match: 'any', conditions: [{ field: 'tag', not: false, values: [old, keep] }] };
  const parallel = { type: 'parallel', value: { branches: [{ name: 'a', actions: [{ type: 'tagAdd', value: old }] }, { name: 'b', actions: [{ type: 'priority', value: 'urgent' }] }] } };
  const rule = (await db("INSERT INTO ticket_rules (name, triggers, match_mode, conditions, actions, draft, position) VALUES ('R v165', '[\"created\"]', 'all', ?, ?, ?, 900)", [JSON.stringify([cond, { field: 'subject', values: [String(old)] }]), JSON.stringify([parallel, { type: 'team', value: old }]), JSON.stringify({ actions: [{ type: 'tagRemove', value: old }] })])).insertId;
  const macro = (await db("INSERT INTO reply_templates (name, content, scope, actions, created_by_id, created_by_tag) VALUES ('M v165', 'x', 'shared', ?, ?, 'v165f')", [JSON.stringify({ tagId: old, close: true }), F])).insertId;
  const team = (await db("INSERT INTO teams (name, tag_ids) VALUES ('E v165', ?)", [JSON.stringify([old, keep])])).insertId;
  const view = (await db('INSERT INTO ticket_views (user_id, name, filters) VALUES (?, ?, ?)', [A, 'V v165', JSON.stringify({ tag: String(old), status: 'open' })])).insertId;
  let r = await f('GET', '/api/tags?counts=1');
  const row = id => r.body.find(t => t.id === id);
  check(P + 'nombre de tickets par tag, réservé à qui gère les réglages', row(old)?.tickets === 2 && row(keep).open === 2 && row(closed).tickets === 0 && !('tickets' in (await a('GET', '/api/tags?counts=1')).body[0]), say(r));
  r = await f('GET', `/api/tags/${old}/usage`);
  check(P + 'ce qui se sert d un tag : règle, macro, équipe, vues', r.status === 200 && r.body.usage.rules.map(x => x.id).join() === String(rule) && r.body.usage.macros[0]?.id === macro && r.body.usage.teams[0]?.id === team && r.body.usage.views === 1, say(r));
  r = await f('GET', `/api/tags/${old}/merge?into=${keep}`);
  check(P + 'fusion annoncée : tickets touchés et ceux qui ont déjà les deux', r.body.tickets === 2 && r.body.both === 1 && r.body.rules === 1 && (await db('SELECT COUNT(*) AS n FROM ticket_tag_assignments WHERE tag_id = ?', [old]))[0].n == 2, say(r));
  const group = (await db("INSERT INTO access_roles (name, color) VALUES ('G v165', '#ff0000')")).insertId;
  await db('INSERT INTO access_role_tags (role_id, tag_id) VALUES (?, ?)', [group, closed]);
  const refused = [await f('POST', `/api/tags/${closed}/merge`, { into: keep }), await f('POST', `/api/tags/${old}/merge`, { into: closed }), await f('POST', `/api/tags/${old}/merge`, { into: old }), await f('POST', `/api/tags/${old}/merge`, { into: 999999 }), await a('POST', `/api/tags/${old}/merge`, { into: keep })];
  check(P + 'fusion refusée quand elle changerait qui voit les tickets, avec lui-même, sans le droit', refused.map(x => x.status).join() === '409,409,400,404,403', refused.map(say).join());
  r = await f('POST', `/api/tags/${old}/merge`, { into: keep });
  const left = await db('SELECT ticket_id FROM ticket_tag_assignments WHERE tag_id = ? ORDER BY ticket_id', [keep]);
  const [ru] = await db('SELECT conditions, actions, draft FROM ticket_rules WHERE id = ?', [rule]), txt = v => (typeof v === 'string' ? JSON.parse(v) : v);
  check(P + 'fusion : tous les tickets gardent un tag, une seule fois', r.status === 200 && r.body.tickets === 2 && left.map(x => x.ticket_id).join() === tickets.join() && !(await db('SELECT id FROM ticket_tags WHERE id = ?', [old])).length, say(r));
  check(P + 'fusion : la règle suit, dans les groupes, les branches et le brouillon, et rien d autre ne change', txt(ru.conditions)[0].conditions[0].values.join() === String(keep) && txt(ru.conditions)[1].values[0] === String(old) && txt(ru.actions)[0].value.branches[0].actions[0].value === keep && txt(ru.actions)[1].value === old && txt(ru.draft).actions[0].value === keep, JSON.stringify(ru));
  const [[m], [t], [v], [log]] = [await db('SELECT actions FROM reply_templates WHERE id = ?', [macro]), await db('SELECT tag_ids FROM teams WHERE id = ?', [team]), await db('SELECT filters FROM ticket_views WHERE id = ?', [view]), await db("SELECT details FROM audit_log WHERE action = 'tag_merge' ORDER BY id DESC LIMIT 1")];
  check(P + 'fusion : macro, équipe et vue suivent, le journal le dit', txt(m.actions).tagId === keep && txt(m.actions).close === true && txt(t.tag_ids).join() === String(keep) && txt(v.filters).tag === String(keep) && txt(log.details).tickets === 2 && txt(log.details).into === 'Facturation v165', JSON.stringify([m, t, v, log]));

  // ── Blocks ──
  const { isBlacklistedIn } = require('../../utils/guildScan');
  const manager = require('../../utils/ticketManager').createManager(db, null, G);
  r = await f('POST', '/api/blacklist', { userIds: [C, M], userTag: 'Camille', reason: 'essai', duration: '7d' });
  let list = (await f('GET', '/api/blacklist')).body;
  check(P + 'bloquer une personne sur toutes ses façons d écrire, avec ses tickets', r.status === 200 && r.body.blocked === 2 && list.find(u => u.user_id === M)?.kind === 'email' && list.find(u => u.user_id === C)?.tickets === 2 && await isBlacklistedIn(db, M), say(r));
  const ends = async id => (await db('SELECT expires_at FROM blacklist WHERE user_id = ?', [id]))[0]?.expires_at?.getTime();
  const end = await ends(C);
  await f('POST', '/api/blacklist', { userIds: [C, M], userTag: 'Camille', reason: 'autre raison', duration: 'keep' });
  check(P + 'changer la raison garde la date de fin', end > Date.now() && await ends(C) === end, String(end));
  r = await f('DELETE', `/api/blacklist/${M}`);
  check(P + 'un blocage par e-mail se lève', r.status === 200 && !(await isBlacklistedIn(db, M)) && await isBlacklistedIn(db, C), say(r));
  await db('UPDATE blacklist SET expires_at = NOW() - INTERVAL 1 MINUTE WHERE user_id = ?', [C]);
  check(P + 'un blocage terminé ne bloque plus les messages reçus', (await manager.isBlacklisted(C)) === false, '');
  await manager.addToBlacklist(C, 'Camille', null, { id: F, username: 'v165f' });
  check(P + 'bloquer de nouveau sans durée est définitif', (await db('SELECT expires_at FROM blacklist WHERE user_id = ?', [C]))[0].expires_at === null && await manager.isBlacklisted(C), '');
  r = await f('POST', '/api/blacklist', { email: ' Nouvelle.V165@Exemple.test ', duration: 'permanent' });
  const addr = 'nouvelle.v165@exemple.test', both = [ownerIdFor(addr), webOwnerIdFor(addr)];
  const wrong = [await f('POST', '/api/blacklist', { email: 'pas une adresse' }), await f('POST', '/api/blacklist', { userIds: [C, 'x'], userTag: 'x' }), await f('POST', '/api/blacklist', { userId: C, userTag: 'x', duration: 'constructor' }), await a('POST', '/api/blacklist', { email: addr })];
  check(P + 'une adresse qui n a encore jamais écrit, par e-mail et sur le site', r.status === 200 && await isBlacklistedIn(db, both[0]) && await isBlacklistedIn(db, both[1]) && wrong.map(x => x.status).join() === '400,400,400,403', say(r) + wrong.map(say).join());
  r = await f('GET', `/api/profiles/${C}`);
  check(P + 'la fiche du contact dit quelles identités sont bloquées', r.body.blocked?.join() === C, say(r));

  // ── Journal ──
  await db("INSERT INTO audit_log (actor_id, actor_tag, action, source, target_type, target_id) VALUES (?, ?, 'ticket_rating', 'discord', 'user', ?)", [C, C, A]);
  r = await f('GET', '/api/audit/actors?q=v165');
  check(P + 'journal : une personne trouvée par son nom', r.status === 200 && r.body.some(x => x.id === F && x.name === 'v165f' && x.n > 3), say(r));
  r = await f('GET', '/api/audit/actors?q=camille');
  check(P + 'journal : un demandeur écrit sous son identifiant se trouve par son nom', r.body.some(x => x.id === C && /camille/i.test(x.name)), say(r));
  r = await f('GET', `/api/audit?actorId=${C}&limit=1&offset=0`);
  check(P + 'journal : noms à la place des identifiants, lignes demandées', r.body.rows?.length === 1 && /camille/i.test(r.body.rows[0].actor_tag) && r.body.rows[0].target_name === 'v165a', say(r));
  const [all, csv, page2] = [await f('GET', `/api/audit?actorId=${F}`), await f('GET', `/api/audit/export?actorId=${F}`), await f('GET', `/api/audit?actorId=${F}&limit=2&offset=2`)];
  const lines = String(csv.text ?? csv.body).trim().split('\n').length - 1;
  check(P + 'journal : l export suit la personne choisie, les pages se suivent', lines === all.body.total && page2.body.rows[0].id === all.body.rows[2].id, `${lines} ${all.body.total}`);
  check(P + 'journal : la recherche de personnes demande le droit de le lire', (await a('GET', '/api/audit/actors?q=v165')).status === 403, '');

  // ── Keys ──
  const [cfg] = await db('SELECT api_keys_enabled FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET api_keys_enabled = 1 WHERE id = 1');
  const key = (await f('POST', '/api/api-keys', { name: 'CRM v165', permissions: ['read_tickets', 'read_stats'] })).body;
  const call = path => req('GET', path, { headers: { Authorization: `Bearer ${key.key}` } });
  const before = await call('/api/v3/contacts');
  r = await f('PATCH', `/api/api-keys/${key.id}`, { name: 'CRM bis', permissions: ['read_tickets', 'read_contacts', 'tout'] });
  const after = await call('/api/v3/contacts'), one = await f('GET', `/api/api-keys/${key.id}`);
  check(P + 'droits d une clé changés sans la refaire', r.status === 200 && before.status === 403 && after.status === 200 && one.body.permissions.join() === 'read_tickets,read_contacts' && one.body.name === 'CRM bis' && !JSON.stringify(one.body).includes(key.key.slice(-20)), say(one) + before.status + after.status);
  check(P + 'fiche d une clé : créateur et activité', one.body.created_by_name === 'v165f' && one.body.activity.map(x => x.action).join() === 'api_key_update,api_key_create', say(one));
  await f('DELETE', `/api/api-keys/${key.id}`);
  const acc = (await f('POST', '/api/api-keys/service-accounts', { name: 'S v165', ownerId: F, permissions: ['read_tickets'] })).body.id;
  const ofAcc = (await f('POST', '/api/api-keys', { name: 'K v165', serviceAccountId: acc })).body.id;
  const no = [await f('PATCH', `/api/api-keys/${key.id}`, { name: 'x' }), await f('PATCH', `/api/api-keys/${ofAcc}`, { permissions: ['read_stats'] }), await a('PATCH', `/api/api-keys/${ofAcc}`, { name: 'x' }), await f('GET', '/api/api-keys/999999')];
  check(P + 'clé révoquée, clé d un compte de service, personne sans droit : refusé', no.map(x => x.status).join() === '404,400,403,404', no.map(say).join());

  // ── People by name ──
  r = await f('GET', '/api/members/search?q=camil');
  const found = r.body.people?.flatMap(p => p.identities) || [];
  check(P + 'données d une personne : trouvée par son nom, avec ses identités', r.status === 200 && found.find(i => i.id === C)?.tickets === 2 && found.find(i => i.id === M)?.kind === 'email', say(r));
  check(P + 'données d une personne : fondateurs seulement', (await a('GET', '/api/members/search?q=camil')).status === 403, '');

  await db('UPDATE guild_config SET api_keys_enabled = ? WHERE id = 1', [cfg.api_keys_enabled]);
  await f('DELETE', `/api/api-keys/service-accounts/${acc}`);
  await db('DELETE FROM api_keys WHERE id IN (?)', [[key.id, ofAcc]]);
  await db('DELETE FROM blacklist WHERE user_id IN (?)', [[C, M, ...both]]);
  await db('DELETE FROM tickets WHERE id IN (?)', [tickets]);
  await db('DELETE FROM ticket_rules WHERE id = ?', [rule]); await db('DELETE FROM reply_templates WHERE id = ?', [macro]);
  await db('DELETE FROM teams WHERE id = ?', [team]); await db('DELETE FROM ticket_views WHERE id = ?', [view]);
  await db('DELETE FROM access_roles WHERE id = ?', [group]); await db('DELETE FROM ticket_tags WHERE id IN (?)', [[keep, closed]]);
  await db('DELETE FROM contacts WHERE id IN (SELECT contact_id FROM contact_identities WHERE value IN (?))', [[C, M]]);
  await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[F, A]]);
};
