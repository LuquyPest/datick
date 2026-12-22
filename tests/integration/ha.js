// Several containers at work (v13, HA_MODE=active, utils/haActive.js): real processes of index.js on
// the same database and the same Redis, with a Discord simulated in Redis (ha-preload.js) that
// sends every event to each of them.
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { sign } = require('cookie-signature');

const ROOT = path.join(__dirname, '..', '..');
const TTL = 3000;
const sleep = ms => new Promise(r => setTimeout(r, ms));

module.exports.testHa = async function testHa({ check, app, db, G, sessions, config, globalQuery, redis }) {
  const P = 'plusieurs conteneurs v13: ';
  const { LATEST_VERSION } = app('./utils/tenantMigrations');
  const nodes = new Map();
  // A port free right now: a fixed one may be in use by any outgoing connection of the machine
  const freePort = () => new Promise(resolve => { const x = http.createServer().listen(0, () => { const { port } = x.address(); x.close(() => resolve(port)); }); });

  // ── A container ──
  async function boot(name, { active = true, token = true, discord = true, script = 'index.js' } = {}) {
    const file = path.join(os.tmpdir(), `ha-${process.pid}-${name}.json`);
    const n = { name, port: await freePort(), file, code: null, log: '' };
    fs.writeFileSync(file, JSON.stringify({ ...config, token: token ? 'test-token' : '', webServerPort: n.port }));
    const env = { ...process.env, TICKETBOT_CONFIG: file, HA_NODE: name, HA_LOCK_TTL_MS: String(TTL), HA_MODE: active ? 'active' : '', HA_NO_DISCORD: discord ? '' : '1' };
    n.child = spawn(process.execPath, [...(script === 'index.js' ? ['-r', path.join(__dirname, 'ha-preload.js')] : []), script], { cwd: ROOT, env });
    for (const s of ['stdout', 'stderr']) n.child[s].on('data', d => { n.log = (n.log + d).slice(-20000); });
    n.gone = new Promise(r => n.child.on('exit', code => { n.code = code; n.at = Date.now(); r(); }));
    nodes.set(name, n);
    return n;
  }
  function call(n, method, url, { sid, body, headers = {} } = {}) {
    return new Promise(resolve => {
      const h = { ...headers, 'X-Requested-With': 'XMLHttpRequest' };
      if (sid) h.Cookie = 'connect.sid=' + encodeURIComponent('s:' + sign(sid, config.dashboard.sessionSecret));
      const data = body === undefined ? null : JSON.stringify(body);
      if (data) { h['Content-Type'] = 'application/json'; h['Content-Length'] = Buffer.byteLength(data); }
      const r = http.request({ host: '127.0.0.1', port: n.port, method, path: url, headers: h }, res => {
        const c = []; res.on('data', d => c.push(d)); res.on('end', () => { const t = Buffer.concat(c).toString(); let b = t; try { b = JSON.parse(t); } catch { /* text */ } resolve({ status: res.statusCode, body: b }); });
      });
      r.on('error', () => resolve({ status: 0, body: {} }));
      r.end(data || undefined);
    });
  }
  async function until(fn, ms = 20000) {
    const end = Date.now() + ms;
    for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await sleep(50); }
  }
  const role = async n => (await call(n, 'GET', '/api/health')).body.role;
  const ready = async n => (await call(n, 'GET', '/api/health/ready')).status;
  async function inside(n, js) {
    const id = crypto.randomUUID();
    await redis.publish(`t:run:${n.name}`, JSON.stringify({ id, js }));
    let raw = null;
    await until(async () => { raw = await redis.lpop(`t:answer:${id}`); return raw; });
    const a = JSON.parse(raw || '{"error":"pas de réponse"}');
    if (a.error) throw new Error(a.error);
    return a.ok;
  }

  // ── What Discord sends: a message of the staff in the channel of a ticket, kept as a note ──
  const channel = '777000000000000001';
  const ticket = (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject) VALUES ('200000000000000069', 'ha', ?, 'open', 'HA')", [channel])).insertId;
  let seq = 0;
  const say = text => redis.publish('t:discord', JSON.stringify({ packet: { t: 'MESSAGE_CREATE', d: { id: String(880000000000000000n + BigInt(++seq)), guild_id: G, channel_id: channel, content: text, author: { id: '100000000000000002', username: 'S1' } } } }));
  const kept = async like => (await db('SELECT content FROM ticket_notes WHERE ticket_id = ? AND content LIKE ? ORDER BY id', [ticket, `${like}-%`])).map(x => x.content);
  const once = (list, like, n) => list.length === n && new Set(list).size === n && list.every(x => x.startsWith(like));

  const locked = await redis.get('leader:main');
  try {
    if (locked) await redis.del('leader:main');
    await redis.del('ha:migrations', 'ha:wanted', 'jobs:last', `newsletter:last:${G}`);
    await db('DELETE FROM schema_migrations WHERE version = ?', [LATEST_VERSION]);

    // ── Ready only once the databases are at its version ──
    await redis.set('leader:main', 'ancienne-version:1', 'PX', 60000);
    const a = await boot('A');
    await until(async () => (await role(a)) === 'standby');
    await until(() => redis.get('ha:wanted'), 8000);
    const before = [await ready(a), await redis.get('ha:wanted')];
    await redis.del('leader:main');
    await until(async () => (await ready(a)) === 200);
    const [v] = await db('SELECT MAX(version) AS v FROM schema_migrations');
    check(P + 'pas de trafic tant que les bases ne sont pas à sa version, et il demande la place ; meneur, il migre puis sert', before[0] === 503 && Number(before[1]) === LATEST_VERSION && (await role(a)) === 'leader' && Number(v.v) === LATEST_VERSION, JSON.stringify([before, v, a.log.slice(-500)]));

    // ── Two at work ──
    const b = await boot('B');
    await until(async () => (await ready(b)) === 200);
    const logins = [await redis.get('t:logins:A'), await redis.get('t:logins:B')].join();
    check(P + 'les deux servent et sont connectés à Discord, un seul mène', (await ready(a)) === 200 && (await ready(b)) === 200 && (await role(a)) === 'leader' && (await role(b)) === 'standby' && logins === '1,1', JSON.stringify([await role(a), await role(b), logins, b.log.slice(-500)]));
    for (let i = 0; i < 20; i++) await say(`deux-${i}`);
    await until(async () => (await kept('deux')).length >= 20);
    await sleep(300);
    const list = await kept('deux');
    check(P + 'un message Discord reçu par les deux est traité une fois', once(list, 'deux', 20), JSON.stringify(list));
    const q = app('./utils/jobQueue').getQueue();
    const workers = async () => (await q.getWorkers()).length;
    await until(async () => (await workers()) === 1);
    check(P + 'les tâches planifiées ne tournent que chez le meneur', (await workers()) === 1 && (await until(async () => Object.keys(await redis.hgetall('jobs:last')).length > 0)), String(await workers()));

    // ── What each keeps in memory ──
    const scrape = (n, t) => call(n, 'GET', '/metrics', { headers: { Authorization: `Bearer ${t}` } }).then(r => r.status);
    await inside(a, "await app('./utils/metrics').setMetrics(false)");
    await scrape(b, 'x');
    const t = (await inside(a, "return app('./utils/metrics').setMetrics(true)")).token;
    await sleep(100);
    const opened = await scrape(b, t);
    await inside(a, "await app('./utils/metrics').setMetrics(false)");
    await sleep(100);
    const closed = await scrape(b, t);
    check(P + 'un réglage changé sur l un vaut aussitôt sur l autre (dans les deux sens)', opened === 200 && closed !== 200, JSON.stringify([opened, closed]));
    const caches = await inside(b, `
      const db = app('./utils/tenantDb').getTenantDb('${G}');
      const read = async () => [(await app('./utils/staffI18n').staffT('${G}')).lang, await app('./utils/idleTimeout').idleMinutes(db, '${G}')];
      return read();`);
    const [cfg] = await db('SELECT staff_language, idle_timeout_minutes FROM guild_config WHERE id = 1');
    const other = caches[0] === 'de' ? 'es' : 'de';
    const saved = await call(a, 'PATCH', '/api/config', { sid: sessions.F, body: { staffLanguage: other, idleTimeoutMinutes: 45 } });
    await sleep(100);
    const after = await inside(b, `return [(await app('./utils/staffI18n').staffT('${G}')).lang, await app('./utils/idleTimeout').idleMinutes(app('./utils/tenantDb').getTenantDb('${G}'), '${G}')];`);
    await db('UPDATE guild_config SET staff_language = ?, idle_timeout_minutes = ? WHERE id = 1', [cfg.staff_language, cfg.idle_timeout_minutes]);
    check(P + 'langue de l équipe et déconnexion automatique : enregistrées sur l un, suivies par l autre', saved.status === 200 && after.join() === `${other},45`, JSON.stringify([saved.status, saved.body, caches, after]));
    const unknown = await inside(b, "return [app('./utils/spaces').isTest('9123456789012345678'), app('./utils/spaces').isTest('" + G + "')]");
    check(P + 'un espace sans Discord encore inconnu ici est traité comme un espace d essai : rien n en sort', unknown.join() === 'true,false', JSON.stringify(unknown));

    const token = await inside(a, "return app('./utils/transcriptServer').hostTranscript('<p>page é</p>')");
    const page = await call(b, 'GET', `/t/${token}`);
    const small = await inside(a, `
      const T = app('./utils/transcriptServer'), big = () => require('crypto').randomBytes(5 * 1048576).toString('latin1');
      const first = await T.hostTranscript(big()); for (let i = 0; i < 4; i++) await T.hostTranscript(big());
      return { first, bytes: (await app('./utils/redis').getRedis().zrange('tpages', 0, -1)).reduce((n, m) => n + Number(m.split(':')[1]), 0) };`.replace("require('crypto')", "app('./node_modules/ioredis') && process.getBuiltinModule('crypto')"));
    check(P + 'la page d un transcript s ouvre sur l autre conteneur, et la place prise dans Redis est bornée', page.status === 200 && page.body === '<p>page é</p>' && (await call(b, 'GET', `/t/${small.first}`)).status === 410 && small.bytes > 0 && small.bytes <= 16 * 1048576, JSON.stringify([page, small]));

    const news = await Promise.all([a, b].map(n => call(n, 'POST', '/api/newsletter/send', { sid: sessions.F, body: { message: 'Bonjour à tous' } })));
    check(P + 'le message à l équipe demandé aux deux en même temps part une fois', news.map(x => x.status).sort().join() === '200,429', JSON.stringify(news));

    // ── Live events ──
    const events = [];
    const stream = await new Promise(resolve => {
      const r = http.request({ host: '127.0.0.1', port: b.port, path: '/api/events', headers: { Cookie: 'connect.sid=' + encodeURIComponent('s:' + sign(sessions.F, config.dashboard.sessionSecret)) } }, res => { res.on('data', d => events.push(String(d))); res.on('error', () => null); resolve(r); });
      r.on('error', () => null); r.end();
    });
    await until(() => events.join('').includes('connected'), 3000);
    const count = x => events.join('').split(x).length - 1;
    await inside(a, `app('./utils/sse').broadcast('config', { mark: 'direct-1' }, '${G}')`);
    await until(() => count('direct-1'), 3000);
    // The very first event of a container whose own subscription is not there yet
    await inside(a, `const S = app('./utils/sse'); await S.stopBus(); S.broadcast('config', { mark: 'direct-2' }, '${G}')`);
    await until(() => count('direct-2'), 3000);
    // The one with the page open: delivered at once, and its own message comes back later through Redis
    await inside(b, `const S = app('./utils/sse'), r = app('./utils/redis').getRedis(), publish = r.publish; await S.stopBus();
      r.publish = async (...x) => { await new Promise(y => setTimeout(y, 300)); return publish.apply(r, x); };
      S.broadcast('config', { mark: 'direct-3' }, '${G}'); await new Promise(y => setTimeout(y, 600)); r.publish = publish;`);
    await sleep(200);
    check(P + 'un événement en direct arrive une fois à la page ouverte sur l autre, même quand l émetteur vient de perdre Redis', count('direct-1') === 1 && count('direct-2') === 1 && count('direct-3') === 1, JSON.stringify([count('direct-1'), count('direct-2'), count('direct-3')]));
    const idle = `return app('./utils/idleTimeout').idleMinutes(app('./utils/tenantDb').getTenantDb('${G}'), '${G}')`;
    await inside(b, idle);
    await db('UPDATE guild_config SET idle_timeout_minutes = 77 WHERE id = 1'); // a change B is not told about
    const stale = await inside(b, idle);
    await redis.client('KILL', 'TYPE', 'pubsub', 'SKIPME', 'yes');
    await until(() => count('event: resync'), 5000);
    check(P + 'après une coupure de Redis, la page recharge ce qu elle a pu manquer', count('event: resync') >= 1, events.slice(-3).join('|'));
    stream.destroy();
    // The simulated Discord was cut as well: back before going on
    await until(async () => (await redis.pubsub('NUMSUB', 't:run:A', 't:run:B', 't:discord')).filter((_, i) => i % 2).map(Number).join() === '1,1,2');
    const fresh = await until(async () => (await inside(b, idle)) === 77, 3000);
    await db('UPDATE guild_config SET idle_timeout_minutes = ? WHERE id = 1', [cfg.idle_timeout_minutes]);
    await inside(b, `app('./utils/idleTimeout').clearIdleCache('${G}')`);
    check(P + 'après une coupure de Redis, ce qui était gardé en mémoire est relu', stale !== 77 && fresh === true, JSON.stringify([stale, fresh]));

    // ── Renewal of the access to a mailbox ──
    let renewals = 0;
    const provider = http.createServer((rq, rs) => { rq.resume(); rq.on('end', async () => { const n = ++renewals; await sleep(300); rs.setHeader('Content-Type', 'application/json'); rs.end(JSON.stringify({ access_token: `acces-${n}`, refresh_token: `suite-${n}`, expires_in: 3600 })); }); });
    await new Promise(r => provider.listen(0, '127.0.0.1', r));
    const [mail] = await db('SELECT * FROM email_settings WHERE id = 1');
    // Sealed by a container: this process may have changed its keys since
    const seal = v => inside(a, `return app('./utils/secretBox').seal('${v}')`);
    const [oauthSetting] = await globalQuery("SELECT v FROM instance_settings WHERE k = 'mail_oauth'");
    await db('INSERT INTO email_settings (id) VALUES (1) ON DUPLICATE KEY UPDATE id = id');
    await db("UPDATE email_settings SET auth_mode = 'google', oauth_refresh = ?, oauth_access = NULL, oauth_expires_at = NULL WHERE id = 1", [await seal('debut')]);
    await app('./utils/instanceSettings').setSetting('mail_oauth', { google: { enabled: true, clientId: 'x', clientSecret: await seal('y') } });
    const renew = `const M = app('./utils/mailOAuth'); M.PROVIDERS.google.token = () => 'http://127.0.0.1:${provider.address().port}/';
      const s = { auth_mode: 'google', oauth_refresh: 'debut' }; Object.defineProperty(s, '_db', { value: app('./utils/tenantDb').getTenantDb('${G}') }); return M.accessToken(s);`;
    const access = await Promise.all([inside(a, renew), inside(b, renew)]).catch(err => [err.message]);
    check(P + 'l accès à une boîte e-mail est renouvelé une fois pour les deux', renewals === 1 && access.join() === 'acces-1,acces-1', JSON.stringify([renewals, access]));
    provider.close();
    if (mail) await db('UPDATE email_settings SET auth_mode = ?, oauth_refresh = ?, oauth_access = ?, oauth_expires_at = ? WHERE id = 1', [mail.auth_mode, mail.oauth_refresh, mail.oauth_access, mail.oauth_expires_at]);
    else await db('DELETE FROM email_settings WHERE id = 1');
    if (oauthSetting) await globalQuery("UPDATE instance_settings SET v = ? WHERE k = 'mail_oauth'", [typeof oauthSetting.v === 'string' ? oauthSetting.v : JSON.stringify(oauthSetting.v)]);
    else await globalQuery("DELETE FROM instance_settings WHERE k = 'mail_oauth'");

    const checking = await inside(a, `
      const real = app('./utils/tenantDb').getTenantDb('${G}');
      const slow = Object.assign(async (...x) => { await new Promise(r => setTimeout(r, 400)); return real(...x); }, real);
      app('./utils/auditChain').startCheck(slow).catch(() => null); return true;`);
    const chain = `return (await app('./utils/auditChain').status(app('./utils/tenantDb').getTenantDb('${G}'))).running`;
    await sleep(50);
    const during = await inside(b, chain);
    const done = await until(async () => !(await inside(b, chain)), 15000);
    check(P + 'la vérification du journal lancée sur l un est annoncée en cours, puis finie, par l autre', checking && during === true && done === true, JSON.stringify([during, done]));

    // ── A job reaching a container that no longer leads ──
    const left = await inside(b, `
      const { Worker } = app('./node_modules/bullmq');
      const w = await app('./utils/jobQueue').startWorkers(client); await new Promise(r => setTimeout(r, 200));
      const n = { moved: 0, done: 0 }; w.on('completed', () => n.done++); w.on('failed', () => n.done++);
      const q = app('./utils/jobQueue').getQueue(); await q.pause(true).catch(() => null); await q.resume();
      for (let i = 0; i < 10; i++) await q.add('ticket-reminders', {}, { removeOnComplete: true });
      await new Promise(r => setTimeout(r, 1500)); await w.close(); return n;`);
    const all = await until(async () => { const c = await q.getJobCounts('waiting', 'active'); return c.waiting + c.active === 0; });
    check(P + 'une tâche tombée chez un conteneur qui ne mène pas est laissée au meneur, sans échec', left.done === 0 && all && !(await q.getFailed()).some(j => j.name === 'ticket-reminders'), JSON.stringify([left, all]));

    // ── The leader dies: nothing lost, nothing done twice, the other keeps its connection ──
    for (let i = 0; i < 5; i++) await say(`mort-${i}`);
    await until(async () => (await kept('mort')).length >= 5);
    let refused = 0, asked = 0, watching = true;
    const watch = (async () => { while (watching) { asked++; if ((await ready(b)) !== 200) refused++; await sleep(50); } })();
    // The next leader takes its time, and the marks of the events already handled are gone meanwhile
    await inside(b, `const R = app('./events/ready'), real = R.migrateTenants, r = app('./utils/redis').getRedis();
      R.migrateTenants = async () => { const k = await r.keys('ha:ev:*'); if (k.length) await r.del(k); await new Promise(x => setTimeout(x, 1000)); return real(); };`);
    const click = (id, locale) => redis.publish('t:discord', JSON.stringify({ name: 'interactionCreate', packet: { id, locale, user: { id: `20000000000000${id}` } } }));
    await click('9001', 'de');
    await until(() => redis.get('locale:200000000000009001'), 3000);
    a.child.kill('SIGKILL'); await a.gone;
    await click('9002', 'de');
    for (let i = 5; i < 15; i++) { await say(`mort-${i}`); await sleep(50); }
    const none = (await kept('mort')).length;
    await until(async () => (await role(b)) === 'leader', TTL * 4);
    await until(async () => (await kept('mort')).length >= 15);
    await sleep(500);
    watching = false; await watch;
    const dead = await kept('mort');
    check(P + 'meneur tué : les messages reçus entre-temps sont traités par le suivant, ceux déjà traités ne le sont pas deux fois', none === 5 && once(dead, 'mort', 15) && dead.slice(5).every((x, i) => x === `mort-${i + 5}`), JSON.stringify([none, dead, b.log.slice(-600)]));
    check(P + 'le conteneur restant n a jamais cessé de servir ni ne s est reconnecté à Discord', refused === 0 && asked > 5 && (await redis.get('t:logins:B')) === '1' && (await until(async () => (await workers()) === 1)), JSON.stringify([refused, asked, await redis.get('t:logins:B')]));

    const clicks = [await redis.get('locale:200000000000009001'), await redis.get('locale:200000000000009002')];
    check(P + 'un clic resté sans réponse trop longtemps n est pas rejoué (la personne l a vu échouer)', clicks.join() === 'de,', JSON.stringify(clicks));

    // ── A clean stop: what is under way finishes, the place is given at once ──
    const c = await boot('C');
    await until(async () => (await ready(c)) === 200);
    await inside(b, `const T = app('./utils/ticketSecrets'), real = T.hideOnArrival; T.hideOnArrival = async (...x) => { await new Promise(r => setTimeout(r, 300)); return real(...x); };`);
    let sending = true, sent = 0;
    const flow = (async () => { while (sending) { await say(`propre-${sent++}`); await sleep(20); } })();
    await sleep(400);
    const stopAt = Date.now();
    b.child.kill('SIGTERM'); await b.gone;
    const left2 = await redis.get('leader:main');
    await until(async () => (await role(c)) === 'leader');
    const took = Date.now() - b.at;
    await sleep(300); sending = false; await flow;
    await until(async () => (await kept('propre')).length >= sent);
    await sleep(300);
    const clean = await kept('propre');
    check(P + 'arrêt normal : chaque message traité une fois, relais pris sans attendre la fin du verrou', b.code === 0 && once(clean, 'propre', sent) && took < TTL * 0.6, JSON.stringify({ code: b.code, sent, kept: clean.length, distinct: new Set(clean).size, took, stop: b.at - stopAt, left2 }));

    // ── A newer container asks for the place ──
    await redis.set('ha:wanted', String(LATEST_VERSION + 5), 'PX', 4000);
    await until(async () => (await role(c)) === 'standby', 6000);
    const gave = [await role(c), await redis.get('leader:main'), await ready(c), await workers()];
    await say('place-0');
    await until(async () => (await role(c)) === 'leader');
    await until(async () => (await kept('place')).length >= 1);
    check(P + 'une version plus récente demande la place : le meneur la laisse en continuant de servir, puis la reprend si personne ne vient', gave[0] === 'standby' && gave[1] === null && gave[2] === 200 && gave[3] === 0 && c.code === null && once(await kept('place'), 'place', 1) && (await until(async () => (await workers()) === 1)), JSON.stringify([gave, await kept('place')]));

    // ── Redis no longer answers the leader only ──
    const d = await boot('D');
    await until(async () => (await ready(d)) === 200);
    const cutAt = Date.now();
    await inside(c, "const R = app('./utils/redis').getRedis(); setTimeout(() => { R.sendCommand = () => new Promise(() => {}); }, 50)");
    await Promise.race([c.gone, sleep(TTL * 3)]);
    const [owner, waited] = [await redis.get('leader:main'), (c.at || Infinity) - cutAt];
    await say('coupe-0');
    await until(async () => (await kept('coupe')).length >= 1);
    check(P + 'meneur coupé de Redis : il s arrête de lui-même avant qu un autre puisse mener', c.code === 1 && waited < TTL * 1.1 + 300 && (owner === null || owner.includes(`:${c.child.pid}:`)) && once(await kept('coupe'), 'coupe', 1) && (await role(d)) === 'leader', JSON.stringify([c.code, waited, owner, await kept('coupe')]));

    // ── A migration that fails for one space does not close the others ──
    const BAD = '323456789012345670';
    await globalQuery("INSERT INTO guilds (guild_id, guild_name, owner_discord_id, owner_discord_tag, status, db_name) VALUES (?, 'Cassé', '1', 'x', 'active', ?)", [BAD, `ticketbot_guild_${BAD}`]);
    try {
      const e = await boot('E');
      await until(async () => (await role(e)) === 'standby');
      await sleep(TTL);
      const blocked = await ready(e);
      await redis.set('ha:migrations', JSON.stringify({ version: LATEST_VERSION, failed: [BAD] }));
      check(P + 'un espace dont la migration a échoué chez le meneur n empêche pas de servir les autres', blocked === 503 && (await until(async () => (await ready(e)) === 200, 5000)), JSON.stringify([blocked, await ready(e), e.code, e.log.slice(-900)]));
      await inside(e, "app('./utils/redis').getRedis().disconnect()");
      check(P + 'un conteneur sans Redis ne reçoit plus de trafic', await until(async () => (await ready(e)) === 503, 3000), String(await ready(e)));
      e.child.kill('SIGKILL'); await e.gone;
    } finally { await globalQuery('DELETE FROM guilds WHERE guild_id = ?', [BAD]); }
    d.child.kill('SIGTERM'); await d.gone;

    // ── Not signed in to Discord: leaves the place to the others, takes it when nobody does ──
    await redis.del('leader:main');
    const h = await boot('H', { discord: false });
    await until(async () => (await role(h)) === 'standby');
    const alone = Date.now();
    await until(async () => (await role(h)) === 'leader');
    check(P + 'sans connexion à Discord, il laisse d abord la place aux autres, puis mène s il est seul', (await role(h)) === 'leader' && Date.now() - alone > TTL * 0.8 && (await ready(h)) === 503, JSON.stringify([Date.now() - alone, await ready(h)]));
    h.child.kill('SIGKILL'); await h.gone;

    // ── The global tables: one container at a time ──
    const conn = await require('mysql2/promise').createConnection({ host: config.database.host, port: config.database.port, user: config.database.user, password: config.database.password });
    await conn.query("SELECT GET_LOCK('migrate:ticketbot_global', 5)");
    let finished = false;
    const tables = app('bootstrap').ensureGlobalTables(config).then(() => { finished = true; });
    await sleep(1500);
    const early = finished;
    await conn.end(); await tables;
    check(P + 'deux démarrages ensemble préparent la base de l instance l un après l autre', early === false && finished === true, String(early));

    // ── Without HA_MODE: one works, the other waits, as before ──
    await redis.del('leader:main', 't:logins:F1', 't:logins:F2');
    const f1 = await boot('F1', { active: false });
    await until(async () => (await ready(f1)) === 200);
    const f2 = await boot('F2', { active: false });
    await until(async () => (await role(f2)) === 'standby');
    await say('passif-0');
    await until(async () => (await kept('passif')).length >= 1);
    await sleep(300);
    check(P + 'sans HA_MODE : l autre attend, sans trafic ni Discord', (await ready(f1)) === 200 && (await ready(f2)) === 503 && (await redis.get('t:logins:F2')) === null && once(await kept('passif'), 'passif', 1) && !(await redis.keys('ha:ev:*')).some(k => k === `ha:ev:m:${880000000000000000n + BigInt(seq)}`), JSON.stringify([await ready(f1), await ready(f2)]));
    for (const n of [f2, f1]) { n.child.kill('SIGTERM'); await n.gone; }

    // ── docker stop speaks to bootstrap.js: the bot stops cleanly and gives the lock ──
    const g = await boot('G', { active: false, token: false, script: 'bootstrap.js' });
    await until(async () => (await ready(g)) === 200, 40000);
    const had = await redis.get('leader:main');
    g.child.kill('SIGTERM');
    await Promise.race([g.gone, sleep(8000)]);
    check(P + 'docker stop : le signal passe de bootstrap.js au bot, qui rend le verrou', !!had && g.code === 0 && (await redis.get('leader:main')) === null && (await call(g, 'GET', '/api/health')).status === 0, JSON.stringify([had, g.code, g.log.slice(-400)]));
  } finally {
    for (const n of nodes.values()) { if (n.code === null) n.child.kill('SIGKILL'); fs.rmSync(n.file, { force: true }); }
    await db("UPDATE tickets SET status = 'closed', closed_at = NOW() WHERE id = ?", [ticket]);
    const trash = [...await redis.keys('t:*'), ...await redis.keys('ha:*'), ...await redis.keys('tpage*')];
    await redis.del('leader:main', `newsletter:last:${G}`, ...trash);
    if (locked) await redis.set('leader:main', locked, 'PX', 20000);
  }
};
