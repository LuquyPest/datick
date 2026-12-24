// v20.3: what the space is connected to, what it exchanged, and the tries that change nothing
// (utils/integrations.js, utils/exchanges.js). Telegram and Twilio are played by a local server.
const http = require('http');

module.exports.testIntegrations = async function testIntegrations({ check, req, app, db, G, mkSession, sessions, fakeClient, base }) {
  const P = 'intégrations v20.3: ', J = JSON.stringify, F = '100000000000000001', S = '100000000000002031';
  await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'v203', 'support') ON DUPLICATE KEY UPDATE role = 'support'", [S]);
  await mkSession('V203F', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('V203S', { user: { id: S, username: 'v203', role: 'support' }, currentGuildId: G });
  const X = app('./utils/exchanges');
  const as = sid => (method, path, body) => req(method, path, { sid: sessions[sid], body });
  const f = as('V203F'), s = as('V203S');
  const asked = [];
  let refuse = false, voice = '';
  const NUM = '+33644602031', SID = `AC${'3'.repeat(32)}`, BOT = `203203:${'B'.repeat(35)}`;
  const server = http.createServer((q, r) => {
    asked.push(`${q.method} ${q.url.split('?')[0].replace(/^\/bot[^/]+/, '')}`); q.resume();
    const send = (o, code = 200) => { r.writeHead(code, { 'Content-Type': 'application/json' }); r.end(J(o)); };
    if (refuse) return send({ ok: false, description: 'Unauthorized', message: 'Authenticate' }, 401);
    if (/getMe$/.test(q.url)) return send({ ok: true, result: { id: 1, username: 'essai_bot' } });
    if (/^\/bot/.test(q.url)) return send({ ok: true, result: true });
    return send(q.method === 'GET' ? { incoming_phone_numbers: [{ sid: 'PN1', phone_number: NUM, voice_url: voice }] } : { sid: 'PN1' });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const env = { TELEGRAM_API_URL: process.env.TELEGRAM_API_URL, TWILIO_API_URL: process.env.TWILIO_API_URL };
  process.env.TELEGRAM_API_URL = process.env.TWILIO_API_URL = `http://127.0.0.1:${server.address().port}`;
  const [cfg0] = await db('SELECT webhook_url, webhook_secret, webhooks_enabled, ticket_mode FROM guild_config WHERE id = 1');
  const tables = ['messaging_channels', 'telephony_settings', 'webhook_deliveries', 'integration_exchanges'], kept = {};
  for (const t of tables) { kept[t] = await db(`SELECT * FROM ${t}`).catch(() => null); if (kept[t]) await db(`DELETE FROM ${t}`); }
  const last = Number((await db('SELECT COALESCE(MAX(id), 0) AS n FROM tickets'))[0].n);
  const count = async t => Number((await db(`SELECT COUNT(*) AS n FROM ${t}`))[0].n);
  const list = async (query = '') => (await f('GET', `/api/integrations/exchanges${query}`)).body;
  const state = async id => (await f('GET', '/api/integrations')).body.integrations?.find(x => x.id === id);
  let source;
  try {
    // the e-mails left by the other tests are in this journal too: counted before, not assumed absent
    const n = async query => (await list(query)).total, was = { all: await n(''), failed: await n('?result=failed'), in: await n('?direction=in') };
    await db("UPDATE guild_config SET ticket_mode = 'database' WHERE id = 1");
    const denied = [await s('GET', '/api/integrations'), await s('GET', '/api/integrations/exchanges'), await s('POST', '/api/messaging-settings/telegram/test'), await s('POST', '/api/telephony-settings/test'), await s('POST', '/api/monitoring-sources/1/preview'), await s('POST', '/api/extensions/check', {})];
    check(P + 'vue d\'ensemble, échanges et essais réservés aux fondateurs', denied.every(r => r.status === 403), J(denied.map(r => r.status)));

    // ── The journal ──
    check(P + 'une erreur devient un seul mot', [[401, ''], [0, 'connect ECONNREFUSED 10.0.0.1:993'], [0, 'réponse 503'], [0, 'Invalid login: 535 5.7.8'], [0, '550 5.1.1 user unknown'], [404, ''], [0, 'xyz']].map(a => X.reasonOf(...a)).join() === 'auth,unreachable,server,auth,recipient,gone,other', '');
    for (let i = 0; i < 3; i++) await X.write(db, { connector: 'crm', what: 'sync', result: 'failed', error: 'getaddrinfo ENOTFOUND crm.secret.example' });
    await X.write(db, { connector: 'crm', what: 'sync' });
    let j = await list('?connector=crm');
    check(P + 'le même échec dans l\'heure tient sur une ligne, sans le texte de l\'erreur', j.total === 2 && j.rows[0].result === 'ok' && j.rows[1].times === 3 && j.rows[1].reason === 'unreachable' && !J([j, await db('SELECT * FROM integration_exchanges')]).includes('secret.example'), J(j));
    await db("INSERT INTO webhook_deliveries (delivery_id, target, url, event, body, status, attempts, response_status, last_error) VALUES ('v203-a', 'space', 'https://exemple.test/cle-secrete', 'ticket_open', '{\"texte\":\"contenu du ticket\"}', 'failed', 5, 500, 'réponse 500')");
    j = await list('?result=failed');
    check(P + 'les livraisons des webhooks y sont, sans adresse ni contenu ; filtres et nombre', j.total === was.failed + 2 && j.rows.some(r => r.connector === 'webhook' && r.reason === 'server' && r.label === 'ticket_open') && await n('?direction=in') === was.in && (await list('?q=bonjour')).total === 0 && (await list('?connector=pigeon')).total === 0 && !/cle-secrete|contenu du ticket/.test(J(j)), J(j));
    const page = [await list('?limit=1'), await list('?limit=1&offset=1'), await list('?limit=1&offset=2')];
    check(P + 'pages : chaque échange une seule fois', page.every(p => p.total === was.all + 3 && p.rows.length === 1) && new Set(page.map(p => p.rows[0].id)).size === 3, J(page));
    const deliveries = await f('GET', '/api/webhook-deliveries');
    check(P + 'livraisons : l\'hôte seulement', deliveries.body.items[0]?.url === 'exemple.test', J(deliveries.body.items[0]));

    // ── The secret of the webhook ──
    await f('PATCH', '/api/config', { webhookUrl: 'https://exemple.test/x', webhookSecret: 'un-secret-de-webhook-v203', webhooksEnabled: 1 });
    const c = (await f('GET', '/api/config')).body, [{ webhook_secret: real }] = await db('SELECT webhook_secret FROM guild_config WHERE id = 1');
    check(P + 'secret du webhook : gardé, jamais renvoyé', real === 'un-secret-de-webhook-v203' && c.webhookSecret === null && c.webhookSecretSet === true && !J(c).includes('un-secret-de'), J([c.webhookSecret, c.webhookSecretSet]));
    check(P + 'état : dernier échange en échec, avec sa raison', (await state('webhook'))?.state === 'failed' && (await state('webhook')).problem.reason === 'server' && (await state('crm')).state === 'off', J(await state('webhook')));
    await db("INSERT INTO webhook_deliveries (delivery_id, target, url, event, body, status, attempts, created_at) VALUES ('v203-b', 'space', 'https://exemple.test/x', 'ticket_open', '{}', 'delivered', 1, NOW() + INTERVAL 1 SECOND)");
    check(P + 'état : réparé dès qu\'un échange passe', (await state('webhook')).state === 'ok', J(await state('webhook')));

    // ── « Vérifier » : read at the provider, nothing sent ──
    const none = await f('POST', '/api/messaging-settings/telegram/test');
    await f('PUT', '/api/messaging-settings/telegram', { enabled: true, botToken: BOT });
    asked.length = 0;
    const good = await f('POST', '/api/messaging-settings/telegram/test');
    check(P + 'Telegram vérifié : le jeton est lu, rien n\'est envoyé', none.status === 400 && good.status === 200 && /essai_bot/.test(good.body.detail) && /^(GET|POST) \/getMe$/.test(asked.join()), J([none.body, good.body, asked]));
    refuse = true;
    const badKey = await f('POST', '/api/messaging-settings/telegram/test');
    refuse = false;
    j = await list('?connector=telegram');
    check(P + 'Telegram : clé refusée dite, au journal, et l\'état suit', badKey.status === 400 && !J(badKey.body).includes(BOT) && j.rows[0]?.what === 'test' && j.rows[0].reason === 'auth' && (await state('telegram')).state === 'failed', J([badKey.body, j.rows, await state('telegram')]));
    const pigeon = await f('POST', '/api/messaging-settings/pigeon/test');
    await f('PUT', '/api/messaging-settings/sms', { enabled: true, provider: 'http', url: 'https://passerelle.exemple.test/sms', token: 'jeton-passerelle' });
    const blind = await f('POST', '/api/messaging-settings/sms/test');
    check(P + 'passerelle SMS : dit qu\'elle ne se vérifie pas sans envoyer', pigeon.status === 404 && blind.status === 400 && /qu'en envoyant/.test(blind.body.error), J(blind.body));

    // ── Telephony ──
    const phone = await f('PUT', '/api/telephony-settings', { enabled: true, provider: 'twilio', accountSid: SID, number: NUM, authToken: 'jeton-tel-v203', numbers: { [F]: '+33612002031' } });
    voice = 'https://ailleurs.test/voix'; asked.length = 0;
    const moved = await f('POST', '/api/telephony-settings/test');
    voice = phone.body.voiceUrl || phone.body.url || '';
    check(P + 'téléphonie : le numéro branché ailleurs est dit, rien n\'est changé chez Twilio', phone.status === 200 && moved.status === 400 && /rebrancher/.test(moved.body.error) && asked.every(a => a.startsWith('GET ')), J([phone.body, moved.body, asked]));

    // ── Supervision ──
    source = (await f('POST', '/api/monitoring-sources', { name: 'V203 source', kind: 'uptimekuma', priority: 'urgent' })).body;
    const src = (Array.isArray(source) ? source : source.sources || []).find(x => x.name === 'V203 source') || (await app('./utils/monitoringAlerts').listSources(db, G)).find(x => x.name === 'V203 source');
    source = src;
    const down = { monitor: { id: 9, name: 'Site' }, heartbeat: { status: 0 }, msg: 'adresse confidentielle' };
    const n0 = [await count('tickets'), await count('monitoring_alerts'), await count('integration_exchanges')];
    const seen = await f('POST', `/api/monitoring-sources/${src.id}/preview`, { payload: J(down) }), wrong = await f('POST', `/api/monitoring-sources/${src.id}/preview`, { payload: '{' }), other = await f('POST', `/api/monitoring-sources/${src.id}/preview`, { payload: '{"alerts":[]}' });
    check(P + 'supervision : l\'aperçu dit le ticket, et n\'écrit rien', seen.status === 200 && seen.body.alerts.length === 1 && seen.body.alerts[0].firing && seen.body.alerts[0].ticketId === null && wrong.status === 400 && other.status === 400 && J(n0) === J([await count('tickets'), await count('monitoring_alerts'), await count('integration_exchanges')]), J([seen.body, wrong.body, other.body]));
    check(P + 'supervision : pas encore d\'échange', (await state(`monitoring:${src.id}`)).state === 'waiting', J(await state(`monitoring:${src.id}`)));
    const hook = body => fetch(base + new URL(src.url).pathname, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: J(body) });
    const [h1, h2] = [await hook(down), await hook({ rien: true })];
    j = await list(`?connector=monitoring:${src.id}`);
    check(P + 'supervision : l\'alerte reçue mène à son ticket, un appel illisible est dit', h1.ok && h2.ok && j.total === 2 && j.rows.some(r => r.ticketId && r.result === 'ok' && r.name === 'V203 source') && j.rows.some(r => r.result === 'refused' && r.reason === 'format') && !J(j).includes('confidentielle'), J([h1.status, h2.status, j]));
    check(P + 'par numéro de ticket', (await list(`?q=%23${j.rows.find(r => r.ticketId)?.ticketId}`)).rows.some(r => r.connector === 'monitoring'), '');

    // ── Extensions ──
    const manifest = J({ name: 'V203 extension', version: '1.0.0', permissions: ['read_tickets'], webhook: { url: 'https://extension.exemple.test/cle', events: ['ticket_open'] } });
    const x0 = await count('extensions'), said = await f('POST', '/api/extensions/check', { manifest }), broken = await f('POST', '/api/extensions/check', { manifest: '{}' });
    check(P + 'extension : ce qu\'elle demande, avant d\'installer', said.status === 200 && said.body.permissions.join() === 'read_tickets' && said.body.webhook === 'extension.exemple.test' && said.body.installed === false && broken.status === 400 && await count('extensions') === x0, J([said.body, broken.body]));

    // ── Nothing secret, whatever is connected ──
    const all = J([(await f('GET', '/api/integrations')).body, await list('?limit=500')]);
    check(P + 'ni clé, ni numéro, ni adresse dans la vue et le journal', ![BOT, 'jeton-passerelle', 'jeton-tel-v203', NUM, SID, 'exemple.test', 'un-secret-de', src.url.split('/').pop()].some(w => all.includes(w)), String(all.length));
    await db('UPDATE integration_exchanges SET last_at = NOW() - INTERVAL 31 DAY WHERE connector = "crm"');
    await X.purge(db, 'v203', Date.now());
    check(P + 'gardés 30 jours', Number((await db('SELECT COUNT(*) AS n FROM integration_exchanges WHERE connector = "crm"'))[0].n) === 0 && await count('integration_exchanges') > 0, '');
  } finally {
    if (source?.id) await db('DELETE FROM monitoring_sources WHERE id = ?', [source.id]);
    await db('DELETE FROM tickets WHERE id > ?', [last]);
    for (const t of tables) if (kept[t]) {
      await db(`DELETE FROM ${t}`);
      for (const row of kept[t]) await db(`INSERT INTO ${t} (${Object.keys(row).map(k => `\`${k}\``).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`, Object.values(row).map(v => (v && typeof v === 'object' && !(v instanceof Date) && !Buffer.isBuffer(v) ? J(v) : v)));
    }
    await db('UPDATE guild_config SET webhook_url = ?, webhook_secret = ?, webhooks_enabled = ?, ticket_mode = ? WHERE id = 1', [cfg0.webhook_url, cfg0.webhook_secret, cfg0.webhooks_enabled, cfg0.ticket_mode]);
    await db('DELETE FROM dashboard_users WHERE user_id = ?', [S]);
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    server.close();
  }
};
