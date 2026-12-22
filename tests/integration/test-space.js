// Test space for the settings (v13, utils/testSpace.js): copied, tried and brought back through the
// real routes, with a real second database.
module.exports.testTestSpace = async function testTestSpace({ check, req, app, db, G, sessions, globalQuery, mkSession, fakeClient, channels, mkChannel }) {
  const P = 'espace d essai v13: ';
  const { getTenantDb } = app('./utils/tenantDb');
  const Rules = app('./utils/ruleEngine'), Catalog = app('./utils/catalog');
  const F = '100000000000000001';
  await mkSession('TS', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  const real = (method, path, body) => req(method, path, { sid: sessions.TS, body });
  const mode = app('./utils/spaceMode'), [cfg0] = await db('SELECT max_tickets_per_day, low_rating_threshold, webhook_url, webhooks_enabled, member_portal_enabled FROM guild_config WHERE id = 1');
  const spaces0 = (await mode.status()).spaces.length;
  const ids = {};
  const mail = app('./utils/instanceMail'), sendMail = mail.sendInstanceMail, mails = [];
  mail.sendInstanceMail = async m => { mails.push(m); };
  let r, T = null;
  try {
    await db('UPDATE guild_config SET max_tickets_per_day = 5, low_rating_threshold = 2, webhook_url = ?, webhooks_enabled = 1, member_portal_enabled = 1 WHERE id = 1', ['https://hooks.exemple.test/x']);
    ids.grade = (await db("INSERT INTO grades (name, color) VALUES ('Essai grade', '#123456')")).insertId;
    for (const p of ['view_tickets', 'reply_ticket', 'close_ticket']) await db('INSERT INTO grade_permissions VALUES (?, ?)', [ids.grade, p]);
    ids.tag = (await db("INSERT INTO ticket_tags (name, color) VALUES ('Essai tag', '#111111')")).insertId;
    ids.tag2 = (await db("INSERT INTO ticket_tags (name, color) VALUES ('Essai retiré', '#111111')")).insertId;
    ids.org = (await db("INSERT INTO organizations (name) VALUES ('Essai SARL')")).insertId;
    const rule = (name, actions) => Rules.saveRule(db, null, { name, active: true, triggers: ['created'], match: 'all', conditions: [{ field: 'text', not: false, values: ['imprimante'] }], actions, elseActions: [] }, { canGrade: true });
    const r1 = await rule('Essai règle', [{ type: 'priority', value: 'low' }]);
    const r2 = await rule('Essai nommée', [{ type: 'assign', value: F }, { type: 'note', value: 'vu' }]);
    const sv = await Catalog.saveService(db, null, { name: 'Essai service', description: 'avant', fields: [], active: true, template: {}, organizationIds: [ids.org], orgApproval: true });
    check(P + 'préparation', r1.ok && r2.ok && sv.ok, JSON.stringify([r1, r2, sv]));

    // ── The copy ──
    r = await real('GET', '/api/test-space');
    const none = r.body?.space === null;
    const refused = (await req('POST', '/api/test-space', { sid: sessions.S1 })).status;
    const twice = await Promise.all([real('POST', '/api/test-space'), real('POST', '/api/test-space')]);
    r = await real('GET', '/api/test-space');
    T = r.body.space?.id;
    check(P + 'créé une seule fois, par un fondateur seulement', none && refused === 403 && twice.map(x => x.status).sort().join() === '200,409' && /^9\d{18}$/.test(T) && / \(essai\)$/.test(r.body.space.name), JSON.stringify([none, refused, twice.map(x => [x.status, x.body]), r.body]));
    const tdb = getTenantDb(T);
    const [tc] = await tdb('SELECT max_tickets_per_day, webhook_url, webhooks_enabled, member_portal_enabled, portal_email_open, ticket_mode FROM guild_config WHERE id = 1');
    const people = (await tdb('SELECT user_id FROM dashboard_users')).map(x => x.user_id).join();
    const tickets = Number((await tdb('SELECT COUNT(*) AS n FROM tickets'))[0].n);
    check(P + 'les réglages copiés, sans les personnes, les tickets, le webhook ni le portail', tc.max_tickets_per_day === 5 && !tc.webhook_url && !Number(tc.webhooks_enabled) && !Number(tc.member_portal_enabled) && !Number(tc.portal_email_open) && tc.ticket_mode === 'database' && people === F && tickets === 0
      && (await tdb("SELECT 1 FROM ticket_rules WHERE name = 'Essai règle'")).length === 1, JSON.stringify([tc, people, tickets]));
    r = await real('GET', '/api/test-space/changes');
    check(P + 'rien de changé juste après la copie', r.status === 200 && r.body.items.length === 0, JSON.stringify(r.body).slice(0, 600));

    // ── Entering it: from a founder of the real space only, in no list, even with one space ──
    await mkSession('TX', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G, authMethod: 'password' });
    const list = (await req('GET', '/api/auth/guilds', { sid: sessions.TX })).body;
    const my = (await req('GET', '/api/my-spaces/tickets', { sid: sessions.TX })).body;
    const intruder = (await req('POST', '/api/auth/select-guild', { sid: sessions.S1, body: { guildId: T } })).status;
    const kept = await globalQuery('SELECT guild_id, status, suspension_reason FROM guilds');
    await mode.setMode({ mode: 'single', guildId: G }, { id: F, username: 'F' });
    const st = await globalQuery('SELECT status FROM guilds WHERE guild_id = ?', [T]);
    const sel = await req('POST', '/api/auth/select-guild', { sid: sessions.TX, body: { guildId: T } });
    await mode.setMode({ mode: 'multi' }, { id: F, username: 'F' });
    for (const g of kept) await globalQuery('UPDATE guilds SET status = ?, suspension_reason = ? WHERE guild_id = ?', [g.status, g.suspension_reason, g.guild_id]);
    check(P + 'absent des listes d espaces, ouvert au fondateur même avec un seul espace, fermé aux autres', Array.isArray(list) && !list.some(g => g.id === T) && !my.spaces.some(g => g.guildId === T) && intruder === 403 && sel.status === 200 && st[0].status === 'active' && (await mode.status()).spaces.length === spaces0,
      JSON.stringify([list, intruder, sel.status, st]));
    await mkSession('TT', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: T });
    const test = (method, path, body) => req(method, path, { sid: sessions.TT, body });
    r = await test('GET', '/api/auth/me');
    check(P + 'le dashboard sait que c est un essai', r.body.testOf === G, JSON.stringify(r.body).slice(0, 200));

    // ── Nothing leaves it ──
    const shut = [];
    for (const [m, p, b] of [['PUT', '/api/email', { address: 'a@b.test' }], ['POST', '/api/api-keys', { name: 'x', permissions: ['read_tickets'] }], ['POST', '/api/invitations', { email: 'a@b.test' }], ['POST', '/API/Invitations/', { email: 'a@b.test' }],
      ['PATCH', '/api/config', { webhookUrl: 'https://hooks.exemple.test/y' }], ['PATCH', '/api/config', { memberPortalEnabled: true }], ['POST', '/api/newsletter/send', { message: 'x' }], ['PUT', '/api/chat/slack', {}]]) shut.push((await test(m, p, b)).status);
    const back = [(await test('POST', '/api/test-space')).status, (await test('GET', '/api/test-space/changes')).status];
    check(P + 'refuse ce qui atteindrait quelqu un, et de se copier lui-même', shut.every(x => x === 403) && back.join() === '409,409', JSON.stringify([shut, back]));
    const D = app('./utils/demo');
    let dm = 0;
    const said = await app('./utils/i18n').sendToMember({ users: { fetch: async () => ({ id: '200000000000000005', send: async () => { dm++; } }) } }, '200000000000000005', T, () => ({ content: 'x' }));
    check(P + 'aucun message privé ni SMS, l espace réel écrit toujours', D.isolated(T) && !D.isolated(G) && said === null && dm === 0 && !!(await app('./utils/sms').send(T, '+33600000000', 'x')).error, JSON.stringify([said, dm]));

    // ── Trying: a rule changed there works on a ticket opened there ──
    const [trule] = await tdb("SELECT id FROM ticket_rules WHERE name = 'Essai règle'");
    await Rules.saveRule(tdb, trule.id, { name: 'Essai règle', active: true, triggers: ['created'], match: 'all', conditions: [{ field: 'text', not: false, values: ['imprimante'] }], actions: [{ type: 'priority', value: 'urgent' }], elseActions: [] }, { canGrade: true });
    const tk = (await tdb("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, priority) VALUES (?, 'F', 'db-ts', 'open', 'imprimante en panne essai v13', 'normal')", [F])).insertId;
    await Rules.runRules({ db: tdb, client: fakeClient, guildId: T, ticketId: tk, trigger: 'created', message: 'imprimante', actor: { id: F, tag: 'F' } });
    const [after] = await tdb('SELECT priority FROM tickets WHERE id = ?', [tk]);
    check(P + 'une règle essayée agit sur un ticket de l essai', after.priority === 'urgent' && (await db("SELECT 1 FROM tickets WHERE subject = 'imprimante en panne essai v13'")).length === 0, JSON.stringify(after));

    // ── Changes on both sides ──
    r = await test('PATCH', '/api/config', { maxTicketsPerDay: 9, lowRatingThreshold: 3 });
    const okCfg = r.status;
    await db('UPDATE guild_config SET low_rating_threshold = 1 WHERE id = 1');
    await tdb("DELETE p FROM grade_permissions p JOIN grades g ON g.id = p.grade_id WHERE g.name = 'Essai grade' AND p.permission = 'close_ticket'");
    await tdb("UPDATE ticket_tags SET color = '#222222' WHERE name = 'Essai tag'");
    await tdb("DELETE FROM ticket_tags WHERE name = 'Essai retiré'");
    await tdb("INSERT INTO ticket_tags (name, color) VALUES ('Essai nouveau', '#333333')");
    await tdb("UPDATE catalog_services SET description = 'après' WHERE name = 'Essai service'");
    await tdb("UPDATE ticket_rules SET active = 0 WHERE name = 'Essai nommée'");
    r = await real('GET', '/api/test-space/changes');
    const by = Object.fromEntries((r.body.items || []).map(i => [i.id, i]));
    check(P + 'chaque changement, et lui seul, avec ce qui a aussi bougé dans l espace réel', okCfg === 200 && Object.keys(by).sort().join() === ['config:lowRatingThreshold', 'config:maxTicketsPerDay', 'grades:Essai grade', 'rules:Essai nommée', 'rules:Essai règle', 'services:Essai service', 'tags:Essai nouveau', 'tags:Essai retiré', 'tags:Essai tag'].sort().join()
      && by['config:lowRatingThreshold'].conflict && !by['config:maxTicketsPerDay'].conflict && by['config:maxTicketsPerDay'].before === 5 && by['config:maxTicketsPerDay'].after === 9
      && by['tags:Essai nouveau'].kind === 'added' && by['tags:Essai retiré'].blocked === 'removed' && by['rules:Essai nommée'].blocked === 'people' && !by['rules:Essai règle'].blocked, JSON.stringify(r.body).slice(0, 1200));

    // ── Bringing back ──
    const bad = [(await real('POST', '/api/test-space/apply', { items: [] })).status, (await real('POST', '/api/test-space/apply', { items: ['rules:Essai nommée'] })).status, (await real('POST', '/api/test-space/apply', { items: ['config:webhookUrl'] })).status];
    r = await real('POST', '/api/test-space/apply', { items: ['config:maxTicketsPerDay', 'grades:Essai grade', 'rules:Essai règle', 'services:Essai service', 'tags:Essai nouveau'] });
    const [c] = await db('SELECT max_tickets_per_day, low_rating_threshold, webhook_url, member_portal_enabled FROM guild_config WHERE id = 1');
    const perms = (await db('SELECT permission FROM grade_permissions WHERE grade_id = ? ORDER BY permission', [ids.grade])).map(x => x.permission).join();
    const service = (await Catalog.listServices(db)).find(s => s.name === 'Essai service');
    const rules = (await Rules.listRules(db)).filter(x => /^Essai/.test(x.name));
    check(P + 'seuls les changements choisis arrivent, une permission retirée l est aussi', bad.join() === '400,400,400' && r.status === 200 && r.body.applied === 5 && r.body.left.length === 0 && c.max_tickets_per_day === 9 && c.low_rating_threshold === 1 && perms === 'reply_ticket,view_tickets'
      && rules.find(x => x.name === 'Essai règle').actions[0].value === 'urgent' && (await db("SELECT color FROM ticket_tags WHERE name = 'Essai tag'"))[0].color === '#111111', JSON.stringify([bad, r.body, c, perms]));
    check(P + 'ce qui appartient à l espace réel y reste : webhook, portail, organisations du service, personne nommée, étiquette', c.webhook_url === 'https://hooks.exemple.test/x' && Number(c.member_portal_enabled) === 1 && service.description === 'après' && service.organizationIds.join() === String(ids.org) && service.orgApproval
      && rules.find(x => x.name === 'Essai nommée').actions.some(a => a.type === 'assign') && (await db("SELECT 1 FROM ticket_tags WHERE name = 'Essai retiré'")).length === 1, JSON.stringify([c, service]));
    const [hist] = await db('SELECT source, changes FROM config_history ORDER BY id DESC LIMIT 1');
    r = await real('GET', '/api/test-space/changes');
    check(P + 'le reste attend toujours ; le réglage changé est à l historique', r.body.items.map(i => i.id).sort().join() === 'config:lowRatingThreshold,rules:Essai nommée,tags:Essai retiré,tags:Essai tag' && hist.source === 'import' && /maxTicketsPerDay/.test(JSON.stringify(hist.changes)), JSON.stringify([r.body.items, hist]));
    check(P + 'aucun e-mail parti', mails.length === 0, JSON.stringify(mails).slice(0, 200));

    // ── Removing ──
    const removed = await real('DELETE', '/api/test-space'), again = await real('DELETE', '/api/test-space');
    const left = await globalQuery("SELECT (SELECT COUNT(*) FROM guilds WHERE guild_id = ?) + (SELECT COUNT(*) FROM instance_settings WHERE k = ?) + (SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name = ?) AS n", [T, `test_space:${T}`, `ticketbot_guild_${T}`]);
    const gone = (await test('GET', '/api/tickets')).status;
    await app('./utils/testSpace').drop(G);
    check(P + 'supprimé avec sa base, jamais un espace réel', removed.status === 200 && again.status === 404 && Number(left[0].n) === 0 && gone === 403 && (await globalQuery('SELECT 1 FROM guilds WHERE guild_id = ?', [G])).length === 1, JSON.stringify([removed.status, again.status, left, gone]));
    const log = JSON.stringify(await db("SELECT details FROM audit_log WHERE action = 'test_space'"));
    check(P + 'création, application et suppression au journal', /created/.test(log) && /applied/.test(log) && /removed/.test(log), log.slice(0, 300));
    T = null;
  } finally {
    mail.sendInstanceMail = sendMail;
    if (T) await app('./utils/testSpace').drop(T).catch(() => null);
    await db("DELETE FROM ticket_rules WHERE name IN ('Essai règle', 'Essai nommée')");
    await db("DELETE FROM catalog_services WHERE name = 'Essai service'");
    await db("DELETE FROM ticket_tags WHERE name IN ('Essai tag', 'Essai retiré', 'Essai nouveau')");
    if (ids.org) await db('DELETE FROM organizations WHERE id = ?', [ids.org]);
    if (ids.grade) { await db('DELETE FROM grade_permissions WHERE grade_id = ?', [ids.grade]); await db('DELETE FROM grades WHERE id = ?', [ids.grade]); }
    await db('UPDATE guild_config SET max_tickets_per_day = ?, low_rating_threshold = ?, webhook_url = ?, webhooks_enabled = ?, member_portal_enabled = ? WHERE id = 1', [cfg0.max_tickets_per_day, cfg0.low_rating_threshold, cfg0.webhook_url, cfg0.webhooks_enabled, cfg0.member_portal_enabled]);
  }
};
