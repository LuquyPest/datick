// The integration examples of the documentation (v12, ROADMAP 4.8), really run: the client files and
// receivers of docs/public/examples against the server of the suite, every snippet of the « Documentation
// API » page against a server that records the request, the n8n and Power Automate files.
// PowerShell: `pwsh` (present on the machines of GitHub) or its Docker image; SKIP_PWSH=1 to leave it out.
// n8n: only with N8N=1 (2 GB image); without it its files are checked, not run.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const DIR = path.join(__dirname, '..', '..', 'docs', 'public', 'examples');
const PWSH_IMAGE = 'mcr.microsoft.com/powershell:latest';

// The server under test lives in this process: the programs run beside it, never spawnSync
function run(cmd, args, { env = {}, cwd, input } = {}) {
  return new Promise(resolve => {
    const p = spawn(cmd, args, { cwd, env: { ...process.env, NODE_EXTRA_CA_CERTS: '', ...env } });
    let out = '', err = '';
    const timer = setTimeout(() => p.kill('SIGKILL'), 120000);
    p.stdout.on('data', c => { out += c; }); p.stderr.on('data', c => { err += c; });
    p.on('error', e => { clearTimeout(timer); resolve({ code: -1, out, err: e.message }); });
    p.on('close', code => { clearTimeout(timer); resolve({ code, out: out.trim(), err: err.trim() }); });
    p.stdin.end(input || '');
  });
}
const has = cmd => spawnSync('sh', ['-c', `command -v ${cmd}`]).status === 0;

// Requests recorded, answered by `answer(request)` → { status, headers, body }
function recorder(answer) {
  const requests = [];
  const server = http.createServer((rq, res) => {
    const chunks = [];
    rq.on('data', c => chunks.push(c));
    rq.on('end', () => {
      const r = { method: rq.method, url: rq.url, headers: rq.headers, body: Buffer.concat(chunks).toString('utf8') };
      requests.push(r);
      const a = answer(r, requests.length);
      if (a.destroy) return rq.socket.destroy();
      res.writeHead(a.status, { 'Content-Type': 'application/json; charset=utf-8', ...a.headers });
      res.end(a.body);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ requests, server, url: `http://127.0.0.1:${server.address().port}` })));
}

const post = (url, body, headers = {}) => new Promise((resolve, reject) => {
  const rq = http.request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), ...headers } }, res => { res.resume(); res.on('end', () => resolve({ status: res.statusCode })); });
  rq.on('error', reject);
  rq.end(body);
});

async function testExamples({ check, req, app, db, sid, base, guildId }) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'datick-examples-'));
  const started = [];
  try {
    await db('UPDATE guild_config SET api_keys_enabled = 1 WHERE id = 1');
    const newKey = async (name, permissions) => (await req('POST', '/api/api-keys', { sid, body: { name, permissions } })).body.key;
    const key = await newKey('exemples', ['create_tickets', 'reply_tickets', 'read_tickets']);
    const env = { DATICK_URL: `${base}/`, DATICK_KEY: key };

    // ── PowerShell: on this machine, else in its image ──
    let pwsh = null;
    if (process.env.SKIP_PWSH) console.log('NOTE  exemples v12: PowerShell laissé de côté (SKIP_PWSH)');
    else if (has('pwsh')) pwsh = (file, args, opt) => run('pwsh', ['-NoProfile', '-File', file, ...args], opt);
    else if (has('docker')) {
      pwsh = (file, args, opt = {}) => run('docker', ['run', '--rm', '--network', 'host', '-v', `${path.dirname(file)}:/x:ro`, ...Object.keys(opt.env || {}).flatMap(k => ['-e', k]), '-w', '/tmp', '--entrypoint', 'pwsh', PWSH_IMAGE, '-NoProfile', '-File', `/x/${path.basename(file)}`, ...args], opt);
    }
    if (!process.env.SKIP_PWSH) check('exemples v12: PowerShell disponible pour le test (pwsh ou Docker ; SKIP_PWSH=1 pour s en passer)', !!pwsh);

    const CLIENTS = {
      'cURL': (args, opt) => run('bash', [path.join(DIR, 'datick.sh'), ...args], opt),
      'Python': (args, opt) => run('python3', ['-B', path.join(DIR, 'datick.py'), ...args], opt),
      'JavaScript': (args, opt) => run(process.execPath, [path.join(DIR, 'datick.mjs'), ...args], opt),
      ...(pwsh ? { PowerShell: (args, opt) => pwsh(path.join(DIR, 'datick.ps1'), args, opt) } : {}),
    };

    // More than one page of open tickets, for the pagination
    const filler = Array.from({ length: 130 }, (_, i) => ['200000000000000071', 'exemples', `ex12-${i}`, 'open', `Pagination ${i}`]);
    await db('INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject) VALUES ?', [filler]);
    const subject = 'L\'été "à 20 %" — n°1287 $HOME `id` \\ €';
    for (const [name, client] of Object.entries(CLIENTS)) {
      const idem = `exemple-${name}`;
      const a = await client(['open', 'exemples@example.com', subject, 'Première ligne\nl\'autre « ligne »', idem], { env });
      const [t] = await db('SELECT id, subject FROM tickets WHERE id = ?', [Number(a.out) || 0]);
      const [m] = await db("SELECT content FROM ticket_notes WHERE ticket_id = ? AND source = 'user'", [t?.id || 0]);
      check(`exemples v12: ${name} ouvre un ticket, accents, guillemets et retours à la ligne intacts`, a.code === 0 && t?.subject === subject && m?.content === 'Première ligne\nl\'autre « ligne »', JSON.stringify([a, t, m]));
      const b = await client(['open', 'exemples@example.com', subject, 'x', idem], { env });
      check(`exemples v12: ${name} relancé avec la même clé d idempotence → le même ticket`, b.code === 0 && b.out === a.out, JSON.stringify([a.out, b]));
      const n = await client(['note', a.out, 'Note d\'exemple é'], { env });
      const [note] = await db('SELECT content, source, author_tag FROM ticket_notes WHERE id = ?', [Number(n.out) || 0]);
      check(`exemples v12: ${name} ajoute une note interne au nom de la clé`, n.code === 0 && note?.content === 'Note d\'exemple é' && note.source === 'web' && note.author_tag === 'API · exemples', JSON.stringify([n, note]));

      const l = await client(['list'], { env });
      const [{ n: open }] = await db("SELECT COUNT(*) AS n FROM tickets WHERE status = 'open' AND deleted_at IS NULL AND (visibility_grade_id IS NULL OR visibility_grade_id <> -1)");
      // PowerShell gives objects, shown as blocks « id : 42 » or a table; the others one line per ticket
      const listed = name === 'PowerShell' ? null : l.out.split('\n').map(x => Number(x.split('\t')[0]));
      if (listed) check(`exemples v12: ${name} liste tous les tickets ouverts, page après page, sans doublon`, l.code === 0 && listed.length === Number(open) && new Set(listed).size === listed.length && listed.includes(Number(a.out)), JSON.stringify([l.code, listed.length, open, l.err]));

      const bad = await client(['note', '99999999', 'x'], { env });
      check(`exemples v12: ${name} échoue avec le message du serveur (ticket inconnu)`, bad.code !== 0 && /404/.test(bad.err) && /Ticket introuvable/.test(bad.err), JSON.stringify(bad));
    }
    if (pwsh) {
      fs.writeFileSync(path.join(tmp, 'count.ps1'), `$t = @(& /x/datick.ps1 list)\n"$($t.Count) $(@($t.id | Sort-Object -Unique).Count)"`.replace('/x/datick.ps1', has('pwsh') ? path.join(DIR, 'datick.ps1') : '/x/datick.ps1'));
      if (!has('pwsh')) fs.copyFileSync(path.join(DIR, 'datick.ps1'), path.join(tmp, 'datick.ps1'));
      fs.chmodSync(tmp, 0o755);
      const l = await pwsh(path.join(tmp, 'count.ps1'), [], { env });
      const [{ n: open }] = await db("SELECT COUNT(*) AS n FROM tickets WHERE status = 'open' AND deleted_at IS NULL AND (visibility_grade_id IS NULL OR visibility_grade_id <> -1)");
      check('exemples v12: PowerShell liste tous les tickets ouverts, page après page, sans doublon', l.code === 0 && l.out === `${open} ${open}`, JSON.stringify([l, open]));
    }

    // ── A server that says « later », then one that cuts: what is sent again, and what is not ──
    for (const [name, client] of Object.entries(CLIENTS)) {
      const busy = await recorder((r, n) => (n === 1 ? { status: 429, headers: { 'Retry-After': '1' }, body: '{"error":"Trop de requêtes"}' } : { status: 200, body: '{"id":77}' }));
      const a = await client(['open', 'x@example.com', 's', 'm'], { env: { ...env, DATICK_URL: busy.url } });
      const keys = busy.requests.map(r => r.headers['idempotency-key']);
      check(`exemples v12: ${name} attend et recommence après un 429, avec la même clé d idempotence`, a.code === 0 && a.out === '77' && keys.length === 2 && !!keys[0] && keys[0] === keys[1], JSON.stringify([a, keys]));
      busy.server.close();
      const cut = await recorder(() => ({ status: 503, body: '<html>Bad gateway</html>' }));
      const n = await client(['note', '42', 'x'], { env: { ...env, DATICK_URL: cut.url } });
      check(`exemples v12: ${name} n envoie pas deux fois une note après une erreur 503`, n.code !== 0 && cut.requests.length === 1 && /503/.test(n.err), JSON.stringify([n, cut.requests.length]));
      cut.server.close();
    }

    // ── The same key twice at the same moment: one ticket (a client that gave up waiting and asks again) ──
    const auth = { Authorization: `Bearer ${key}` };
    const before = Number((await db('SELECT COUNT(*) AS n FROM tickets'))[0].n);
    const twice = await Promise.all([1, 2, 3].map(() => req('POST', '/api/v3/tickets', { headers: { ...auth, 'Idempotency-Key': 'en-meme-temps' }, body: { requester: { email: 'double@example.com' }, subject: 'Double', message: 'x', notify: false } })));
    const after = Number((await db('SELECT COUNT(*) AS n FROM tickets'))[0].n);
    const said = Number((await db("SELECT COUNT(*) AS n FROM ticket_notes WHERE ticket_id = ? AND source = 'user'", [twice[0].body.id || 0]))[0].n);
    check('exemples v12: trois requêtes simultanées avec la même Idempotency-Key → un seul ticket, un seul message', after === before + 1 && said === 1 && twice.every(x => x.status === 200 && x.body.id === twice[0].body.id) && twice.filter(x => x.headers['idempotent-replayed']).length === 2, JSON.stringify([after - before, said, twice.map(x => [x.status, x.body.id])]));
    // …and different requests of the same person at the same moment: as many tickets, none mixed with another
    const titles = ['Disque plein', 'Service arrêté', 'Certificat expiré', 'Sauvegarde manquante'];
    const apart = await Promise.all(titles.map(x => req('POST', '/api/v3/tickets', { headers: auth, body: { requester: { email: 'double@example.com' }, subject: x, message: `Alerte : ${x}`, notify: false } })));
    const kept = await Promise.all(apart.map(async x => (await db("SELECT t.subject, GROUP_CONCAT(n.content) AS said FROM tickets t JOIN ticket_notes n ON n.ticket_id = t.id AND n.source = 'user' WHERE t.id = ? GROUP BY t.id", [x.body.id || 0]))[0]));
    check('exemples v12: quatre demandes différentes au même moment pour la même adresse → quatre tickets, chacun son message', new Set(apart.map(x => x.body.id)).size === 4 && kept.every((k, i) => k?.subject === titles[i] && k.said === `Alerte : ${titles[i]}`), JSON.stringify([apart.map(x => [x.status, x.body.id]), kept]));
    {
      // A request that opens nothing frees its key: the next one, corrected, is not stuck behind it
      const scan = app('./utils/guildScan');
      const real = scan.isBlacklistedIn;
      const body = { requester: { email: 'libre@example.com' }, subject: 'Libre', message: 'x', notify: false };
      scan.isBlacklistedIn = async () => true;
      const no = await req('POST', '/api/v3/tickets', { headers: { ...auth, 'Idempotency-Key': 'refusee' }, body });
      scan.isBlacklistedIn = real;
      const yes = await req('POST', '/api/v3/tickets', { headers: { ...auth, 'Idempotency-Key': 'refusee' }, body });
      check('exemples v12: une demande refusée libère sa clé d idempotence', no.status === 403 && yes.status === 200 && !yes.headers['idempotent-replayed'], JSON.stringify([no.status, yes.status]));
    }

    // ── Receivers: calls signed by the real code (utils/webhookDeliveries.js) ──
    const WE = app('./utils/webhookEmitter');
    const realPost = WE.safePostJson;
    const [saved] = await db('SELECT webhooks_enabled, webhook_url, webhook_secret, webhook_events FROM guild_config WHERE id = 1');
    const secret = crypto.randomBytes(16).toString('hex');
    const calls = [];
    let target = null;
    WE.safePostJson = async (url, body, headers) => { calls.push({ body, headers }); return post(target, body, headers); };
    const lastDelivery = async () => (await db('SELECT status, response_status FROM webhook_deliveries ORDER BY id DESC LIMIT 1'))[0];
    await db("UPDATE guild_config SET webhooks_enabled = 1, webhook_url = 'https://hooks.example.com/x', webhook_secret = ?, webhook_events = '[]' WHERE id = 1", [secret]);
    const [{ id: tid }] = await db("SELECT id FROM tickets WHERE subject = 'Double' ORDER BY id DESC LIMIT 1");
    try {
      for (const [name, cmd, args] of [['Python', 'python3', ['-B', path.join(DIR, 'webhook.py')]], ['JavaScript', process.execPath, [path.join(DIR, 'webhook.mjs')]]]) {
        const p = spawn(cmd, args, { env: { ...process.env, NODE_EXTRA_CA_CERTS: '', PORT: '0', DATICK_WEBHOOK_SECRET: secret } });
        started.push(p);
        let out = '';
        p.stdout.on('data', c => { out += c; });
        for (let i = 0; i < 100 && !/listening on/.test(out); i++) await new Promise(r => setTimeout(r, 100));
        target = `http://${/listening on (\S+)/.exec(out)?.[1]}/`;
        calls.length = 0;
        await WE.fireTicketWebhook(db, 'ticket_open', { ticketId: tid, ownerTag: 'é', subject: 'Été' });
        const d = await lastDelivery();
        check(`exemples v12: récepteur ${name}, appel signé par Datick accepté et traité`, d.status === 'delivered' && d.response_status === 204 && out.includes(`ticket_open ${tid} Été`), JSON.stringify([d, out]));
        const { body, headers } = calls[0];
        const count = () => out.split(`ticket_open ${tid}`).length - 1;
        const again = await post(target, body, headers);
        check(`exemples v12: récepteur ${name}, la même livraison n est traitée qu une fois`, again.status === 204 && count() === 1, JSON.stringify([again, out]));
        const ts = Math.floor(Date.now() / 1000) - 600;
        const refused = [
          await post(target, body.replace('Été', 'Ete'), { ...headers, 'X-Datick-Delivery': 'a' }),
          await post(target, body, { ...headers, 'X-Datick-Delivery': 'b', 'X-Datick-Signature': '' }),
          await post(target, body, { ...headers, 'X-Datick-Delivery': 'c', 'X-Datick-Signature': `t=${ts},v1=${crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex')}` }),
          await post(target, body, { ...headers, 'X-Datick-Delivery': 'd', 'X-Datick-Signature': `t=${ts + 600},v1=${'é'.repeat(64)}`.replace(/é/g, 'g') }),
        ].map(x => x.status);
        check(`exemples v12: récepteur ${name}, corps modifié, sans signature, trop ancien ou mal signé → 401`, refused.every(s => s === 401) && count() === 1, JSON.stringify([refused, out]));
        p.kill();
      }

      // ── n8n: the files imported in a real n8n (N8N=1) ──
      const n8nFiles = fs.readdirSync(DIR).filter(f => /^n8n-.*\.json$/.test(f));
      const flows = n8nFiles.map(f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')));
      check('exemples v12: fichiers n8n lisibles, chaque lien mène à un nœud, aucune clé dedans', flows.length === 2 && flows.every(f => {
        const names = new Set(f.nodes.map(n => n.name));
        return Object.entries(f.connections).every(([from, c]) => names.has(from) && c.main.flat().every(x => names.has(x.node))) && !/tb_\d{17}/.test(JSON.stringify(f));
      }));
      if (process.env.N8N) {
        const name = `tb-test-n8n-${process.pid}`, port = Number(process.env.N8N_PORT || 35678);
        started.push({ kill: () => spawnSync('docker', ['rm', '-f', '-v', name]) });
        const kN8n = await newKey('n8n', ['create_tickets', 'read_tickets']);
        const s = await run('bash', [path.join(__dirname, 'n8n-server.sh'), name, String(port), base], { env: { DATICK_KEY: kN8n, DATICK_WEBHOOK_SECRET: secret } });
        check('exemples v12: n8n importe et active les deux workflows', s.code === 0, s.err.slice(-1500));
        if (s.code === 0) {
          const url = `http://127.0.0.1:${port}`;
          const form = new FormData();
          ['n8n@example.com', 'Depuis n8n é', 'Un message\nsur deux lignes'].forEach((v, i) => form.append(`field-${i}`, v));
          const f = await fetch(`${url}/form/datick-open-ticket`, { method: 'POST', body: form });
          let t = null;
          for (let i = 0; i < 50 && !t; i++) { await new Promise(r => setTimeout(r, 200)); [t] = await db("SELECT t.id, n.content FROM tickets t JOIN ticket_notes n ON n.ticket_id = t.id AND n.source = 'user' WHERE t.subject = 'Depuis n8n é'"); }
          check('exemples v12: n8n, le formulaire envoyé ouvre un ticket', f.status === 200 && t?.content.replace(/\r\n/g, '\n') === 'Un message\nsur deux lignes', JSON.stringify([f.status, t]));
          target = `${url}/webhook/datick`;
          const used = async () => (await db("SELECT last_used_at FROM api_keys WHERE name = 'n8n'"))[0].last_used_at;
          await new Promise(r => setTimeout(r, 1000));
          await db("UPDATE api_keys SET last_used_at = NULL WHERE name = 'n8n'");
          calls.length = 0;
          await WE.fireTicketWebhook(db, 'ticket_open', { ticketId: tid, subject: 'Été' });
          const d = await lastDelivery();
          for (let i = 0; i < 50 && !(await used()); i++) await new Promise(r => setTimeout(r, 200));
          check('exemples v12: n8n, webhook signé accepté, puis le ticket relu par l API', d.status === 'delivered' && d.response_status === 204 && !!(await used()), JSON.stringify([d, await used()]));
          await db("UPDATE api_keys SET last_used_at = NULL WHERE name = 'n8n'");
          const { body, headers } = calls[0];
          const ts = Math.floor(Date.now() / 1000) - 600;
          const refused = [await post(target, body.replace('Été', 'Ete'), headers), await post(target, body, { ...headers, 'X-Datick-Timestamp': String(ts), 'X-Datick-Signature': `t=${ts},v1=${crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex')}` })].map(x => x.status);
          await new Promise(r => setTimeout(r, 1500));
          check('exemples v12: n8n, corps modifié ou appel trop ancien → 401, rien d autre ne s exécute', refused.join() === '401,401' && !(await used()), JSON.stringify([refused, await used()]));
        }
      } else console.log('NOTE  exemples v12: n8n non lancé (N8N=1 pour l exécuter)');

      // ── v12.4: subscriptions by a key (utils/apiHooks.js), the Zapier app and the Make scenarios ──
      {
        const inbox = [];
        let answer = 200;
        WE.safePostJson = async (url, body, headers) => { inbox.push({ url, body, headers }); return { status: answer }; };
        const to = url => inbox.filter(c => c.url === url);
        const perms = ['read_tickets', 'manage_hooks', 'create_tickets', 'reply_tickets', 'write_contacts'];
        const kZ = await newKey('zapier', perms), kOther = await newKey('autre', perms), kBlind = await newKey('aveugle', ['manage_hooks']);
        const hooks = (method, p, k, body) => req(method, `/api/v3/hooks${p}`, { headers: { Authorization: `Bearer ${k}` }, body });
        const good = { event: 'ticket_open', url: 'https://zap.example.com/a' };
        const no = [await hooks('POST', '', key, good), await hooks('POST', '', kBlind, good), await hooks('POST', '', kZ, { ...good, url: 'http://zap.example.com/a' }), await hooks('POST', '', kZ, { ...good, event: 'x' })];
        check('abonnements API: sans permission → 403, sans read_tickets → 403, http ou événement inconnu → 400', no.map(x => x.status).join() === '403,403,400,400', no.map(x => x.status).join());

        const appZ = require(path.join(DIR, 'zapier', 'index.js'));
        const bundle = more => ({ authData: { url: `${base}/`, key: kZ }, inputData: {}, ...more });
        const zOf = b => ({ request: async o => {
          const r = appZ.beforeRequest.reduce((q, f) => f(q, null, b), { ...o, headers: { ...o.headers } });
          const x = await fetch(r.url, { method: r.method || 'GET', headers: r.headers, body: r.body && JSON.stringify(r.body) });
          const json = await x.json();
          if (x.status >= 400 && !o.skipThrowForStatus) throw new Error(`${x.status} ${json.error}`);
          return { status: x.status, json };
        } });
        const zap = (f, more) => { const b = bundle(more); return f(zOf(b), b); };
        const who = await zap(appZ.authentication.test);
        check('Zapier: la connexion est vérifiée', !!who.name, JSON.stringify(who));
        const trig = appZ.triggers.ticket_open.operation, hookUrl = 'https://zap.example.com/hook';
        const subscribeData = await zap(trig.performSubscribe, { targetUrl: hookUrl });
        const mine = await hooks('GET', '', kZ), theirs = await hooks('GET', '', kOther), steal = await hooks('DELETE', `/${subscribeData.id}`, kOther);
        check('abonnements API: une clé ne voit et ne retire que les siens, le secret n est plus montré', mine.body.hooks.length === 1 && !JSON.stringify(mine.body).includes(subscribeData.secret) && theirs.body.hooks.length === 0 && steal.status === 404, JSON.stringify([mine.body, theirs.body, steal.status]));

        await WE.fireTicketWebhook(db, 'ticket_close', { ticketId: tid });
        await WE.fireTicketWebhook(db, 'ticket_open', { ticketId: tid, subject: 'Double' });
        const c = to(hookUrl)[0];
        const received = { cleanedRequest: JSON.parse(c?.body || '{}'), rawRequest: { headers: { 'Http-X-Datick-Signature': c?.headers['X-Datick-Signature'] }, content: c?.body }, subscribeData };
        const ran = await zap(trig.perform, received);
        check('Zapier: seul l événement demandé arrive, signé, et le ticket est relu', to(hookUrl).length === 1 && ran.length === 1 && ran[0].ticketId === tid && ran[0].subject === 'Double' && ran[0].id.startsWith(`${tid}-`), JSON.stringify([to(hookUrl).length, ran]).slice(0, 600));
        const fake = await zap(trig.perform, { ...received, rawRequest: { ...received.rawRequest, content: `${c?.body} ` } });
        check('Zapier: un appel modifié est ignoré', fake.length === 0, JSON.stringify(fake));
        const secretId = (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, visibility_grade_id) VALUES ('49', 'u49', 'zap-conf', 'open', 'Très secret', -1)")).insertId;
        await WE.fireTicketWebhook(db, 'ticket_open', { ticketId: secretId, subject: 'Très secret' });
        const conf = to(hookUrl)[1];
        const confRan = await zap(trig.perform, { cleanedRequest: JSON.parse(conf?.body || '{}'), rawRequest: {} });
        check('Zapier: d un ticket confidentiel, seulement le numéro', !!conf && !conf.body.includes('secret') && confRan.length === 1 && Object.keys(confRan[0]).sort().join() === 'event,id,ticketId', JSON.stringify([conf?.body, confRan]));
        const samples = await zap(trig.performList);
        check('Zapier: exemples pour régler un Zap', samples.length > 0 && samples.every(x => x.id && x.ticketId === x.id), JSON.stringify(samples).slice(0, 300));

        const act = (name, inputData) => zap(appZ.creates[name].operation.perform, { inputData });
        const form = { email: 'zap@example.com', name: 'Zoé', subject: 'Depuis Zapier', message: 'L\'été\n"x"', priority: 'urgent', idempotency_key: 'commande-1' };
        const t1 = await act('open_ticket', form), t2 = await act('open_ticket', form);
        const rep = await act('reply_ticket', { id: String(t1.id), message: 'Réponse Zapier' }), note = await act('add_note', { id: t1.id, message: 'Note Zapier' });
        const written = await db('SELECT source, content FROM ticket_notes WHERE id IN (?)', [[rep.note_id || 0, note.note_id || 0]]);
        const card = await act('create_contact', { email: 'zap-contact@example.com', name: 'Zed' });
        const failed = await act('add_note', { id: 99999999, message: 'x' }).catch(e => e.message);
        check('Zapier: ouvrir (sans doublon), répondre, noter, créer un contact ; une erreur est dite', t1.id > 0 && t1.id === t2.id && t1.priority === 'urgent' && written.map(w => `${w.source}:${w.content}`).sort().join() === 'reply:Réponse Zapier,web:Note Zapier'
          && card.id > 0 && card.display_name === 'Zed' && /404/.test(failed), JSON.stringify([t1.id, t2.id, t1.priority, written, card, failed]));

        await zap(trig.performUnsubscribe, { subscribeData });
        check('Zapier: Zap éteint → abonnement retiré', (await hooks('GET', '', kZ)).body.hooks.length === 0);
        await hooks('POST', '', kZ, { event: 'ticket_open', url: 'https://zap.example.com/gone' });
        answer = 410;
        await WE.fireTicketWebhook(db, 'ticket_open', { ticketId: tid });
        answer = 200;
        const left = (await hooks('GET', '', kZ)).body.hooks.length;
        const [end] = await db("SELECT status FROM webhook_deliveries WHERE target LIKE 'hook:%' ORDER BY id DESC LIMIT 1");
        check('abonnements API: réponse 410 → abonnement retiré, rien n est renvoyé', left === 0 && end.status === 'failed', JSON.stringify([left, end]));
        const last = 'https://zap.example.com/last';
        await hooks('POST', '', kOther, { event: 'ticket_open', url: last });
        await db("UPDATE api_keys SET active = 0 WHERE name = 'autre'");
        await WE.fireTicketWebhook(db, 'ticket_open', { ticketId: tid });
        const cutOff = to(last).length;
        await db("UPDATE api_keys SET active = 1 WHERE name = 'autre'");
        await WE.fireTicketWebhook(db, 'ticket_open', { ticketId: tid });
        check('abonnements API: clé révoquée → plus aucun appel', cutOff === 0 && to(last).length === 1, JSON.stringify([cutOff, to(last).length]));
        await db('DELETE FROM api_hooks');
        await db('DELETE FROM tickets WHERE id = ?', [secretId]);

        // Make cannot be run here: the HTTP calls of the files, their mappings replaced by the values of a run
        const flow = f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')).flow;
        const send = async (f, first) => {
          const out = { 1: first };
          for (const m of flow(f).slice(1)) {
            const fill = s => String(s).replace(/\{\{([^}]+)\}\}/g, (_, e) => {
              if (e === 'var.scenario.executionId') return 'run-1';
              const [id, k] = e.split('.');
              if (out[id]?.[k] === undefined) throw new Error(`valeur inconnue : ${e}`);
              return out[id][k];
            }).replace('https://tickets.example.com', base).replace('tb_PASTE_YOUR_KEY', key);
            if (m.module === 'json:TransformToJSON') out[m.id] = { json: JSON.stringify(fill(m.mapper.object)) };
            else {
              const x = await fetch(fill(m.mapper.url), { method: m.mapper.method.toUpperCase(), body: m.mapper.data && fill(m.mapper.data), headers: { ...(m.mapper.contentType && { 'Content-Type': m.mapper.contentType }), ...Object.fromEntries(m.mapper.headers.map(h => [h.name, fill(h.value)])) } });
              out.last = { status: x.status, body: await x.json() };
            }
          }
          return out.last;
        };
        const o = await send('make-open-ticket.json', { email: 'make@example.com', subject: 'Depuis "Make"', message: 'L\'été\nsur deux lignes' });
        const g = await send('make-webhook.json', { ticketId: o.body.id });
        check('Make: les appels HTTP des scénarios acceptés par l API (non exécuté chez Make)', o.status === 200 && g.status === 200 && g.body.subject === 'Depuis "Make"' && g.body.messages[0].content === 'L\'été\nsur deux lignes', JSON.stringify([o, g]).slice(0, 500));
      }
    } finally {
      WE.safePostJson = realPost;
      await db('UPDATE guild_config SET webhooks_enabled = ?, webhook_url = ?, webhook_secret = ?, webhook_events = ? WHERE id = 1', [saved.webhooks_enabled, saved.webhook_url, saved.webhook_secret, typeof saved.webhook_events === 'string' ? saved.webhook_events : JSON.stringify(saved.webhook_events || [])]);
    }

    // ── Power Automate: no way to run it here. The HTTP calls written in the files are sent as they
    //    would be, their expressions replaced by the values of a run ──
    {
      const definition = f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')).definition;
      const fill = (value, data) => JSON.parse(JSON.stringify(value).replace(/@\{([^}]+)\}/g, (_, e) => {
        const p = /^parameters\('(\w+)'\)$/.exec(e), t = /^triggerBody\(\)\?\['(\w+)'\]$/.exec(e);
        const v = p ? data.parameters[p[1]] : t ? data.trigger[t[1]] : e === 'workflow().run.name' ? data.run : undefined;
        if (v === undefined) throw new Error(`expression inconnue : ${e}`);
        return JSON.stringify(String(v)).slice(1, -1);
      }));
      const send = async ({ method, uri, headers, body }) => { const x = await fetch(uri, { method, headers, body: body && JSON.stringify(body) }); return { status: x.status, body: await x.json() }; };
      const parameters = { datickUrl: base, datickKey: key };
      const o = await send(fill(definition('power-automate-open-ticket.json').actions.Open_the_ticket.inputs, { parameters, run: 'run-1', trigger: { email: 'pa@example.com', subject: 'Depuis Power Automate', message: 'L\'été' } }));
      const g = await send(fill(definition('power-automate-webhook.json').actions.About_a_ticket.actions.Read_the_ticket.inputs, { parameters, trigger: { ticketId: o.body.id } }));
      check('exemples v12: Power Automate, les appels HTTP des fichiers acceptés par l API (non exécuté chez Microsoft)', o.status === 200 && g.status === 200 && g.body.subject === 'Depuis Power Automate' && g.body.messages[0].content === 'L\'été', JSON.stringify([o, g]).slice(0, 600));
    }

    // ── « Documentation API »: every example, in each language, sends the request of the description ──
    const { LANGS, exampleRequest, snippet } = await import(path.join(__dirname, '..', '..', 'dashboard', 'src', 'utils', 'apiSnippets.js'));
    const echo = await recorder(() => ({ status: 200, body: '{"ok":true}' }));
    const ops = [];
    for (const v of ['1', '2', '3']) {
      const spec = (await req('GET', `/api/v${v}/openapi.json`)).body;
      for (const [p, methods] of Object.entries(spec.paths)) for (const [method, op] of Object.entries(methods)) ops.push(exampleRequest({ base: `${echo.url}/api/v${v}`, path: p, method, op }));
    }
    const EXT = { curl: 'sh', python: 'py', js: 'mjs', powershell: 'ps1' };
    const samePath = (got, want) => got === want.replace(echo.url, '');
    const compare = (got, want) => got && got.method === want.method && samePath(got.url, want.url) && got.headers.authorization === `Bearer ${key}`
      && (want.body === undefined ? !got.body : /^application\/json/.test(got.headers['content-type']) && JSON.stringify(JSON.parse(got.body)) === JSON.stringify(want.body));
    for (const { id, label } of LANGS) {
      if (id === 'powershell' && !pwsh) continue;
      echo.requests.length = 0;
      const problems = [];
      if (id === 'powershell') { // one start of PowerShell for all: it takes seconds
        const file = path.join(tmp, 'all.ps1');
        fs.writeFileSync(file, `$ErrorActionPreference = 'Stop'\nSet-Location ([IO.Path]::GetTempPath())\n${ops.map(o => snippet(id, o)).join('\n')}\n`);
        const r = await pwsh(file, [], { env });
        if (r.code) problems.push(r.err.slice(0, 500));
      } else {
        for (const [i, o] of ops.entries()) {
          const file = path.join(tmp, `s${i}.${EXT[id]}`);
          fs.writeFileSync(file, snippet(id, o));
          const r = await run({ curl: 'bash', python: 'python3', js: process.execPath }[id], [file], { env, cwd: tmp });
          if (r.code) problems.push(`${o.method} ${o.url}: ${r.err.slice(-300)}`);
        }
      }
      ops.forEach((o, i) => { if (!compare(echo.requests[i], o)) problems.push(`${o.method} ${o.url} ≠ ${JSON.stringify(echo.requests[i])}`.slice(0, 400)); });
      check(`exemples v12: « Documentation API », les ${ops.length} exemples ${label} envoient la requête décrite`, ops.length > 25 && echo.requests.length === ops.length && !problems.length, problems.slice(0, 4).join(' | '));
    }
    echo.server.close();
    // …and every description of a route is translated (es, de, it, pt follow en.js: dashboard/tests/i18n-check.mjs)
    {
      const { ENTRIES } = await import(path.join(__dirname, '..', '..', 'dashboard', 'src', 'i18n', 'en.js'));
      const norm = s => String(s).replace(/\s+/g, ' ').trim();
      const known = new Set(ENTRIES.map(([fr]) => norm(fr)));
      const missing = new Set();
      for (const v of ['1', '2', '3']) {
        const spec = (await req('GET', `/api/v${v}/openapi.json`)).body;
        const texts = [spec.info.description];
        for (const methods of Object.values(spec.paths)) for (const op of Object.values(methods)) texts.push(op.summary, op.description.split('\n\n')[0], ...op.parameters.map(p => p.description));
        for (const t of texts) if (!known.has(norm(t))) missing.add(norm(t).slice(0, 80));
      }
      check('exemples v12: « Documentation API », chaque description de route est traduite', !missing.size, [...missing].join(' | '));
    }
    // …and the lists of the examples are accepted by the real server
    const kAll = await newKey('lectures', ['read_tickets', 'read_contacts', 'read_stats', 'read_articles', 'read_objects', 'read_itsm', 'manage_hooks']);
    const lists = ops.filter(o => o.method === 'GET' && !/\/(42|assets)\b/.test(o.url)).map(o => o.url.replace(echo.url, ''));
    const got = [];
    const [mods] = await db('SELECT problems_enabled, changes_enabled, assets_enabled FROM guild_config WHERE id = 1');
    await db('UPDATE guild_config SET problems_enabled = 1, changes_enabled = 1, assets_enabled = 1 WHERE id = 1');
    for (const u of lists) got.push([u, (await req('GET', u, { headers: { Authorization: `Bearer ${kAll}` } })).status]);
    await db('UPDATE guild_config SET problems_enabled = ?, changes_enabled = ?, assets_enabled = ? WHERE id = 1', [mods.problems_enabled, mods.changes_enabled, mods.assets_enabled]);
    check('exemples v12: les listes des exemples répondent 200 sur le vrai serveur (filtres valables)', got.length >= 8 && got.every(([, s]) => s === 200), JSON.stringify(got.filter(([, s]) => s !== 200)));

    await db("UPDATE tickets SET status = 'closed', closed_at = NOW() WHERE channel_id LIKE 'ex12-%' OR owner_tag IN ('exemples@example.com', 'double@example.com', 'libre@example.com', 'pa@example.com', 'n8n@example.com')");
  } finally {
    for (const p of started) p.kill();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

module.exports = { testExamples };
