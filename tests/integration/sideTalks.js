// Conversations with a third party in a ticket (v14.3, utils/sideConversations.js) and workload forecast (utils/forecast.js)
module.exports.testSideTalks = async function testSideTalks({ check, req, app, db, G, sessions, mkSession, fakeClient }) {
  const P = 'tiers v14.3: ', C = 'prévision v14.3: ';
  const fs = require('fs'), os = require('os'), path = require('path'), nodemailer = require('nodemailer');
  const F = '100000000000000001', S = '100000000000000093';
  const Side = app('./utils/sideConversations'), email = app('./utils/emailTickets'), { config } = app('./utils/config');
  const count = async (sql, params) => Number((await db(sql, params))[0].n);
  const before = (await db('SELECT * FROM email_settings WHERE id = 1'))[0] || null;
  const attDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-tiers-')), attBefore = config.attachmentsDir;
  config.attachmentsDir = attDir;
  const realCreate = nodemailer.createTransport, sent = [];
  let refuse = null;
  nodemailer.createTransport = () => ({ sendMail: async m => { if (refuse) throw refuse; sent.push(m); return { messageId: m.messageId }; }, verify: async () => true, close: () => {} });
  await mkSession('TIF', { user: { id: F, username: 'F', role: 'fondateur' }, currentGuildId: G });
  await db("INSERT INTO dashboard_users (user_id, username, role) VALUES (?, 'Lecteur tiers', 'support') ON DUPLICATE KEY UPDATE role = 'support'", [S]);
  const grade = (await db("INSERT INTO grades (name) VALUES ('Lecture tiers')")).insertId;
  await db("INSERT INTO grade_permissions VALUES (?, 'view_tickets')", [grade]);
  await db("INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, 'x', 'x')", [S, grade]);
  await mkSession('TIS', { user: { id: S, username: 'Lecteur tiers', role: 'support' }, currentGuildId: G });
  const f = (m, p, body) => req(m, p, { sid: sessions.TIF, body }), s = (m, p, body) => req(m, p, { sid: sessions.TIS, body });
  let r;
  // The profile of a space is for its people only (v14.4): a session still pointed at a space its person has left
  const GONE = '100000000000014401';
  await mkSession('TIG', { user: { id: GONE, username: 'Parti', role: 'support' }, currentGuildId: G });
  const gone = (m, p, body) => req(m, p, { sid: sessions.TIG, body });
  const closed = [await gone('PATCH', '/api/profile', { notifyAssignDm: false }), await gone('PUT', '/api/profile/availability', { availability: 'busy' }), await gone('GET', '/api/profile/ui-prefs')];
  check('profil v14.4: hors de l équipe, le profil de l espace est fermé et rien n est écrit', closed.every(x => x.status === 403) && await count('SELECT COUNT(*) AS n FROM user_notification_prefs WHERE user_id = ?', [GONE]) === 0, closed.map(x => x.status).join());
  try {
    r = await f('PUT', '/api/email', { enabled: true, address: 'support@tiers.test', displayName: 'Support tiers', imapHost: 'imap.example.com', imapUser: 'support', smtpHost: 'smtp.example.com', smtpUser: 'support', imapPassword: 'x', smtpPassword: 'y', filters: { spamAction: 'off' } });
    check(P + 'boîte e-mail prête', r.status === 200, JSON.stringify(r.body).slice(0, 300));
    process.env.EMAIL_ALLOW_PRIVATE_HOSTS = 'true';
    const settings = await email.emailSettings(db, { withSecrets: true });
    const mail = (from, name, subject, text, x = {}) => ({ from: { value: [{ address: from, name }] }, subject, text, headers: new Map(Object.entries(x.headers || {})), messageId: `<t${Math.random()}@ext>`, inReplyTo: x.inReplyTo, references: x.references, attachments: x.attachments || [] });
    const incoming = (...a) => email.processEmail(fakeClient, G, mail(...a), settings);

    const owner = await email.upsertContact(db, 'claire@client.test', 'Claire');
    const mkTicket = async (subject, extra = {}) => (await db('INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, visibility_grade_id, claimed_by) VALUES (?, ?, ?, ?, ?, ?, NULL)',
      [owner, 'claire@client.test', `db-tiers-${Math.random().toString(36).slice(2, 10)}`, extra.status || 'open', subject, extra.grade ?? null])).insertId;
    const T = await mkTicket('Écran cassé'), other = await mkTicket('Autre demande'), secretT = await mkTicket('Confidentiel', { grade: -1 }), closedT = await mkTicket('Fermé', { status: 'closed' });
    await db('INSERT INTO ticket_cc (ticket_id, address, added_by) VALUES (?, ?, ?)', [T, 'chef@client.test', 'x']);
    const good = { address: 'SAV@Fournisseur.test', name: 'SAV\r\nBcc: x', subject: 'Retour\r\nde matériel', message: 'Bonjour, pouvez-vous **reprendre** cet écran ?' };
    const start = (id, body = {}, who = f) => who('POST', `/api/tickets/${id}/side`, { ...good, ...body });
    const list = async (id = T, who = f) => (await who('GET', `/api/tickets/${id}/side`)).body;

    // ── Refused ──
    const bad = [];
    for (const b of [{ address: 'pas-une-adresse' }, { address: 'claire@client.test' }, { address: 'chef@client.test' }, { address: 'support@tiers.test' }, { subject: ' ' }, { message: '' }, { message: 'x'.repeat(8001) }, { message: { a: 1 } }, { fileIds: 'x' }]) bad.push((await start(T, b)).status);
    check(P + 'adresse invalide, du demandeur, en copie ou du support, texte ou objet absent : refusés', bad.every(x => x === 400), JSON.stringify(bad));
    const blocked = [(await start(secretT)).status, (await start(closedT)).status, (await start(99999999)).status, (await start(T, {}, s)).status];
    check(P + 'ticket confidentiel, fermé, inconnu, ou sans la permission Répondre : refusés', JSON.stringify(blocked) === '[400,400,404,403]', JSON.stringify(blocked));
    check(P + 'rien n est parti ni écrit', sent.length === 0 && await count('SELECT COUNT(*) AS n FROM side_conversations WHERE ticket_id IN (?)', [[T, secretT, closedT]]) === 0);
    check(P + 'le ticket confidentiel dit pourquoi', (await list(secretT)).blocked === 'confidential');

    // ── First message ──
    const notesBefore = await count('SELECT COUNT(*) AS n FROM ticket_notes WHERE ticket_id = ?', [T]);
    r = await start(T);
    const id = r.body?.id, out = sent[0];
    check(P + 'le message part à l adresse, avec sa propre marque', r.status === 200 && r.body.delivery === 'sent' && sent.length === 1 && out.to.address === 'sav@fournisseur.test' && out.subject === `${Side.subjectTag(G, id)} Retour de matériel` && out.from.address === 'support@tiers.test', JSON.stringify([r.body, out?.subject, out?.to]));
    check(P + 'aucune copie, ni la marque ou l adresse du demandeur dans l e-mail', !out.cc && !out.bcc && !JSON.stringify([out.subject, out.text, out.html, out.messageId]).includes(email.tokenFor(G, T)) && !/claire|chef@/.test(JSON.stringify(out)), out.text);
    check(P + 'mise en forme et pied propres à ce fil', /<strong>reprendre<\/strong>/.test(out.html) && !/votre demande/.test(out.html), out.html?.slice(-400));
    check(P + 'pas de retour à la ligne dans les en-têtes', !/[\r\n]/.test(out.subject + out.to.name), JSON.stringify(out.to));
    check(P + 'rien dans la conversation du ticket', await count('SELECT COUNT(*) AS n FROM ticket_notes WHERE ticket_id = ?', [T]) === notesBefore);

    // ── Answers ──
    const re = `RE: ${out.subject}`;
    const pdf = { filename: 'bon-retour.txt', contentType: 'text/plain', contentDisposition: 'attachment', content: Buffer.from('bon de retour'), size: 13 };
    let res = await incoming('sav@fournisseur.test', 'Paul du SAV', re, 'Oui, voici le bon.\n\nLe lun. 3 nov. 2026, Support a écrit :\n> ancien', { attachments: [pdf] });
    let c = (await list()).conversations[0];
    check(P + 'la réponse arrive dans le fil, sans la citation', res.side === id && res.ticketId === T && c.messages.length === 2 && c.messages[1].direction === 'in' && c.messages[1].author === 'Paul du SAV' && /Oui, voici le bon/.test(c.messages[1].content) && !/ancien/.test(c.messages[1].content), JSON.stringify([res, c.messages[1]]));
    check(P + 'non lue, comptée sur la fiche', c.unread === 1 && (await f('GET', `/api/tickets/${T}`)).body.side?.unread === 1);
    check(P + 'toujours rien dans la conversation du ticket, ni contact créé', await count('SELECT COUNT(*) AS n FROM ticket_notes WHERE ticket_id = ?', [T]) === notesBefore && await count("SELECT COUNT(*) AS n FROM email_contacts WHERE address = 'sav@fournisseur.test'") === 0);
    const file = c.messages[1].files[0], [fileRow] = await db('SELECT access, side_message_id FROM email_attachments WHERE id = ?', [file?.id || 0]);
    const down = await f('GET', `/api/tickets/${T}/attachments/${file?.id}`);
    check(P + 'sa pièce jointe : au staff seulement, à part de celles du ticket', file?.filename === 'bon-retour.txt' && fileRow.access === 'staff' && down.status === 200 && (await f('GET', `/api/tickets/${T}/attachments`)).body.length === 0, JSON.stringify([file, fileRow, down.status]));
    const told = await db("SELECT user_id, data FROM staff_notifications WHERE user_id = ? AND event = 'followed' ORDER BY id DESC LIMIT 1", [F]);
    check(P + 'la personne qui a écrit est prévenue', /Réponse d'un tiers/.test(typeof told[0]?.data === 'string' ? told[0].data : JSON.stringify(told[0]?.data || '')), JSON.stringify(told));

    // By In-Reply-To alone, then what must not get in
    res = await incoming('sav@fournisseur.test', '', 'sans marque', 'Suite', { inReplyTo: out.messageId });
    check(P + 'fil reconnu par In-Reply-To', res.side === id, JSON.stringify(res));
    const inThread = () => count("SELECT COUNT(*) AS n FROM side_messages WHERE side_id = ? AND direction = 'in'", [id]);
    const n0 = await inThread();
    const stranger = await incoming('mallory@evil.test', 'Mallory', re, 'Injection');
    const forged = await incoming('sav@fournisseur.test', 'SAV', `RE: [~${id}-000000000000] x`, 'Faux jeton');
    const fromOwner = await incoming('claire@client.test', 'Claire', re, 'Je ne dois pas entrer');
    check(P + 'autre expéditeur, faux jeton, ou le demandeur lui-même : rien n entre dans le fil', !stranger.side && !forged.side && !fromOwner.side && await inThread() === n0, JSON.stringify([stranger, forged, fromOwner]));
    res = await incoming('sav@fournisseur.test', 'SAV', re, 'Absent du bureau', { headers: { 'auto-submitted': 'auto-replied' } });
    check(P + 'une réponse automatique est ignorée', !!res.skipped && await inThread() === n0, JSON.stringify(res));

    // ── Read, continue, close ──
    check(P + 'sans la permission Répondre : lire oui, écrire, fermer et marquer lu non', (await list(T, s)).conversations?.length === 1
      && (await Promise.all([['messages', { message: 'x' }], ['status', { status: 'closed' }], ['read', {}]].map(([p, b]) => s('POST', `/api/tickets/${T}/side/${id}/${p}`, b)))).every(x => x.status === 403));
    await f('POST', `/api/tickets/${T}/side/${id}/read`);
    check(P + 'marquée lue', (await list()).conversations[0].unread === 0);
    check(P + 'le fil d un ticket ne s atteint pas depuis un autre', (await f('POST', `/api/tickets/${other}/side/${id}/messages`, { message: 'x' })).status === 404);
    sent.length = 0;
    r = await f('POST', `/api/tickets/${T}/side/${id}/messages`, { message: 'Merci, le voici en retour.', fileIds: [file.id] });
    check(P + 'la suite part dans le même fil, avec un fichier du ticket', r.status === 200 && sent[0]?.inReplyTo && sent[0].subject === out.subject && sent[0].attachments[0]?.content.toString() === 'bon de retour' && (await list()).conversations[0].messages.at(-1).sentFiles[0] === 'bon-retour.txt', JSON.stringify([r.body, sent[0]?.inReplyTo]));
    const foreign = (await db("INSERT INTO email_attachments (ticket_id, filename, content_type, size, sha256, stored_name) VALUES (?, 'autre.txt', 'text/plain', 1, 'x', ?)", [other, 'a'.repeat(32)])).insertId;
    check(P + 'un fichier d un autre ticket est refusé', (await f('POST', `/api/tickets/${T}/side/${id}/messages`, { message: 'x', fileIds: [foreign] })).status === 404 && sent.length === 1);
    r = await f('POST', `/api/tickets/${T}/side/${id}/messages`, { message: 'Le mot de passe : Zx9!kLm42qP' });
    check(P + 'un secret dans le message : la personne choisit d abord', r.status === 409 && r.body.secret?.types?.length > 0 && sent.length === 1, JSON.stringify(r.body));
    await f('POST', `/api/tickets/${T}/side/${id}/status`, { status: 'closed' });
    const shut = (await list()).conversations[0].status;
    await incoming('sav@fournisseur.test', 'SAV', re, 'Une dernière chose');
    check(P + 'terminée, elle reprend à la réponse suivante', shut === 'closed' && (await list()).conversations[0].status === 'open');

    // ── Several people in a thread (v14.4) ──
    const P4 = 'tiers v14.4: ';
    const G4 = await mkTicket('Imprimante {id}');
    const refusedCopies = [];
    for (const copies of ['x@y.test', ['pas-une-adresse'], ['claire@client.test'], ['support@tiers.test'], Array.from({ length: 10 }, (_, i) => `p${i}@y.test`)]) refusedCopies.push((await start(G4, { copies })).status);
    check(P4 + 'copies refusées : pas une liste, invalide, demandeur, support, plus de dix personnes ; rien d écrit', refusedCopies.every(x => x === 400) && (await list(G4)).conversations.length === 0, JSON.stringify(refusedCopies));
    sent.length = 0;
    r = await start(G4, { address: 'chef@imprimeur.test', copies: ['Atelier@Imprimeur.test', 'chef@imprimeur.test', 'compta@imprimeur.test'] });
    const many = r.body.id, tag4 = `RE: ${sent[0]?.subject}`;
    check(P4 + 'un seul e-mail, au destinataire principal et aux autres en copie, sans doublon', r.status === 200 && sent.length === 1 && sent[0].to.address === 'chef@imprimeur.test' && JSON.stringify(sent[0].cc) === '["atelier@imprimeur.test","compta@imprimeur.test"]', JSON.stringify([r.body, sent[0]?.cc]));
    res = await incoming('atelier@imprimeur.test', 'Léa', tag4, 'Je passe demain', { attachments: [{ ...pdf, filename: 'plan-atelier.txt' }] });
    const intruder = await incoming('autre@imprimeur.test', 'Autre', tag4, 'Moi aussi');
    let t4 = (await list(G4)).conversations[0];
    check(P4 + 'la réponse d une personne en copie entre dans le fil, pas celle d une autre', res.side === many && !intruder.side && t4.messages.length === 2 && t4.messages[1].author === 'Léa' && t4.copies.length === 2, JSON.stringify([res, intruder, t4.copies]));
    sent.length = 0;
    await f('POST', `/api/tickets/${G4}/side/${many}/messages`, { message: 'Entendu' });
    const keptCc = JSON.stringify(sent[0]?.cc);
    await f('POST', `/api/tickets/${G4}/side/${many}/messages`, { message: 'Sans la compta', copies: ['atelier@imprimeur.test'] });
    const late = await incoming('compta@imprimeur.test', 'Compta', tag4, 'Et moi ?');
    check(P4 + 'copies gardées, puis changées : la personne retirée n écrit plus dans le fil', keptCc === '["atelier@imprimeur.test","compta@imprimeur.test"]' && JSON.stringify(sent[1]?.cc) === '["atelier@imprimeur.test"]' && !late.side, JSON.stringify([keptCc, sent[1]?.cc, late]));
    r = await f('GET', '/api/members/resolve?email=atelier@imprimeur.test');
    const lea = r.body.ids?.[0]?.id;
    const leaExport = lea && JSON.stringify((await f('GET', `/api/members/${lea}/export`)).body);
    const leaFile = (await db("SELECT stored_name FROM email_attachments WHERE filename = 'plan-atelier.txt'"))[0]?.stored_name;
    const there = () => fs.readdirSync(attDir, { recursive: true }).some(x => String(x).endsWith(leaFile));
    const hadFile = !!leaFile && there();
    r = lea ? await f('DELETE', `/api/members/${lea}`, { confirm: lea }) : { status: 0 };
    t4 = (await list(G4)).conversations[0];
    check(P4 + 'effacer une personne en copie : ses messages, ses fichiers et son adresse, pas le fil', /Je passe demain/.test(leaExport) && r.status === 200 && hadFile && !there() && t4?.messages.length === 3 && !t4.messages.some(m => /demain/.test(m.content)) && t4.copies.length === 0, JSON.stringify([r.status, hadFile, t4]));

    // ── Written by a rule ──
    const Rules = app('./utils/ruleEngine');
    const mailRule = value => ({ name: 'Prévenir l imprimeur', triggers: ['tag_added'], actions: [{ type: 'sideMail', value }] });
    const value = { address: 'Hotline@imprimeur.test', copies: ['garde@imprimeur.test'], subject: 'Demande #{id} : {subject}', text: 'Merci de regarder #{id}. {requester}' };
    const badRules = [];
    for (const v of [null, 'x', { ...value, address: 'x' }, { ...value, copies: ['x'] }, { ...value, subject: '' }, { ...value, text: ' ' }]) badRules.push((await f('POST', '/api/rules', mailRule(v))).status);
    r = await f('POST', '/api/rules', mailRule(value));
    const ruleId = r.body.id || r.body.rule?.id;
    check(P4 + 'règle : adresse, objet et texte exigés, puis enregistrée', badRules.every(x => x === 400) && r.status < 300, JSON.stringify([badRules, r.body]));
    const [ruleRow] = (await Rules.listRules(db)).filter(x => x.name === 'Prévenir l imprimeur');
    sent.length = 0;
    await Rules.runRules({ db, client: fakeClient, guildId: G, ticketId: G4, trigger: 'tag_added', only: [ruleRow], actor: { id: F, tag: 'F' } });
    const auto = (await list(G4)).conversations.find(x => x.address === 'hotline@imprimeur.test');
    check(P4 + 'la règle écrit au tiers dans un fil du ticket, sans rien dire du demandeur', sent.length === 1 && sent[0].subject.endsWith(`Demande #${G4} : Imprimante {id}`) && sent[0].cc[0] === 'garde@imprimeur.test' && /\{requester\}/.test(sent[0].text) && !/claire/.test(JSON.stringify(sent[0])) && auto?.messages.length === 1, JSON.stringify([sent[0]?.subject, sent[0]?.cc, auto]));
    await Rules.runRules({ db, client: fakeClient, guildId: G, ticketId: secretT, trigger: 'tag_added', only: [ruleRow], actor: { id: F, tag: 'F' } });
    check(P4 + 'jamais sur un ticket confidentiel', sent.length === 1 && await count('SELECT COUNT(*) AS n FROM side_conversations WHERE ticket_id = ?', [secretT]) === 0);
    await db('DELETE FROM ticket_rules WHERE id = ?', [ruleId || ruleRow.id]);

    // ── Not delivered ──
    refuse = Object.assign(new Error('550 no such user'), { responseCode: 550, response: '550 no such user' });
    r = await start(T, { address: 'inconnu@fournisseur.test', subject: 'Perdu' });
    refuse = null;
    const lost = (await list()).conversations.find(x => x.id === r.body.id);
    check(P + 'refusé par le serveur : dit dans le fil, pas comme une réponse au demandeur', r.body.delivery === 'failed' && lost.messages[0].delivery === 'failed' && /550/.test(lost.messages[0].deliveryError) && (await f('GET', `/api/tickets/${T}`)).body.emailProblem === null, JSON.stringify(lost?.messages));
    sent.length = 0;
    r = await start(T, { address: 'plein@fournisseur.test', subject: 'Boîte pleine' });
    const bounced = r.body.id;
    await email.processEmail(fakeClient, G, { from: { value: [{ address: 'mailer-daemon@mx.test' }] }, subject: 'Undelivered', text: 'x', messageId: `<b${Math.random()}@mx>`,
      headers: new Map([['content-type', { value: 'multipart/report', params: { 'report-type': 'delivery-status' } }], ['auto-submitted', 'auto-replied']]),
      attachments: [{ contentType: 'message/delivery-status', content: Buffer.from('Final-Recipient: rfc822; plein@fournisseur.test\nAction: failed\nStatus: 5.2.2\nDiagnostic-Code: smtp; 552 Mailbox full\n') }, { contentType: 'message/rfc822', content: Buffer.from(`Message-ID: ${sent[0].messageId}\n`) }] }, settings);
    check(P + 'revenu plus tard : le fil le montre', (await list()).conversations.find(x => x.id === bounced)?.messages[0].delivery === 'bounced' && (await f('GET', `/api/tickets/${T}`)).body.emailProblem === null);

    // ── What the requester gets ──
    const portal = await app('./utils/memberPortal').memberTicket({ id: owner }, G, T, fakeClient).catch(e => ({ error: e.message }));
    const { listForTicket } = app('./utils/emailAttachments');
    check(P + 'l espace membre et la liste des fichiers n en montrent rien', !!portal?.ticket && !/fournisseur|bon-retour/.test(JSON.stringify([portal, await listForTicket(db, T)])), JSON.stringify(portal).slice(0, 300));

    // ── Merge, erasure of the third party, anonymisation ──
    const M = await mkTicket('Doublon');
    r = await start(M, { address: 'livreur@transport.test', subject: 'Livraison' });
    await app('./utils/ticketManager').createManager(db, fakeClient, G).mergeTickets(M, T, { id: F, username: 'F' });
    const moved = (await list()).conversations.find(x => x.id === r.body.id);
    check(P + 'ticket fusionné : le fil suit, avec l état de ses e-mails', !!moved && await count("SELECT COUNT(*) AS n FROM email_outbox WHERE ticket_id = ? AND to_address = 'livreur@transport.test'", [T]) === 1);
    r = await f('GET', '/api/members/resolve?email=sav@fournisseur.test');
    const who = r.body.ids?.[0]?.id;
    const exported = who && await f('GET', `/api/members/${who}/export`);
    check(P + 'données personnelles du tiers : retrouvées et exportées', !!who && /Oui, voici le bon/.test(JSON.stringify(exported.body)), JSON.stringify(r.body));
    const stored = (await db('SELECT stored_name FROM email_attachments WHERE id = ?', [file.id]))[0].stored_name;
    const onDisk = () => fs.readdirSync(attDir, { recursive: true }).some(x => String(x).endsWith(stored));
    const was = onDisk();
    r = await f('DELETE', `/api/members/${who}`, { confirm: who });
    check(P + 'puis effacées, fichier compris, sans toucher aux autres fils', r.status === 200 && was && !onDisk() && !(await list()).conversations.some(x => x.address === 'sav@fournisseur.test') && (await list()).conversations.length === 3, JSON.stringify(r.body));
    await app('./utils/ticketRetention').anonymize(db, [T], G);
    check(P + 'ticket anonymisé : plus aucun fil', await count('SELECT COUNT(*) AS n FROM side_conversations WHERE ticket_id = ?', [T]) === 0);
    await db('UPDATE email_settings SET enabled = 0 WHERE id = 1');
    check(P + 'sans boîte e-mail : refusé, et la fiche le dit', (await start(other)).status === 400 && (await list(other)).blocked === 'email');
  } finally {
    nodemailer.createTransport = realCreate;
    config.attachmentsDir = attBefore;
    fs.rmSync(attDir, { recursive: true, force: true });
    if (before) await db('UPDATE email_settings SET ? WHERE id = 1', [before]).catch(() => db('UPDATE email_settings SET enabled = ?, address = ? WHERE id = 1', [before.enabled, before.address]));
    else await db('DELETE FROM email_settings WHERE id = 1');
  }

  // ── Forecast ──
  const FC = app('./utils/forecast');
  const key = n => new Date(Date.UTC(2026, 0, 5) + n * 864e5).toISOString().slice(0, 10); // 5 January 2026, a Monday
  const days = Array.from({ length: 84 }, (_, i) => key(i));
  const steady = new Map(days.map((d, i) => [d, [10, 8, 8, 6, 4, 0, 0][i % 7]]));
  const m = FC.model(steady, days);
  check(C + 'un rythme régulier est retrouvé jour par jour', [10, 8, 8, 6, 4, 0, 0].every((v, i) => Math.abs(m(key(84 + i)).mean - v) < 1e-9) && FC.pastError(steady, days) === 0);
  const growing = new Map(days.map((d, i) => [d, i >= 56 ? 20 : 10]));
  const g = FC.model(growing, days)(key(84)).mean;
  check(C + 'les semaines récentes pèsent plus', g > 14 && g < 20, g);
  const holiday = d => d === key(77) || d === key(84);
  const withHoliday = new Map(steady).set(key(77), 0);
  check(C + 'un jour de fermeture ne fausse pas la moyenne et se prévoit calme', Math.abs(FC.model(withHoliday, days, holiday)(key(91)).mean - 10) < 1e-9 && FC.model(withHoliday, days, holiday)(key(84)).mean === 0);
  check(C + 'erreur passée : absente sans assez d historique', FC.pastError(steady, days.slice(0, 40)) === null);

  const team = (await db("INSERT INTO teams (name) VALUES ('Prévision')")).insertId;
  r = await f('GET', `/api/analytics/forecast?team=${team}`);
  check(C + 'sans historique : aucun chiffre, et ce qui manque', r.status === 200 && r.body.ready === false && r.body.needed === 28 && r.body.next === undefined, JSON.stringify(r.body));
  const rows = [];
  for (let d = 1; d <= 60; d++) for (let i = 0; i < 3; i++) rows.push(`('300000000000000001', 'prev', 'db-prev-${d}-${i}', '${i ? 'closed' : 'open'}', 'Prévision', ${team}, CURDATE() - INTERVAL ${d} DAY + INTERVAL 10 HOUR, ${i ? `CURDATE() - INTERVAL ${d} DAY + INTERVAL 11 HOUR` : 'NULL'})`);
  await db(`INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject, team_id, created_at, closed_at) VALUES ${rows.join(',')}`);
  await db("INSERT INTO ticket_time (ticket_id, user_id, user_tag, source, started_at, ended_at, seconds) SELECT id, ?, 'F', 'manual', closed_at, closed_at, 1800 FROM tickets WHERE team_id = ? AND status = 'closed'", [F, team]);
  for (const u of [F, S]) await db('INSERT INTO team_members (team_id, user_id) VALUES (?, ?)', [team, u]);
  await db("INSERT INTO staff_absences (user_id, starts_at, ends_at, created_by_id, created_by_tag) VALUES (?, CURDATE() + INTERVAL 1 DAY, CURDATE() + INTERVAL 3 DAY, ?, 'F')", [S, F]);
  r = await f('GET', `/api/analytics/forecast?team=${team}&days=14`);
  const p = r.body;
  check(C + 'trois par jour : 42 attendus en 14 jours, dans la fourchette, sans erreur passée', p.ready && p.next.length === 14 && p.total.expected === 42 && p.next.every(d => d.expected === 3 && d.low <= 3 && d.high >= 3) && p.error === 0 && p.change === 0, JSON.stringify(p.total));
  check(C + 'une fermeture sur trois manque : le reste s accumule', p.open === 60 && p.openAtEnd === 74, [p.open, p.openAtEnd].join());
  check(C + 'temps à prévoir d après le temps passé', p.hours?.perTicket === 0.5 && p.hours.total === 21, JSON.stringify(p.hours));
  check(C + 'personnes présentes, absences comprises', p.staff === 2 && p.next.slice(0, 5).map(d => d.present).join() === '2,1,1,2,2', p.next.slice(0, 5).map(d => d.present).join());
  check(C + 'horizon limité à 14 ou 28 jours, équipe inconnue refusée', (await f('GET', `/api/analytics/forecast?team=${team}&days=9999`)).body.horizon === 14 && (await f('GET', '/api/analytics/forecast?team=99999999')).status === 404);
  await db('UPDATE tickets SET visibility_grade_id = -1 WHERE team_id = ?', [team]);
  const seen = await s('GET', `/api/analytics/forecast?team=${team}`);
  check(C + 'les tickets qu une personne ne voit pas ne comptent pas pour elle', seen.status === 200 && seen.body.known === 0 && seen.body.open === 0, JSON.stringify([seen.status, seen.body?.known]));
  await db('UPDATE tickets SET visibility_grade_id = NULL WHERE team_id = ?', [team]);
  const csv = await f('GET', `/api/analytics/export/forecast.csv?team=${team}`);
  check(C + 'export CSV', csv.status === 200 && String(csv.body).split('\n').length === 15, String(csv.body).slice(0, 200));
  await db('DELETE FROM tickets WHERE team_id = ?', [team]);
  await db('DELETE FROM teams WHERE id = ?', [team]);
  await db('DELETE FROM staff_absences WHERE user_id = ?', [S]);
  await db('DELETE FROM user_grades WHERE user_id = ?', [S]);
  await db('DELETE FROM grades WHERE id = ?', [grade]);
  await db('DELETE FROM dashboard_users WHERE user_id = ?', [S]);
};
