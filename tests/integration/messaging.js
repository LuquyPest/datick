// Tickets by WhatsApp, Telegram and SMS (v12.4, utils/messaging.js), through the real routes. Meta,
// Telegram and Twilio are played by a local server that records what it is asked: the formats are those
// of their documentation, nothing is sent to them.
const http = require('http');
const crypto = require('crypto');

module.exports.testMessaging = async function testMessaging({ check, req, app, db, G, sessions, fakeClient, redis, base }) {
  const P = 'messageries v12.4: ';
  const M = app('./utils/messaging');
  // The files received are kept in a folder of their own, as in the tests of the attachments
  const cfg = app('./utils/config').config, dirBefore = cfg.attachmentsDir;
  cfg.attachmentsDir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'tb-msg-'));
  const calls = [];
  let answer = null; // (call) → { status, json } to change one answer
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const server = http.createServer((q, s) => {
    const chunks = [];
    q.on('data', c => chunks.push(c));
    q.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try { json = JSON.parse(raw); } catch { /* a form */ }
      const call = { method: q.method, url: q.url, auth: q.headers.authorization, raw, json };
      calls.push(call);
      const special = answer?.(call);
      const send = (o, status = 200) => { s.writeHead(status, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(o)); };
      if (special) return send(special.json, special.status);
      if (/^\/(file\/|telechargement)/.test(q.url)) { s.writeHead(200, { 'Content-Type': 'image/png' }); return s.end(PNG); }
      if (/\/getMe$/.test(q.url)) return send({ ok: true, result: { id: 1, username: 'exemple_bot' } });
      if (/\/getFile$/.test(q.url)) return send({ ok: true, result: { file_path: 'photos/1.png' } });
      if (/^\/bot/.test(q.url)) return send({ ok: true, result: { message_id: calls.length } });
      if (/^\/media-1/.test(q.url)) return send({ url: `http://127.0.0.1:${server.address().port}/telechargement`, mime_type: 'image/png' });
      if (/\/media$/.test(q.url)) return send({ id: 'envoye-1' });
      if (/\/messages$/.test(q.url)) return send({ messages: [{ id: `wamid.${calls.length}` }] });
      return send({ sid: `SM${calls.length}` }, 201);
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const own = `http://127.0.0.1:${server.address().port}`;
  const ENV = { WHATSAPP_API_URL: own, TELEGRAM_API_URL: own, TWILIO_API_URL: own };
  const envBefore = Object.fromEntries(Object.keys(ENV).map(k => [k, process.env[k]]));
  Object.assign(process.env, ENV);
  const lastTicket = Number((await db('SELECT COALESCE(MAX(id), 0) AS n FROM tickets'))[0].n);
  const [cfgBefore] = await db('SELECT max_tickets_per_day, ticket_mode, bot_language FROM guild_config WHERE id = 1');
  await db("UPDATE guild_config SET max_tickets_per_day = 50, ticket_mode = 'database', bot_language = 'fr' WHERE id = 1");
  app('./utils/i18n').clearGuildLanguageCache(G);

  const put = (channel, body, sid = sessions.F) => req('PUT', `/api/messaging-settings/${channel}`, { sid, body });
  const hook = async (url, body, headers = {}) => { const r = await fetch(base + new URL(url).pathname, { method: 'POST', body, headers }); return { status: r.status, text: await r.text() }; };
  const since = () => { const n = calls.length; return () => calls.slice(n); };
  const ticketsOf = ownerId => db('SELECT * FROM tickets WHERE owner_id = ? ORDER BY id', [ownerId]);
  const notesOf = id => db('SELECT author_tag, content, source FROM ticket_notes WHERE ticket_id = ? ORDER BY id', [id]);
  const reply = (id, message) => req('POST', `/api/tickets/${id}/reply`, { sid: sessions.F, body: { content: message, message } });
  try {
    // ── Settings ──
    const SECRET = 'secret-application-meta', TG = `123456:${'A'.repeat(35)}`, SID = `AC${'0'.repeat(32)}`;
    const denied = await put('whatsapp', { enabled: false }, sessions.S1);
    const bad = [await put('whatsapp', { enabled: true, phoneNumberId: '106540352242922' }), await put('telegram', { enabled: true, botToken: 'pas-un-jeton' }), await put('sms', { enabled: true, provider: 'twilio', accountSid: SID, from: '0612345678', authToken: 'x' }), await put('sms', { enabled: true, provider: 'http', url: 'http://sms.example' }), await put('pigeon', {})];
    check(P + 'réglages réservés aux fondateurs ; un réglage incomplet est refusé', denied.status === 403 && bad.map(x => x.status).join() === '400,400,400,400,404', JSON.stringify([denied.status, bad.map(x => x.status)]));
    const wa = (await put('whatsapp', { enabled: true, phoneNumberId: '106540352242922', accessToken: 'jeton-meta', appSecret: SECRET })).body.whatsapp;
    const asked = since();
    const tg = (await put('telegram', { enabled: true, botToken: TG })).body.telegram;
    const sms = (await put('sms', { enabled: true, provider: 'twilio', accountSid: SID, from: '+33 6 44 60 00 00', authToken: 'jeton-tw' })).body;
    const stored = JSON.stringify(await db('SELECT secrets, token FROM messaging_channels'));
    check(P + 'jetons chiffrés, jamais renvoyés ; laissés vides, ils sont gardés', wa.accessTokenSet && wa.appSecretSet && sms.telegram.botTokenSet && !/jeton-meta|secret-application|AAAAAA|jeton-tw/.test(JSON.stringify(sms) + stored)
      && (await put('whatsapp', { enabled: true, phoneNumberId: '106540352242922' })).status === 200, JSON.stringify(sms));
    const set = asked().find(c => /setWebhook$/.test(c.url));
    check(P + 'Telegram : le bot reçoit seul son adresse et son mot secret', tg.username === 'exemple_bot' && set?.json.url === tg.url && set.json.secret_token === M.checkWord('telegram', tg.url.split('/').pop()), JSON.stringify(set?.json));

    // ── WhatsApp ──
    const challenge = async word => { const r = await fetch(`${base}${new URL(wa.url).pathname}?hub.mode=subscribe&hub.challenge=1158201444&hub.verify_token=${word}`); return `${r.status} ${await r.text()}`; };
    check(P + 'WhatsApp : l adresse répond à la vérification de Meta, et à elle seule', await challenge(wa.verifyToken) === '200 1158201444' && /^404/.test(await challenge('faux')), await challenge(wa.verifyToken));
    let n = 0;
    const waBody = (m, contact = {}) => JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '1', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: '106540352242922' },
      contacts: [{ profile: { name: 'Sheena Nelson' }, wa_id: '16505551234', user_id: 'US.134', ...contact }], messages: [{ from: '16505551234', from_user_id: 'US.134', id: `wamid.in${++n}`, timestamp: '1749416383', type: 'text', ...m }] } }] }] });
    const waPost = (body, secret = SECRET) => hook(wa.url, body, { 'Content-Type': 'application/json', 'X-Hub-Signature-256': `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}` });
    const W = M.ownerIdFor('whatsapp', 'US.134');
    const forged = [await waPost(waBody({ text: { body: 'faux' } }), 'autre'), await hook(wa.url, waBody({ text: { body: 'faux' } })), await hook(wa.url.slice(0, -3) + 'xyz', '{}')];
    check(P + 'WhatsApp : signature fausse ou absente, adresse inconnue → refusé, rien d ouvert', forged.map(x => x.status).join() === '401,401,404' && (await ticketsOf(W)).length === 0, forged.map(x => x.status).join());
    let out = since();
    const first = waBody({ text: { body: 'Ma commande 1287 est\nperdue' } });
    const got = await waPost(first);
    let [t] = await ticketsOf(W);
    const ackd = out().find(c => /\/106540352242922\/messages$/.test(c.url));
    check(P + 'WhatsApp : un message ouvre un ticket, avec accusé de réception', got.status === 200 && t?.owner_tag === 'Sheena Nelson · +16505551234' && t.subject === 'Ma commande 1287 est perdue' && (await notesOf(t.id)).some(x => x.content === 'Ma commande 1287 est\nperdue')
      && ackd?.auth === 'Bearer jeton-meta' && ackd.json.to === '16505551234' && ackd.json.type === 'text' && ackd.json.text.body.length > 10, JSON.stringify([got, t?.owner_tag, t?.subject, ackd]));
    await waPost(first);
    const two = await Promise.all([waPost(waBody({ text: { body: 'Suite un' } })), waPost(waBody({ text: { body: 'Suite deux' } }))]);
    const said = (await notesOf(t.id)).filter(x => x.source === 'user').map(x => x.content);
    check(P + 'WhatsApp : la suite va dans le même ticket ; un message renvoyé par Meta ne compte qu une fois', two.every(x => x.status === 200) && (await ticketsOf(W)).length === 1 && said.length === 3 && said.includes('Suite un') && said.includes('Suite deux'), JSON.stringify(said));
    await waPost(waBody({ type: 'image', image: { id: 'media-1', mime_type: 'image/png', caption: 'La photo' } }));
    const files = await db('SELECT * FROM email_attachments WHERE ticket_id = ?', [t.id]);
    check(P + 'WhatsApp : une photo est jointe au ticket avec sa légende', files.length === 1 && (await notesOf(t.id)).some(x => /^La photo/.test(x.content)), JSON.stringify([files.length, (await notesOf(t.id)).slice(-1)]));
    out = since();
    let r = await reply(t.id, 'Elle arrive **demain**');
    const back = out().filter(c => /\/messages$/.test(c.url));
    check(P + 'WhatsApp : la réponse de l équipe repart par WhatsApp, le texte seul', r.status === 200 && back.length === 1 && back[0].json.text.body === 'Elle arrive demain', JSON.stringify([r.status, back.map(c => c.json)]));
    // Meta says later that it did not arrive
    const sentId = `wamid.${calls.indexOf(back[0]) + 1}`;
    const status = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '106540352242922' }, statuses: [{ id: sentId, status: 'failed', errors: [{ code: 131026, title: 'Message undeliverable' }] }] } }] }] });
    await waPost(status); await waPost(status);
    check(P + 'WhatsApp : un échec annoncé plus tard est dit une fois dans le ticket', (await notesOf(t.id)).filter(x => /📭/.test(x.content) && /Message undeliverable/.test(x.content)).length === 1, JSON.stringify((await notesOf(t.id)).slice(-2)));
    // 24 h without a message: no free answer
    r = await req('GET', `/api/tickets/${t.id}`, { sid: sessions.F });
    const before = r.body.messaging?.open;
    await db('UPDATE messaging_contacts SET last_inbound_at = NOW() - INTERVAL 25 HOUR WHERE owner_id = ?', [W]);
    out = since();
    await reply(t.id, 'Trop tard');
    r = await req('GET', `/api/tickets/${t.id}`, { sid: sessions.F });
    check(P + 'WhatsApp : après 24 h rien ne part, et le ticket le dit', before === true && r.body.messaging?.open === false && !out().some(c => /\/messages$/.test(c.url)) && /24 h/.test((await notesOf(t.id)).map(x => x.content).join('\n')), JSON.stringify([before, r.body.messaging, out().length]));
    // Without a phone number: answered by the ID given to the business
    out = since();
    await waPost(waBody({ from: undefined, from_user_id: 'FR.999', text: { body: 'Sans numéro' } }, { wa_id: undefined, user_id: 'FR.999', profile: { name: 'Zoé', username: 'zoe' } }));
    const [anon] = await ticketsOf(M.ownerIdFor('whatsapp', 'FR.999'));
    const toAnon = out().find(c => /\/messages$/.test(c.url))?.json;
    check(P + 'WhatsApp : une personne sans numéro visible est servie par son identifiant', anon?.owner_tag === 'Zoé' && toAnon?.recipient === 'FR.999' && toAnon.to === undefined, JSON.stringify([anon?.owner_tag, toAnon]));

    // ── Telegram ──
    const TGO = M.ownerIdFor('telegram', '777');
    const tgPost = (message, word = M.checkWord('telegram', tg.url.split('/').pop())) => hook(tg.url, JSON.stringify({ update_id: ++n, message: { message_id: ++n, from: { id: 777, is_bot: false, first_name: 'Ana', language_code: 'es' }, chat: { id: 777, type: 'private' }, ...message } }), { 'X-Telegram-Bot-Api-Secret-Token': word });
    out = since();
    const lie = await tgPost({ text: 'faux' }, 'faux');
    await tgPost({ text: '/start' });
    await tgPost({ text: 'dans un groupe', chat: { id: -5, type: 'group' } });
    const hello = out().filter(c => /sendMessage$/.test(c.url));
    check(P + 'Telegram : mot secret exigé ; /start donne un mode d emploi ; les groupes sont ignorés', lie.status === 401 && hello.length === 1 && hello[0].json.chat_id === '777' && (await ticketsOf(TGO)).length === 0, JSON.stringify([lie.status, hello.map(c => c.json)]));
    await tgPost({ caption: 'Panne', photo: [{ file_id: 'petit' }, { file_id: 'grand' }] });
    [t] = await ticketsOf(TGO);
    const tgFiles = t ? await db('SELECT * FROM email_attachments WHERE ticket_id = ?', [t.id]) : [];
    check(P + 'Telegram : une photo avec sa légende ouvre un ticket ; la plus grande est prise', t?.owner_tag === 'Ana' && t.subject === 'Panne' && tgFiles.length === 1 && out().find(c => /getFile$/.test(c.url))?.json.file_id === 'grand', JSON.stringify([t?.owner_tag, t?.subject, tgFiles.length]));
    // Closed a short while ago: opened again; long ago: a new one
    await db("UPDATE tickets SET status = 'closed', closed_at = NOW() - INTERVAL 2 HOUR WHERE id = ?", [t.id]);
    await tgPost({ text: 'Toujours en panne' });
    const again = await ticketsOf(TGO);
    await db("UPDATE tickets SET status = 'closed', closed_at = NOW() - INTERVAL 30 HOUR WHERE id = ?", [t.id]);
    await tgPost({ text: 'Autre chose' });
    const later = await ticketsOf(TGO);
    check(P + 'Telegram : fermé depuis peu → rouvert ; depuis longtemps → nouveau ticket', again.length === 1 && again[0].status === 'open' && later.length === 2 && later[1].subject === 'Autre chose', JSON.stringify([again.map(x => x.status), later.map(x => x.subject)]));
    let refusals = 0;
    answer = c => (/sendMessage$/.test(c.url) ? (++refusals, { status: 403, json: { ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' } }) : null);
    await reply(later[1].id, 'Bonjour Ana');
    answer = null;
    check(P + 'Telegram : bot bloqué par la personne → dit dans le ticket, sans insister', refusals === 1 && (await notesOf(later[1].id)).some(x => /blocked by the user/.test(x.content)), JSON.stringify([refusals, (await notesOf(later[1].id)).slice(-2)]));

    // ── SMS ──
    const S = M.ownerIdFor('sms', '+33612345678');
    const twPost = (p, tokenTw = 'jeton-tw') => {
      const signed = sms.sms.url + Object.keys(p).sort().map(k => k + p[k]).join('');
      return hook(sms.sms.url, new URLSearchParams(p).toString(), { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': crypto.createHmac('sha1', tokenTw).update(signed).digest('base64') });
    };
    const tw = [await twPost({ From: '+33612345678', Body: 'x', MessageSid: 'SM0' }, 'autre'), await twPost({ From: '+33612345678', To: '+33644600000', Body: 'Plus d\'eau chaude é', MessageSid: 'SM1', NumMedia: '0' })];
    [t] = await ticketsOf(S);
    out = since();
    await reply(t?.id, 'On arrive');
    const smsOut = new URLSearchParams(out().find(c => /Messages\.json$/.test(c.url))?.raw || '');
    check(P + 'SMS (Twilio) : signé → un ticket ; mal signé → refusé ; la réponse part par SMS', tw.map(x => x.status).join() === '401,200' && tw[1].text === '<Response/>' && t?.subject === 'Plus d\'eau chaude é' && smsOut.get('To') === '+33612345678' && smsOut.get('From') === '+33644600000' && smsOut.get('Body') === 'On arrive', JSON.stringify([tw, t?.subject, smsOut.toString()]));
    const gen = (await put('sms', { enabled: true, provider: 'http', url: 'https://sms.example/send', token: 'jeton-http' })).body.sms;
    const g = [await hook(gen.url, '{"from":"0033612345678","text":"Encore"}'), await hook(gen.url, '{"from":"abc","text":"x"}'), await hook(gen.url, 'pas du json')];
    check(P + 'SMS (HTTP) : même numéro → même ticket ; appel mal formé → 400', g.map(x => x.status).join() === '200,400,400' && gen.authTokenSet === false && (await notesOf(t.id)).some(x => x.content === 'Encore') && (await ticketsOf(S)).length === 1, JSON.stringify([g, gen]));
    const parts = M.split(`${'mot '.repeat(500)}fin`, 160);
    check(P + 'un long texte est coupé entre deux mots, sans rien perdre', parts.every(p => p.length <= 160) && parts.join(' ').replace(/\s+/g, ' ') === `${'mot '.repeat(500)}fin`, parts.length);

    // ── Elsewhere: contacts, channel, erasure ──
    const card = await app('./utils/contacts').resolve(db, W);
    const K = app('./utils/requesterKinds');
    const [{ kind }] = await db(`SELECT ${K.kindSql('t.owner_id')} AS kind FROM tickets t WHERE t.id = ?`, [t.id]);
    check(P + 'fiche contact et canal reconnus, le numéro n est pas pris pour une adresse e-mail', card.identities[0]?.kind === 'whatsapp' && !card.contact?.email && kind === 'sms' && K.kindOf(TGO) === 'telegram' && K.kindOf('mail:x') === 'email' && K.kindOf('200000000000000001') === 'discord', JSON.stringify([card, kind]));
    const found = await req('GET', '/api/members/resolve', { sid: sessions.F, query: { email: '+33 6 12 34 56 78' } });
    const gone = await req('DELETE', `/api/members/${S}`, { sid: sessions.F, body: { confirm: S } });
    check(P + 'RGPD : retrouvé par son numéro, puis effacé avec lui', found.body.ids?.some(x => x.id === S && x.kind === 'sms') && gone.status === 200 && (await db('SELECT 1 AS x FROM messaging_contacts WHERE owner_id = ?', [S])).length === 0 && (await ticketsOf(S)).length === 0, JSON.stringify([found.body, gone.body]));
    const fresh = (await req('POST', '/api/messaging-settings/whatsapp/new-address', { sid: sessions.F })).body.whatsapp;
    const oldUrl = await waPost(waBody({ text: { body: 'ancienne adresse' } }));
    await put('telegram', { enabled: false });
    const off = await tgPost({ text: 'éteint' });
    check(P + 'adresse changée → l ancienne ne marche plus ; canal éteint → plus rien n entre', fresh.url !== wa.url && oldUrl.status === 404 && off.status === 404 && calls.some(c => /deleteWebhook$/.test(c.url)), JSON.stringify([oldUrl.status, off.status]));
  } finally {
    for (const [k, v] of Object.entries(envBefore)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    require('fs').rmSync(cfg.attachmentsDir, { recursive: true, force: true }); cfg.attachmentsDir = dirBefore;
    server.close();
    const ids = (await db("SELECT id FROM tickets WHERE id > ? AND owner_id REGEXP '^(wa|tg|sms):'", [lastTicket])).map(x => x.id);
    if (ids.length) await db("UPDATE tickets SET status = 'closed', closed_at = NOW() WHERE id IN (?)", [ids]);
    await db('DELETE FROM messaging_channels'); await db('DELETE FROM messaging_contacts');
    await db('UPDATE guild_config SET max_tickets_per_day = ?, ticket_mode = ?, bot_language = ? WHERE id = 1', [cfgBefore.max_tickets_per_day, cfgBefore.ticket_mode, cfgBefore.bot_language]);
    app('./utils/i18n').clearGuildLanguageCache(G);
  }
};
