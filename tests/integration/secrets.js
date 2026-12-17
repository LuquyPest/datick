// Secrets in the messages and links that work once (v12, ROADMAP 4.10), through the real routes. The
// values look like real ones on purpose and belong to nobody; the keys are put together here so that no
// scanner of the repository takes them for leaked ones.
const path = require('path');

const PW = 'Azerty12!', PW2 = 'Tournesol-2027', CARD = '4242 4242 4242 4242';
const GH = ['gh', 'p_', 'a1B2'.repeat(9)].join('');
const DB_URL = ['postgres:/', ['bot', 's3cretpw'].join(':') + '@db:5432', 'x'].join('/');
// A word and a number drawn at each run: what a password looks like, without one written here
const fake = word => `${word}${require('crypto').randomInt(1000, 10000)}`;

module.exports.testSecrets = async function testSecrets({ check, req, reqMultipart, app, db, G, sessions, fakeClient, channels, mkChannel, sent, memberDms, globalQuery, redis, mkSession, ROOT }) {
  const P = 'secrets v12: ';
  const scan = app('./utils/secretScan'), S = app('./utils/ticketSecrets'), box = app('./utils/secretBox');
  const { MASK } = scan;
  const { createManager } = app('./utils/ticketManager');
  const tm = createManager(db, fakeClient, G);
  const M = '200000000000000088', user = { id: M, tag: 'member88', username: 'member88', send: async () => {} };
  let seq = 900000000000000410n;
  const own = new Set((await db('SELECT id FROM tickets')).map(t => t.id));
  const [{ secret_mode: modeBefore }] = await db('SELECT secret_mode FROM guild_config WHERE id = 1');
  const setMode = m => db('UPDATE guild_config SET secret_mode = ? WHERE id = 1', [m]);
  const rowsOf = id => db('SELECT * FROM ticket_secrets WHERE ticket_id = ? ORDER BY id', [id]);
  const notesOf = id => db('SELECT * FROM ticket_notes WHERE ticket_id = ? ORDER BY id', [id]);
  const mk = async () => {
    const ch = String(++seq);
    channels.set(ch, mkChannel(ch, G));
    return Number((await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject) VALUES (?, 'member88', ?, 'open', 'Secrets v12')", [M, ch])).insertId);
  };
  const ticketOf = async id => (await db('SELECT * FROM tickets WHERE id = ?', [id]))[0];
  const pub = (p, body) => redis.keys('rl:*').then(k => (k.length ? redis.del(...k) : 0)).then(() => req('POST', `/api/secrets/${p}`, { body }));
  const tokenOf = url => url.split('#')[1];
  let r;
  // Someone who sees the tickets and may not answer
  const RO = '100000000000000410';
  const gRO = Number((await db("INSERT INTO grades (name) VALUES ('Lecture secrets')")).insertId);
  await db("INSERT INTO grade_permissions VALUES (?, 'view_tickets')", [gRO]);
  await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'RO410', 'support')", [RO]);
  await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [RO, gRO]);
  await mkSession('RO410', { user: { id: RO, username: 'RO410', role: null }, currentGuildId: G });
  try {
    // ── What is recognised ──
    const yes = [
      ['Mon mot de passe : ' + PW, 'password'], ['mdp: ' + fake('Soleil') + '.', 'password'], ['password is "' + fake('hunter') + '"', 'password'], ['Le mot de passe du compte est : `' + fake('aB$xyz') + '`', 'password'],
      ['Passwort: Geheim#1', 'password'], ['senha = abc12345', 'password'], ['la contraseña es Hola1234', 'password'], ['parola d\'ordine: ciaoCiao9', 'password'], ['**Mot de passe :** Azerty123', 'password'],
      ['mot de passe :\nToto2025', 'password'], [DB_URL, 'password'], ['Code PIN : 4821', 'pin'], ['carte ' + CARD + ' merci', 'card'], ['clé API : abcdef1234567890', 'key'],
      ['voici ' + GH, 'key'], ['-----BEGIN RSA PRIVATE KEY-----\nMIIabc\n-----END RSA PRIVATE KEY-----', 'private_key'],
    ];
    const missed = yes.filter(([t, type]) => scan.typesOf(t).join() !== type).map(([t]) => [t, scan.typesOf(t)]);
    check(P + `secrets reconnus dans les six langues (${yes.length} messages)`, !missed.length, JSON.stringify(missed));
    const no = ['J\'ai oublié mon mot de passe : impossible de me connecter', 'mot de passe : réinitialisé hier', 'Le mot de passe est expiré', 'le mot de passe ne marche pas depuis 2024', 'Password: {{mdp}}', 'Mot de passe : ********',
      `mot de passe : ${MASK}`, `mot de passe : https://x.fr/secret#sec_${G}_${'a1'.repeat(32)}`, `sec_${G}_${'a1'.repeat(32)}`, 'commande 1234567890123456', 'IMEI 356938035643809', '06 12 34 56 78 90', 'FR76 3000 6000 0112 3456 7890 189',
      'https://cdn.discordapp.com/attachments/123456789012345678/223456789012345678/a.png', 'pin : 12', 'ticket 900000000000000001'];
    const wrong = no.filter(t => scan.detect(t).length);
    check(P + `messages ordinaires laissés tels quels (${no.length})`, !wrong.length, JSON.stringify(wrong));
    const two = scan.mask(`identifiant bob, mot de passe : ${PW}, carte ${CARD}.`);
    check(P + 'plusieurs secrets : chacun masqué, le reste du message intact', two.text === `identifiant bob, mot de passe : ${MASK}, carte ${MASK}.` && two.secrets.map(s => s.value).join('|') === `${PW}|${CARD}` && scan.mask(two.text).secrets.length === 0, JSON.stringify(two));
    const slow = ['mot de passe '.repeat(8000), '1 '.repeat(50000), 'eyJ' + 'a'.repeat(90000), '-----BEGIN PRIVATE KEY-----'.repeat(3000), 'x://a:'.repeat(15000), 'password a a a '.repeat(6000)].map(t => { const at = Date.now(); scan.mask(t); return Date.now() - at; });
    check(P + 'message piégé : analyse toujours rapide', Math.max(...slow) < 2000, slow.join());

    // ── Received messages ──
    await setMode('warn');
    const t1 = await mk();
    await tm.relayToTicket(await ticketOf(t1), user, `mot de passe : ${PW}`);
    r = await req('GET', `/api/tickets/${t1}/notes`, { sid: sessions.FV });
    check(P + 'par défaut : message gardé tel quel, signalé à l équipe', r.body[0].content.includes(PW) && r.body[0].secret_types.join() === 'password' && (await rowsOf(t1)).length === 0, JSON.stringify(r.body));
    await setMode('off');
    r = await req('GET', `/api/tickets/${t1}/notes`, { sid: sessions.FV });
    check(P + 'détection coupée : rien n est signalé', r.body[0].secret_types.length === 0, JSON.stringify(r.body));

    await setMode('mask');
    const t2 = await mk();
    const dmE = app('./utils/dmEdits');
    await dmE.rememberDm(M, 'dm880001', `mot de passe : ${PW}`);
    sent.length = 0;
    await tm.relayToTicket(await ticketOf(t2), user, `mot de passe : ${PW}`);
    const [n2] = await notesOf(t2);
    const [s2] = await rowsOf(t2);
    check(P + 'masquage : ni le ticket, ni le salon ne gardent la valeur', n2.content === `mot de passe : ${MASK}` && sent.length > 0 && !JSON.stringify(sent).includes(PW) && JSON.stringify(sent).includes(MASK), JSON.stringify([n2.content, sent]));
    check(P + 'masquage : valeur gardée chiffrée, reliée à son message', s2?.kind === 'masked' && s2.note_id === n2.id && box.isSealed(s2.value_enc) && !JSON.stringify(s2).includes(PW) && box.open(s2.value_enc) === PW, JSON.stringify(s2));
    const notif = JSON.stringify([await db('SELECT * FROM staff_notifications'), await db('SELECT details FROM audit_log WHERE ticket_id = ?', [t2])]);
    check(P + 'masquage : ni les notifications ni le journal ne portent la valeur', !notif.includes(PW), '');
    check(P + 'masquage : le message reste relié au MP du membre', n2.discord_message_id === 'dm880001', JSON.stringify(n2));
    const edit = content => dmE.handleDmEdit(fakeClient, { id: 'dm880001', content, edited_timestamp: new Date().toISOString(), author: { id: M } });
    sent.length = 0;
    await edit(`mot de passe : ${PW}`);
    const same = (await notesOf(t2))[0].edited_at === null && (await rowsOf(t2)).length === 1;
    await edit(`mot de passe : ${PW2}`);
    const e2 = await rowsOf(t2);
    check(P + 'MP corrigé par le membre : nouvelle valeur masquée et gardée, l aperçu d un lien ne compte pas', same && e2.length === 2 && box.open(e2[1].value_enc) === PW2 && !JSON.stringify([await notesOf(t2), sent]).includes(PW2), JSON.stringify([same, e2.length]));
    const made = await tm.createTicket({ ...user, id: '200000000000000087', tag: 'member87' }, `Mon mdp : ${PW2}`, [], `Accès mdp: ${PW}`, { forceNew: true });
    const tNew = await ticketOf(made.ticket.id);
    const sNew = await rowsOf(tNew.id);
    check(P + 'nouveau ticket : sujet et premier message masqués', tNew.subject === `Accès mdp: ${MASK}` && sNew.map(s => box.open(s.value_enc)).sort().join() === [PW, PW2].sort().join() && !JSON.stringify(await notesOf(tNew.id)).includes(PW2), JSON.stringify([tNew.subject, sNew.length]));
    await app('./events/messageCreate').execute(fakeClient, { t: 'MESSAGE_CREATE', d: { guild_id: G, channel_id: tNew.channel_id, author: { id: '1000', username: 'staffx', bot: false }, content: `le mdp: ${PW}`, attachments: [] } });
    check(P + 'message de l équipe dans le salon : masqué dans le ticket', (await notesOf(tNew.id)).at(-1).content === `le mdp: ${MASK}`, JSON.stringify((await notesOf(tNew.id)).at(-1)));

    // ── Reading ──
    r = await req('GET', `/api/tickets/${t2}/notes`, { sid: sessions.FV });
    check(P + 'fiche : chaque message dit ce qui y est masqué, sans la valeur', r.body[0].hidden.length === 2 && r.body[0].hidden.every(h => h.readable && h.type === 'password') && !JSON.stringify(r.body).includes(PW), JSON.stringify(r.body[0]));
    r = await req('GET', `/api/tickets/${t2}/secrets`, { sid: sessions.FV });
    check(P + 'liste des secrets du ticket sans aucune valeur', r.status === 200 && r.body.mode === 'mask' && r.body.secrets.length === 2 && !JSON.stringify(r.body).includes(PW) && !/enc:v/.test(JSON.stringify(r.body)), JSON.stringify(r.body));
    r = await req('POST', `/api/tickets/${t2}/secrets/${s2.id}/reveal`, { sid: sessions.FV });
    const [read] = await db("SELECT * FROM audit_log WHERE action = 'secret_read' AND ticket_id = ?", [t2]);
    check(P + 'lecture : valeur rendue, inscrite au journal sans elle', r.status === 200 && r.body.value === PW && read && !String(JSON.stringify(read)).includes(PW), JSON.stringify([r.body, read]));
    r = await req('POST', `/api/tickets/${t1}/secrets/${s2.id}/reveal`, { sid: sessions.FV });
    check(P + 'secret d un autre ticket : introuvable', r.status === 404, r.status);
    const outsider = await req('POST', `/api/tickets/${t2}/secrets/${s2.id}/reveal`, {});
    r = await req('POST', `/api/tickets/${t2}/secrets/${s2.id}/reveal`, { sid: sessions.RO410 });
    check(P + 'lecture refusée sans connexion, et à qui voit le ticket sans pouvoir répondre', outsider.status === 401 && r.status === 403 && (await req('GET', `/api/tickets/${t2}/notes`, { sid: sessions.RO410 })).status === 200, `${outsider.status} ${r.status}`);
    r = await req('DELETE', `/api/tickets/${t2}/secrets/${s2.id}`, { sid: sessions.FV });
    const again = await req('POST', `/api/tickets/${t2}/secrets/${s2.id}/reveal`, { sid: sessions.FV });
    check(P + 'secret effacé : plus lisible, et plus rien en base', r.status === 200 && again.status === 404 && (await rowsOf(t2))[0].value_enc === null, `${r.status} ${again.status}`);

    // ── Staff messages: a question before sending ──
    await setMode('warn');
    const t3 = await mk();
    memberDms.length = 0; sent.length = 0;
    r = await req('POST', `/api/tickets/${t3}/reply`, { sid: sessions.FV, body: { content: `Ton mot de passe : ${PW}` } });
    check(P + 'réponse avec un secret : rien n est envoyé, la page doit choisir', r.status === 409 && r.body.secret?.types.join() === 'password' && !JSON.stringify(r.body).includes(PW) && (await notesOf(t3)).length === 0 && memberDms.length === 0 && sent.length === 0, JSON.stringify(r.body));
    r = await req('POST', `/api/tickets/${t3}/reply`, { sid: sessions.FV, body: { content: `Ton mot de passe : ${PW}`, secrets: 'link' } });
    const [n3] = await notesOf(t3);
    const url3 = /https?:\/\/\S+\/secret#sec_\d+_[0-9a-f]{64}|\/secret#sec_\d+_[0-9a-f]{64}/.exec(n3?.content || '')?.[0];
    check(P + 'remplacé par un lien : le demandeur, le salon et le ticket n ont que le lien', r.status === 200 && url3 && !JSON.stringify([memberDms, sent, n3]).includes(PW) && JSON.stringify(memberDms).includes(tokenOf(url3)), JSON.stringify([r.body, n3?.content]));
    const [a3] = await db("SELECT details FROM audit_log WHERE ticket_id = ? AND action = 'ticket_reply' ORDER BY id DESC LIMIT 1", [t3]);
    check(P + 'le jeton du lien n est gardé que haché', (await rowsOf(t3)).every(s => s.token_hash && !tokenOf(url3).includes(s.token_hash)) && !!a3, '');
    r = await req('POST', `/api/tickets/${t3}/reply`, { sid: sessions.FV, body: { content: `Ton mot de passe : ${PW2}`, secrets: 'send' } });
    const [a4] = await db("SELECT details FROM audit_log WHERE ticket_id = ? AND action = 'ticket_reply' ORDER BY id DESC LIMIT 1", [t3]);
    check(P + 'envoyé quand même : envoyé, mais absent du journal', r.status === 200 && r.body.content.includes(PW2) && !JSON.stringify(a4).includes(PW2) && JSON.stringify(a4).includes('mot de passe'), JSON.stringify(a4));
    const n = (await notesOf(t3)).length;
    const asks = [await reqMultipart(`/api/tickets/${t3}/reply-file`, { sid: sessions.FV, fields: { content: `mdp: ${PW}` }, file: { field: 'file', name: 'a.txt', content: Buffer.from('x') } }), await req('POST', `/api/tickets/${t3}/notes`, { sid: sessions.FV, body: { content: `mdp: ${PW}` } })];
    check(P + 'même question avec un fichier et pour une note interne', asks.every(a => a.status === 409 && a.body.secret) && (await notesOf(t3)).length === n, asks.map(a => a.status).join());
    r = await req('POST', `/api/tickets/${t3}/notes`, { sid: sessions.FV, body: { content: `mdp: ${PW}`, secrets: 'mask' } });
    check(P + 'note interne masquée : valeur à part, encore lisible', r.status === 200 && r.body.content === `mdp: ${MASK}` && r.body.hidden?.length === 1 && (await req('POST', `/api/tickets/${t3}/secrets/${r.body.hidden[0].id}/reveal`, { sid: sessions.FV })).body.value === PW, JSON.stringify(r.body));

    // ── A message already there ──
    const t4 = await mk(), CH = (await ticketOf(t4)).channel_id;
    const mine = [{ id: 'old1', channelId: CH, author: { id: fakeClient.user.id }, content: '', embeds: [{ description: `mot de passe : ${PW}`, fields: [] }], edit: async p => { mine[0].edited = JSON.stringify(p.embeds.map(e => e.toJSON?.() || e)); return mine[0]; } },
      { id: 'old2', channelId: CH, author: { id: '1000' }, content: `recopié : ${PW}`, embeds: [], edit: async () => { throw new Error('not mine'); } }];
    channels.get(CH).messages.fetch = async q => (typeof q === 'object' ? new Map(mine.map(m => [m.id, m])) : mine.find(m => m.id === q) || null);
    const id4 = Number((await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source, edit_history) VALUES (?, ?, 'member88', ?, 'user', ?)", [t4, M, `mot de passe : ${PW}`, JSON.stringify([{ content: `mdp: ${PW2}`, at: '2026-12-01' }])])).insertId);
    await db("INSERT INTO audit_log (actor_id, actor_tag, action, source, ticket_id, details) VALUES ('1', 'x', 'ticket_note', 'dashboard', ?, ?)", [t4, JSON.stringify({ excerpt: `mdp: ${PW2}` })]);
    await app('./utils/auditChain').sealNow(db);
    const [stale] = await db('SELECT * FROM ticket_notes WHERE id = ?', [id4]); // what a second click, sent at the same moment, had read
    const ok4 = await req('POST', `/api/tickets/${t4}/notes/${id4}/mask`, { sid: sessions.FV });
    const second = await S.maskNote({ db, client: fakeClient, guildId: G, ticket: await ticketOf(t4), note: stale, actor: { id: '1', tag: 'F' } });
    const left = JSON.stringify([await notesOf(t4), await db('SELECT details FROM audit_log WHERE ticket_id = ?', [t4])]);
    check(P + 'masquer un message déjà là : texte, anciennes versions et journal nettoyés', ok4.status === 200 && !left.includes(PW) && !left.includes(PW2) && (await notesOf(t4))[0].content === `mot de passe : ${MASK}`, left);
    check(P + 'deux clics en même temps : une seule valeur gardée', second.status === 409 && (await rowsOf(t4)).length === 1, JSON.stringify(second));
    check(P + 'copies du bot réécrites, celles des personnes annoncées', mine[0].edited?.includes(MASK) && !mine[0].edited.includes(PW) && ok4.body.copies.done === 1 && ok4.body.elsewhere === true, JSON.stringify(ok4.body));
    const chain = await app('./utils/auditChain').verify(db);
    check(P + 'la chaîne du journal reste valide après ce nettoyage', chain.ok !== false && chain.status !== 'broken', JSON.stringify(chain).slice(0, 300));
    r = await req('POST', `/api/tickets/${t4}/notes/${id4}/mask`, { sid: sessions.FV });
    check(P + 'plus rien à masquer : refus clair', r.status === 400, JSON.stringify(r.body));

    // ── Links that work once ──
    const share = (body, t = t4) => req('POST', `/api/tickets/${t}/secrets`, { sid: sessions.FV, body });
    r = await share({ value: PW, label: 'Accès routeur', hours: 24 });
    const tok = tokenOf(r.body.url);
    const see = await pub('link', { token: tok }), see2 = await pub('link', { token: tok });
    check(P + 'lien : la page l annonce sans l ouvrir', r.status === 200 && see.status === 200 && see2.status === 200 && see.body.kind === 'share' && see.body.label === 'Accès routeur' && !JSON.stringify(see.body).includes(PW), JSON.stringify(see.body));
    const opens = await Promise.all([1, 2, 3].map(() => req('POST', '/api/secrets/open', { body: { token: tok } })));
    check(P + 'trois ouvertures en même temps : une seule lit la valeur', opens.filter(o => o.status === 200 && o.body.value === PW).length === 1 && opens.filter(o => o.status === 410).length === 2, opens.map(o => o.status).join());
    const sh = (await rowsOf(t4)).find(s => s.kind === 'share');
    check(P + 'ouvert : effacé de la base, inscrit au journal', sh.value_enc === null && sh.used_at && (await db("SELECT 1 FROM audit_log WHERE ticket_id = ? AND action = 'secret_open'", [t4])).length === 1 && (await pub('link', { token: tok })).status === 410, JSON.stringify(sh));
    const live = (await share({ value: PW, hours: 1 })).body;
    r = await req('POST', `/api/tickets/${t4}/secrets/${live.id}/reveal`, { sid: sessions.FV });
    check(P + 'un secret partagé n est jamais relu par l équipe', r.status === 404, r.status);
    await db('UPDATE ticket_secrets SET expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE id = ?', [live.id]);
    const gone = await pub('open', { token: tokenOf(live.url) });
    const revoked = (await share({ value: PW })).body;
    await req('DELETE', `/api/tickets/${t4}/secrets/${revoked.id}`, { sid: sessions.FV });
    const trashed = (await share({ value: PW })).body;
    await db("UPDATE tickets SET deleted_at = NOW(), status = 'closed' WHERE id = ?", [t4]);
    const inTrash = await pub('open', { token: tokenOf(trashed.url) });
    await db("UPDATE tickets SET deleted_at = NULL, status = 'open' WHERE id = ?", [t4]);
    const tampered = tokenOf(trashed.url).replace(/.$/, c => (c === '0' ? '1' : '0'));
    const bad = [gone, await pub('open', { token: tokenOf(revoked.url) }), inTrash, await pub('open', { token: tampered }), await pub('open', { token: tokenOf(trashed.url).replace(G, '223456789012345678') }), await pub('open', {}), await pub('give', { token: tokenOf(trashed.url), value: 'x' })];
    check(P + 'lien expiré, annulé, d un ticket à la corbeille, falsifié ou d un autre espace : même refus', bad.every(b => b.status === 410 && b.body.error === bad[0].body.error), bad.map(b => b.status).join());
    const invalid = [await share({ value: '  ' }), await share({ value: 'x'.repeat(4001) }), await share({ value: 'x', hours: 9999 }), await share({ value: 'x', label: `mdp: ${PW}` }), await req('POST', `/api/tickets/${t4}/secrets/request`, { sid: sessions.FV, body: {} })];
    check(P + 'valeurs, durées et noms refusés', invalid.every(i => i.status === 400), invalid.map(i => i.status).join());
    check(P + 'créer un lien : refusé à qui ne peut pas répondre', (await req('POST', `/api/tickets/${t4}/secrets`, { sid: sessions.RO410, body: { value: 'x' } })).status === 403, '');

    r = await req('POST', `/api/tickets/${t4}/secrets/request`, { sid: sessions.FV, body: { label: 'Mot de passe du routeur', hours: 72 } });
    const ask = tokenOf(r.body.url);
    const askSee = await pub('link', { token: ask });
    const empty = await pub('give', { token: ask, value: ' ' });
    const gives = await Promise.all([PW, PW2].map(value => req('POST', '/api/secrets/give', { body: { token: ask, value } })));
    const given = (await rowsOf(t4)).find(s => s.kind === 'request');
    check(P + 'secret demandé : donné une seule fois, chiffré', askSee.body.kind === 'request' && empty.status === 400 && gives.map(g => g.status).sort().join() === '200,410' && box.isSealed(given.value_enc) && box.open(given.value_enc) === (gives[0].status === 200 ? PW : PW2), gives.map(g => g.status).join());
    const last = (await notesOf(t4)).at(-1);
    r = await req('POST', `/api/tickets/${t4}/secrets/${given.id}/reveal`, { sid: sessions.FV });
    check(P + 'secret reçu : message du demandeur sans la valeur, l équipe le lit', last.source === 'user' && last.content === '🔒 Mot de passe du routeur' && last.author_id === M && [PW, PW2].includes(r.body.value), JSON.stringify([last.content, r.status]));

    // ── Follows its ticket ──
    await setMode('mask');
    const t5 = await mk(), t6 = await mk();
    await tm.relayToTicket(await ticketOf(t5), user, `mdp: ${PW}`);
    const [n5] = await notesOf(t5);
    const splitR = await req('POST', `/api/tickets/${t5}/split`, { sid: sessions.FV, body: { noteIds: [n5.id], subject: 'Découpé' } });
    const splitId = splitR.body.ticketId ?? splitR.body.id ?? splitR.body.ticket?.id;
    const sSplit = splitId ? await rowsOf(splitId) : [];
    const nSplit = splitId ? await notesOf(splitId) : [];
    check(P + 'découpage : le message copié garde son secret lisible', sSplit.length === 1 && box.open(sSplit[0].value_enc) === PW && nSplit.some(x => x.id === sSplit[0].note_id), JSON.stringify([splitR.body, sSplit.length]));
    const merged = await tm.mergeTickets(t5, t6, { id: '1', username: 'F', tag: 'F' });
    const s6 = await rowsOf(t6);
    check(P + 'fusion : les secrets suivent les messages', merged.ok && s6.length === 1 && s6[0].note_id === n5.id, JSON.stringify([merged.error, s6.length]));
    await db('DELETE FROM ticket_notes WHERE id = ?', [n5.id]);
    check(P + 'message supprimé : son secret aussi', (await rowsOf(t6)).length === 0, '');
    await tm.relayToTicket(await ticketOf(t6), user, `mdp: ${PW}`);
    const purgeable = (await share({ value: PW, hours: 1 }, t6)).body;
    await db('UPDATE ticket_secrets SET expires_at = DATE_SUB(NOW(), INTERVAL 1 MINUTE) WHERE id = ?', [purgeable.id]);
    await S.purge(db);
    const p1 = await rowsOf(t6);
    await db("UPDATE tickets SET status = 'closed', closed_at = DATE_SUB(NOW(), INTERVAL 29 DAY) WHERE id = ?", [t6]);
    await S.purge(db); const p2 = await rowsOf(t6);
    await db('UPDATE tickets SET closed_at = DATE_SUB(NOW(), INTERVAL 31 DAY) WHERE id = ?', [t6]);
    await S.purge(db); const p3 = await rowsOf(t6);
    const held = rows => rows.map(s => `${s.kind}:${s.value_enc ? 1 : 0}`).join();
    check(P + 'nettoyage : lien expiré vidé, valeur masquée gardée 30 jours après la fermeture', held(p1) === 'masked:1,share:0' && held(p2) === held(p1) && held(p3) === 'masked:0,share:0', [p1, p2, p3].map(held).join(' | '));
    await app('./utils/ticketRetention').anonymize(db, [t4], G);
    check(P + 'ticket anonymisé : plus aucun secret', (await rowsOf(t4)).length === 0, '');

    // ── Confidential tickets: what is opened is written down ──
    const tc = await mk();
    await db('UPDATE tickets SET visibility_grade_id = ? WHERE id = ?', [app('./utils/gradePermissions').CONFIDENTIAL, tc]);
    const { logConfidentialAccess } = app('./utils/confidentialAccess');
    const kinds = [];
    for (const k of ['attachment', 'secret']) kinds.push(await logConfidentialAccess(db, G, await ticketOf(tc), { id: '1', tag: 'F' }, k));
    check(P + 'ticket confidentiel : fichiers ouverts et secrets lus inscrits aux consultations', kinds.join() === 'true,true' && (await db('SELECT kind FROM ticket_access_log WHERE ticket_id = ?', [tc])).length === 2, kinds.join());

    // ── Setting, key rotation ──
    r = await req('PATCH', '/api/config', { sid: sessions.FV, body: { secretMode: 'warn' } });
    const badMode = await req('PATCH', '/api/config', { sid: sessions.FV, body: { secretMode: 'tout' } });
    check(P + 'réglage enregistré, valeur inconnue refusée', r.status === 200 && badMode.status === 400 && await S.mode(db) === 'warn', `${r.status} ${badMode.status}`);

    const cfgD = app('./utils/config').config.dashboard, keyBefore = cfgD.encryptionKey, prevBefore = cfgD.previousEncryptionKeys;
    const iset = app('./utils/instanceSettings'), smsBefore = await iset.getSetting('sms', null);
    const keep = (await share({ value: PW2 }, tc)).body;
    const typed = Number((await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, '1', 'F', ?, 'web')", [tc, box.seal('texte collé')])).insertId);
    await iset.setSetting('sms', { provider: 'test', token: box.seal('jeton-sms'), nested: { list: [box.seal('autre "valeur"')] } });
    try {
      cfgD.previousEncryptionKeys = [...(keyBefore ? [keyBefore] : []), ...(prevBefore || [])];
      cfgD.encryptionKey = require('crypto').randomBytes(32).toString('hex');
      box.resetKeys();
      const rep = await require(path.join(ROOT, 'scripts/rotate-encryption-key.js')).rotate();
      const [k1] = await db('SELECT value_enc FROM ticket_secrets WHERE id = ?', [keep.id]);
      const sms = await iset.getSetting('sms', {});
      const [copy] = await db('SELECT content FROM ticket_notes WHERE id = ?', [typed]);
      check(P + 'rotation de clé : secrets des tickets et réglages rechiffrés, où qu ils soient', box.isCurrent(k1.value_enc) && box.open(k1.value_enc) === PW2 && box.isCurrent(sms.token) && box.open(sms.token) === 'jeton-sms' && box.open(sms.nested.list[0]) === 'autre "valeur"' && box.isCurrent(sms.nested.list[0]) && rep.others.rewritten >= 2, JSON.stringify(rep.others));
      check(P + 'rotation de clé : les messages ne sont pas touchés', !box.isCurrent(copy.content), copy.content.slice(0, 20));
      const rep2 = await require(path.join(ROOT, 'scripts/rotate-encryption-key.js')).rotate();
      check(P + 'rotation relancée : plus rien à réécrire', rep2.others.rewritten === 0 && rep2.others.total > 0, JSON.stringify(rep2.others));
      const opened = await pub('open', { token: tokenOf(keep.url) });
      check(P + 'lien créé avant la rotation : toujours ouvrable', opened.body.value === PW2, opened.status);
    } finally {
      // The new key stays current, as in the test of the rotation itself: everything was rewritten with it
      if (smsBefore) await iset.setSetting('sms', smsBefore); else await globalQuery("DELETE FROM instance_settings WHERE k = 'sms'");
    }
  } finally {
    const mineNow = (await db('SELECT id FROM tickets')).map(t => t.id).filter(id => !own.has(id));
    if (mineNow.length) await db("UPDATE tickets SET status = 'closed', closed_at = NOW() WHERE id IN (?)", [mineNow]);
    await db('UPDATE guild_config SET secret_mode = ? WHERE id = 1', [modeBefore]);
    await db('DELETE FROM user_grades WHERE user_id = ?', [RO]); await db('DELETE FROM grades WHERE id = ?', [gRO]); await db('DELETE FROM dashboard_users WHERE user_id = ?', [RO]);
  }
};
