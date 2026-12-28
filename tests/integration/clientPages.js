// The pages a client opens from a link (v22.5): the look of the space or of the organisation, why a link no
// longer works without telling whether anything ever existed, and the same gesture sent again after a cut
// that counts once (utils/closedLinks.js, utils/clientBrand.js).
const crypto = require('crypto');
module.exports.testClientPages = async function testClientPages({ check, req, app, db, G, redis, globalQuery }) {
  const P = 'pages des clients v22.5: ', say = (...x) => JSON.stringify(x.map(r => (r?.status && 'body' in r ? [r.status, r.body] : r))).slice(0, 1200);
  const sha = v => crypto.createHash('sha256').update(String(v)).digest('hex'), token = () => crypto.randomBytes(32).toString('base64url'), attempt = () => crypto.randomBytes(16).toString('hex');
  const drawn = () => ['Cp', attempt()].join('-'); // another one at each run
  let n = 0;
  const post = (path, body) => req('POST', `/api${path}`, { body, headers: { 'X-Forwarded-For': `10.225.${n % 250}.${++n % 250}` } });
  const get = (path, query) => req('GET', `/api${path}`, { query, headers: { 'X-Forwarded-For': `10.225.${n % 250}.${++n % 250}` } });
  const mail = 'cp.accord@example.com', OWNER = '200000000000225001', tickets = [], links = [], accounts = [];
  const [cfg0] = await db('SELECT portal_name, portal_color FROM guild_config WHERE id = 1'), [last0] = await db('SELECT COALESCE(MAX(id), 0) AS id FROM team_invitations');
  const ticket = async (subject, o = {}) => { const id = (await db('INSERT INTO tickets (channel_id, owner_id, owner_tag, subject, status, resolved_at, resolution, resolution_token) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [`cp-${subject}`, OWNER, 'cp demandeur', `CP ${subject}`, o.status || 'open', o.token ? new Date() : null, o.token ? 'CP solution' : null, o.token ? sha(o.token) : null])).insertId; tickets.push(id); return id; };
  const notes = async (id, like) => Number((await db('SELECT COUNT(*) AS n FROM ticket_notes WHERE ticket_id = ? AND content LIKE ?', [id, like]))[0].n);
  const org = (await db("INSERT INTO organizations (name) VALUES ('CP SARL')")).insertId, contact = (await db("INSERT INTO contacts (display_name, email, organization_id) VALUES ('CP chef', ?, ?)", [mail, org])).insertId;
  const GONE = JSON.stringify({ error: 'Ce lien a expiré ou a déjà servi' });
  try {
    await db("UPDATE guild_config SET portal_name = 'CP Espace', portal_color = '#0f766e' WHERE id = 1");
    await db("INSERT INTO contact_identities (value, contact_id, kind, label) VALUES (?, ?, 'email', ?)", [app('./utils/emailTickets').ownerIdFor(mail), contact, mail]);
    await db("INSERT INTO organization_portal (organization_id, name, color) VALUES (?, 'CP Marque', '#ffcc00')", [org]);
    // ── Agreement ──
    const A = app('./utils/approvals'), t1 = await ticket('accord');
    const approval = async (o = {}) => { const k = token(); links.push(sha(k)); const id = (await db('INSERT INTO ticket_approvals (ticket_id, approver_email, approver_name, reason, requested_by_tag, token_hash, expires_at) VALUES (?, ?, ?, ?, ?, ?, NOW() + INTERVAL ? HOUR)', [t1, o.mail || mail, 'CP chef', 'CP écran', 'cp agent', sha(k), o.hours ?? 24])).insertId; return { id, k, row: async () => (await db('SELECT * FROM ticket_approvals WHERE id = ?', [id]))[0] }; };
    const a1 = await approval(), a2 = await approval({ mail: 'cp.autre@example.com', hours: -1 }), a3 = await approval({ mail: 'cp.autre@example.com' });
    let r = await post('/approvals/link', { token: a1.k }); const plain = await post('/approvals/link', { token: a3.k });
    check(P + 'la page porte l apparence de l organisation de la personne, sinon celle de l espace', r.body.brand?.name === 'CP Marque' && r.body.brand.color === '#ffcc00' && plain.body.brand?.name === 'CP Espace' && plain.body.brand.color === '#0f766e' && Object.keys(plain.body.brand).sort().join() === 'color,favicon,logo,name', say(r, plain));
    const unknown = await post('/approvals/link', { token: token() }), old = await post('/approvals/link', { token: a2.k });
    check(P + 'lien expiré : dit pourquoi ; lien inventé : la même phrase, sans raison ni apparence', old.status === 410 && old.body.reason === 'expired' && unknown.status === 410 && JSON.stringify(unknown.body) === GONE, say(old, unknown));
    const x = attempt(), say1 = { token: a1.k, decision: 'approved', comment: 'CP oui', attempt: x };
    r = await post('/approvals/decide', say1); const twice = await post('/approvals/decide', say1), other = await post('/approvals/decide', { ...say1, decision: 'rejected', attempt: attempt() }), bare = await post('/approvals/decide', { token: a1.k, decision: 'rejected' });
    check(P + 'accord renvoyé après une coupure : « c est fait », une seule fois ; une autre réponse est refusée', r.status === 200 && twice.status === 200 && twice.body.again === true && [other, bare].every(o => o.status === 410 && o.body.reason === 'used') && (await a1.row()).status === 'approved' && await notes(t1, '%Validation accordée%') === 1, say(r, twice, other, bare));
    check(P + 'un lien déjà utilisé ne dit ni la réponse ni le ticket', Object.keys(other.body).sort().join() === 'error,reason', say(other));
    const a4 = await approval(), both = await Promise.all([1, 2].map(() => post('/approvals/decide', { token: a4.k, decision: 'approved', comment: 'CP double', attempt: attempt() })));
    check(P + 'deux réponses au même moment : une seule compte', both.map(b => b.status).sort().join() === '200,410' && await notes(t1, '%CP double%') === 1, say(...both));
    await A.cancel({ db, guildId: G, approval: await a3.row(), actor: { id: '1', username: 'cp agent' } });
    r = await post('/approvals/link', { token: a3.k });
    check(P + 'une demande annulée le dit', r.status === 410 && r.body.reason === 'revoked', say(r));

    // ── Signature ──
    const sign = async hours => { const k = token(); links.push(sha(k)); await db("INSERT INTO signatures (target_type, target_id, title, document, content_hash, signer_name, signer_email, token_hash, expires_at, requested_by_tag) VALUES ('ticket', ?, 'CP livraison', 'CP texte', ?, 'CP chef', ?, ?, NOW() + INTERVAL ? HOUR, 'cp agent')", [t1, sha('x'), mail, sha(k), hours]); return k; };
    const s1 = await sign(24), s2 = await sign(-1), sx = attempt(), signed = { token: s1, accept: true, name: 'CP Chef', attempt: sx };
    r = [await post('/signature/link', { token: s1 }), await post('/signature/answer', signed), await post('/signature/answer', signed), await post('/signature/answer', { ...signed, attempt: attempt() }), await post('/signature/link', { token: s2 }), await post('/signature/link', { token: token() })];
    check(P + 'signature : apparence, une seule fois même renvoyée, et la raison d un lien fermé', r[0].body.brand?.name === 'CP Marque' && r[1].status === 200 && r[2].body.again === true && r[3].status === 410 && r[3].body.reason === 'used' && r[4].body.reason === 'expired' && JSON.stringify(r[5].body) === GONE && await notes(t1, '%Livraison signée%') === 1, say(...r));

    // ── Solution ──
    const k1 = token(), k2 = token(), k3 = token(), t2 = await ticket('résolu', { token: k1 }), t3 = await ticket('repris', { token: k2 }); await ticket('fermé', { token: k3, status: 'closed' }); links.push(...[k1, k2, k3].map(sha));
    const ax = attempt(), sol = k => `${G}.${k}`;
    r = [await post('/resolution/link', { token: sol(k1) }), await post('/resolution/accept', { token: sol(k1), attempt: ax }), await post('/resolution/accept', { token: sol(k1), attempt: ax }), await post('/resolution/accept', { token: sol(k1), attempt: attempt() })];
    check(P + 'solution confirmée : une seule fois, même renvoyée après une coupure', r[0].body.brand?.name === 'CP Espace' && r[1].status === 200 && r[2].body.again === true && r[3].body.reason === 'used' && await notes(t2, '%Solution confirmée%') === 1, say(...r));
    await app('./utils/resolution').reopenResolution({ db, guildId: G, ticket: { id: t3 }, by: { id: OWNER, tag: 'cp demandeur' } });
    r = [await post('/resolution/link', { token: sol(k2) }), await post('/resolution/link', { token: sol(k3) }), await post('/resolution/link', { token: sol(token()) })];
    check(P + 'solution : ticket repris, ticket fermé autrement, lien inventé', r[0].body.reason === 'revoked' && r[1].body.reason === 'expired' && JSON.stringify(r[2].body) === GONE, say(...r));

    // ── Secret ──
    const S = app('./utils/ticketSecrets'), secret = async (kind, value) => { const l = await S.createLink({ db, guildId: G, ticket: { id: t1 }, kind, value, label: `CP ${kind}`, hours: 24, actor: { id: '1', username: 'cp agent' } }); links.push(sha(l.token)); return l; };
    const l1 = await secret('share', 'CP valeur lue une fois'), ox = attempt();
    r = [await post('/secrets/link', { token: l1.token }), await post('/secrets/open', { token: l1.token, attempt: ox }), await post('/secrets/open', { token: l1.token, attempt: ox }), await post('/secrets/open', { token: l1.token, attempt: attempt() }), await post('/secrets/open', { token: l1.token }), await post('/secrets/link', { token: l1.token })];
    const [kept] = await db('SELECT value_enc, used_at FROM ticket_secrets WHERE id = ?', [l1.id]);
    check(P + 'secret : la page qui l a ouvert peut le relire après une coupure, personne d autre', r[0].body.brand?.name === 'CP Espace' && r[1].body.value === 'CP valeur lue une fois' && r[2].body.value === r[1].body.value && r.slice(3).every(o => o.status === 410 && o.body.reason === 'used' && !('value' in o.body)) && kept.value_enc === null && !!kept.used_at, say(...r));
    const again = await redis.keys('*secretagain:*'), raw = again.length ? await redis.mget(again.map(k => k.replace(redis.options.keyPrefix || '', ''))) : [], ttl = again.length ? await redis.ttl(again[0].replace(redis.options.keyPrefix || '', '')) : -1;
    check(P + 'secret : gardé chiffré, deux minutes au plus', again.length > 0 && !raw.join().includes('CP valeur') && ttl > 0 && ttl <= 120, say(again.length, ttl));
    const l2 = await secret('request'), gx = attempt(), given = { token: l2.token, value: 'CP donnée', attempt: gx };
    r = [await post('/secrets/give', given), await post('/secrets/give', given), await post('/secrets/give', { ...given, value: 'CP autre', attempt: attempt() })];
    check(P + 'secret donné : une seule fois, même renvoyé', r[0].status === 200 && r[1].body.again === true && r[2].status === 410 && (await S.reveal(db, { ticket: { id: t1 }, id: l2.id, actor: { id: '1' } })).value === 'CP donnée', say(...r));
    const l3 = await secret('request'); await S.erase(db, { guildId: G, ticket: { id: t1 }, id: l3.id, actor: { id: '1' } });
    r = await post('/secrets/link', { token: l3.token });
    check(P + 'secret annulé par l équipe : le dit', r.body.reason === 'revoked', say(r));

    // ── Survey ──
    const survey = async hours => { const k = crypto.randomBytes(24).toString('base64url'), id = await ticket(`enquête ${hours}`, { status: 'closed' }); links.push(sha(k)); await db('INSERT INTO survey_requests (ticket_id, owner_id, token_hash, send_at, sent_at, expires_at) VALUES (?, ?, ?, NOW(), NOW(), NOW() + INTERVAL ? HOUR)', [id, OWNER, sha(k), hours]); return { id, k: `${G}.${k}` }; };
    const q1 = await survey(24), q2 = await survey(-1), qx = attempt(), rated = { token: q1.k, rating: 5, comment: 'CP bien', answers: {}, attempt: qx };
    r = [await post('/survey/link', { token: q1.k }), await post('/survey/answer', rated), await post('/survey/answer', rated), await post('/survey/answer', { ...rated, rating: 1, attempt: attempt() }), await post('/survey/link', { token: q2.k })];
    const got = await db('SELECT rating FROM survey_responses WHERE ticket_id = ?', [q1.id]);
    check(P + 'enquête : une seule réponse, même renvoyée, et la raison d un lien fermé', r[0].body.brand?.name === 'CP Espace' && r[1].status === 200 && r[2].body.again === true && r[3].body.reason === 'used' && r[4].body.reason === 'expired' && got.length === 1 && got[0].rating === 5, say(...r, got));

    // ── Invitation, guest ──
    const invite = async (o = {}) => { const k = `${G}.${token()}`; links.push(sha(k)); await db('INSERT INTO team_invitations (email, role, token_hash, invited_by_id, invited_by_tag, expires_at, revoked_at) VALUES (?, ?, ?, ?, ?, NOW() + INTERVAL ? HOUR, ?)', [o.mail || 'cp.nouveau@example.com', 'support', sha(k), '1', 'cp agent', o.hours ?? 24, o.revoked ? new Date() : null]); return k; };
    const i1 = await invite(), i2 = await invite({ hours: -1 }), i3 = await invite({ revoked: true }), jx = attempt(), join = { token: i1, displayName: 'CP Nouveau', password: drawn(), attempt: jx };
    r = [await get('/auth/invitation', { token: i1 }), await post('/auth/invitation/accept', join), await post('/auth/invitation/accept', join), await post('/auth/invitation/accept', { ...join, attempt: attempt() }), await get('/auth/invitation', { token: i2 }), await get('/auth/invitation', { token: i3 })];
    accounts.push(...(await globalQuery("SELECT id FROM accounts WHERE email = 'cp.nouveau@example.com'")).map(a => a.id));
    check(P + 'invitation : un seul compte, renvoyée elle mène à la connexion ; expirée, annulée : dit pourquoi', r[0].body.brand?.name === 'CP Espace' && r[1].status === 200 && r[2].body.again === true && r[2].body.redirect === '/login' && r[3].body.reason === 'used' && r[4].body.reason === 'expired' && r[5].body.reason === 'revoked' && accounts.length === 1, say(...r));
    const guest = async (hours, revoked) => { const g = app('./utils/guestInvites').newToken(G); links.push(g.tokenHash); await db("INSERT INTO guest_invites (label, token_hash, ticket_ids, include_notes, created_by_id, created_by_tag, expires_at, revoked_at) VALUES ('CP invité', ?, ?, 0, '1', 'cp agent', NOW() + INTERVAL ? HOUR, ?)", [g.tokenHash, JSON.stringify([t1]), hours, revoked ? new Date() : null]); return g.token; };
    r = [await post('/guest/session', { token: await guest(24) }), await post('/guest/session', { token: await guest(-1) }), await post('/guest/session', { token: await guest(24, true) }), await post('/guest/session', { token: app('./utils/guestInvites').newToken(G).token })];
    check(P + 'accès invité : expiré ou coupé le dit, un lien inventé non', r.map(o => `${o.status}${o.body.reason || ''}`).join() === '200,401expired,401revoked,401', say(...r));

    // ── Password ──
    const { createToken } = app('./utils/authTokens'), pw = await createToken('pwreset', { accountId: accounts[0], email: 'cp.nouveau@example.com' }, 600), px = attempt(), word = { token: pw, password: drawn(), attempt: px };
    r = [await post('/auth/password-reset/confirm', word), await post('/auth/password-reset/confirm', word), await post('/auth/password-reset/confirm', { ...word, attempt: attempt() })];
    check(P + 'mot de passe : renvoyé après une coupure, c est fait ; le lien ne ressert pas', r[0].status === 200 && r[1].body.again === true && r[2].status === 400 && r[2].body.gone === true, say(...r));

    // ── What is kept ──
    const [{ c }] = await db('SELECT COUNT(*) AS c FROM closed_links WHERE token_hash IN (?)', [links]), cols = (await db('SHOW COLUMNS FROM closed_links')).map(k => k.Field).join();
    await db('UPDATE closed_links SET created_at = NOW() - INTERVAL 91 DAY WHERE token_hash = ?', [sha(a1.k)]); await app('./utils/closedLinks').purge(db);
    r = await post('/approvals/link', { token: a1.k });
    check(P + 'seules des empreintes sont gardées, 90 jours', Number(c) > 5 && cols === 'token_hash,kind,reason,attempt_hash,created_at' && JSON.stringify(r.body) === GONE, say(Number(c), cols, r));
  } finally {
    await db('DELETE FROM signatures WHERE target_type = ? AND target_id IN (?)', ['ticket', tickets.length ? tickets : [0]]);
    await db('DELETE FROM tickets WHERE id IN (?)', [tickets.length ? tickets : [0]]);
    await db('DELETE FROM closed_links WHERE token_hash IN (?)', [links.length ? links : ['-']]);
    await db('DELETE FROM guest_invites WHERE label = ?', ['CP invité']); await db('DELETE FROM team_invitations WHERE id > ? AND invited_by_tag = ?', [last0.id, 'cp agent']);
    if (accounts.length) { await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [accounts]); await globalQuery('DELETE FROM accounts WHERE id IN (?)', [accounts]); }
    await db('DELETE FROM contacts WHERE id = ?', [contact]); await db('DELETE FROM contact_identities WHERE contact_id = ?', [contact]);
    await db('DELETE FROM organization_portal WHERE organization_id = ?', [org]); await db('DELETE FROM organizations WHERE id = ?', [org]);
    await db('UPDATE guild_config SET portal_name = ?, portal_color = ? WHERE id = 1', [cfg0.portal_name, cfg0.portal_color]);
  }
};
