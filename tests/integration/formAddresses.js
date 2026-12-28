// v14: a request of the catalogue that opens several tickets, and forms with their own address, with or
// without signing in (utils/catalog.js, utils/webOpening.js, web/routes/publicForm.js).
module.exports.testFormAddresses = async function testFormAddresses({ check, req, app, db, G, sessions, redis, mkSession, config }) {
  const P = 'adresses de formulaire: ';
  const F = '100000000000000001', M = '200000000000000095';
  const C = app('./utils/catalog'), Transfer = app('./utils/configTransfer'), ww = app('./utils/webWidget'), web = app('./utils/webRequesters'), Links = app('./utils/ticketLinks');
  const nodemailer = require('nodemailer'), realCreate = nodemailer.createTransport, mails = [];
  let r;
  const [cfg0] = await db('SELECT member_portal_enabled, max_tickets_per_day FROM guild_config WHERE id = 1');
  await db('UPDATE guild_config SET member_portal_enabled = 1, max_tickets_per_day = 2 WHERE id = 1');
  await mkSession('FAF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await redis.set(`memberguilds:${M}`, JSON.stringify([{ id: G, name: 'G' }]));
  await mkSession('FAM', { member: { id: M, username: 'membre95', avatar: null } });
  const f = (method, path, body) => req(method, path, { sid: sessions.FAF, body }), m = (method, path, body) => req(method, path, { sid: sessions.FAM, body });
  const free = async () => { for (const k of await redis.keys('*burst:w*')) await redis.del(k); };
  const team = (await db("INSERT INTO teams (name) VALUES ('Adresse Comptes')")).insertId;

  // ── What is accepted ──
  const fields = [{ key: 'who', label: 'Qui', type: 'text', required: true }, { key: 'need', label: 'Besoins', type: 'multi', choices: ['PC', 'Badge'] }];
  const extraTickets = [
    { title: 'Matériel', type: 'request', priority: 'urgent', note: 'Préparer le poste', showIf: { match: 'all', rules: [{ key: 'need', op: 'is', value: 'PC' }] } },
    { title: 'Badge', showIf: { key: 'need', equals: 'Badge' } }, { title: 'Comptes', teamId: team },
  ];
  const save = (body, id = null) => f(id ? 'PUT' : 'POST', `/api/catalog${id ? `/${id}` : ''}`, { fields, ...body });
  const no = [];
  for (const b of [{ extraTickets: [{ title: ' ' }] }, { extraTickets: [{ title: 'x', showIf: { key: 'zz', equals: 'a' } }] }, { extraTickets: [{ title: 'x', teamId: 999999 }] }, { extraTickets: Array.from({ length: 6 }, () => ({ title: 'x' })) },
    { extraTickets: [{ title: 'x' }], orgApproval: true }, { address: 'a/b' }, { address: '../x' }, { address: '-a' }, { address: 'a'.repeat(51) },
    { address: 'ouvert', addressOpen: true, orgApproval: true }]) no.push((await save({ name: 'Adresse refusée', ...b })).status);
  const org = (await db("INSERT INTO organizations (name) VALUES ('Adresse SARL')")).insertId;
  no.push((await save({ name: 'Adresse refusée', address: 'ouvert', addressOpen: true, organizationIds: [org] })).status);
  check(P + 'tickets et adresses mal formés refusés, et ce qui demande de savoir qui écrit n est jamais ouvert à tous', no.length === 11 && no.every(s => s === 400), no.join());
  r = await save({ name: 'Adresse arrivée', address: ' Arrivée Salarié ', extraTickets });
  const sid = r.body.id, saved = r.body.services?.find(s => s.id === sid);
  check(P + 'l adresse est mise au propre ; sans choix elle demande une connexion', saved?.address === 'arrivee-salarie' && saved.addressOpen === false && saved.extraTickets.length === 3 && saved.extraTickets[2].teamId === team, JSON.stringify(r.body).slice(0, 300));
  const twice = await save({ name: 'Adresse bis', address: 'arrivee-salarie' }), same = await save({ name: 'Adresse arrivée', address: 'arrivee-salarie', extraTickets }, sid);
  check(P + 'une adresse ne sert qu une fois, son formulaire la garde', twice.status === 400 && /déjà/.test(twice.body.error) && same.status === 200, JSON.stringify([twice.body, same.status]));

  // ── Several tickets ──
  const cat = (await m('GET', `/api/member/guilds/${G}/catalog`)).body.services.find(s => s.id === sid);
  check(P + 'le client ne voit ni les tickets prévus ni leurs consignes', !!cat && !/extraTickets|Préparer|address/.test(JSON.stringify(cat)), JSON.stringify(cat));
  const open = async catalog => { for (const k of await redis.keys('*burst:webopen:*')) await redis.del(k); return m('POST', `/api/member/guilds/${G}/tickets`, { serviceId: sid, catalog, content: 'Bonjour' }); };
  r = await open({ who: 'Camille', need: ['PC'] });
  const main = r.body.ticketId, extra = r.body.extra || [];
  const rows = extra.length ? await db('SELECT * FROM tickets WHERE id IN (?) ORDER BY id', [extra.map(x => x.id)]) : [];
  const [hard, acc] = rows;
  check(P + 'un ticket par sujet prévu, sauf celui dont la condition est fausse', r.status === 200 && rows.map(x => x.subject).join() === 'Matériel,Comptes' && rows.every(x => x.owner_id === M && x.status === 'open'), JSON.stringify([r.body, rows.map(x => x.subject)]));
  check(P + 'chacun a son type, sa priorité et son équipe', hard?.ticket_type === 'request' && hard.priority === 'urgent' && Number(acc?.team_id) === team && Number(hard.catalog_service_id) === sid, JSON.stringify([hard?.ticket_type, hard?.priority, acc?.team_id]));
  const kids = await Links.progress(db, main);
  const notes = hard ? await db('SELECT content, source FROM ticket_notes WHERE ticket_id = ? ORDER BY id', [hard.id]) : [];
  check(P + 'ils sont les enfants du premier, avec la demande entière et la consigne en note interne', kids.total === 2 && notes.some(n => n.source === 'user' && /Qui\*\* : Camille/.test(n.content) && /Bonjour/.test(n.content)) && notes.some(n => n.source === 'web' && /Préparer le poste/.test(n.content)), JSON.stringify([kids, notes]));
  const seen = await m('GET', `/api/member/tickets/${G}/${hard?.id}`);
  check(P + 'le client suit ses tickets sans lire la consigne', seen.status === 200 && !/Préparer le poste/.test(JSON.stringify(seen.body)), seen.status);
  const second = await open({ who: 'Sacha' }), third = await open({ who: 'Alix' });
  check(P + 'la limite par jour compte les demandes, pas leurs tickets', second.status === 200 && second.body.extra?.length === 1 && third.status === 429, JSON.stringify([second.body, third.status]));
  const TM = app('./utils/ticketManager'), real = TM.createManager;
  TM.createManager = (...a) => { const tm = real(...a), create = tm.createTicket; return { ...tm, createTicket: (u, c, at, subject, o) => (subject === 'Comptes' ? Promise.reject(new Error('panne')) : create(u, c, at, subject, o)) }; };
  await db('UPDATE guild_config SET max_tickets_per_day = 50 WHERE id = 1');
  r = await open({ who: 'Noa', need: ['Badge'] });
  TM.createManager = real;
  const warn = r.body.ticketId ? await db("SELECT content FROM ticket_notes WHERE ticket_id = ? AND source = 'web'", [r.body.ticketId]) : [];
  check(P + 'un ticket qui ne s ouvre pas est signalé sur la demande, les autres s ouvrent', r.status === 200 && r.body.extra?.map(x => x.subject).join() === 'Badge' && warn.some(n => /« Comptes ».*à la main/.test(n.content)), JSON.stringify([r.body, warn]));

  // ── An address with sign-in ──
  let ip = 0;
  const H = () => ({ 'X-Forwarded-For': `10.61.0.${ip++ % 250}` });
  const get = (address, guild = G) => req('GET', `/api/form/${guild}/${address}`, { headers: H() });
  r = await get('arrivee-salarie');
  const shut = await req('POST', `/api/form/${G}/arrivee-salarie/tickets`, { headers: H(), body: { email: 'z@example.com', content: 'x', catalog: '{"who":"z"}', t: ww.stamp(G, Date.now() - 5000) } });
  check(P + 'avec connexion : la page renvoie vers l espace membre sans rien dire du formulaire, et l envoi est fermé', r.status === 200 && JSON.stringify(Object.keys(r.body).sort()) === '["serviceId","signIn"]' && r.body.serviceId === sid && shut.status === 403, JSON.stringify([r.body, shut.status]));
  const none = [(await get('inconnue')).status, (await get('arrivee-salarie', '999999999999999999')).status, (await get('arrivee-salarie', '1')).status];
  await db('UPDATE catalog_services SET active = 0 WHERE id = ?', [sid]); none.push((await get('arrivee-salarie')).status);
  await db('UPDATE catalog_services SET active = 1 WHERE id = ?', [sid]); await db('UPDATE guild_config SET member_portal_enabled = 0 WHERE id = 1'); none.push((await get('arrivee-salarie')).status);
  await db('UPDATE guild_config SET member_portal_enabled = 1 WHERE id = 1');
  check(P + 'adresse inconnue, formulaire retiré ou espace membre coupé : introuvable', none.every(s => s === 404), none.join());

  // ── An address without sign-in ──
  nodemailer.createTransport = () => ({ sendMail: async x => { mails.push(x); return {}; }, close: () => {} });
  process.env.EMAIL_ALLOW_PRIVATE_HOSTS = 'true';
  const openFields = [...fields, { key: 'cv', label: 'Document', type: 'file', required: true }];
  await save({ name: 'Adresse arrivée', address: 'arrivee-salarie', addressOpen: true, askMessage: false, extraTickets, fields: openFields }, sid);
  const IM = app('./utils/instanceMail'), settings = IM.mailSettings;
  IM.mailSettings = async () => ({ enabled: false });
  const mute = (await get('arrivee-salarie')).status;
  IM.mailSettings = settings;
  await IM.saveMailSettings({ enabled: true, host: 'smtp.example.com', port: 587, from: 'datick@example.com' });
  app('./utils/config').config.attachmentsDir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'tb-form-'));
  r = await get('arrivee-salarie');
  check(P + 'sans connexion : fermé si l instance n envoie pas d e-mail, sinon le formulaire et l apparence de l espace', mute === 404 && r.status === 200 && r.body.service?.fields.length === 3 && !!r.body.space?.name && !!r.body.t && !/extraTickets|Préparer|teamId/.test(JSON.stringify(r.body)), JSON.stringify([mute, r.body]).slice(0, 400));
  const E1 = 'adresse1@example.com', O1 = web.webOwnerIdFor(E1);
  const post = async (body, { file = 'cv.pdf', keys = ['cv'], headers = H() } = {}) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ name: 'Camille', email: E1, catalog: JSON.stringify({ who: 'Camille', need: ['PC'] }), t: ww.stamp(G, Date.now() - 5000), fileKeys: JSON.stringify(keys), ...body })) fd.append(k, v);
    if (file) fd.append('files', new Blob(['%PDF-1.4 essai'], { type: 'application/pdf' }), file);
    const x = await fetch(`http://127.0.0.1:${config.webServerPort}/api/form/${G}/arrivee-salarie/tickets`, { method: 'POST', body: fd, headers: { 'X-Requested-With': 'XMLHttpRequest', ...headers } });
    return { status: x.status, body: await x.json().catch(() => null) };
  };
  const count = async () => Number((await db('SELECT COUNT(*) AS n FROM tickets WHERE owner_id = ?', [O1]))[0].n);
  await free();
  const late = await post({ t: ww.stamp(G, Date.now() - 3 * 3600e3) });
  const refused = [await post({ t: ww.stamp(G) }), await post({ t: 'x.y' }), late, await post({ email: 'pas-une-adresse' }), await post({ catalog: '{' }), await post({ catalog: 'null' }), await post({}, { file: null }), await post({}, { keys: ['autre'] })].map(x => x.status);
  const robot = await post({ website: 'http://spam' });
  check(P + 'trop vite, heure falsifiée, adresse fausse, réponse ou fichier manquant : refusés ; un robot ne crée rien', refused.every(s => s === 400) && robot.status === 200 && await count() === 0, JSON.stringify([refused, robot.status]));
  check(P + 'une page restée ouverte trop longtemps reçoit une nouvelle heure', typeof late.body.t === 'string' && ww.stampProblem(G, late.body.t, Date.now() + 4000) === null, JSON.stringify(late.body));
  r = await post({});
  const mine = await db('SELECT id, subject FROM tickets WHERE owner_id = ? ORDER BY id', [O1]);
  const kept = mine[0] ? await db('SELECT filename FROM email_attachments WHERE ticket_id = ?', [mine[0].id]) : [];
  check(P + 'la demande ouvre ses tickets au nom de l adresse donnée, sans donner leur numéro', r.status === 200 && JSON.stringify(r.body) === '{"ok":true}' && mine.map(x => x.subject).join() === 'Adresse arrivée,Matériel,Comptes', JSON.stringify([r, mine, kept]));
  const [cvNote] = mine[0] ? await db("SELECT content FROM ticket_notes WHERE ticket_id = ? AND content LIKE '%cv.pdf%' AND content LIKE 'Document%'", [mine[0].id]) : [];
  check(P + 'le fichier suit avec le nom de son champ', !!cvNote && kept.map(x => x.filename).join() === 'cv.pdf', JSON.stringify(kept));
  const confirmations = mails.filter(x => x.to === E1 && /Ticket #\d+ créé/.test(x.text || '') && /\/espace/.test(x.text));
  check(P + 'une seule confirmation part, avec le lien de suivi', confirmations.length === 1, JSON.stringify(mails.map(x => [x.to, (x.text || '').slice(0, 80)])));
  const more = [(await post({})).status, (await post({})).status, (await post({})).status];
  await free();
  const one = H(), many = []; for (let i = 0; i < 6; i++) many.push((await post({ email: `adresse-ip${i}@example.com` }, { headers: one })).status);
  check(P + 'limité par adresse e-mail et par adresse IP', more.join() === '200,200,429' && many.join() === '200,200,200,200,200,429', JSON.stringify([more, many]));
  await free();
  // v22.5: sent again after a cut, or twice by a double click: one request (its tickets are counted by their first)
  const cutE = 'adresse-coupure@example.com', twoE = 'adresse-double@example.com', mark = () => require('crypto').randomBytes(16).toString('hex'), m1 = mark(), m2 = mark();
  const opened = async e => Number((await db("SELECT COUNT(*) AS n FROM tickets WHERE owner_id = ? AND subject = 'Adresse arrivée'", [web.webOwnerIdFor(e)]))[0].n);
  const first = await post({ email: cutE, attempt: m1 }), replay = await post({ email: cutE, attempt: m1 }), pair = await Promise.all([1, 2].map(() => post({ email: twoE, attempt: m2 })));
  check(P + 'v22.5 : la même demande renvoyée, ou envoyée deux fois au même moment, ne s ouvre qu une fois', first.status === 200 && replay.status === 200 && replay.body.again === true && pair.every(x => x.status === 200) && await opened(cutE) === 1 && await opened(twoE) === 1, JSON.stringify([first, replay, ...pair].map(x => [x.status, x.body]).concat([[await opened(cutE), await opened(twoE)]])));
  const failed = await post({ email: 'pas-une-adresse', attempt: m1 + 'ab' }), then = await post({ email: cutE, attempt: m1 + 'ab' });
  check(P + 'v22.5 : une demande refusée peut repartir', failed.status === 400 && then.status === 200 && await opened(cutE) === 2, JSON.stringify([failed.body, then.body]));
  await db('DELETE FROM tickets WHERE owner_id IN (?)', [[cutE, twoE].map(web.webOwnerIdFor)]);
  await free();
  await db("INSERT INTO blacklist (user_id, user_tag, added_by_id, added_by_tag) VALUES (?, 'x', '1', 'x')", [O1]);
  check(P + 'une adresse bloquée ne peut rien ouvrir', (await post({})).status === 403, '');
  await db('DELETE FROM blacklist WHERE user_id = ?', [O1]);
  const spaces = app('./utils/spaces'), isTest = spaces.isTest;
  spaces.isTest = () => true; const inTest = (await get('arrivee-salarie')).status; spaces.isTest = isTest;
  check(P + 'jamais ouvert à tous depuis un espace de test', inTest === 404, inTest);

  // ── Configuration copied ──
  const file = JSON.parse(JSON.stringify(await Transfer.exportConfig(db)));
  const only = { format: file.format, version: file.version, services: file.services.filter(s => s.name === 'Adresse arrivée') };
  const bring = () => Transfer.importConfig(db, JSON.parse(JSON.stringify(only)), { applyConfig: async () => ({ ok: true, count: 0 }) });
  const back = async () => (await C.listServices(db)).find(s => s.name === 'Adresse arrivée');
  await db('DELETE FROM catalog_services WHERE id = ?', [sid]); await bring();
  const b1 = await back();
  check(P + 'exporté et importé avec ses tickets, leur équipe et son adresse', b1?.address === 'arrivee-salarie' && b1.addressOpen && b1.extraTickets.length === 3 && b1.extraTickets[2].teamId === team && only.services[0].extraTickets[2].team === 'Adresse Comptes', JSON.stringify(b1).slice(0, 500));
  await db('UPDATE catalog_services SET description = ?, org_approval = 1, address_open = 0, extra_tickets = NULL WHERE id = ?', ['à remplacer', b1.id]); await bring();
  const b2 = await back();
  await db('DELETE FROM catalog_services WHERE id = ?', [b1.id]); await save({ name: 'Adresse prise', address: 'arrivee-salarie' }); await bring();
  const b3 = await back();
  check(P + 'un import n ouvre pas à tous un formulaire soumis à accord, et ne prend pas l adresse d un autre', b2.description === '' && b2.orgApproval && !b2.addressOpen && !b2.extraTickets.length && !!b3 && b3.address === '' && !b3.addressOpen, JSON.stringify([b2, b3]).slice(0, 500));

  await IM.saveMailSettings({ enabled: false }); nodemailer.createTransport = realCreate;
  await free();
  await db("UPDATE tickets SET status = 'closed' WHERE owner_id = ? OR owner_id LIKE 'web:%'", [M]);
  await db("DELETE FROM catalog_services WHERE name LIKE 'Adresse %'");
  await db('DELETE FROM teams WHERE id = ?', [team]); await db('DELETE FROM organizations WHERE id = ?', [org]);
  await redis.del(`memberguilds:${M}`);
  await db('UPDATE guild_config SET member_portal_enabled = ?, max_tickets_per_day = ? WHERE id = 1', [cfg0.member_portal_enabled, cfg0.max_tickets_per_day]);
};
