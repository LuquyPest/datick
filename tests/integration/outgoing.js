// v22.1: everything Datick writes by itself, on one page. What the page shows is what leaves: the same
// texts, read by the same function; a text can only be rewritten where its sender really reads it.
module.exports.testOutgoing = async function testOutgoing({ check, req, app, db, G, sessions, mkSession, fakeClient, memberDms, createManager }) {
  const P = 'v22.1: ', A = '100000000000221001', B = '100000000000221002', S = '100000000000221003', ME = '100000000000000008', WHO = '200000000000000081';
  const say = r => JSON.stringify([r.status, r.body]).slice(0, 700);
  const O = app('./utils/outgoing'), i18n = app('./utils/i18n');
  for (const [k, id, name, role] of [['V221A', A, 'v221a', 'fondateur'], ['V221B', B, 'v221b', 'fondateur'], ['V221S', S, 'v221s', 'support'], ['V221M', ME, 'v221m', 'fondateur']]) {
    await db('INSERT INTO dashboard_users (user_id, username, role) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE username = username', [id, name, role]);
    await mkSession(k, { user: { id, username: name, role }, currentGuildId: G });
  }
  const as = k => (method, path, body) => req(method, path, { sid: sessions[k], body });
  const a = as('V221A'), b = as('V221B'), s = as('V221S'), me = as('V221M');
  const [cfg] = await db('SELECT welcome_message, close_message, subject_welcome_messages, bot_language, ticket_subjects FROM guild_config WHERE id = 1');
  const texts = await db('SELECT tkey, lang, text FROM notification_templates'), [{ top }] = await db('SELECT COALESCE(MAX(id), 0) AS top FROM message_versions');
  const made = [], tm = createManager(db, fakeClient, G);
  const json = v => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v);
  const fresh = async () => { await db('DELETE FROM notification_templates'); await db("UPDATE guild_config SET welcome_message = NULL, close_message = NULL, subject_welcome_messages = '{}', bot_language = 'fr' WHERE id = 1"); i18n.clearTemplateCache(G); i18n.clearGuildLanguageCache(G); };
  try {
    await fresh();
    // ── The inventory ──
    const D = i18n.DICTIONARIES, lost = [...O.KEYS].filter(k => i18n.LANGS.some(l => !D[l][k]));
    check(P + 'chaque texte de la liste existe dans les 6 langues', lost.length === 0, lost.join());
    const uneven = [...O.KEYS].filter(k => i18n.LANGS.some(l => O.varsOf(D[l][k]).sort().join() !== O.varsOf(D.fr[k]).sort().join()));
    check(P + 'les mêmes variables dans les 6 langues', uneven.length === 0, uneven.join());
    const old = app('./utils/notifications').TEMPLATE_KEYS.filter(k => !O.KEYS.has(k));
    check(P + 'tout ce qui se réécrivait avant se réécrit encore', old.length === 0, old.join());
    let r = await a('GET', '/api/outgoing?lang=fr');
    const by = id => r.body.messages.find(m => m.id === id);
    check(P + 'la liste : chaque message une fois, avec son texte, aucun personnalisé au départ', r.status === 200 && new Set(r.body.messages.map(m => m.id)).size === r.body.messages.length && O.MESSAGES.every(m => by(m.id)?.text) && !r.body.messages.some(m => m.custom && m.kind !== 'elsewhere'), say(r));
    const bad = [];
    for (const m of O.MESSAGES) {
      const sheet = await a('GET', `/api/outgoing/${m.id}`), seen = await a('POST', `/api/outgoing/${m.id}/preview`, { lang: 'de', draft: {} });
      const out = JSON.stringify(seen.body?.ways || {});
      if (sheet.status !== 200 || seen.status !== 200 || out.length < 10 || /\{(id|subject|guild|when|url|days|max|warn|left|hours|from|by|name|reason)\}/.test(out)) bad.push([m.id, sheet.status, seen.status, out.slice(0, 160)]);
    }
    check(P + 'chaque fiche s ouvre et chaque aperçu est rempli, sans variable oubliée', bad.length === 0, JSON.stringify(bad));

    // ── Rights ──
    const no = await Promise.all([s('GET', '/api/outgoing'), s('GET', '/api/outgoing/welcome'), s('PUT', '/api/outgoing/welcome', { one: 'x' }), s('POST', '/api/outgoing/welcome/preview', {}), s('POST', '/api/outgoing/welcome/try', { way: 'discord' })]);
    check(P + 'réservé aux fondateurs', no.every(x => x.status === 403), no.map(x => x.status).join());
    check(P + 'un message inconnu', (await a('GET', '/api/outgoing/rien')).status === 404 && (await a('PUT', '/api/outgoing/rien', { texts: {} })).status === 404);
    check(P + 'un e-mail de compte se lit mais ne se réécrit pas', (await a('PUT', '/api/outgoing/invitation', { texts: { fr: {} } })).status === 404 && (await a('GET', '/api/outgoing/invitation')).body.parts.length === 0);

    // ── What the page shows is what leaves ──
    const open = async subject => { const id = (await db("INSERT INTO tickets (owner_id, owner_tag, channel_id, status, subject) VALUES (?, 'v221', ?, 'open', ?)", [WHO, `c221-${made.length}`, subject])).insertId; made.push(id); return id; };
    const sent = async (subject, id) => { memberDms.length = 0; await tm.sendWelcomeDm(await fakeClient.users.fetch(WHO), true, subject, id); const e = memberDms.find(m => m.id === WHO)?.p.embeds[0]; return e?.data || e; };
    r = await a('PUT', '/api/outgoing/welcome', { texts: { fr: { 'welcome.title': 'Bonjour, ticket {id} sur {guild}', 'welcome.default': 'On lit ta demande.' } }, expected: { texts: { fr: { 'welcome.title': null, 'welcome.default': null } } } });
    check(P + 'un texte enregistré revient dans sa fiche', r.status === 200 && r.body.state.texts.fr['welcome.default'] === 'On lit ta demande.', say(r));
    const t1 = await open('Commande perdue');
    let real = await sent('Commande perdue', t1), look = (await a('POST', '/api/outgoing/welcome/preview', { lang: 'fr', draft: {} })).body.ways.discord.embeds[0];
    const [g] = await app('./utils/globalDb').globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [G]);
    check(P + 'bienvenue : ce qui part est ce que montre l aperçu', real?.title === `Bonjour, ticket ${t1} sur ${g.guild_name}` && look.title === real.title.replace(String(t1), '42') && look.description === real.description && look.footer.text === real.footer.text, JSON.stringify([real, look]));
    r = await a('PUT', '/api/outgoing/welcome', { one: 'Ticket {id} : {subject}, chez {guild}', subjects: { 'Commande perdue': 'Commande {id} suivie' } });
    const special = await sent('Commande perdue', t1), usual = await sent('Autre', t1);
    look = (await a('POST', '/api/outgoing/welcome/preview', { lang: 'fr', draft: { one: 'Ticket {id} : {subject}, chez {guild}', subjects: { 'Commande perdue': 'Commande {id} suivie' }, subject: 'Commande perdue' } })).body.ways;
    check(P + 'le texte du sujet, puis le texte unique, avec leurs variables', r.status === 200 && special.description === `Commande ${t1} suivie` && usual.description === `Ticket ${t1} : Autre, chez ${g.guild_name}` && look.discord.embeds[0].description === 'Commande 42 suivie', JSON.stringify([special, usual, look?.discord]));
    check(P + 'l aperçu montre chaque moyen', ['discord', 'email', 'web', 'messaging'].every(w => look[w]) && look.email.html.includes('Commande 42 suivie') && look.web.text.includes('Commande 42 suivie') && look.messaging.text.includes('Commande 42 suivie'), JSON.stringify(look).slice(0, 600));
    // Outside any language: as the public API opens a ticket
    await db("UPDATE guild_config SET bot_language = 'es', welcome_message = NULL, subject_welcome_messages = '{}' WHERE id = 1"); i18n.clearGuildLanguageCache(G);
    const api = await sent('Autre', t1);
    check(P + 'bienvenue sans langue posée avant : celle de l espace, avec ses textes', api.description === D.es['welcome.default'] && api.footer.text === D.es['welcome.footer'], JSON.stringify(api));
    await db("UPDATE guild_config SET bot_language = 'fr', welcome_message = 'Ticket {id} : {subject}, chez {guild}' WHERE id = 1"); i18n.clearGuildLanguageCache(G);
    const conf = (await a('GET', '/api/config')).body;
    check(P + 'le réglage d avant est toujours là, avec son historique', conf.welcomeMessage === 'Ticket {id} : {subject}, chez {guild}' && (await a('GET', '/api/config/history?fields=welcomeMessage')).body.entries?.[0]?.actor_tag === 'v221a', '');
    // Its older writing still works
    await a('PUT', '/api/notifications/templates', { texts: [{ key: 'closed.body', lang: 'fr', text: 'Au revoir' }] });
    check(P + 'un texte écrit par l ancienne adresse est repris', (await a('GET', '/api/outgoing/closed')).body.state.texts.fr['closed.body'] === 'Au revoir');
    look = (await a('POST', '/api/outgoing/closed/preview', { lang: 'en', draft: { texts: { en: { 'closed.body': 'Bye from {guild}' } } } })).body.ways;
    check(P + 'un brouillon se voit sans être enregistré', look.discord.embeds[0].description === `Bye from ${g.guild_name}` && !(await db("SELECT 1 FROM notification_templates WHERE tkey = 'closed.body' AND lang = 'en'")).length, JSON.stringify(look));

    // ── What is refused, before anything is written ──
    r = await a('PUT', '/api/outgoing/closed', { texts: { fr: { 'closed.body': 'Salut {prenom}', 'closed.title': 'Fin' } } });
    check(P + 'variable inconnue : refusée, nommée, et rien n est écrit', r.status === 400 && r.body.problem?.variable === 'prenom' && r.body.problem.key === 'closed.body' && !(await db("SELECT 1 FROM notification_templates WHERE tkey = 'closed.title'")).length, say(r));
    r = await a('PUT', '/api/outgoing/voice', { texts: { fr: { 'voice.body': 'Rejoins-nous' } } });
    check(P + 'un message qui perd son lien : refusé', r.status === 400 && r.body.problem?.code === 'missing' && r.body.problem.variable === 'url', say(r));
    const odd = await Promise.all([{ texts: { xx: {} } }, { texts: { fr: { 'welcome.title': 'x' } } }, { one: 'x'.repeat(1501) }, { subjects: { a: 'b' } }, { texts: 'x' }].map(x => a('PUT', '/api/outgoing/closed', x)));
    check(P + 'une autre langue, un autre texte, trop long : refusés', odd.every(x => x.status === 400), odd.map(x => x.status).join());
    await db("UPDATE guild_config SET close_message = 'Merci {user}' WHERE id = 1");
    r = await a('GET', '/api/outgoing');
    check(P + 'une variable inconnue déjà en place est signalée dans la liste', by('closed').looks.some(x => x.code === 'unknown' && x.variable === 'user'), JSON.stringify(by('closed')));

    // ── Two people, earlier versions ──
    await fresh();
    const page = (await b('GET', '/api/outgoing/closed')).body.state;
    await a('PUT', '/api/outgoing/closed', { texts: { fr: { 'closed.body': 'De A' } }, expected: { texts: { fr: { 'closed.body': null } } } });
    r = await b('PUT', '/api/outgoing/closed', { texts: { fr: { 'closed.body': 'De B', 'closed.title': 'Titre B' } }, expected: { texts: { fr: { 'closed.body': page.texts.fr?.['closed.body'] || null, 'closed.title': null } } } });
    let now = (await a('GET', '/api/outgoing/closed')).body;
    check(P + 'le même texte changé par un autre : 409 avec sa valeur et son nom, rien n est écrit', r.status === 409 && r.body.conflict.items.length === 1 && r.body.conflict.items[0].current === 'De A' && r.body.conflict.by === 'v221a' && now.state.texts.fr['closed.body'] === 'De A' && !now.state.texts.fr['closed.title'], say(r));
    r = await b('PUT', '/api/outgoing/closed', { texts: { en: { 'closed.body': 'From B' } }, expected: { texts: { en: { 'closed.body': null } } } });
    check(P + 'une autre langue : les deux restent', r.status === 200 && r.body.state.texts.fr['closed.body'] === 'De A' && r.body.state.texts.en['closed.body'] === 'From B', say(r));
    const [last, before, first] = r.body.versions;
    check(P + 'chaque version garde son auteur, et la première est le texte de Datick', last.by === 'v221b' && before.by === 'v221a' && !before.state.texts.en && first.by === null && Object.keys(first.state.texts).length === 0, JSON.stringify(r.body.versions));
    r = await a('PUT', '/api/outgoing/closed', { texts: { fr: { 'closed.body': '' }, en: { 'closed.body': '' } } });
    check(P + 'revenir au texte d origine : la ligne disparaît', r.status === 200 && Object.keys(r.body.state.texts).length === 0 && !(await db("SELECT 1 FROM notification_templates WHERE tkey = 'closed.body'")).length, say(r));
    await a('PUT', '/api/outgoing/closed', { texts: {} });
    check(P + 'enregistrer sans rien changer n ajoute pas de version', (await a('GET', '/api/outgoing/closed')).body.versions.length === r.body.versions.length);
    await db("UPDATE guild_config SET bot_language = 'auto' WHERE id = 1");
    await a('PUT', '/api/outgoing/merged', { texts: { fr: { 'merged.body': 'Regroupé avec le ticket {from}' } } });
    r = await a('GET', '/api/outgoing');
    check(P + 'réécrit dans une seule langue quand chacun a la sienne : signalé', by('merged').looks[0]?.code === 'languages' && by('merged').custom && by('merged').by === 'v221a', JSON.stringify(by('merged')));

    // ── The trial ──
    memberDms.length = 0;
    r = await me('POST', '/api/outgoing/closed/try', { way: 'discord', lang: 'en', draft: { texts: { en: { 'closed.body': 'Only for me' } } } });
    check(P + 'essai : le brouillon part à la seule personne qui le demande', r.body.sent === true && memberDms.length === 1 && memberDms[0].id === ME && memberDms[0].p.embeds[0].description === 'Only for me', say(r) + JSON.stringify(memberDms));
    memberDms.length = 0;
    r = await me('POST', '/api/outgoing/closed/try', { way: 'discord', lang: 'fr', draft: { texts: { fr: { 'closed.body': '{rien}' } } }, to: WHO, userId: WHO });
    const mail = await me('POST', '/api/outgoing/closed/try', { way: 'email', lang: 'fr', draft: {}, to: 'x@exemple.test' });
    check(P + 'essai : texte refusé, ou sans adresse confirmée, rien ne part', r.status === 400 && memberDms.length === 0 && mail.body.sent === false && ['mail-off', 'my-email'].includes(mail.body.why), say(r) + say(mail));
  } finally {
    if (made.length) await db('DELETE FROM tickets WHERE id IN (?)', [made]);
    await db(`UPDATE guild_config SET ${Object.keys(cfg).map(k => `${k} = ?`).join(', ')} WHERE id = 1`, Object.values(cfg).map(json));
    await db('DELETE FROM notification_templates');
    for (const t of texts) await db('INSERT INTO notification_templates (tkey, lang, text) VALUES (?, ?, ?)', [t.tkey, t.lang, t.text]);
    await db('DELETE FROM message_versions WHERE id > ?', [top]);
    await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [[A, B, S, ME]]);
    i18n.clearTemplateCache(G); i18n.clearGuildLanguageCache(G);
    memberDms.length = 0;
  }
};
