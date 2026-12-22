// A request of a form open to all, followed by the link of its e-mails (v14.9, utils/followLinks.js),
// and the equipment and the colleague written by hand in such a form
module.exports.testFollowLinks = async function testFollowLinks({ check, req, app, db, G, sessions, redis, mkSession, config }) {
  const P = 'suivi par lien v14.9: ';
  const web = app('./utils/webRequesters'), ww = app('./utils/webWidget'), IM = app('./utils/instanceMail'), sso = app('./utils/orgSso');
  const nodemailer = require('nodemailer'), realCreate = nodemailer.createTransport, mails = [];
  const [cfg0] = await db('SELECT member_portal_enabled, max_tickets_per_day FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET member_portal_enabled = 0, max_tickets_per_day = 50 WHERE id = 1'); // works without the member space
  await mkSession('FLF', { user: { id: '100000000000000001', username: 'F', role: 'fondateur' }, currentGuildId: G });
  const f = (method, path, body) => req(method, path, { sid: sessions.FLF, body });
  const base = `http://127.0.0.1:${config.webServerPort}`;
  nodemailer.createTransport = () => ({ sendMail: async x => { mails.push(x); return {}; }, close: () => {} });
  const privBefore = process.env.EMAIL_ALLOW_PRIVATE_HOSTS; process.env.EMAIL_ALLOW_PRIVATE_HOSTS = 'true';
  await IM.saveMailSettings({ enabled: true, host: 'smtp.example.com', port: 587, from: 'datick@example.com' });
  const dirBefore = config.attachmentsDir;
  config.attachmentsDir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'tb-follow-'));
  const real = sso.requiredFor;
  let ip = 0, r;
  const H = () => ({ 'X-Forwarded-For': `10.62.0.${++ip}` });
  // A browser: keeps its cookie, and nothing else
  const browser = () => {
    let cookie = '';
    return async (method, path, body) => {
      const x = await fetch(base + path, { method, headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/json', ...H(), ...(cookie ? { Cookie: cookie } : {}) }, body: body && JSON.stringify(body) });
      const set = x.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      const text = await x.text();
      try { return { status: x.status, body: JSON.parse(text) }; } catch { return { status: x.status, body: text }; }
    };
  };
  const free = async () => { for (const k of [...await redis.keys('*burst:w*'), ...await redis.keys('*burst:follow*')]) await redis.del(k); };
  try {
    const fields = [{ key: 'pc', label: 'Matériel', type: 'asset', required: true }, { key: 'who', label: 'Collègue', type: 'person' }];
    const input = { name: 'Suivi panne', address: 'suivi-panne', addressOpen: true, followLink: true, fields, extraTickets: [{ title: 'Suivi second' }] };
    r = await f('POST', '/api/catalog', input);
    const sid = r.body.id;
    const shut = (await f('POST', '/api/catalog', { ...input, name: 'Suivi fermé', address: 'suivi-ferme', addressOpen: false })).body.services.find(s => s.name === 'Suivi fermé');
    check(P + 'proposé seulement pour un formulaire ouvert à tous', r.body.services?.find(s => s.id === sid)?.followLink === true && shut?.followLink === false, JSON.stringify(r.body).slice(0, 300));
    const E1 = 'suivi1@example.com', O = web.webOwnerIdFor(E1);
    await db("INSERT INTO email_contacts (owner_id, address) VALUES (?, 'suivi2@example.com') ON DUPLICATE KEY UPDATE address = VALUES(address)", [web.webOwnerIdFor('suivi2@example.com')]);
    const shown = await req('GET', `/api/form/${G}/suivi-panne`, { headers: H() });
    check(P + 'le formulaire ouvert ne montre ni matériel ni collègue de l espace', shown.status === 200 && !('assets' in shown.body) && !('people' in shown.body) && shown.body.service.fields.length === 2, JSON.stringify(shown.body).slice(0, 300));
    await free();
    const post = (email, catalog) => req('POST', `/api/form/${G}/suivi-panne/tickets`, { headers: H(), body: { email, name: 'Ana', content: 'Écran noir', catalog: JSON.stringify(catalog), t: ww.stamp(G, Date.now() - 5000) } });
    const empty = await post(E1, { who: 'Paul' });
    r = await post(E1, { pc: 'PC-042', who: 'Paul Durand' });
    const [main, second] = await db('SELECT * FROM tickets WHERE owner_id = ? ORDER BY id', [O]);
    const said = main ? await db('SELECT content FROM ticket_notes WHERE ticket_id = ?', [main.id]) : [];
    check(P + 'le matériel et le collègue sont écrits à la main, obligatoires comme les autres', empty.status === 400 && r.status === 200 && said.some(x => /Matériel\*\* : PC-042/.test(x.content) && /Collègue\*\* : Paul Durand/.test(x.content)), JSON.stringify([empty.status, r.body, said]));
    check(P + 'la page ne donne pas le lien : il part par e-mail seulement', JSON.stringify(r.body) === '{"ok":true}', JSON.stringify(r.body));
    const linkIn = (x, id) => new RegExp(`/suivi/${G}/${id}#([A-Za-z0-9_-]{43})`).exec(x?.text || '')?.[1];
    const s1 = linkIn(mails.find(x => x.to === E1), main.id);
    check(P + 'la confirmation porte le lien de ce ticket, et plus celui de l espace membre', !!s1 && !mails.some(x => new RegExp(`/espace/${G}`).test(x.text || '')), JSON.stringify(mails.map(x => x.text)).slice(0, 600));

    const v = browser(), T1 = `/api/member/tickets/${G}/${main.id}`, enter = (b, id, secret) => b('POST', '/api/member/follow', { guildId: G, ticketId: id, secret });
    const no = [(await v('GET', T1)).status, (await enter(v, main.id, 'x'.repeat(43))).status, (await enter(v, second.id, s1)).status, (await enter(v, main.id)).status, (await v('GET', T1)).status];
    check(P + 'sans le bon secret rien ne s ouvre, et celui d un ticket n ouvre pas l autre', no.join() === '401,404,404,404,401', no.join());
    const ok = await enter(v, main.id, s1);
    r = await v('GET', T1);
    check(P + 'le lien ouvre la conversation, même sans espace membre', ok.status === 200 && r.status === 200 && r.body.ticket?.id === main.id && r.body.access === 'own' && r.body.messages.some(m => m.kind === 'me'), JSON.stringify([ok, r.status, r.body]).slice(0, 400));
    const other = [(await v('GET', `/api/member/tickets/${G}/${second.id}`)).status, (await v('GET', '/api/member/tickets')).status, (await v('GET', '/api/member/me')).status, (await v('GET', `/api/member/guilds/${G}/assets`)).status, (await v('GET', '/api/tickets')).status];
    check(P + 'il n ouvre rien d autre', other.every(s => s === 401), other.join());
    await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, '1', 'Agent', 'note interne secrète', 'web')", [main.id]);
    const answered = await v('POST', `${T1}/messages`, { content: 'Toujours en panne' });
    r = await v('GET', T1);
    check(P + 'on y répond au nom du demandeur, sans voir les notes internes', answered.status === 200 && r.body.messages.some(m => m.kind === 'me' && m.content === 'Toujours en panne') && !/note interne secrète/.test(JSON.stringify(r.body)), JSON.stringify([answered, r.body.messages]));
    // The answers of the team, on both tickets
    mails.length = 0;
    await f('POST', `/api/tickets/${second.id}/reply`, { content: 'On regarde' });
    check(P + 'le second ticket a son propre lien dans ses réponses', !!linkIn(mails[0], second.id) && linkIn(mails[0], second.id) !== s1, mails[0]?.text);

    // ── What ends it ──
    const st = async () => (await v('GET', T1)).status;
    sso.requiredFor = async () => ({ id: 1, name: 'SSO' }); const withSso = await st(); sso.requiredFor = real;
    await db('UPDATE catalog_services SET follow_link = 0 WHERE id = ?', [sid]); const off = await st(); await db('UPDATE catalog_services SET follow_link = 1 WHERE id = ?', [sid]);
    await db("UPDATE tickets SET status = 'closed', closed_at = NOW() - INTERVAL 5 DAY WHERE id = ?", [main.id]); const recent = await st();
    await db('UPDATE tickets SET closed_at = NOW() - INTERVAL 31 DAY WHERE id = ?', [main.id]); const old = await st();
    await db("UPDATE tickets SET status = 'open', closed_at = NULL, deleted_at = NOW() WHERE id = ?", [main.id]); const trashed = await st();
    await db('UPDATE tickets SET deleted_at = NULL WHERE id = ?', [main.id]);
    check(P + 'coupé par la connexion imposée, la case décochée, 30 jours de fermeture ou la corbeille', [withSso, off, recent, old, trashed, await st()].join() === '401,401,200,401,401,200', [withSso, off, recent, old, trashed].join());
    const seen = (await f('GET', `/api/tickets/${main.id}`)).body.followLink;
    mails.length = 0;
    const swap = await f('POST', `/api/tickets/${main.id}/follow-link/replace`);
    const s2 = linkIn(mails[0], main.id), stopped = await st(), again = [(await enter(v, main.id, s1)).status, (await enter(v, main.id, s2)).status, await st()];
    check(P + 'remplacé par l équipe : l ancien et ses sessions s arrêtent, le nouveau part par e-mail', seen === true && swap.status === 200 && !!s2 && s2 !== s1 && stopped === 401 && again.join() === '404,200,200', JSON.stringify([seen, swap.body, stopped, again]));
    await f('POST', '/api/tickets', {}).catch(() => null);
    const plain = (await db('SELECT id FROM tickets WHERE follow_version IS NULL ORDER BY id DESC LIMIT 1'))[0].id;
    check(P + 'un autre ticket n a pas de lien', (await f('GET', `/api/tickets/${plain}`)).body.followLink === false && (await f('POST', `/api/tickets/${plain}/follow-link/replace`)).status === 400, plain);
    // Moving the configuration keeps the choice
    const file = await app('./utils/configTransfer').exportConfig(db);
    check(P + 'l export de la configuration garde le choix', file.services.find(s => s.name === 'Suivi panne')?.followLink === true, '');
  } finally {
    sso.requiredFor = real;
    await IM.saveMailSettings({ enabled: false }); nodemailer.createTransport = realCreate;
    if (privBefore === undefined) delete process.env.EMAIL_ALLOW_PRIVATE_HOSTS; else process.env.EMAIL_ALLOW_PRIVATE_HOSTS = privBefore;
    require('fs').rmSync(config.attachmentsDir, { recursive: true, force: true }); config.attachmentsDir = dirBefore;
    await free();
    await db("UPDATE tickets SET status = 'closed', closed_at = NOW() WHERE owner_id LIKE 'web:%' AND status = 'open'");
    await db("DELETE FROM catalog_services WHERE name LIKE 'Suivi %'");
    await db('UPDATE guild_config SET member_portal_enabled = ?, max_tickets_per_day = ? WHERE id = 1', [cfg0.member_portal_enabled, cfg0.max_tickets_per_day]);
  }
};
