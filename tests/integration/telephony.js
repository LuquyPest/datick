// Telephony (v13, utils/telephony.js), through the real routes. Twilio is played by a local server: the
// formats are those of its documentation, no call is made.
const http = require('http');
const crypto = require('crypto');

module.exports.testTelephony = async function testTelephony({ check, req, app, db, G, sessions, mkSession, base }) {
  const P = 'téléphonie v13: ';
  const T = app('./utils/telephony'), cfg = app('./utils/config').config, dir0 = cfg.attachmentsDir;
  cfg.attachmentsDir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'tb-tel-'));
  const SID = `AC${'1'.repeat(32)}`, KEY = 'jeton-twilio-appels', NUM = '+33644600001', TEAM = '+33612000001';
  const asked = [];
  const server = http.createServer((q, s) => {
    let raw = ''; q.on('data', c => { raw += c; });
    q.on('end', () => {
      asked.push({ method: q.method, url: q.url, auth: q.headers.authorization, form: Object.fromEntries(new URLSearchParams(raw)) });
      if (/\/Recordings\//.test(q.url)) { s.writeHead(200, { 'Content-Type': 'audio/mpeg' }); return s.end(Buffer.from('ID3 faux son')); }
      s.writeHead(200, { 'Content-Type': 'application/json' });
      s.end(JSON.stringify(q.method === 'GET' ? { incoming_phone_numbers: [{ sid: 'PNautre', phone_number: '+33644609999' }, { sid: 'PN1', phone_number: NUM }] } : { sid: 'PN1' }));
    });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const own = `http://127.0.0.1:${server.address().port}`, env0 = process.env.TWILIO_API_URL;
  process.env.TWILIO_API_URL = own;
  const F = '100000000000000001', X = '100000000000000781', S = '100000000000000782';
  const [cfg0] = await db('SELECT ticket_mode, bot_language, calendar_id FROM guild_config WHERE id = 1');
  await db("UPDATE guild_config SET ticket_mode = 'database', bot_language = 'fr', calendar_id = NULL WHERE id = 1");
  app('./utils/i18n').clearGuildLanguageCache(G);
  const g = (await db("INSERT INTO grades (name) VALUES ('Téléphone')")).insertId;
  for (const p of ['view_tickets', 'create_ticket', 'reply_ticket']) await db('INSERT INTO grade_permissions VALUES (?, ?)', [g, p]);
  for (const u of [X, S]) await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, 'support')", [u, `tel${u.slice(-1)}`]);
  await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [S, g]);
  await mkSession('TF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await mkSession('TX2', { user: { id: X, username: 'tel1', role: 'support' }, currentGuildId: G });
  await mkSession('TS2', { user: { id: S, username: 'tel2', role: 'support' }, currentGuildId: G });
  const as = sid => (method, path, body, query) => req(method, path, { sid: sessions[sid], body, query });
  const f = as('TF'), s = as('TS2'), x = as('TX2');
  const last = async () => (await db('SELECT * FROM calls ORDER BY id DESC LIMIT 1'))[0];
  const notes = id => db('SELECT content, author_id FROM ticket_notes WHERE ticket_id = ? ORDER BY id', [id]);
  const heard = []; // live events
  const sse = app('./utils/sse'), broadcast0 = sse.broadcast;
  sse.broadcast = (e, d, gid) => { if (e === 'call') heard.push(d); return broadcast0(e, d, gid); };
  try {
    // ── Settings ──
    const denied = (await s('PUT', '/api/telephony-settings', { enabled: false })).status;
    const good = { enabled: true, provider: 'twilio', accountSid: SID, authToken: KEY, number: '+33 6 44 60 00 01', forwardTo: TEAM, greeting: 'Bonjour <Datick> & co' };
    const bad = [];
    for (const b of [{ ...good, accountSid: 'x' }, { ...good, number: '0644' }, { ...good, forwardTo: NUM }, { ...good, ringSeconds: 2 }, { ...good, forwardTo: '', voicemail: false }, { ...good, number: '+33644600002' }]) bad.push((await f('PUT', '/api/telephony-settings', b)).status);
    let r = await f('PUT', '/api/telephony-settings', good);
    const set = asked.filter(a => a.method === 'POST').pop(), [row] = await db('SELECT * FROM telephony_settings');
    const url = r.body.url;
    check(P + 'réglages réservés aux fondateurs, formes fausses et numéro absent du compte refusés', denied === 403 && bad.every(b => b === 400), JSON.stringify([denied, bad]));
    check(P + 'le numéro Twilio est branché tout seul, le jeton scellé et jamais rendu', r.status === 200 && /\/PN1\.json$/.test(set?.url) && set.form.VoiceUrl === `${url}/call` && set.form.StatusCallback === `${url}/end` && r.body.authTokenSet === true && !JSON.stringify([r.body, row]).includes(KEY), JSON.stringify([r.body, set]));

    // ── Twilio ──
    const twilio = async (step, form, { key = KEY, query = '' } = {}) => {
      const u = `${url}/${step}${query}`, sig = crypto.createHmac('sha1', key).update(u + Object.keys(form).sort().map(k => k + form[k]).join('')).digest('base64');
      const a = await fetch(base + new URL(u).pathname + query, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Twilio-Signature': sig }, body: new URLSearchParams(form).toString() });
      return { status: a.status, text: await a.text() };
    };
    const call = (sid, from) => ({ CallSid: sid, From: from, To: NUM });
    const A = '+33611110001';
    const forged = await twilio('call', call('CA0', A), { key: 'autre' }), count0 = (await db('SELECT COUNT(*) AS n FROM calls'))[0].n;
    check(P + 'signature fausse refusée, rien d écrit', forged.status === 401 && Number(count0) === 0, JSON.stringify(forged));
    let t = await twilio('call', call('CA1', A));
    check(P + 'accueil puis transfert vers l équipe', t.status === 200 && t.text.includes('Bonjour &lt;Datick&gt; &amp; co') && t.text.includes(`>${TEAM}</Number>`) && /<Dial timeout="20"/.test(t.text) && heard.at(-1)?.status === 'ringing', t.text);
    const pop = await s('GET', `/api/calls/${heard.at(-1).id}`), popX = await x('GET', `/api/calls/${heard.at(-1).id}`);
    check(P + 'fiche de l appel pour qui voit les tickets ; le direct ne dit pas le numéro', pop.body.phone === A && popX.status === 403 && !JSON.stringify(heard).includes(A), JSON.stringify([pop.body, popX.status, heard]));
    t = await twilio('answered', { CallSid: 'CAfille', From: NUM, To: TEAM }, { query: '?call=CA1' });
    await twilio('after', { ...call('CA1', A), DialCallStatus: 'completed' });
    await twilio('end', { ...call('CA1', A), CallStatus: 'completed' });
    let c = await last();
    check(P + 'répondu : au journal, sans ticket', c.status === 'ended' && !!c.answered_at && c.seconds !== null && c.ticket_id === null, JSON.stringify(c));

    await twilio('call', call('CA2', A));
    t = await twilio('after', { ...call('CA2', A), DialCallStatus: 'no-answer' });
    const early = (await last()).ticket_id;
    await Promise.all([twilio('end', { ...call('CA2', A), CallStatus: 'completed' }), twilio('end', { ...call('CA2', A), CallStatus: 'completed' })]);
    c = await last();
    const missed = c.ticket_id;
    let n = await notes(missed);
    check(P + 'sans réponse : messagerie, puis un ticket « appel manqué », une seule fois', /<Record /.test(t.text) && early === null && c.status === 'missed' && n.filter(y => /Appel manqué de \+33611110001/.test(y.content)).length === 1, JSON.stringify([t.text, c, n]));
    await twilio('recording', { CallSid: 'CA2', RecordingStatus: 'completed', RecordingDuration: '14', RecordingUrl: `${own}/2010-04-01/Accounts/${SID}/Recordings/RE1` });
    await twilio('recording', { CallSid: 'CA2', RecordingStatus: 'completed', RecordingDuration: '14', RecordingUrl: `${own}/2010-04-01/Accounts/${SID}/Recordings/RE1` });
    n = await notes(missed); c = await last();
    check(P + 'message vocal dans le même ticket, avec le son, une seule fois', c.status === 'voicemail' && c.ticket_id === missed && n.filter(y => /Message vocal de .*\(14 s\)[\s\S]*message-vocal\.mp3/.test(y.content)).length === 1 && asked.some(a => /RE1\.mp3$/.test(a.url) && /^Basic /.test(a.auth)), JSON.stringify([c, n]));
    await twilio('call', call('CA3', '+33611110003'));
    await twilio('recording', { CallSid: 'CA3', RecordingStatus: 'completed', RecordingDuration: '1', RecordingUrl: 'https://ailleurs.exemple.test/x' });
    const short = await last();
    await twilio('recording', { CallSid: 'CA3', RecordingStatus: 'completed', RecordingDuration: '9', RecordingUrl: 'https://ailleurs.exemple.test/x' });
    const away = await last();
    check(P + 'raccroché au bip : pas de message ; un son hors de Twilio n est pas lu', short.status === 'ringing' && away.status === 'voicemail' && (await notes(away.ticket_id)).some(y => /adresse refusée/.test(y.content)), JSON.stringify([short, away]));
    await twilio('call', call('CA4', 'anonymous')); await twilio('end', { ...call('CA4', 'anonymous') });
    c = await last();
    check(P + 'numéro masqué : au journal, sans ticket', c.status === 'missed' && c.phone === null && c.ticket_id === null, JSON.stringify(c));

    // Closed: nobody is rung
    const cal = (await db("INSERT INTO calendars (name, timezone, hours, closed_days) VALUES ('Fermé tel', 'Europe/Paris', ?, '[]')", [JSON.stringify(Object.fromEntries(app('./utils/calendars').DAYS.map(d => [d, []])))])).insertId;
    await db('UPDATE guild_config SET calendar_id = ? WHERE id = 1', [cal]);
    t = await twilio('call', call('CA5', '+33611110005'));
    await db('UPDATE guild_config SET calendar_id = NULL WHERE id = 1'); await db('DELETE FROM calendars WHERE id = ?', [cal]);
    check(P + 'hors des horaires, l équipe ne sonne pas', !t.text.includes('<Dial') && /fermés/.test(t.text) && /<Record /.test(t.text), t.text);

    // ── Any other phone system ──
    r = await f('PUT', '/api/telephony-settings', { enabled: true, provider: 'http' });
    const post = async (body, u = r.body.url) => { const a = await fetch(base + new URL(u).pathname, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }); return a.status; };
    const wrong = [await post('{'), await post({ event: 'ringing' }), await post({ id: 1, event: 'dort' }), await post({ id: 1, event: 'ringing' }, `${r.body.url}/call`), await post({ id: 1, event: 'ringing' }, r.body.url.slice(0, -2) + 'zz')];
    check(P + 'autre standard : formes fausses et adresse inconnue refusées', wrong.join() === '400,400,400,404,404', wrong.join());
    // A contact who already writes by another way: their ticket is the one that can be answered
    const mailOwner = `mail:${'a1'.repeat(12)}`, B = '+33611110006';
    const k = (await db("INSERT INTO contacts (display_name) VALUES ('Paul Contact')")).insertId;
    for (const [val, kind] of [[mailOwner, 'email'], [T.ownerIdFor(B), 'phone']]) await db('INSERT INTO contact_identities (value, contact_id, kind) VALUES (?, ?, ?)', [val, k, kind]);
    const mine = (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject) VALUES (?, 'Paul', 'db-tel1', 'open', 'facture de Paul')", [mailOwner])).insertId;
    const secret = (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, visibility_grade_id) VALUES (?, 'Paul', 'db-tel2', 'open', 'affaire réservée', -1)", [mailOwner])).insertId;
    await post({ id: 'c1', event: 'ringing', from: '0033 6 11 11 00 06', agent: 'tel2' });
    c = await last();
    const card = (await s('GET', `/api/calls/${c.id}`)).body, cardF = (await f('GET', `/api/calls/${c.id}`)).body;
    check(P + 'appelant reconnu, avec ses tickets ouverts visibles seulement', card.name === 'Paul Contact' && card.agentId === S && card.tickets.map(y => y.id).join() === String(mine) && cardF.tickets.length === 2, JSON.stringify([card, cardF]));
    await post({ id: 'c1', event: 'answered' }); await post({ id: 'c1', event: 'ended', seconds: 75 });
    c = await last();
    const noperm = await x('POST', `/api/calls/${c.id}/ticket`, { subject: 'x' });
    const hiddenLink = (await s('POST', `/api/calls/${c.id}/ticket`, { ticketId: secret })).status, linked = await s('POST', `/api/calls/${c.id}/ticket`, { ticketId: mine });
    const opened = await s('POST', `/api/calls/${c.id}/ticket`, { subject: 'Rappel demandé', note: 'veut un devis' });
    const [nt] = await db('SELECT * FROM tickets WHERE id = ?', [opened.body.ticketId]);
    n = await notes(nt?.id || 0);
    check(P + 'durée donnée ; ticket ouvert ou relié depuis l appel, selon les droits', c.seconds === 75 && noperm.status === 403 && hiddenLink === 404 && linked.status === 200 && nt?.subject === 'Rappel demandé' && nt.owner_id === mailOwner && n.some(y => /veut un devis/.test(y.content)), JSON.stringify([c, noperm.status, hiddenLink, linked.body, nt, n]).slice(0, 900));
    await post({ id: 'c2', event: 'ended', direction: 'out', from: '12', to: B, seconds: 30 });
    c = await last();
    check(P + 'appel émis : au journal, jamais « manqué »', c.direction === 'out' && c.status === 'ended' && c.phone === B && c.ticket_id === null, JSON.stringify(c));

    // ── Journal, ticket page, person ──
    const all = (await s('GET', '/api/calls')).body, miss = (await s('GET', '/api/calls', undefined, { filter: 'missed' })).body, by = (await s('GET', '/api/calls', undefined, { q: 'paul' })).body, noX = (await x('GET', '/api/calls')).status;
    check(P + 'journal : filtre, recherche, droits', all.total >= 7 && miss.calls.every(y => ['missed', 'voicemail'].includes(y.status)) && miss.total < all.total && by.total === 2 && noX === 403, JSON.stringify([all.total, miss.total, by.total, noX]));
    await db('UPDATE calls SET ticket_id = ? WHERE phone = ? AND direction = ?', [secret, B, 'out']);
    const tu = (await s('GET', '/api/calls', undefined, { q: 'paul' })).body.calls.find(y => y.direction === 'out');
    check(P + 'le journal tait un ticket confidentiel', tu && tu.ticketId === null, JSON.stringify(tu));
    const page = (await f('GET', `/api/tickets/${missed}`)).body;
    let dm = 0;
    const said = await app('./utils/i18n').sendToMember({ users: { fetch: async () => { dm++; return null; } } }, page.owner_id, G, () => ({ content: 'x' }));
    check(P + 'la page du ticket dit de rappeler ; rien n est envoyé par écrit', page.phoneCall?.phone === A && said === null && dm === 0, JSON.stringify([page.phoneCall, said, dm]));
    const me = (await s('GET', '/api/auth/me')).body.telephony;
    await db("INSERT INTO blacklist (user_id, user_tag, reason, added_by_id, added_by_tag) VALUES (?, 'x', 'x', 'x', 'x')", [T.ownerIdFor('+33611110008')]);
    await post({ id: 'c3', event: 'missed', from: '+33611110008' });
    c = await last();
    check(P + 'personne bloquée : au journal, sans ticket', me === true && c.status === 'missed' && c.ticket_id === null, JSON.stringify([me, c]));
    const exp = JSON.stringify((await f('GET', `/api/members/${T.ownerIdFor(A)}/export`)).body);
    check(P + 'appels dans l export des données de la personne', exp.includes('"calls":[{') && exp.includes(A), exp.slice(0, 200));

    const old = r.body.url;
    r = await f('POST', '/api/telephony-settings/new-address');
    const oldGone = await post({ id: 'c4', event: 'ringing', from: A }, old), kept = await post({ id: 'c4', event: 'ringing', from: A }, r.body.url);
    await db("UPDATE calls SET started_at = NOW() - INTERVAL 366 DAY WHERE id = (SELECT id FROM (SELECT MIN(id) AS id FROM calls) z)");
    const before = Number((await db('SELECT COUNT(*) AS n FROM calls'))[0].n); await T.purge(db);
    check(P + 'nouvelle adresse : l ancienne cesse ; journal gardé un an', oldGone === 404 && kept === 200 && Number((await db('SELECT COUNT(*) AS n FROM calls'))[0].n) === before - 1, `${oldGone} ${kept}`);
    await f('PUT', '/api/telephony-settings', { enabled: false });
    check(P + 'coupée : plus rien n est reçu', await post({ id: 'c5', event: 'ringing', from: A }, r.body.url) === 404, '');
  } finally {
    sse.broadcast = broadcast0; server.close(); cfg.attachmentsDir = dir0;
    if (env0 === undefined) delete process.env.TWILIO_API_URL; else process.env.TWILIO_API_URL = env0;
    await db('UPDATE guild_config SET ticket_mode = ?, bot_language = ?, calendar_id = ? WHERE id = 1', [cfg0.ticket_mode, cfg0.bot_language, cfg0.calendar_id]);
    app('./utils/i18n').clearGuildLanguageCache(G);
    await db('DELETE FROM tickets WHERE id IN (SELECT ticket_id FROM calls WHERE ticket_id IS NOT NULL)'); await db("DELETE FROM tickets WHERE channel_id LIKE 'db-tel%'");
    await db("UPDATE tickets SET status = 'closed' WHERE status = 'open' AND (owner_id LIKE 'tel:%' OR subject = 'Rappel demandé')");
    await db('DELETE FROM blacklist WHERE user_id = ?', [T.ownerIdFor('+33611110008')]);
    await db('DELETE FROM calls'); await db('DELETE FROM telephony_settings');
    await db('DELETE FROM user_grades WHERE user_id = ?', [S]); await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[S, X]]); await db('DELETE FROM grades WHERE id = ?', [g]);
  }
};
