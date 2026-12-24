// Load test: the real web server and ticket logic against throwaway MariaDB + Redis (never the
// production ones), with a fake Discord client. Measures how the current version holds up:
//   1. data volume       N tickets with their messages (search, lists and stats on a full base)
//   2. ticket creation   new tickets opened in parallel (channel, lock, database)
//   3. live connections  K open real-time streams (SSE), and the delivery time of an event to all
//   4. dashboard load    C simultaneous users for D seconds on the most used routes
//   5. reports           v12 (ROADMAP 4.1): the heavy reads (statistics, analytics, report
//                        builder, NOC, view counters, CSV export), each run R times on its own
// Run: npm run test:load   (tests/load/run-local.sh starts and removes the containers)
//   VOLUME=10k|100k|1m: the measured volumes and their objectives (tests/load/volumes.json)
// Settings (env): TICKETS=5000 MESSAGES=6 NEW_TICKETS=300 SSE=200 CONCURRENCY=50 DURATION=30
//   HISTORY_DAYS=90 (age of the oldest ticket) REPORT_RUNS=5 TENANT_POOL=5 (database connections
//   per server), PROFILE=1 (CPU profile of the server)
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const http = require('http');

const ROOT = path.join(__dirname, '..', '..');
const app = m => require(path.join(ROOT, m));
// A named volume sets the size of the base and the thresholds it is held to (objectives measured
// on this test, see docs/guide/performances.md); any variable set explicitly wins
const VOLUMES = JSON.parse(fs.readFileSync(path.join(__dirname, 'volumes.json'), 'utf8'));
const VOLUME = process.env.VOLUME ? VOLUMES[process.env.VOLUME] : null;
if (process.env.VOLUME && !VOLUME) { console.error(`VOLUME inconnu : ${process.env.VOLUME} (${Object.keys(VOLUMES).join(', ')})`); process.exit(1); }
if (VOLUME) for (const [k, v] of Object.entries({ ...VOLUME.params, ...VOLUME.objectives })) if (process.env[k] === undefined) process.env[k] = String(v);
const env = (k, d) => Number(process.env[k] || d);
const P = {
  volume: process.env.VOLUME || null,
  tenantPool: env('TENANT_POOL', 5),
  tickets: env('TICKETS', 5000), messages: env('MESSAGES', 6), newTickets: env('NEW_TICKETS', 300),
  sse: env('SSE', 200), concurrency: env('CONCURRENCY', 50), duration: env('DURATION', 30),
  historyDays: env('HISTORY_DAYS', 90), reportRuns: env('REPORT_RUNS', 5),
};
const PORT = env('LOAD_HTTP_PORT', 39124);

process.env.REDIS_HOST = process.env.REDIS_HOST || '127.0.0.1';
process.env.REDIS_PORT = process.env.REDIS_PORT || '63792';
const config = {
  token: 'load-token', clientId: '1', webEnabled: true, rateLimits: { apiPerMinute: 10_000_000 }, webServerPort: PORT,
  webServerBaseUrl: `http://localhost:${PORT}`,
  dashboard: { sessionSecret: crypto.randomBytes(32).toString('hex'), discordClientSecret: 'x', discordCallbackUrl: `http://localhost:${PORT}/api/auth/discord/callback` },
  database: { host: process.env.DB_HOST || '127.0.0.1', port: env('DB_PORT', 33062), user: process.env.DB_USER || 'botuser', password: process.env.DB_PASSWORD || 'pw', database: 'ticketbot_global', tenantConnectionLimit: env('TENANT_POOL', 5) },
};
// The web server runs in a child process (same config): the load generator must not share its
// event loop, or the measured latencies would include the generator's own work
const SERVE = process.argv.includes('--serve');
const configFile = SERVE ? process.env.TICKETBOT_CONFIG : path.join(os.tmpdir(), `ticketbot-load-config-${process.pid}.json`);
if (SERVE) Object.assign(config, JSON.parse(fs.readFileSync(configFile, 'utf8')));
else {
  fs.writeFileSync(configFile, JSON.stringify(config));
  process.env.TICKETBOT_CONFIG = configFile;
  process.on('exit', () => { try { fs.unlinkSync(configFile); } catch {} });
}

const sign = require('cookie-signature').sign;
const G = '123456789012345678';
const FOUNDER = '100000000000000001';
const COMMON = 'paiement remboursement commande colis livraison compte connexion mot passe carte banque virement abonnement facture erreur bug jeu serveur discord retard annulation adresse code promo panier stock retour échange garantie'.split(' ');
// v12 (ROADMAP 4.1): a vocabulary of 5,000 words whose frequency follows Zipf's law, as in real
// messages: the 30 common words above come first and are in most messages, the others are rarer
const SYL = ['ba', 'ce', 'di', 'fo', 'gu', 'la', 'me', 'ni', 'po', 'ru', 'sa', 'te', 'vi', 'zo', 'ka', 'ly'];
const WORDS = [...COMMON];
for (let i = 0; WORDS.length < 5000; i++) WORDS.push(SYL[i % 16] + SYL[Math.floor(i / 16) % 16] + SYL[Math.floor(i / 256) % 16] + (i >= 4096 ? 'x' : ''));
const ZIPF = (() => { let t = 0; return WORDS.map((_, r) => (t += 1 / (r + 1))); })();
const zipfWord = () => { const x = Math.random() * ZIPF[ZIPF.length - 1]; let lo = 0, hi = ZIPF.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (ZIPF[m] < x) lo = m + 1; else hi = m; } return WORDS[lo]; };
const sentence = n => Array.from({ length: n }, zipfWord).join(' ');
// What an agent looks for: a word that is not among the most common (a name, a product, an error)
const searchWord = () => WORDS[100 + Math.floor(Math.random() * 2000)];

const agent = new http.Agent({ keepAlive: true, maxSockets: P.concurrency + 20 });
const cookie = sid => 'connect.sid=' + encodeURIComponent('s:' + sign(sid, config.dashboard.sessionSecret));
function request(method, url, sid, body) {
  return new Promise(resolve => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = { Cookie: cookie(sid), 'X-Requested-With': 'XMLHttpRequest' };
    if (payload) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = Buffer.byteLength(payload); }
    const t0 = process.hrtime.bigint();
    const req = http.request({ host: '127.0.0.1', port: PORT, method, path: url, headers, agent }, res => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode, ms: Number(process.hrtime.bigint() - t0) / 1e6 }));
    });
    req.on('error', () => resolve({ status: 0, ms: Number(process.hrtime.bigint() - t0) / 1e6 }));
    req.setTimeout(30000, () => req.destroy());
    if (payload) req.write(payload);
    req.end();
  });
}

const pct = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0);
function stats(list) {
  const s = [...list].sort((a, b) => a - b);
  return { n: s.length, p50: +pct(s, 0.5).toFixed(1), p95: +pct(s, 0.95).toFixed(1), p99: +pct(s, 0.99).toFixed(1), max: +(s[s.length - 1] || 0).toFixed(1) };
}

// Fake Discord client: enough for ticket creation and relays
function fakeClient() {
  const channels = new Map();
  let seq = 0n;
  const mkChannel = id => ({
    id, guildId: G, type: 0, name: 'ticket', isTextBased: () => true, isThread: () => false,
    send: async () => ({ id: 'm', attachments: { first: () => undefined } }),
    setTopic: async () => {}, setName: async function () { return this; }, setParent: async () => {}, delete: async () => {},
    messages: { fetch: async q => (q && typeof q === 'object' ? new Map() : null) },
    permissionOverwrites: { edit: async () => {}, set: async () => {} },
  });
  const guild = {
    id: G, name: 'Charge', iconURL: () => null,
    channels: { create: async () => { const id = String(950000000000000000n + ++seq); const c = mkChannel(id); channels.set(id, c); return c; }, cache: new Map() },
    roles: { fetch: async () => new Map(), everyone: { id: G } },
    members: { fetch: async id => ({ id, roles: { cache: new Map() } }), me: { permissions: { has: () => true } } },
  };
  return {
    isReady: () => true, ws: { status: 0, ping: 20 }, user: { id: '1', username: 'bot' },
    guilds: { fetch: async id => (id === G ? guild : null), cache: new Map([[G, guild]]) },
    channels: { fetch: async id => channels.get(id) || null },
    users: { fetch: async id => ({ id, username: `u${id.slice(-4)}`, tag: `u${id.slice(-4)}`, send: async () => ({}) }) },
  };
}

async function main() {
  const started = Date.now();
  const { ensureGlobalDatabase, ensureGlobalTables } = app('bootstrap');
  await ensureGlobalDatabase(config);
  await ensureGlobalTables(config);
  const { globalQuery } = app('./utils/globalDb');
  const { ensureTenantSchema } = app('./utils/tenantSchema');
  const { getTenantDb } = app('./utils/tenantDb');
  const { getRedis } = app('./utils/redis');
  const redis = getRedis();
  await globalQuery('DROP DATABASE IF EXISTS ticketbot_guild_' + G);
  await globalQuery('DELETE FROM guilds');
  await globalQuery("INSERT INTO guilds (guild_id, guild_name, owner_discord_id, owner_discord_tag, status, db_name) VALUES (?, 'Charge', ?, 'f', 'active', ?)", [G, FOUNDER, 'ticketbot_guild_' + G]);
  await ensureTenantSchema(G);
  const db = getTenantDb(G);
  await db("INSERT INTO guild_config (id, max_tickets_per_day, ticket_subjects) VALUES (1, 1000, ?) ON DUPLICATE KEY UPDATE max_tickets_per_day = 1000", [JSON.stringify(['Paiement', 'Compte', 'Jeu', 'Autre'])]);

  // Staff accounts and sessions (5 live streams per account at most → enough accounts for SSE)
  const staffCount = Math.max(10, Math.ceil(P.sse / 5));
  const staff = Array.from({ length: staffCount }, (_, i) => String(100000000000001000n + BigInt(i)));
  await db('INSERT INTO dashboard_users (user_id, username, role) VALUES ' + staff.map(() => '(?, ?, ?)').join(','),
    staff.flatMap((id, i) => [id, `staff${i}`, i === 0 ? 'fondateur' : 'support']));
  const [{ insertId: gradeId }] = [await db("INSERT INTO grades (name) VALUES ('Support')")];
  for (const p of ['view_tickets', 'reply_ticket']) await db('INSERT INTO grade_permissions VALUES (?, ?)', [gradeId, p]);
  await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES ' + staff.slice(1).map(() => '(?, ?, "x", "x")').join(','), staff.slice(1).flatMap(id => [id, gradeId]));
  const sessions = [];
  for (const [i, id] of staff.entries()) {
    const sid = crypto.randomBytes(16).toString('hex');
    await redis.set('sess:' + sid, JSON.stringify({ cookie: { originalMaxAge: 86400000, httpOnly: true, path: '/' }, user: { id, username: `staff${i}`, role: null }, currentGuildId: G }), 'EX', 7200);
    sessions.push(sid);
  }

  // 1. Data volume: HISTORY_DAYS of history, older tickets closed (the open ones are recent, as in a
  // real space), 8 teams, assignees, first responses and closing times for the reports.
  // Open tickets stay a few thousand whatever the volume: a base grows by its closed tickets
  let t0 = Date.now();
  const subjects = ['Paiement', 'Compte', 'Jeu', 'Autre'];
  const teams = [];
  for (let t = 0; t < 8; t++) teams.push((await db('INSERT INTO teams (name) VALUES (?)', [`Équipe ${t + 1}`])).insertId);
  const members = Math.max(3000, Math.round(P.tickets / 4));
  const openEvery = Math.max(5, Math.round(P.tickets / 3000));
  const BATCH = 2000;
  for (let i = 0; i < P.tickets; i += BATCH) {
    const n = Math.min(BATCH, P.tickets - i);
    const rows = Array.from({ length: n }, (_, k) => {
      const idx = i + k;
      const open = idx % openEvery === 0 && idx >= P.tickets - 3000 * openEvery;
      // oldest first: the ids follow the dates, as in a real base
      const ageMin = Math.max(1, Math.round((1 - (idx + Math.random()) / P.tickets) * P.historyDays * 1440));
      const firstMin = 2 + Math.floor(Math.random() * 240);
      const closeMin = firstMin + Math.floor(Math.random() * 4320);
      return [String(200000000000000000n + BigInt(idx % members)), `membre${idx % members}`, `seed${idx}`, open ? 'open' : 'closed', subjects[idx % 4], ['low', 'normal', 'urgent'][idx % 3],
        teams[idx % teams.length], ageMin, ageMin, open || ageMin <= firstMin ? null : firstMin, open || ageMin <= closeMin ? null : closeMin];
    }).map(r => (r[3] === 'closed' && r[10] === null ? [...r.slice(0, 3), 'open', ...r.slice(4)] : r));
    const { insertId } = await db('INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, priority, team_id, created_at, last_message_at, first_response_at, closed_at) VALUES '
      + rows.map(() => '(?, ?, ?, ?, ?, ?, ?, NOW() - INTERVAL ? MINUTE, NOW() - INTERVAL ? MINUTE + INTERVAL 1 MINUTE, NOW() - INTERVAL ? MINUTE, NOW() - INTERVAL ? MINUTE)').join(','),
      rows.flatMap(r => [...r.slice(0, 9), r[9] === null ? null : r[7] - r[9], r[10] === null ? null : r[7] - r[10]]));
    const assignees = rows.map((r, k) => [insertId + k, staff[(i + k) % staff.length]]).filter((_, k) => (i + k) % 10 < 8);
    if (assignees.length) await db('INSERT INTO ticket_assignees (ticket_id, user_id) VALUES ' + assignees.map(() => '(?, ?)').join(','), assignees.flat());
    const notes = [];
    for (let k = 0; k < n; k++) for (let m = 0; m < P.messages; m++) notes.push([insertId + k, m % 2 ? staff[m % staff.length] : rows[k][0], m % 2 ? 'staff' : rows[k][1], sentence(12), m % 2 ? 'reply' : 'user']);
    for (let j = 0; j < notes.length; j += 5000) {
      const part = notes.slice(j, j + 5000);
      await db('INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES ' + part.map(() => '(?, ?, ?, ?, ?)').join(','), part.flat());
    }
    if (P.tickets >= 100000 && (i / BATCH) % 50 === 49) console.log(`   … ${i + n} tickets`);
  }
  const seedMs = Date.now() - t0;
  const openIds = (await db("SELECT id FROM tickets WHERE status = 'open' LIMIT 2000")).map(r => r.id);
  console.log(`1. Données : ${P.tickets} tickets, ${P.tickets * P.messages} messages en ${(seedMs / 1000).toFixed(1)} s`);

  const client = fakeClient();
  // PROFILE=1: CPU profile of the server (.cpuprofile in tests/load/, opens in Chrome DevTools)
  const execArgv = process.env.PROFILE ? ['--cpu-prof', `--cpu-prof-dir=${__dirname}`] : [];
  const child = require('child_process').fork(__filename, ['--serve'], { env: process.env, execArgv, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const ask = msg => new Promise(resolve => { child.once('message', resolve); child.send(msg); });
  await new Promise((resolve, reject) => { child.once('message', resolve); child.once('exit', code => reject(new Error(`serveur arrêté (${code})`))); });

  // 2. Ticket creation in parallel
  const { createManager } = app('./utils/ticketManager');
  const creation = [];
  let creationErrors = 0;
  t0 = Date.now();
  let next = 0;
  await Promise.all(Array.from({ length: 20 }, async () => {
    while (next < P.newTickets) {
      const i = next++;
      const user = { id: String(300000000000000000n + BigInt(i)), username: `nouveau${i}`, tag: `nouveau${i}`, send: async () => ({}) };
      const s = Date.now();
      try { await createManager(db, client, G).createTicket(user, sentence(15), [], subjects[i % 4], { forceNew: true }); creation.push(Date.now() - s); } catch (err) { if (!creationErrors++) console.error('Première erreur de création :', err?.stack || err); }
    }
  }));
  const creationMs = Date.now() - t0;
  console.log(`2. Création : ${creation.length} tickets en ${(creationMs / 1000).toFixed(1)} s (${(creation.length / (creationMs / 1000)).toFixed(1)}/s), ${creationErrors} erreur(s)`);

  // 3. Live connections (SSE)
  const streams = [];
  let sseOpen = 0;
  const sseReady = Array.from({ length: P.sse }, (_, i) => new Promise(resolve => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: '/api/events', headers: { Cookie: cookie(sessions[Math.floor(i / 5) % sessions.length]), Accept: 'text/event-stream' } }, res => {
      if (res.statusCode === 200) sseOpen++;
      const s = { res, got: null };
      res.on('data', chunk => { if (s.got === null && String(chunk).includes('load_probe')) s.got = Date.now(); });
      streams.push(s);
      resolve();
    });
    req.on('error', () => resolve());
  }));
  await Promise.all(sseReady);
  await new Promise(r => setTimeout(r, 1000));
  const probeAt = Date.now();
  await ask({ type: 'probe', at: probeAt });
  await new Promise(r => setTimeout(r, 3000));
  const delivered = streams.filter(s => s.got).map(s => s.got - probeAt);
  console.log(`3. Temps réel : ${sseOpen}/${P.sse} connexions ouvertes, événement reçu par ${delivered.length} (p95 ${stats(delivered).p95} ms)`);

  // 4. Dashboard load (streams stay open meanwhile)
  const ROUTES = [
    ['liste', 35, () => ['GET', `/api/tickets?status=open&page=${1 + Math.floor(Math.random() * 5)}`]],
    ['fiche', 20, () => ['GET', `/api/tickets/${openIds[Math.floor(Math.random() * openIds.length)]}`]],
    ['messages', 15, () => ['GET', `/api/tickets/${openIds[Math.floor(Math.random() * openIds.length)]}/notes`]],
    ['recherche', 10, () => ['GET', `/api/tickets/search?q=${encodeURIComponent(searchWord())}`]],
    ['ma file', 10, () => ['GET', '/api/tickets/queue']],
    ['note interne', 10, () => ['POST', `/api/tickets/${openIds[Math.floor(Math.random() * openIds.length)]}/notes`, { content: sentence(10) }]],
  ];
  const total = ROUTES.reduce((n, r) => n + r[1], 0);
  const pick = () => { let x = Math.random() * total; for (const r of ROUTES) { if ((x -= r[1]) < 0) return r; } return ROUTES[0]; };
  const results = Object.fromEntries(ROUTES.map(r => [r[0], { ms: [], errors: 0 }]));
  const end = Date.now() + P.duration * 1000;
  await ask({ type: 'cpu-start' });
  t0 = Date.now();
  await Promise.all(Array.from({ length: P.concurrency }, async (_, w) => {
    const sid = sessions[w % sessions.length];
    while (Date.now() < end) {
      const [name, , build] = pick();
      const [method, url, body] = build();
      const r = await request(method, url, sid, body);
      results[name].ms.push(r.ms);
      if (r.status < 200 || r.status >= 300) results[name].errors++;
    }
  }));
  const loadMs = Date.now() - t0;
  const server = await ask({ type: 'cpu-stop' });

  const routes = Object.fromEntries(Object.entries(results).map(([k, v]) => [k, { ...stats(v.ms), rps: +(v.ms.length / (loadMs / 1000)).toFixed(1), errors: v.errors }]));
  const all = Object.values(results).flatMap(v => v.ms);
  const errors = Object.values(results).reduce((n, v) => n + v.errors, 0);
  console.log(`4. Dashboard : ${P.concurrency} utilisateurs simultanés pendant ${P.duration} s`);
  console.table(Object.fromEntries(Object.entries(routes).map(([k, v]) => [k, { 'req/s': v.rps, 'p50 ms': v.p50, 'p95 ms': v.p95, 'p99 ms': v.p99, 'max ms': v.max, erreurs: v.errors }])));
  // 5. Reports: the heavy reads, one at a time (as someone opening the page), REPORT_RUNS times each,
  // agents' streams still open. Their time grows with the base, not with the number of users
  const VIEWS = { open: { status: 'open' }, mine: { status: 'open', assignee: 'me' }, unassigned: { status: 'open', claimed: 'false' }, following: { following: 'me' },
    urgent: { status: 'open', priority: 'urgent' }, sla: { status: 'open', sla: 'breached' }, closed: { status: 'closed' }, all: {} };
  const REPORTS = [
    ['compteurs des vues', 'POST', '/api/tickets/counts', { views: VIEWS }],
    ['liste filtrée (fermés, équipe)', 'GET', `/api/tickets?status=closed&team=${teams[0]}&page=3`],
    // the worst case: two of the most common words (they are in a large share of the messages)
    ['recherche de mots très courants', 'GET', `/api/tickets/search?q=${encodeURIComponent('paiement remboursement')}`],
    ['recherche d\'un mot rare', 'GET', `/api/tickets/search?q=${encodeURIComponent(WORDS[1500])}&status=closed`],
    // v21.1: what the search page asks for, as a support member (their visibility is checked on each ticket)
    ['recherche globale : un nom', 'GET', '/api/search/results?q=membre1234', null, sessions[1]],
    ['recherche globale : messages, un mot courant', 'GET', '/api/search/results?q=paiement&types=messages', null, sessions[1]],
    ['recherche globale : rien de trouvé', 'GET', `/api/search/results?q=${encodeURIComponent('introuvable nulle part')}`, null, sessions[1]],
    ['recherche globale et palette : un mot courant', 'GET', '/api/search/results?q=paiement&types=tickets,contacts,articles,organizations,assets,objects', null, sessions[1]],
    ['recherche globale : page 20 des tickets', 'GET', '/api/search/results?q=paiement&type=tickets&page=20', null, sessions[1]],
    ['dashboard : chiffres', 'GET', '/api/dashboard/stats'],
    ['dashboard : activité', 'GET', '/api/dashboard/activity'],
    ['analytiques : volume 30 j', 'GET', '/api/analytics/volume?days=30'],
    ['analytiques : qualité 30 j', 'GET', '/api/analytics/quality?days=30'],
    ['analytiques : conformité SLA 30 j', 'GET', '/api/analytics/sla-compliance?days=30'],
    ['rapport par équipe 30 j', 'GET', '/api/analytics/breakdown?by=team&days=30'],
    ['rapport par équipe 365 j', 'GET', '/api/analytics/breakdown?by=team&days=365'],
    ['constructeur équipe × priorité 90 j', 'GET', '/api/analytics/builder?rows=team&cols=priority&measures=opened&days=90&compare=1'],
    ['mode NOC', 'GET', '/api/analytics/noc'],
    ['export CSV de tous les tickets', 'GET', '/api/tickets/export'],
  ];
  const reportMs = {};
  const reportErrors = {};
  const reportStopped = {};
  for (const [name, method, url, body, sid = sessions[0]] of REPORTS) {
    reportMs[name] = [];
    reportErrors[name] = 0;
    reportStopped[name] = 0;
    for (let i = 0; i < P.reportRuns; i++) {
      const r = await request(method, url, sid, body);
      reportMs[name].push(r.ms);
      // 422 on a search: stopped on purpose (too many messages match), the person is asked for more words
      if (r.status === 422 && url.includes('/search')) reportStopped[name]++;
      else if (r.status < 200 || r.status >= 300) { if (!reportErrors[name]++) console.error(`5. ${name} : statut ${r.status}`); }
    }
  }
  const reports = Object.fromEntries(Object.entries(reportMs).map(([k, v]) => [k, { ...stats(v), errors: reportErrors[k], stopped: reportStopped[k] }]));
  const reportsMemory = (await ask({ type: 'memory' })).memoryMb;
  console.log(`5. Rapports : chaque lecture lourde ${P.reportRuns} fois, l'une après l'autre (mémoire du serveur ensuite : ${reportsMemory} Mo)`);
  console.table(Object.fromEntries(Object.entries(reports).map(([k, v]) => [k, { 'p50 ms': v.p50, 'max ms': v.max, erreurs: v.errors, 'arrêtées (trop large)': v.stopped }])));

  const report = {
    date: new Date().toISOString(), params: P, node: process.version,
    seed: { tickets: P.tickets, messages: P.tickets * P.messages, seconds: +(seedMs / 1000).toFixed(1) },
    creation: { tickets: creation.length, perSecond: +(creation.length / (creationMs / 1000)).toFixed(1), ...stats(creation), errors: creationErrors },
    sse: { requested: P.sse, open: sseOpen, delivered: delivered.length, ...stats(delivered) },
    load: { requests: all.length, perSecond: +(all.length / (loadMs / 1000)).toFixed(1), errorRate: +(100 * errors / Math.max(1, all.length)).toFixed(2), ...stats(all), routes },
    server: { cpuPercent: +(100 * server.cpuMs / loadMs).toFixed(0), memoryMb: server.memoryMb, eventLoopLagP99Ms: server.lagP99 },
    // the slowest heavy read that answered (a search stopped on purpose takes the time limit, 5 s)
    reports: { runs: P.reportRuns, slowest: Object.entries(reports).filter(([, v]) => !v.stopped).sort((x, y) => y[1].max - x[1].max)[0]?.[0] || null,
      maxMs: Math.max(0, ...Object.values(reports).filter(v => !v.stopped).map(v => v.max)), stopped: Object.values(reports).reduce((n, v) => n + v.stopped, 0),
      errors: Object.values(reports).reduce((n, v) => n + v.errors, 0), memoryMb: reportsMemory, routes: reports },
    totalSeconds: Math.round((Date.now() - started) / 1000),
  };
  console.log(`Total : ${report.load.requests} requêtes, ${report.load.perSecond} req/s, p95 ${report.load.p95} ms, erreurs ${report.load.errorRate} %`);
  console.log(`Serveur : CPU ${report.server.cpuPercent} % d'un cœur, mémoire ${report.server.memoryMb} Mo, retard de la boucle d'événements p99 ${report.server.eventLoopLagP99Ms} ms`);
  const out = path.join(__dirname, P.volume ? `last-report-${P.volume}.json` : 'last-report.json');
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(`Rapport : ${path.relative(ROOT, out)}`);

  for (const s of streams) s.res.destroy();
  child.kill(process.env.PROFILE ? 'SIGINT' : 'SIGTERM');
  await new Promise(r => child.once('exit', r));
  agent.destroy();
  // Optional thresholds (weekly CI run, or before a release). Each one that is set and exceeded is
  // listed, and the run fails: MAX_P95_MS, MAX_ERROR_RATE (%), MAX_CREATION_ERRORS,
  // MAX_SSE_P95_MS, MIN_SSE_DELIVERED (% of the requested streams), MAX_LAG_P99_MS, MAX_REPORT_MS
  // (slowest heavy read), MAX_REPORT_ERRORS, MAX_MEMORY_MB (server), MIN_RPS (dashboard requests per second), MIN_CREATION_PER_SECOND
  const limit = (k, value, over) => {
    if (process.env[k] === undefined || process.env[k] === '') return null;
    const max = Number(process.env[k]);
    return over(value, max) ? `${k} : ${value} pour ${max}` : null;
  };
  const gt = (v, m) => v > m;
  const failed = [
    limit('MAX_P95_MS', report.load.p95, gt),
    limit('MAX_ERROR_RATE', report.load.errorRate, gt),
    limit('MAX_CREATION_ERRORS', report.creation.errors, gt),
    limit('MAX_SSE_P95_MS', report.sse.p95, gt),
    limit('MIN_SSE_DELIVERED', +(100 * report.sse.delivered / Math.max(1, report.sse.requested)).toFixed(1), (v, m) => v < m),
    limit('MAX_LAG_P99_MS', report.server.eventLoopLagP99Ms, gt),
    limit('MIN_RPS', report.load.perSecond, (v, m) => v < m),
    limit('MIN_CREATION_PER_SECOND', report.creation.perSecond, (v, m) => v < m),
    limit('MAX_REPORT_MS', report.reports.maxMs, gt),
    limit('MAX_REPORT_ERRORS', report.reports.errors, gt),
    limit('MAX_MEMORY_MB', Math.max(report.server.memoryMb, report.reports.memoryMb), gt),
  ].filter(Boolean);
  if (failed.length) console.error(`Seuils dépassés :\n  ${failed.join('\n  ')}`);
  process.exit(failed.length ? 1 : 0);
}

// Child process: the web server only, driven by the parent over IPC
async function serve() {
  const { monitorEventLoopDelay } = require('perf_hooks');
  const lag = monitorEventLoopDelay({ resolution: 10 });
  app('./web/server').startWebServer(fakeClient());
  await new Promise(r => setTimeout(r, 300));
  let cpu0 = null;
  process.on('message', msg => {
    if (msg.type === 'probe') { app('./utils/sse').broadcast('load_probe', { at: msg.at }, G); process.send({ ok: true }); }
    if (msg.type === 'memory') process.send({ memoryMb: Math.round(process.resourceUsage().maxRSS / 1024) }); // peak since the start
    if (msg.type === 'cpu-start') { cpu0 = process.cpuUsage(); lag.reset(); lag.enable(); process.send({ ok: true }); }
    if (msg.type === 'cpu-stop') {
      const c = process.cpuUsage(cpu0); lag.disable();
      process.send({ cpuMs: (c.user + c.system) / 1000, memoryMb: Math.round(process.memoryUsage().rss / 1048576), lagP99: +(lag.percentile(99) / 1e6).toFixed(1) });
    }
  });
  process.on('SIGINT', () => process.exit(0)); // lets --cpu-prof write its file
  process.send({ ready: true });
}

(SERVE ? serve() : main()).catch(err => { console.error(err); process.exit(1); });
