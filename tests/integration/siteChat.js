// The live chat of the web widget (v23.2, conception/v23-chat.md): the conversation found again until its
// end, its files, who is writing, what was displayed, the hours, the team's page and the answers never
// displayed, e-mailed once (utils/liveChat.js, utils/widgetLook.js, web/routes/widget.js, liveChats.js).
const crypto = require('crypto');
module.exports.testSiteChat = async function testSiteChat({ check, req, app, db, G, sessions, mkSession, redis, base }) {
  const P = 'chat du site v23.2: ', say = (...x) => JSON.stringify(x.map(r => (r?.status && 'body' in r ? [r.status, r.body] : r))).slice(0, 1400);
  const run = crypto.randomBytes(4).toString('hex'), nodemailer = require('nodemailer'), realCreate = nodemailer.createTransport, mails = [];
  const chat = app('./utils/liveChat'), ww = app('./utils/webWidget'), web = app('./utils/webRequesters'), sse = app('./utils/sse');
  const COLS = 'ticket_subjects, max_tickets_per_day, widget_enabled, widget_token, widget_origins, widget_chat, widget_look, widget_chat_calendar_id, widget_chat_keep_hours';
  const [cfg0] = await db(`SELECT ${COLS} FROM guild_config WHERE id = 1`), people = await db('SELECT user_id, availability, vacation_mode FROM dashboard_users'), mail0 = await app('./utils/instanceMail').mailSettings();
  const owners = [], calendars = [], events = [], realCast = sse.broadcast;
  let n = 0, tok = null;
  const from = () => ({ 'X-Forwarded-For': `10.232.${Math.floor(++n / 200)}.${n % 200}` });
  const F = (method, path, body, sid = sessions.F) => req(method, path, { sid, body });
  const put = body => F('PUT', '/api/widget-settings', { enabled: true, origins: '', chat: true, ...body });
  const start = async (who, body = {}) => { const email = `sc-${who}-${run}@example.com`; owners.push(web.webOwnerIdFor(email)); return req('POST', `/api/widget/${tok}/chat`, { headers: from(), body: { name: `SC ${who}`, email, message: `SC bonjour ${who}`, t: ww.stamp(G, Date.now() - 5000), ...body } }); };
  const W = (key, method, path = '', o = {}) => req(method, `/api/widget/${tok}/chat/live${path}`, { ...o, headers: { ...from(), 'X-Chat-Session': key, ...o.headers } });
  const row = async key => (await db('SELECT * FROM chat_sessions WHERE token_hash = ?', [crypto.createHash('sha256').update(key).digest('hex')]))[0];
  const files = async (key, list) => { const fd = new FormData(); for (const [name, bytes, type] of list) fd.append('files', new Blob([bytes], { type }), name); const x = await fetch(`${base}/api/widget/${tok}/chat/live/files`, { method: 'POST', body: fd, headers: { ...from(), 'X-Chat-Session': key, 'X-Requested-With': 'XMLHttpRequest' } }); return { status: x.status, body: await x.json() }; };
  const until = async f => { for (let i = 0; i < 60; i++) { const v = await f(); if (v) return v; await new Promise(r => setTimeout(r, 50)); } return null; };
  const back = (id, seconds) => db('UPDATE chat_sessions SET last_seen_at = NOW(3) - INTERVAL ? SECOND WHERE id = ?', [seconds, id]);
  let r;
  nodemailer.createTransport = () => ({ sendMail: async x => { mails.push(x); return {}; }, close: () => {} });
  process.env.EMAIL_ALLOW_PRIVATE_HOSTS = 'true';
  sse.broadcast = (type, data, guildId) => { events.push([type, data]); return realCast(type, data, guildId); };
  try {
    await app('./utils/instanceMail').saveMailSettings({ enabled: true, host: 'smtp.example.com', port: 587, from: 'datick@example.com' });
    await db("UPDATE guild_config SET ticket_subjects = '[]', max_tickets_per_day = 50 WHERE id = 1");
    await db("UPDATE dashboard_users SET availability = 'available', vacation_mode = 0");

    // ── Settings, preview, two people ──
    r = await put(); tok = r.body.token;
    const seen = r.body;
    check(P + 'sans réglage nouveau, le widget garde son apparence et une conversation 24 h', r.status === 200 && seen.look.side === 'right' && !seen.look.label && !seen.look.color && seen.calendarId === null && seen.keepHours === 24 && seen.offer.open === true, say(r));
    const plain = await req('GET', `/api/widget/${tok}/look`);
    check(P + 'sans réglage, le bouton du site suit seulement le code collé', plain.status === 200 && plain.body.label === null && plain.body.color === null && plain.headers['access-control-allow-origin'] === '*', say(plain));
    const look = { label: 'SC Aide', title: 'SC titre <b>', intro: 'SC accueil', away: 'SC absents', color: '#0f766e', side: 'left' };
    r = await put({ look, keepHours: 8, expected: { look: seen.look, keepHours: 24 } });
    const late = await put({ look: { ...look, label: 'SC autre' }, expected: { look: seen.look } }), bad = await put({ look: { ...look, color: 'red' } }), hours = await put({ keepHours: 5 }), cal = await put({ calendarId: 99999999 });
    check(P + 'réglages : enregistrés ; une page dépassée est refusée et reçoit l état actuel', r.status === 200 && r.body.look.label === 'SC Aide' && r.body.keepHours === 8 && late.status === 409 && late.body.conflict.current.look.label === 'SC Aide' && [bad, hours, cal].every(x => x.status === 400), say(r, late, bad, hours, cal));
    r = await put(); // as a page that knows nothing of the look
    const button = await req('GET', `/api/widget/${tok}/look`);
    check(P + 'une ancienne page de réglages n efface rien ; le bouton public ne dit que son apparence', r.body.look.title === look.title && r.body.keepHours === 8 && JSON.stringify(Object.keys(button.body).sort()) === '["color","ink","label","side"]' && button.body.side === 'left' && button.body.ink === '#ffffff', say(r, button));
    const page = await req('GET', `/widget/${tok}`);
    check(P + 'la page du widget porte le titre, l accueil et la couleur, le HTML échappé', page.status === 200 && page.body.includes('SC titre &lt;b&gt;') && page.body.includes('SC accueil') && page.body.includes('--accent:#0f766e') && page.headers['content-security-policy'].includes("script-src 'nonce-"), say(page.status));
    r = await F('POST', '/api/widget-settings/preview', { look: { ...look, title: 'SC pas enregistré' }, state: 'talk' }); const away = await F('POST', '/api/widget-settings/preview', { look, state: 'away' });
    check(P + 'aperçu : la vraie page, sans script ni enregistrement', r.status === 200 && r.body.html.includes('SC pas enregistré') && !/<script/.test(r.body.html) && away.body.html.includes('SC absents') && (await F('GET', '/api/widget-settings')).body.look.title === look.title, say(r.status, away.status));
    r = [await F('PUT', '/api/widget-settings', { enabled: false }, sessions.S1), await F('POST', '/api/widget-settings/preview', { look }, sessions.S1)];
    check(P + 'réglages et aperçu : fondateurs seulement', r.every(x => x.status === 403), say(...r));

    // ── The conversation found again ──
    events.length = 0;
    r = await start('un', { shared: '1' }); const k1 = r.body.session, s1 = await row(k1), T = s1.ticket_id;
    check(P + 'le chat ouvre un ticket et rend la clé une seule fois, hachée en base', r.status === 200 && !!T && s1.token_hash !== k1 && !JSON.stringify(await db('SELECT * FROM ticket_notes WHERE ticket_id = ?', [T])).includes(k1), say(r.status));
    const told = await until(async () => (await db("SELECT user_id, ticket_id, data FROM staff_notifications WHERE ticket_id = ? AND event = 'followed'", [T])).filter(x => JSON.stringify(x.data).includes('chat_waiting')).length);
    check(P + 'les personnes disponibles sont prévenues qu un visiteur attend', told > 0 && events.some(([t, d]) => t === 'chat' && d.ticketId === T && d.what === 'start'), say(told, events.map(e => e[0])));
    r = await W(k1, 'GET', '', { query: { after: 0, read: 0 } });
    check(P + 'une page rouverte retrouve la conversation avec la clé en en-tête, jamais dans une adresse', r.status === 200 && r.body.open === true && r.body.messages.some(m => m.text.includes('SC bonjour un')), say(r));
    r = [await W(crypto.randomBytes(30).toString('base64url'), 'GET'), await W('', 'GET')];
    check(P + 'sans la bonne clé, aucune conversation', r.every(x => x.status === 404 && !x.body.messages), say(...r));
    r = await req('GET', `/api/widget/${tok}/chat/${k1}`, { query: { after: 0 } });
    check(P + 'une page ouverte avant la mise à jour continue de marcher', r.status === 200 && r.body.messages.length > 0, say(r.status));

    // ── Answer, writing, displayed ──
    r = await F('POST', `/api/tickets/${T}/typing`, { mode: 'reply' }); const w1 = await W(k1, 'GET', '', { query: { after: 0, read: 0 } });
    await redis.del(`chattyping:${G}:${T}`); await F('POST', `/api/tickets/${T}/typing`, { mode: 'note' }); const w2 = await W(k1, 'GET', '', { query: { after: 0, read: 0 } });
    check(P + '« en train d écrire » : la réponse se voit chez le visiteur, jamais une note interne', r.status < 300 && w1.body.typing === true && w2.body.typing === false, say(r, w1.body.typing, w2.body.typing));
    events.length = 0; await W(k1, 'GET', '', { query: { typing: 1, read: 0 } }); await W(k1, 'GET', '', { query: { typing: 1, read: 0 } });
    check(P + 'le visiteur qui écrit est annoncé à l équipe, une fois en quelques secondes', events.filter(([t, d]) => t === 'typing' && d.ticketId === T && !d.stop).length === 1, say(events));
    await F('POST', `/api/tickets/${T}/reply`, { content: 'SC première réponse' });
    const r1 = await until(async () => (await W(k1, 'GET', '', { query: { after: 0, read: 0 } })).body.messages.find(m => m.text === 'SC première réponse'));
    const before = await F('GET', `/api/tickets/${T}`); events.length = 0;
    await W(k1, 'GET', '', { query: { after: r1?.id, read: r1?.id } }); await W(k1, 'GET', '', { query: { after: r1?.id, read: 1 } });
    const after = await F('GET', `/api/tickets/${T}`);
    check(P + '« lu » : seulement ce qui a été affiché, sans revenir en arrière, dit une fois à l équipe', before.body.liveChat.read === false && after.body.liveChat.read === true && events.filter(([t, d]) => t === 'chat' && d.what === 'read').length === 1, say(before.body.liveChat, after.body.liveChat, events));

    // ── Files ──
    const dir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'sc-')), conf = app('./utils/config').config, dir0 = conf.attachmentsDir; conf.attachmentsDir = dir;
    r = await files(k1, [['sc-capture.png', Buffer.from('PNGDATA'), 'image/png'], ['sc-image.png', Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200)]), 'image/png']]);
    const kept = (await db('SELECT filename FROM email_attachments WHERE ticket_id = ?', [T])).map(f => f.filename);
    const many = await files(k1, [1, 2, 3, 4].map(i => [`sc${i}.txt`, Buffer.from('a'), 'text/plain'])), nobody = await files(crypto.randomBytes(30).toString('base64url'), [['sc-x.txt', Buffer.from('a'), 'text/plain']]);
    check(P + 'fichiers du chat : gardés avec les règles du formulaire, le refus est dit', r.status === 200 && r.body.files.map(f => f.kept).join() === 'true,false' && kept.includes('sc-capture.png') && !kept.includes('sc-image.png') && many.status === 413 && nobody.status === 404, say(r, kept, many, nobody));
    conf.attachmentsDir = dir0;

    // ── The team's page ──
    const list = async sid => (await F('GET', '/api/live-chats', undefined, sid)), mine = x => x.body.chats?.find(c => c.ticketId === T);
    r = await list(); const count = await F('GET', '/api/live-chats/count');
    check(P + 'la page de l équipe dit qui attend, depuis quand, et le compte du menu suit', mine(r)?.state === 'waiting' && !!mine(r).waitingSince && mine(r).firstAnswerSeconds !== null && r.body.offer.open === true && count.body.waiting >= 1, say(mine(r), r.body.offer, count));
    await F('POST', `/api/tickets/${T}/reply`, { content: 'SC deuxième réponse' });
    await until(async () => mine(await list())?.state === 'talking'); r = await list();
    const gradeRows = await db('SELECT visibility_grade_id FROM tickets WHERE id = ?', [T]);
    await db("UPDATE tickets SET visibility_grade_id = -1 WHERE id = ?", [T]); const hidden = await list(sessions.S3), founder = await list(), asked = await F('GET', `/api/tickets/${T}`, undefined, sessions.S3);
    await db('UPDATE tickets SET visibility_grade_id = ? WHERE id = ?', [gradeRows[0].visibility_grade_id, T]);
    check(P + 'une fois répondu, il n attend plus ; un ticket caché reste caché dans cette page', mine(r).state === 'talking' && mine(r).waitingSince === null && !mine(hidden) === (asked.status !== 200) && asked.status !== 200 && !!founder.body.chats, say(mine(r), asked.status, !!mine(hidden)));
    r = await req('GET', '/api/live-chats', {}); check(P + 'cette page demande une connexion', r.status === 401, say(r));

    // ── The answer never displayed ──
    mails.length = 0; await back(s1.id, 300);
    const runs = await Promise.all([1, 2, 3].map(() => chat.catchUp(db, G, null))), again = await chat.catchUp(db, G, null);
    const sentTo = mails.filter(m => String(m.to).includes(`sc-un-${run}`)), text = sentTo.map(m => m.text || '').join();
    check(P + 'une réponse jamais affichée part par e-mail une fois le visiteur parti, une seule fois même à trois en même temps', sentTo.length === 1 && text.includes('SC deuxième réponse') && !text.includes('SC première réponse') && again === 0, say(runs, again, mails.map(m => [m.to, m.text])));
    const s2k = (await start('deux')).body.session, s2 = await row(s2k);
    await F('POST', `/api/tickets/${s2.ticket_id}/reply`, { content: 'SC réponse gardée' }); await until(async () => (await W(s2k, 'GET', '', { query: { after: 0, read: 0 } })).body.messages.some(m => m.text === 'SC réponse gardée'));
    await back(s2.id, 300); mails.length = 0;
    let refused = 0; const later = min => new Date(Date.now() + min * 60000);
    nodemailer.createTransport = () => ({ sendMail: async x => { if (String(x.to).includes(`sc-deux-${run}`)) refused++; throw new Error('SC refusé'); }, close: () => {} });
    for (let min = 0; min < 10; min++) await chat.catchUp(db, G, null, later(min));
    check(P + 'une adresse que le serveur refuse n est pas réessayée chaque minute : trois essais en dix minutes', refused === 3, refused);
    for (let n = 0; n < 40; n++) await chat.catchUp(db, G, null, later(60 * n));
    check(P + 'et moins de dix en deux jours', refused < 10, refused);
    nodemailer.createTransport = () => ({ sendMail: async x => { mails.push(x); return {}; }, close: () => {} });
    await chat.catchUp(db, G, null, later(47 * 60));
    check(P + 'un e-mail refusé est repris plus tard : rien de perdu', mails.filter(m => String(m.text).includes('SC réponse gardée')).length === 1, say(mails.map(m => m.text)));

    // ── End, and time ──
    r = await W(k1, 'POST', '/end'); const gone = await W(k1, 'GET'), [still] = await db('SELECT status FROM tickets WHERE id = ?', [T]);
    check(P + '« Terminer » : la clé ne sert plus, la demande reste ouverte', r.status === 200 && gone.status === 404 && still.status === 'open' && mine(await list())?.state === 'ended', say(r, gone, still));
    await back(s2.id, 7 * 3600); const kept7 = await W(s2k, 'GET'); await back(s2.id, 9 * 3600); const lost = await W(s2k, 'GET'), closed = await row(s2k);
    check(P + 'une conversation laissée se retrouve pendant la durée réglée (8 h), pas après', kept7.status === 200 && lost.status === 404 && !!closed.ended_at, say(kept7.status, lost.status, closed.ended_at));

    // ── Hours, nobody ──
    const day = i => new Date(Date.now() + i * 864e5).toISOString().slice(0, 10), all = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map(d => [d, [['00:00', '24:00']]]));
    const never = (await db("INSERT INTO calendars (name, timezone, hours, closed_days) VALUES ('SC fermé', 'Europe/Paris', ?, ?)", [JSON.stringify(all), JSON.stringify([{ from: day(-2), to: day(3), label: 'SC' }])])).insertId; calendars.push(never);
    await put({ calendarId: never });
    const usage = await F('GET', '/api/calendars');
    r = await req('GET', `/api/widget/${tok}/chat`); const off = await start('trois');
    check(P + 'hors horaires : pas de chat, le message réglé, et la page sait passer au formulaire', r.body.available === false && r.body.away.startsWith('SC absents De retour ') && off.status === 409 && off.body.off === true && off.body.away.startsWith('SC absents'), say(r, off));
    check(P + 'le calendrier dit qu il sert au chat', JSON.stringify(usage.body).includes('"chat":true'), say(usage.body));
    r = await req('POST', `/api/widget/${tok}/tickets`, { headers: from(), body: { name: 'SC trois', email: `sc-trois-${run}@example.com`, message: 'SC bonjour trois', t: ww.stamp(G, Date.now() - 5000) } });
    check(P + 'le même message part alors par le formulaire', r.status === 200 && Number((await db('SELECT COUNT(*) AS n FROM tickets WHERE owner_id = ?', [owners.at(-1)]))[0].n) === 1, say(r));
    await F('DELETE', `/api/calendars/${never}`); const freed = (await F('GET', '/api/widget-settings')).body;
    await db("UPDATE dashboard_users SET availability = 'away'"); const none = await F('GET', '/api/live-chats');
    check(P + 'un calendrier supprimé rend le chat à la disponibilité de l équipe, qui se voit', freed.calendarId === null && freed.offer.open === true && none.body.offer.why === 'nobody', say(freed.calendarId, freed.offer, none.body.offer));

    // ── What the journal keeps ──
    const sp = await db("SELECT COUNT(*) AS n FROM audit_log WHERE details LIKE ? OR action LIKE ?", [`%${k1}%`, `%${k1}%`]);
    check(P + 'la clé d une conversation n est jamais dans le journal', Number(sp[0].n) === 0, say(sp));
  } finally {
    nodemailer.createTransport = realCreate; delete process.env.EMAIL_ALLOW_PRIVATE_HOSTS; sse.broadcast = realCast;
    await app('./utils/instanceMail').saveMailSettings({ enabled: !!mail0?.enabled });
    for (const p of people) await db('UPDATE dashboard_users SET availability = ?, vacation_mode = ? WHERE user_id = ?', [p.availability, p.vacation_mode, p.user_id]);
    const keys = COLS.split(', ');
    await db(`UPDATE guild_config SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = 1`, keys.map(k => (cfg0[k] && typeof cfg0[k] === 'object' ? JSON.stringify(cfg0[k]) : cfg0[k])));
    if (calendars.length) await db('DELETE FROM calendars WHERE id IN (?)', [calendars]);
    if (owners.length) {
      const ids = (await db('SELECT id FROM tickets WHERE owner_id IN (?)', [owners])).map(x => x.id);
      if (ids.length) for (const t of ['chat_sessions', 'email_attachments', 'staff_notifications', 'ticket_notes']) await db(`DELETE FROM ${t} WHERE ticket_id IN (?)`, [ids]);
      await db('DELETE FROM tickets WHERE owner_id IN (?)', [owners]); await db('DELETE FROM email_contacts WHERE owner_id IN (?)', [owners]);
      await db('DELETE FROM contacts WHERE id IN (SELECT contact_id FROM contact_identities WHERE value IN (?))', [owners]);
    }
  }
};
