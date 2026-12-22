// Messenger, Instagram and the WhatsApp templates (v14.9, utils/metaMessaging.js, utils/waTemplates.js),
// through the real routes. Meta is played by a local server that records what it is asked: the formats
// are those of its documentation, nothing is sent to it.
const http = require('http');
const crypto = require('crypto');

module.exports.testMetaChannels = async function testMetaChannels({ check, req, app, db, G, sessions, base }) {
  const P = 'Messenger, Instagram, modèles v14.9: ';
  const M = app('./utils/messaging'), T = app('./utils/waTemplates');
  const calls = [];
  let answer = null, templates = [];
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const server = http.createServer((q, s) => {
    const chunks = [];
    q.on('data', c => chunks.push(c));
    q.on('end', () => {
      let json = null;
      try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* nothing */ }
      const call = { method: q.method, url: q.url, auth: q.headers.authorization, json };
      calls.push(call);
      const send = (o, status = 200) => { s.writeHead(status, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(o)); };
      const special = answer?.(call);
      if (special) return send(special.json, special.status);
      if (/^\/fichier/.test(q.url)) { s.writeHead(200, { 'Content-Type': 'image/png' }); return s.end(PNG); }
      if (/subscribed_apps/.test(q.url)) return send({ success: true });
      if (/message_templates/.test(q.url)) return send(/after=suite/.test(q.url) ? { data: templates.slice(2) } : { data: templates.slice(0, 2), paging: { cursors: { after: 'suite' }, next: 'https://suite' } });
      if (/\/104253\/messages$/.test(q.url)) return send({ recipient_id: 'x', message_id: `mid.${calls.length}` });
      if (/\/messages$/.test(q.url)) return send({ messages: [{ id: `wamid.${calls.length}` }] });
      if (/fields=first_name/.test(q.url)) return send({ first_name: 'Inès', last_name: 'Roy' });
      if (/fields=name/.test(q.url)) return send({ name: 'Boutique Lune', username: 'lune' });
      return send({}, 404);
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const own = `http://127.0.0.1:${server.address().port}`;
  const ENV = { WHATSAPP_API_URL: own, META_API_URL: own }, envBefore = Object.fromEntries(Object.keys(ENV).map(k => [k, process.env[k]]));
  Object.assign(process.env, ENV);
  const cfg = app('./utils/config').config, dirBefore = cfg.attachmentsDir;
  cfg.attachmentsDir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'tb-meta-'));
  const [cfgBefore] = await db('SELECT max_tickets_per_day, ticket_mode, bot_language FROM guild_config WHERE id = 1');
  await db("UPDATE guild_config SET max_tickets_per_day = 50, ticket_mode = 'database', bot_language = 'fr' WHERE id = 1");
  app('./utils/i18n').clearGuildLanguageCache(G);
  const put = (channel, body, sid = sessions.F) => req('PUT', `/api/messaging-settings/${channel}`, { sid, body });
  const since = () => { const n = calls.length; return () => calls.slice(n); };
  const ticketsOf = id => db('SELECT * FROM tickets WHERE owner_id = ? ORDER BY id', [id]);
  const notesOf = id => db('SELECT author_tag, content, source FROM ticket_notes WHERE ticket_id = ? ORDER BY id', [id]);
  const reply = (id, content) => req('POST', `/api/tickets/${id}/reply`, { sid: sessions.F, body: { content } });
  const SECRET = 'cle-de-l-application';
  const signed = async (url, o, secret = SECRET) => {
    const body = JSON.stringify(o);
    const r = await fetch(base + new URL(url).pathname, { method: 'POST', body, headers: { 'Content-Type': 'application/json', ...(secret ? { 'X-Hub-Signature-256': `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}` } : {}) } });
    return r.status;
  };
  let n = 0, r;
  try {
    // ── Settings ──
    const PAGE = { enabled: true, pageId: '104253', pageToken: 'jeton-page', appSecret: SECRET };
    const bad = [await put('messenger', { ...PAGE, pageId: 'ma-page' }), await put('messenger', { enabled: true, pageId: '104253' }), await put('instagram', PAGE), await put('messenger', PAGE, sessions.S1)].map(x => x.status);
    answer = c => (/subscribed_apps/.test(c.url) ? { status: 403, json: { error: { message: 'Permission manquante' } } } : null);
    const denied = await put('messenger', PAGE);
    answer = null;
    check(P + 'réglages incomplets refusés, réservés aux fondateurs ; un refus de Meta est dit et rien n est enregistré', bad.join() === '400,400,400,403' && denied.status === 400 && /Permission manquante/.test(denied.body.error) && !(await M.load(db, 'messenger')).enabled, JSON.stringify([bad, denied.body]));
    const asked = since();
    const fb = (await put('messenger', PAGE)).body.messenger;
    const all = (await put('instagram', { ...PAGE, accountId: '178414' })).body, ig = all.instagram;
    const sub = asked().filter(c => /subscribed_apps/.test(c.url));
    check(P + 'la page est abonnée toute seule, les jetons ne reviennent jamais', sub.length === 2 && sub.every(c => c.method === 'POST' && /^\/104253\/subscribed_apps\?subscribed_fields=messages$/.test(c.url) && c.auth === 'Bearer jeton-page')
      && fb.pageTokenSet && fb.appSecretSet && !/jeton-page|cle-de-l/.test(JSON.stringify(all) + JSON.stringify(await db('SELECT config, secrets, token FROM messaging_channels'))), JSON.stringify(sub));
    const verify = async (x, word) => (await fetch(`${base}${new URL(x.url).pathname}?hub.mode=subscribe&hub.challenge=42&hub.verify_token=${word}`)).status;
    check(P + 'chaque adresse répond à la vérification de Meta avec son propre mot', await verify(fb, fb.verifyToken) === 200 && await verify(ig, ig.verifyToken) === 200 && await verify(ig, fb.verifyToken) === 404, '');

    // ── Messenger ──
    const F = M.ownerIdFor('messenger', '9001');
    const ev = (message, { object = 'page', id = '104253', from = '9001' } = {}) => ({ object, entry: [{ id, messaging: [{ sender: { id: from }, recipient: { id }, timestamp: Date.now(), message: { mid: `m${++n}`, ...message } }] }] });
    const refused = [await signed(fb.url, ev({ text: 'faux' }), 'autre'), await signed(fb.url, ev({ text: 'faux' }), null)];
    const ignored = [ev({ text: 'écho', is_echo: true }), ev({ text: 'repris', is_deleted: true }), ev({ text: 'autre page' }, { id: '999999' }), ev({ text: 'insta' }, { object: 'instagram' }), { object: 'page', entry: [{ id: '104253', messaging: [{ sender: { id: '9001' }, read: { watermark: 1 } }] }] }];
    const quiet = []; for (const e of ignored) quiet.push(await signed(fb.url, e));
    check(P + 'signature fausse ou absente refusée ; échos, messages repris et autres pages ignorés', refused.join() === '401,401' && quiet.every(s => s === 200) && !(await ticketsOf(F)).length, JSON.stringify([refused, quiet]));
    let out = since();
    const first = ev({ text: 'Mon colis est perdu', attachments: [{ type: 'image', payload: { url: `${own}/fichier` } }] });
    await signed(fb.url, first); await signed(fb.url, first);
    await signed(fb.url, ev({ text: 'Toujours rien' }));
    const [t] = await ticketsOf(F), notes = t ? await notesOf(t.id) : [];
    const files = t ? await db('SELECT * FROM email_attachments WHERE ticket_id = ?', [t.id]) : [];
    check(P + 'Messenger : un ticket, son fichier, la suite au même endroit, un message renvoyé compté une fois', (await ticketsOf(F)).length === 1 && t.subject === 'Mon colis est perdu' && files.length === 1 && notes.filter(x => /Toujours rien/.test(x.content)).length === 1 && notes.filter(x => /colis est perdu/.test(x.content)).length === 1, JSON.stringify([t?.subject, files.length, notes]));
    const named = out().filter(c => /fields=first_name/.test(c.url));
    check(P + 'le nom est demandé une fois à Meta', t?.owner_tag === 'Inès Roy' && named.length === 1, JSON.stringify([t?.owner_tag, named.length]));
    out = since();
    await reply(t.id, 'Il arrive **demain**');
    const back = out().filter(c => /\/104253\/messages$/.test(c.url));
    check(P + 'Messenger : la réponse repart à la personne', back.length === 1 && back[0].auth === 'Bearer jeton-page' && JSON.stringify(back[0].json) === '{"recipient":{"id":"9001"},"messaging_type":"RESPONSE","message":{"text":"Il arrive demain"}}', JSON.stringify(back));
    out = since();
    const sent = await M.sendToOwner(G, F, async () => ({ content: 'Voici', files: [{ attachment: Buffer.from('%PDF-1.4 essai'), name: 'devis été.pdf' }] }), t.id, { sender: { id: '1' } });
    const att = out().map(c => c.json?.message?.attachment).find(Boolean);
    const path = att && new URL(att.payload.url).pathname;
    const got = path ? await fetch(base + path) : null, bytes = got ? await got.text() : '';
    const guess = await fetch(`${base}/api/messaging-files/${'A'.repeat(43)}`);
    check(P + 'un fichier part par une adresse secrète, toujours téléchargé, inconnue sinon', !!sent && att?.type === 'file' && /^\/api\/messaging-files\/[\w-]{43}$/.test(path) && got.status === 200 && bytes === '%PDF-1.4 essai' && /^attachment/.test(got.headers.get('content-disposition')) && got.headers.get('x-content-type-options') === 'nosniff' && guess.status === 404, JSON.stringify([att, got?.status, guess.status]));

    // ── Instagram ──
    const I = M.ownerIdFor('instagram', '7001'), igEv = m => ev(m, { object: 'instagram', id: '178414', from: '7001' });
    await signed(ig.url, igEv({ text: '', attachments: [{ type: 'share', payload: { url: 'https://www.instagram.com/p/abc' } }] }));
    const [ti] = await ticketsOf(I);
    out = since();
    const long = `${'é'.repeat(400)} ${'ü'.repeat(400)} fin 🎉`;
    await reply(ti?.id, long);
    const igOut = out().filter(c => /\/messages$/.test(c.url)).map(c => c.json);
    check(P + 'Instagram : ticket au nom du compte, publication partagée gardée ; la réponse est coupée à 1000 octets sans rien perdre', ti?.owner_tag === 'Boutique Lune' && (await notesOf(ti.id)).some(x => /instagram\.com\/p\/abc/.test(x.content))
      && igOut.length > 1 && igOut.every(j => j.recipient.id === '7001' && !j.messaging_type && Buffer.byteLength(j.message.text) <= 1000) && igOut.map(j => j.message.text).join('').replace(/\s/g, '') === long.replace(/\s/g, ''), JSON.stringify([ti?.owner_tag, igOut.map(j => Buffer.byteLength(j.message.text))]));
    await db('UPDATE messaging_contacts SET last_inbound_at = NOW() - INTERVAL 25 HOUR WHERE owner_id IN (?)', [[F, I]]);
    out = since();
    await reply(ti.id, 'Trop tard');
    r = await req('GET', `/api/tickets/${ti.id}`, { sid: sessions.F });
    check(P + 'après 24 h rien ne part et le ticket le dit', !out().length && r.body.messaging?.open === false && r.body.messaging.label === 'Instagram' && r.body.messaging.templates === false && (await notesOf(ti.id)).some(x => /📭.*Instagram/.test(x.content)), JSON.stringify([out().length, r.body.messaging]));
    const kinds = app('./utils/requesterKinds');
    check(P + 'canaux reconnus partout', kinds.kindOf(F) === 'messenger' && kinds.kindOf(I) === 'instagram' && kinds.isExternal(I) && (await app('./utils/contacts').resolve(db, F)).identities[0]?.kind === 'messenger', '');

    // ── WhatsApp templates ──
    const body = (text, extra = []) => ({ status: 'APPROVED', language: 'fr', category: 'UTILITY', components: [{ type: 'BODY', text }, ...extra] });
    templates = [
      { name: 'relance', ...body('Bonjour {{1}}, du nouveau pour {{2}} ?', [{ type: 'FOOTER', text: 'Boutique' }]) },
      { name: 'refuse', ...body('x'), status: 'REJECTED' },
      { name: 'image', ...body('x', [{ type: 'HEADER', format: 'IMAGE' }]) },
      { name: 'lien', ...body('x', [{ type: 'BUTTONS', buttons: [{ type: 'URL', url: 'https://example.com/{{1}}' }] }]) },
      { name: 'suivi', ...body('Commande {{numero}}', [{ type: 'HEADER', format: 'TEXT', text: 'Pour {{prenom}}' }]), parameter_format: 'NAMED' },
    ];
    const WA = { enabled: true, phoneNumberId: '106540', accessToken: 'jeton-wa', appSecret: SECRET };
    const wa = (await put('whatsapp', WA)).body.whatsapp;
    await signed(wa.url, { entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: '106540' }, contacts: [{ profile: { name: 'Marc' }, wa_id: '33611' }], messages: [{ from: '33611222333', id: `wamid.t${++n}`, type: 'text', text: { body: 'Allo' } }] } }] }] });
    const W = M.ownerIdFor('whatsapp', '33611222333'), [tw] = await ticketsOf(W);
    await db('UPDATE messaging_contacts SET last_inbound_at = NOW() - INTERVAL 30 HOUR WHERE owner_id = ?', [W]);
    const list = (sid = sessions.F) => req('GET', `/api/tickets/${tw.id}/whatsapp-templates?fresh=1`, { sid });
    const without = await list();
    await put('whatsapp', { ...WA, businessId: '102290' });
    r = await list();
    check(P + 'seuls les modèles approuvés et entièrement en texte sont proposés, les autres sont comptés', without.status === 400 && r.body.templates?.map(x => x.name).join() === 'relance,suivi' && r.body.left === 2, JSON.stringify([without.body, r.body]));
    const send = b => req('POST', `/api/tickets/${tw.id}/whatsapp-template`, { sid: sessions.F, body: { language: 'fr', ...b } });
    out = since();
    const no = [(await send({ name: 'relance', values: { 'body.1': 'Marc' } })).status, (await send({ name: 'image', values: {} })).status, (await send({ name: 'relance', language: 'en', values: {} })).status,
      (await req('POST', `/api/tickets/${ti.id}/whatsapp-template`, { sid: sessions.F, body: { name: 'relance', language: 'fr', values: { 'body.1': 'a', 'body.2': 'b' } } })).status];
    check(P + 'mot manquant, modèle non proposé ou autre canal : refusé sans rien envoyer', no.join() === '400,404,404,400' && !out().some(c => /\/messages$/.test(c.url)), no.join());
    out = since();
    r = await send({ name: 'relance', values: { 'body.1': 'Marc', 'body.2': 'ta\n commande' } });
    const tpl = out().filter(c => /\/106540\/messages$/.test(c.url));
    check(P + 'le modèle part une seule fois, rempli, et devient une réponse du ticket', r.status === 200 && tpl.length === 1 && tpl[0].json.type === 'template' && tpl[0].json.to === '33611222333'
      && JSON.stringify(tpl[0].json.template) === '{"name":"relance","language":{"code":"fr"},"components":[{"type":"body","parameters":[{"type":"text","text":"Marc"},{"type":"text","text":"ta commande"}]}]}'
      && (await notesOf(tw.id)).filter(x => x.source === 'reply' && /Bonjour Marc, du nouveau pour ta commande \?\s+Boutique/.test(x.content)).length === 1, JSON.stringify([r.body, tpl.map(c => c.json), (await notesOf(tw.id)).slice(-2)]));
    const nm = T.build((await T.list(G, db)).templates.find(x => x.name === 'suivi'), { 'header.prenom': 'Zoé', 'body.numero': '12' });
    check(P + 'les mots nommés gardent leur nom', JSON.stringify(nm.components) === '[{"type":"header","parameters":[{"type":"text","parameter_name":"prenom","text":"Zoé"}]},{"type":"body","parameters":[{"type":"text","parameter_name":"numero","text":"12"}]}]', JSON.stringify(nm));
    answer = c => (/\/messages$/.test(c.url) ? { status: 400, json: { error: { code: 132001, message: 'Template does not exist' } } } : null);
    const before = (await notesOf(tw.id)).length;
    r = await send({ name: 'relance', values: { 'body.1': 'a', 'body.2': 'b' } });
    answer = null;
    check(P + 'refusé par Meta : dit à la personne qui envoie, rien n est écrit dans le ticket', r.status === 502 && /Template does not exist/.test(r.body.error) && (await notesOf(tw.id)).length === before, JSON.stringify(r.body));
  } finally {
    for (const [k, v] of Object.entries(envBefore)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    require('fs').rmSync(cfg.attachmentsDir, { recursive: true, force: true }); cfg.attachmentsDir = dirBefore;
    server.close();
    await db("UPDATE tickets SET status = 'closed', closed_at = NOW() WHERE owner_id REGEXP '^(wa|fb|ig):' AND status = 'open'");
    await db('DELETE FROM messaging_channels'); await db('DELETE FROM messaging_contacts');
    await db('UPDATE guild_config SET max_tickets_per_day = ?, ticket_mode = ?, bot_language = ? WHERE id = 1', [cfgBefore.max_tickets_per_day, cfgBefore.ticket_mode, cfgBefore.bot_language]);
    app('./utils/i18n').clearGuildLanguageCache(G);
  }
};
