// My account and my notifications (v21.2): the state of security (utils/accountSecurity.js), where a
// notification arrives (utils/delivery.js) compared with what is really sent, and the trial. Every way
// out is replaced here: nothing leaves the machine.
module.exports.testMyAccount = async function testMyAccount({ check, req, app, db, gq, G, sessions, mkSession, fakeClient }) {
  const P = 'mon compte v21.2: ', say = r => JSON.stringify([r.status, r.body]).slice(0, 1200);
  const F = '100000000000212001', A = '100000000000212002', B = '100000000000212003', E = 'u_0123456789abcdef02120004';
  const people = [[F, 'mc fondateur', 'fondateur'], [A, 'mc a', 'support'], [B, 'mc b', 'support'], [E, 'mc email', 'support']], all = people.map(p => p[0]);
  for (const [id, name, role] of people) {
    await db('INSERT INTO dashboard_users (user_id, username, role, first_login, last_login) VALUES (?, ?, ?, NOW(), NOW())', [id, name, role]);
    await gq('INSERT INTO accounts (id, display_name) VALUES (?, ?) ON DUPLICATE KEY UPDATE display_name = VALUES(display_name)', [id, name]);
  }
  for (const [k, id, role] of [['MCF', F, 'fondateur'], ['MCA', A, 'support'], ['MCE', E, 'support']]) await mkSession(k, { user: { id, username: k, role }, currentGuildId: G });
  const as = who => (method, path, body, query) => req(method, path, { sid: sessions[who], body, query });
  const f = as('MCF'), a = as('MCA'), e = as('MCE');
  const grade = (await db('INSERT INTO grades (name) VALUES ("MC tickets")')).insertId;
  await db('INSERT INTO grade_permissions VALUES (?, "view_tickets")', [grade]);
  for (const id of [A, B, E]) await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, ?, "mc")', [id, grade, F]);

  // ── Every way out, replaced ──
  const N = app('./utils/notifications'), NC = app('./utils/notificationCenter'), SMS = app('./utils/sms'), IM = app('./utils/instanceMail'), push = app('./web/routes/push');
  const real = { client: N.client(), send: IM.sendInstanceMail, mail: IM.mailSettings, sms: SMS.settings, notifyUser: SMS.notifyUser, vapid: push.vapidOn, toUser: push.sendPushToUser };
  const out = [], rules = await N.listRules(db), [cfg] = await db('SELECT require_2fa, low_rating_threshold, chief_grade_id FROM guild_config WHERE id = 1');
  const client = { ...fakeClient, users: { fetch: async id => ({ id, send: async () => { out.push(['discord', id]); return {}; } }) } };
  N.setClient(client);
  IM.mailSettings = async () => ({ enabled: true }); IM.sendInstanceMail = async m => { out.push(['email', m.to]); return { ok: true }; };
  SMS.settings = async () => ({ provider: 'http', dailyLimit: 200 }); SMS.notifyUser = async (g, id) => { out.push(['sms', id]); return true; };
  // The SMS sent today by the tests before this one do not count here
  const redis = app('./utils/redis').getRedis(), dayKey = `sms:${G}:${new Date().toISOString().slice(0, 10)}`, already = await redis.get(dayKey);
  await redis.del(dayKey);
  push.vapidOn = () => true;
  push.sendPushToUser = async (g, id) => { if (!(await NC.isQuiet(db, id)) && (await gq('SELECT 1 AS x FROM push_subscriptions WHERE user_id = ? AND guild_id = ?', [id, g])).length) { out.push(['push', id]); return { arrived: Promise.resolve(1) }; } };
  const wait = ms => new Promise(ok => setTimeout(ok, ms));
  const settle = async () => { for (let n = -1; n !== out.length;) { n = out.length; await wait(120); } };
  try {
    // ── Where it arrives, and why not ──
    await N.saveRules(db, [
      { event: 'assigned', recipients: ['assignee'], channels: ['dashboard', 'discord', 'email', 'sms'] }, { event: 'closed', recipients: ['founders'], channels: ['dashboard', 'email'], imposed: true },
      { event: 'closed', recipients: ['followers'], channels: ['email'] }, { event: 'note', recipients: ['team'], channels: ['dashboard'] },
    ]);
    const row = (r, id) => (r.body.events || []).find(x => x.id === id) || { ways: {} };
    const states = r => Object.fromEntries(Object.entries(row(r, 'assigned').ways).map(([w, x]) => [w, x.why || x.state]));
    let r = await a('GET', '/api/notifications/delivery');
    check(P + 'chaque moyen dit ce qui lui manque', r.status === 200 && JSON.stringify(states(r)) === JSON.stringify({ dashboard: 'on', push: 'my-browser', discord: 'on', email: 'my-email', sms: 'my-phone' }), say(r));
    check(P + 'une règle qui ne vise que d autres personnes le dit ; celle qui me vise dit pourquoi', row(r, 'note').mine === false && row(r, 'closed').mine === true && row(r, 'closed').by.join() === 'followers' && row(r, 'low_rating').mine === false, JSON.stringify([row(r, 'note'), row(r, 'closed')]));
    check(P + 'imposée aux fondateurs seulement : je peux couper la mienne', row(r, 'closed').ways.email.imposed === false && row(await f('GET', '/api/notifications/delivery'), 'closed').ways.email.imposed === true, JSON.stringify(row(r, 'closed')));
    r = await e('GET', '/api/notifications/delivery');
    check(P + 'un compte sans Discord : le message privé ne peut pas arriver', states(r).discord === 'my-discord', say(r));

    await gq('UPDATE accounts SET email = "mc-a@example.com", email_verified = 1, phone = "+33600000212", phone_verified = 0 WHERE id = ?', [A]);
    await gq('INSERT INTO push_subscriptions (user_id, guild_id, endpoint, p256dh, auth_key) VALUES (?, ?, "https://fcm.googleapis.com/mc-a", "x", "x")', [A, G]);
    r = await a('GET', '/api/notifications/delivery');
    check(P + 'adresse confirmée et navigateur activé : ils arrivent ; numéro à confirmer', states(r).email === 'on' && states(r).push === 'on' && states(r).sms === 'my-phone-code', say(r));
    await gq('UPDATE accounts SET phone_verified = 1 WHERE id = ?', [A]);
    await redis.set(dayKey, '1000000', 'EX', 3600); const full = states(await a('GET', '/api/notifications/delivery')).sms; await redis.del(dayKey);
    check(P + 'limite de SMS du jour atteinte : dit, puis le numéro sert de nouveau', full === 'sms-limit' && states(await a('GET', '/api/notifications/delivery')).sms === 'on', String(full));

    // ── What is said is what is sent, in every situation ──
    const tk = (await db("INSERT INTO tickets (channel_id, owner_id, owner_tag, subject, status) VALUES ('mc-1', '200000000000212009', 'c', 'mc', 'open')")).insertId;
    const [ticket] = await db('SELECT * FROM tickets WHERE id = ?', [tk]);
    const situations = {
      'tout ouvert': [{}, {}], 'e-mail et dashboard coupés': [{ assigned: { email: false, dashboard: false } }, {}], 'ne pas déranger': [{}, { dndUntil: new Date(Date.now() + 3600000).toISOString() }],
      'Discord coupé, ne pas déranger': [{ assigned: { discord: false } }, { dndUntil: new Date(Date.now() + 3600000).toISOString() }],
    };
    for (const [name, [prefs, settings]] of Object.entries(situations)) {
      await db('DELETE FROM user_notification_prefs WHERE user_id = ?', [A]);
      await a('PUT', '/api/notifications/prefs', { prefs }); await a('PUT', '/api/notifications/center/settings', settings);
      const said = Object.entries(row(await a('GET', '/api/notifications/delivery'), 'assigned').ways).filter(([, x]) => x.state === 'on').map(([w]) => w).sort();
      const [{ n: before }] = await db('SELECT COUNT(*) AS n FROM staff_notifications WHERE user_id = ?', [A]);
      out.length = 0;
      await N.notify(db, G, 'assigned', ticket, { by: 'F', byId: F, assigneeId: A, client }); await settle();
      const [{ n: after }] = await db('SELECT COUNT(*) AS n FROM staff_notifications WHERE user_id = ?', [A]);
      const sent = [...new Set([...out.map(x => x[0]), ...(after > before ? ['dashboard'] : [])])].sort();
      check(P + `« ${name} » : l explication est ce qui part vraiment`, said.join() === sent.join() && (name === 'tout ouvert' ? sent.length === 5 : sent.length < 5), JSON.stringify([said, sent]));
    }
    r = await a('GET', '/api/notifications/delivery');
    const loud = await a('GET', '/api/notifications/delivery', undefined, { quiet: '0' });
    check(P + 'pendant « ne pas déranger » : retenu, et l état d ordinaire se regarde aussi', r.body.quiet === true && row(r, 'assigned').ways.push.state === 'quiet' && row(loud, 'assigned').ways.push.state === 'on' && row(r, 'assigned').ways.email.state === 'on', say(r));

    // ── Do not disturb holds the other Discord messages too ──
    const quiet = async on => { await a('PUT', '/api/notifications/center/settings', on ? situations['ne pas déranger'][1] : {}); await a('PUT', '/api/notifications/prefs', { prefs: { assigned: { discord: true } } }); out.length = 0; };
    const dms = async fn => { await fn(); await settle(); return out.filter(x => x[0] === 'discord' && x[1] === A).length; };
    const remind = async () => { await db('INSERT INTO ticket_reminders (ticket_id, user_id, note, remind_at) VALUES (?, ?, "mc", NOW() - INTERVAL 1 MINUTE)', [tk, A]); await app('./utils/ticketReminders').sendDueReminders(client); };
    await db('UPDATE guild_config SET low_rating_threshold = 2, chief_grade_id = ? WHERE id = 1', [grade]);
    const low = () => app('./utils/lowRating').notifyLowRating(db, client, G, tk, 1);
    const Approvals = app('./utils/approvals');
    const agree = async () => { await Approvals.requestApproval({ db, client, guildId: G, ticket, actor: { id: F, tag: 'mc fondateur', username: 'mc fondateur' }, input: { approverId: A, reason: 'mc accord' } }); await db('DELETE FROM ticket_approvals WHERE ticket_id = ?', [tk]); };
    for (const [name, fn] of [['rappel', remind], ['note basse', low], ['accord demandé', agree]]) {
      await quiet(false); const heard = await dms(fn); await quiet(true); const held = await dms(fn);
      const [kept] = await db('SELECT event, quiet FROM staff_notifications WHERE user_id = ? ORDER BY id DESC LIMIT 1', [A]);
      check(P + `${name} : message privé d ordinaire, aucun pendant « ne pas déranger », gardé dans le centre`, heard === 1 && held === 0 && Number(kept.quiet) === 1, JSON.stringify([heard, held, kept]));
    }

    // ── The trial ──
    await quiet(false);
    r = await a('POST', '/api/notifications/try', { event: 'assigned', ways: ['dashboard', 'push', 'discord', 'email', 'sms'], lang: 'de' });
    const who = new Set(out.filter(x => x[0] !== 'email').map(x => x[1]));
    const [note] = await db('SELECT data FROM staff_notifications WHERE user_id = ? ORDER BY id DESC LIMIT 1', [A]);
    check(P + 'essai : envoyé par chaque moyen, à moi seul, dans ma langue', r.status === 200 && r.body.results.length === 5 && r.body.results.every(x => x.sent) && [...who].join() === A && out.some(x => x[1] === 'mc-a@example.com') && JSON.stringify(note.data).includes('Testbenachrichtigung'), say(r) + JSON.stringify(out));
    await a('PUT', '/api/notifications/prefs', { prefs: { assigned: { email: false } } }); await quiet(true);
    r = await a('POST', '/api/notifications/try', { event: 'assigned', ways: ['discord', 'email', 'sms'] });
    check(P + 'essai : ce qui est coupé ou retenu ne part pas, et la réponse le dit', !out.length && r.body.results.map(x => x.why || x.state).join() === 'quiet,mine,quiet', say(r) + JSON.stringify(out));
    const bad = [await a('POST', '/api/notifications/try', { event: 'inconnu', ways: ['email'] }), await a('POST', '/api/notifications/try', { event: 'assigned', ways: [] }), await a('POST', '/api/notifications/try', { event: 'constructor', ways: ['email'] })];
    check(P + 'essai : événement ou moyen inconnu refusé', bad.every(x => x.status === 400) && !out.length, bad.map(say).join());
    let last; for (let i = 0; i < 12; i++) last = await a('POST', '/api/notifications/try', { event: 'assigned', ways: ['email'] });
    check(P + 'essai : pas plus de dix en dix minutes', last.status === 429, say(last));

    // ── Push: how many browsers took it ──
    await quiet(false);
    // A copy of the module, with keys and a sender of its own (nothing goes out): the one of the suite stays as it is
    const file = require.resolve('../../web/routes/push'), kept = require.cache[file], lib = require.resolve('web-push'), webpush = require('web-push'), { config } = app('./utils/config'), keys = config.vapid;
    delete require.cache[file]; config.vapid = webpush.generateVAPIDKeys(); const libModule = require.cache[lib];
    require.cache[lib] = { ...libModule, exports: { setVapidDetails: () => {}, sendNotification: async x => { if (x.endpoint.includes('partie')) throw Object.assign(new Error('gone'), { statusCode: 410 }); return {}; } } };
    try {
      await gq('INSERT INTO push_subscriptions (user_id, guild_id, endpoint, p256dh, auth_key) VALUES (?, ?, "https://fcm.googleapis.com/partie", "x", "x")', [A, G]);
      const n = await (await app('./web/routes/push').sendPushToUser(G, A, { type: 'follow', title: 'x', body: 'x' })).arrived;
      check(P + 'navigateur qui n existe plus : pas compté, oublié', n === 1 && !(await gq('SELECT 1 AS x FROM push_subscriptions WHERE endpoint LIKE "%partie"')).length, String(n));
    } finally { require.cache[file] = kept; require.cache[lib] = libModule; config.vapid = keys; }

    // ── The state of security ──
    const sec = async (who = a) => (await who('GET', '/api/profile/security')).body, ids = s => (s.items || []).map(x => x.id);
    let s = await sec();
    check(P + 'compte sans double authentification : conseillée, jamais imposée ici', ids(s)[0] === '2fa-off' && s.required === false && s.totp === false, JSON.stringify(s));
    await db("UPDATE guild_config SET require_2fa = 'staff' WHERE id = 1");
    s = await sec();
    check(P + 'l espace la demande : le premier point, urgent, lisible sans l avoir', s.items?.[0]?.id === '2fa-required' && s.items[0].level === 'error' && !ids(s).includes('2fa-off'), JSON.stringify(s));
    await db('UPDATE guild_config SET require_2fa = ? WHERE id = 1', [cfg.require_2fa]);
    const { hashes } = app('./utils/totp').generateRecoveryCodes();
    const totp = codes => gq('INSERT INTO user_totp (user_id, totp_secret, totp_enabled, recovery_codes) VALUES (?, "x", 1, ?) ON DUPLICATE KEY UPDATE totp_enabled = 1, recovery_codes = VALUES(recovery_codes)', [A, JSON.stringify(codes)]);
    await totp(hashes); s = await sec();
    const raw = JSON.stringify(s);
    check(P + 'codes de secours : leur nombre, jamais les codes ni leurs empreintes', s.totp && s.recoveryCodes === 10 && !ids(s).some(x => x.startsWith('recovery') || x === '2fa-off') && !hashes.some(h => raw.includes(h)), raw);
    await totp(hashes.slice(0, 2)); const few = await sec(); await totp([]); const none = await sec();
    check(P + 'presque plus de codes, puis plus aucun', few.items.find(x => x.id === 'recovery-low')?.n === 2 && ids(none).includes('recovery-none') && !ids(none).includes('recovery-low'), JSON.stringify([few, none]));
    const log = (status, ago) => gq('INSERT INTO login_logs (user_id, username, ip, user_agent, status, created_at) VALUES (?, "mc a", "192.0.2.12", "x", ?, NOW() - INTERVAL ? MINUTE)', [A, status, ago]);
    await log('2fa_required', 300); await log('success', 299); await log('2fa_required', 200);
    const calm = await sec();
    await log('blocked', 100); const alarm = await sec();
    check(P + 'connexions arrêtées au code : une seule ne dit rien, un blocage oui', !ids(calm).includes('signin-failed') && alarm.items.find(x => x.id === 'signin-failed')?.n === 2, JSON.stringify([calm.items, alarm.items]));
    check(P + 'personne ne voit la sécurité d une autre', !JSON.stringify(await sec(f)).includes('signin-failed') && (await req('GET', '/api/profile/security', {})).status === 401 && !raw.includes('192.0.2'), '');
  } finally {
    if (already) await redis.set(dayKey, already, 'EX', 86400); else await redis.del(dayKey);
    N.setClient(real.client); IM.sendInstanceMail = real.send; IM.mailSettings = real.mail; SMS.settings = real.sms; SMS.notifyUser = real.notifyUser; push.vapidOn = real.vapid; push.sendPushToUser = real.toUser;
    await N.saveRules(db, rules);
    await db('UPDATE guild_config SET require_2fa = ?, low_rating_threshold = ?, chief_grade_id = ? WHERE id = 1', [cfg.require_2fa, cfg.low_rating_threshold, cfg.chief_grade_id]);
    for (const t of ['user_notification_prefs', 'staff_notification_settings', 'staff_notifications', 'ticket_reminders', 'user_grades', 'dashboard_users']) await db(`DELETE FROM ${t} WHERE user_id IN (?)`, [all]);
    await db('DELETE FROM grade_permissions WHERE grade_id = ?', [grade]); await db('DELETE FROM grades WHERE id = ?', [grade]); await db("DELETE FROM tickets WHERE channel_id = 'mc-1'");
    for (const t of ['user_totp', 'push_subscriptions', 'login_logs']) await gq(`DELETE FROM ${t} WHERE user_id IN (?)`, [all]);
    await gq('DELETE FROM accounts WHERE id IN (?)', [all]);
  }
};
