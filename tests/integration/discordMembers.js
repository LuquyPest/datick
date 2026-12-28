// Discord for the members (v23.1, conception/v23-discord-membres.md): the list of one's tickets by pages, the
// record of a ticket in private messages and what may be done there. What is checked: nothing of the team shows,
// each click reads the rights again, a window sent twice writes once, and a message never goes to another ticket
// than the one named. Nothing leaves: the channels and the people are doubles kept here.
const crypto = require('crypto');
module.exports.testDiscordMembers = async function testDiscordMembers({ check, app, db, G, fakeClient, channels, mkChannel, globalQuery }) {
  const P = 'discord membres v23.1: ', show = v => JSON.stringify(v)?.slice(0, 1500);
  const redis = app('./utils/redis').getRedis(), inter = app('./events/interactionCreate'), Desk = app('./utils/memberTickets');
  const { DM_MAX } = app('./utils/rateLimit');
  // Other people at each run: their tickets, limits and waiting messages are theirs alone
  const PRE = crypto.randomInt(1e9, 1e10), uid = n => `2${PRE}000000${n}`;
  const O = uid(1), PART = uid(2), OTHER = uid(3), MANY = uid(4);
  const [cfg0] = await db('SELECT * FROM guild_config WHERE id = 1');
  const made = { tickets: [], fields: [], blocked: [] };
  const dms = [], posts = [];
  const N = app('./utils/notifications'), realClient = N.client();
  const person = id => ({ id, username: `dm${id.slice(-1)}`, tag: `dm${id.slice(-1)}`, send: async p => { dms.push({ id, p }); return { id: `dm${dms.length}` }; } });
  const client = { ...fakeClient, channels: { fetch: async id => channels.get(id) || null }, users: { fetch: async id => person(id) } };
  N.setClient(client);
  const J = e => (e?.toJSON ? e.toJSON() : e);
  const parts = p => (p?.components || []).flatMap(r => J(r).components);
  const ids = p => parts(p).map(c => c.custom_id).filter(Boolean);
  const embed = p => J(p?.embeds?.[0]) || {};
  let seq = 0;
  const ticket = async (o = {}) => {
    const id = `9${PRE}${String(++seq).padStart(7, '0')}`, ch = mkChannel(id, G, 0, `dm-${seq}`);
    ch.send = async p => { posts.push({ ch: id, p }); return { id: `m${posts.length}`, pin: async () => {} }; };
    channels.set(id, ch);
    const t = { owner_id: O, owner_tag: 'dm1', channel_id: id, status: 'open', subject: `sujet ${seq}`, stage: 'open', ...o };
    const n = (await db(`INSERT INTO tickets (${Object.keys(t).join(', ')}) VALUES (${Object.keys(t).map(() => '?').join(', ')})`, Object.values(t))).insertId;
    made.tickets.push(n);
    return n;
  };
  const note = (t, source, content, author = O, tag = 'dm1') => db('INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, ?, ?, ?, ?)', [t, author, tag, content, source]);
  const written = async t => (await db("SELECT content FROM ticket_notes WHERE ticket_id = ? AND source = 'user' ORDER BY id", [t])).map(n => n.content);
  // A click, a choice or a window sent back, in private messages
  const act = async (id, customId, { values, text, files = [], lang = 'fr' } = {}) => {
    const out = {}, i = { customId, guildId: null, guild: null, channelId: 'dm', values: values || [], locale: lang, message: { embeds: [] }, user: person(id), deferred: false, replied: false,
      isButton: () => !values && text === undefined, isStringSelectMenu: () => !!values, isModalSubmit: () => text !== undefined, isChatInputCommand: () => false, isMessageContextMenuCommand: () => false, isRepliable: () => true,
      fields: { getTextInputValue: () => text, getUploadedFiles: () => new Map(files.map((f, n) => [String(n), f])) },
      reply: async p => { i.replied = true; out.reply = out.last = p; }, update: async p => { i.replied = true; out.update = out.last = p; }, showModal: async m => { i.replied = true; out.modal = J(m); },
      deferReply: async () => { i.deferred = true; out.deferred = 'reply'; }, deferUpdate: async () => { i.deferred = true; out.deferred = 'update'; }, editReply: async p => { out.last = p; }, followUp: async p => { out.last = out.error = p; } };
    await inter.execute(client, i);
    return out;
  };
  const open = (id, t) => act(id, 'mt:pick', { values: [`${t}:${G}`] });
  const setting = o => db(`UPDATE guild_config SET ${Object.keys(o).map(k => `${k} = ?`).join(', ')} WHERE id = 1`, Object.values(o));
  const quiet = id => redis.del(`rl:bot:burst:dm:${id}`);
  let r;
  try {
    await setting({ member_reopen_days: 7 });

    // ── The list ──
    r = await act(O, 'my_tickets');
    check(`${P}sans ticket, la liste le dit et n'offre aucun choix`, /aucun ticket ouvert/.test(embed(r.reply).description) && ids(r.reply).length === 0 && r.reply.flags, show(r.reply));
    const all = [];
    for (let n = 0; n < 30; n++) all.push(await ticket({ owner_id: MANY, subject: `liste ${n}`, last_message_at: new Date(Date.now() - n * 60000) }));
    const shut = await ticket({ owner_id: MANY, subject: 'fermé récent', status: 'closed', closed_at: new Date(Date.now() - 86400000) });
    const old = await ticket({ owner_id: MANY, subject: 'fermé ancien', status: 'closed', closed_at: new Date(Date.now() - 60 * 86400000) });
    const seen = [], optionsOf = p => parts(p).find(c => c.custom_id === 'mt:pick')?.options.map(o => Number(o.value.split(':')[0])) || [];
    r = await act(MANY, 'my_tickets');
    const first = r.reply;
    let pages = 1; seen.push(...optionsOf(r.last));
    for (let next; (next = parts(r.last).filter(c => /^mt:list:/.test(c.custom_id || '')).at(-1)) && !next.disabled; pages++) { r = await act(MANY, next.custom_id); seen.push(...optionsOf(r.last)); }
    check(`${P}30 tickets ouverts : tous dans la liste, par pages, aucun deux fois, les fermés récents à la fin`, pages === Math.ceil(31 / Desk.PAGE) && JSON.stringify(seen) === JSON.stringify([...all, shut]) && !seen.includes(old), show([pages, seen.length]));
    check(`${P}la liste dit combien il y en a et la page`, /\*\*30\*\* ouvert/.test(embed(first).description) && /\*\*1\*\* fermé/.test(embed(first).description) && embed(first).footer.text.includes(`Page 1 sur ${pages}`), show([embed(first).description, embed(first).footer]));
    r = await act(MANY, 'mt:list:99');
    check(`${P}une page qui n'existe plus montre la dernière`, optionsOf(r.update).includes(shut), show(optionsOf(r.update)));

    // ── The menu that follows a private message ──
    await app('./events/messageCreate').execute(client, { t: 'MESSAGE_CREATE', d: { id: `7${PRE}0000001`, author: { id: MANY, bot: false }, content: 'message à ranger', attachments: [] } });
    let menu = dms.filter(m => m.id === MANY).at(-1).p;
    const routed = [];
    for (let n = 0; n < 2; n++) {
      const o = parts(menu)[0].options; routed.push(...o.filter(x => x.value.startsWith('t:')).map(x => Number(x.value.split(':')[2])));
      check(`${P}menu d'un message, page ${n + 1} : 25 choix au plus, « nouveau » et « la suite » présents`, o.length <= 25 && o.some(x => x.value === 'new') && o.some(x => x.value.startsWith('page:')) && embed(menu).description.includes(`Page ${n + 1} sur 2`), show([o.length, embed(menu).description]));
      if (!n) menu = (await act(MANY, 'ticket_route', { values: [o.find(x => x.value.startsWith('page:')).value] })).update;
    }
    check(`${P}les 30 tickets se retrouvent dans le menu`, new Set(routed).size === 30 && all.every(x => routed.includes(x)), routed.length);
    r = await act(MANY, 'ticket_route', { values: [`t:${G}:${all[29]}`] });
    check(`${P}le message attend pendant qu'on change de page, puis part dans le ticket choisi, nommé dans la réponse`, (await written(all[29])).join() === 'message à ranger' && embed(r.update).description.includes(`#${all[29]}`) && ids(r.update).join() === `mt:open:${all[29]}:${G}`, show(r.update));

    // ── The record ──
    const t1 = await ticket({ subject: 'ma demande' });
    await db('INSERT INTO ticket_participants (ticket_id, user_id) VALUES (?, ?)', [t1, PART]);
    const fid = (await db("INSERT INTO ticket_fields (label, type, position) VALUES ('dm champ réservé', 'text', 99)")).insertId; made.fields.push(fid);
    await db('INSERT INTO ticket_field_values (ticket_id, field_id, value) VALUES (?, ?, ?)', [t1, fid, 'valeur réservée']);
    for (const [src, text, tag] of [['web', 'note interne A', 'équipe'], ['discord', 'note interne B', 'équipe'], ['system', 'Règle interne C', 'Datick'], ['reply', 'Bonjour, on regarde', 'dm agent'], ['reply', 'réponse discrète', 'dm caché (anonyme)'], ['user', 'merci', 'dm1']]) await note(t1, src, text, src === 'user' ? O : '100000000000000002', tag);
    r = await open(O, t1);
    const seenText = show(r.update);
    check(`${P}la fiche montre les échanges du demandeur, sans note interne, champ ni nom caché`, ['Bonjour, on regarde', 'réponse discrète', 'merci', 'dm agent', '**Toi**', 'ma demande'].every(x => embed(r.update).description.includes(x) || embed(r.update).title.includes(x)) && !/interne|réservé|dm caché/.test(seenText), seenText);
    check(`${P}le demandeur peut répondre et fermer`, ids(r.update).includes(`mt:reply:${t1}:${G}`) && ids(r.update).includes(`memberclose_${t1}_${G}`) && ids(r.update).includes('mt:list:0'), show(ids(r.update)));
    r = await open(PART, t1);
    check(`${P}un participant peut répondre, jamais fermer`, ids(r.update).includes(`mt:reply:${t1}:${G}`) && !ids(r.update).some(x => x.startsWith('memberclose')), show(ids(r.update)));
    for (const [who, label] of [[OTHER, 'une autre personne'], [O, 'un ticket qui n\'existe pas']]) {
      r = await open(who, who === OTHER ? t1 : 99999999);
      check(`${P}${label} : « plus accessible », rien d'autre`, embed(r.update).description === 'Ce ticket n\'est plus accessible.' && ids(r.update).join() === 'mt:list:0', show(r.update));
    }
    for (let n = 0; n < 12; n++) await note(t1, 'reply', `long ${n} ${'x'.repeat(1900)}`, '100000000000000002', 'dm agent');
    r = await open(O, t1);
    check(`${P}de longs échanges tiennent dans un message, le reste est compté`, embed(r.update).description.length <= 4096 && /message\(s\) plus ancien/.test(embed(r.update).description) && embed(r.update).description.includes('long 11'), embed(r.update).description?.length);

    // ── Writing ──
    r = await act(O, `mt:reply:${t1}:${G}`);
    const win = r.modal;
    check(`${P}la fenêtre nomme le ticket et prend des fichiers`, win?.title.includes(`#${t1}`) && show(win.components).includes('ma demande') && show(win.components).includes('"files"') && new RegExp(`:${G}$`).test(win.custom_id) && win.custom_id.length <= 100, show(win));
    const before = posts.length, sentFiles = [{ url: 'https://files.example.test/a.png', name: 'a.png' }];
    const two = await Promise.all([1, 2].map(() => act(O, win.custom_id, { text: 'par la fenêtre', files: sentFiles })));
    const got = (await written(t1)).filter(x => x.includes('par la fenêtre'));
    check(`${P}la fenêtre envoyée deux fois au même moment écrit une fois, avec le fichier`, got.length === 1 && got[0].includes('a.png') && posts.length > before && two.every(x => !x.error), show([got, two.map(x => x.last)]));
    check(`${P}la fiche revient avec la confirmation, qui nomme le ticket`, two.some(x => embed(x.last).description.includes(`#${t1}`) && /Message envoyé/.test(embed(x.last).description)), show(two.map(x => embed(x.last).description?.slice(0, 200))));
    const t2 = await ticket({ subject: 'autre demande' });
    await quiet(O);
    const w2 = (await act(O, `mt:answer:${t2}:${G}`)).modal;
    r = await act(O, w2.custom_id, { text: 'depuis un message du bot' });
    check(`${P}« Répondre » sous un message du bot : au bon ticket, le message d'origine reste`, r.deferred === 'reply' && (await written(t2)).join() === 'depuis un message du bot' && !(await written(t1)).includes('depuis un message du bot') && embed(r.last).description.includes(`#${t2}`), show(r.last));
    r = await act(O, (await act(O, `mt:reply:${t2}:${G}`)).modal.custom_id, { text: '   ' });
    check(`${P}une fenêtre vide n'envoie rien et le dit`, (await written(t2)).length === 1 && /message texte ou une pièce jointe/.test(embed(r.last).description), show(r.last));
    await quiet(O);
    for (let n = 0; n < DM_MAX; n++) await act(O, `mt:send:${t2}:r:${crypto.randomBytes(6).toString('hex')}:${G}`, { text: `suite ${n}` });
    r = await act(O, `mt:send:${t2}:r:${crypto.randomBytes(6).toString('hex')}:${G}`, { text: 'de trop' });
    check(`${P}trop de messages : refusé comme en message privé, le texte est rendu`, !(await written(t2)).includes('de trop') && /trop de messages/.test(embed(r.last).description) && embed(r.last).description.includes('> de trop'), show(embed(r.last)));
    await quiet(O);

    // ── The ticket closes while the window is open; the access is lost ──
    const w3 = (await act(O, `mt:reply:${t2}:${G}`)).modal, wp = (await act(PART, `mt:reply:${t1}:${G}`)).modal;
    await db("UPDATE tickets SET status = 'closed', closed_at = NOW() WHERE id = ?", [t2]);
    r = await act(O, w3.custom_id, { text: 'trop tard' });
    check(`${P}ticket fermé entre-temps : pas envoyé, dit, texte rendu`, !(await written(t2)).includes('trop tard') && /n'est plus ouvert/.test(embed(r.last).description) && embed(r.last).description.includes('> trop tard'), show(embed(r.last)));
    r = await act(O, `mt:answer:${t2}:${G}`);
    check(`${P}ancien bouton « Répondre » d'un ticket fermé : il le dit, sans fenêtre`, !r.modal && /ce ticket est fermé/i.test(embed(r.reply).description), show(r.reply));
    await db('DELETE FROM ticket_participants WHERE ticket_id = ?', [t1]);
    r = await act(PART, wp.custom_id, { text: 'je ne suis plus là' });
    check(`${P}participant retiré : pas envoyé, plus rien du ticket n'est montré`, !(await written(t1)).includes('je ne suis plus là') && !show(r.last).includes('ma demande') && !show(r.last).includes('par la fenêtre'), show(r.last));

    // ── Reopening, once ──
    r = await open(O, t2);
    check(`${P}ticket fermé depuis peu : « Rouvrir », plus de « Répondre » ni « Fermer »`, ids(r.update).includes(`memberreopen_${t2}_${G}`) && !ids(r.update).some(x => /^mt:reply|^memberclose/.test(x)), show(ids(r.update)));
    await Promise.all([1, 2].map(() => act(O, `memberreopen_${t2}_${G}`)));
    const notes = await db("SELECT id FROM ticket_notes WHERE ticket_id = ? AND content LIKE '%rouvert par le membre%'", [t2]);
    const [now2] = await db('SELECT status FROM tickets WHERE id = ?', [t2]);
    check(`${P}deux clics sur « Rouvrir » : rouvert et écrit une fois`, now2.status === 'open' && notes.length === 1, show([now2, notes.length]));
    await db("UPDATE tickets SET status = 'closed', closed_at = NOW() - INTERVAL 10 DAY WHERE id = ?", [t2]);
    r = await open(O, t2);
    check(`${P}après le délai réglé, plus de « Rouvrir » ; l'ancien bouton répond`, !ids(r.update).some(x => x.startsWith('memberreopen')) && /ne peut plus/.test(embed((await act(O, `memberreopen_${t2}_${G}`)).update).description), show(ids(r.update)));

    // ── A solution to confirm ──
    const t3 = await ticket({ subject: 'solution', resolved_at: new Date(), resolution: 'Redémarrer' });
    r = await open(O, t3);
    check(`${P}solution proposée : « résolu » et « pas encore » sur la fiche`, ids(r.update).includes(`resok_${t3}_${G}`) && ids(r.update).includes(`resno_${t3}_${G}`) && show(embed(r.update).fields).includes('Une solution est proposée'), show(r.update));
    r = await act(O, `resno_${t3}_${G}`);
    check(`${P}refuser reprend le ticket et ramène à sa fiche`, !(await db('SELECT resolved_at FROM tickets WHERE id = ?', [t3]))[0].resolved_at && ids(r.update).join() === `mt:open:${t3}:${G}`, show(r.update));

    // ── Rating ──
    const t4 = await ticket({ subject: 'à noter', status: 'closed', closed_at: new Date() });
    r = await open(O, t4);
    check(`${P}sans enquête envoyée, pas de note demandée`, !ids(r.update).some(x => x.startsWith('rating_')), show(ids(r.update)));
    await db('INSERT INTO survey_requests (ticket_id, owner_id, token_hash, send_at, sent_at, expires_at) VALUES (?, ?, ?, NOW(), NOW(), NOW() + INTERVAL 5 DAY)', [t4, O, crypto.randomBytes(32).toString('hex')]);
    r = await open(O, t4);
    check(`${P}enquête sans réponse : la note se donne sur la fiche`, ids(r.update).includes(`rating_5_${t4}_${G}`), show(ids(r.update)));
    const rated = await Promise.all([4, 5].map(n => act(O, `rating_${n}_${t4}_${G}`)));
    const [{ n: rates }] = await db('SELECT COUNT(*) AS n FROM ticket_ratings WHERE ticket_id = ?', [t4]);
    check(`${P}deux notes au même moment : une seule compte, l'autre le dit`, Number(rates) === 1 && rated.every(x => x.update && !x.error), show([rates, rated.map(x => x.last)]));
    check(`${P}noté : la fiche ne le demande plus`, !ids((await open(O, t4)).update).some(x => x.startsWith('rating_')));

    // ── Blocked, space at rest ──
    await db('INSERT INTO blacklist (user_id, user_tag, reason, added_by_id, added_by_tag) VALUES (?, ?, ?, ?, ?)', [O, 'dm1', 'dm essai', '1', 'dm']); made.blocked.push(O);
    r = await open(O, t1);
    check(`${P}membre bloqué : lit sa fiche, n'écrit pas`, embed(r.update).title.includes(`#${t1}`) && !ids(r.update).some(x => x.startsWith('mt:reply')) && show(embed(r.update).fields).includes('ni écrire'), show(ids(r.update)));
    r = await act(O, `mt:send:${t1}:r:${crypto.randomBytes(6).toString('hex')}:${G}`, { text: 'malgré tout' });
    check(`${P}membre bloqué : une fenêtre déjà ouverte n'écrit pas non plus`, !(await written(t1)).includes('malgré tout'), show(r.last));
    const tall = 'ligne\n'.repeat(300);
    r = await act(O, `mt:send:${t1}:r:${crypto.randomBytes(6).toString('hex')}:${G}`, { text: tall });
    check(`${P}long texte refusé sur une fiche déjà longue : la réponse tient dans un message et rend le texte`, !r.error && embed(r.last).description?.length <= 4096 && embed(r.last).description.includes('> ligne'), show([r.error, embed(r.last).description?.length]));
    await db('DELETE FROM blacklist WHERE user_id = ?', [O]);
    await globalQuery('UPDATE guilds SET maintenance_mode = 1 WHERE guild_id = ?', [G]);
    try {
      r = await open(O, t1);
      const list = await Desk.myTickets(person(O), client);
      check(`${P}espace en maintenance : ni fiche ni ligne dans la liste`, embed(r.update).description === 'Ce ticket n\'est plus accessible.' && !optionsOf(list).length, show([r.update, ids(list)]));
    } finally { await globalQuery('UPDATE guilds SET maintenance_mode = 0 WHERE guild_id = ?', [G]); }

    // ── Buttons under a message of the team, old or unknown clicks, languages ──
    const { ticketDmComponents } = app('./utils/components');
    const mine = { components: await ticketDmComponents({ id: t1, owner_id: O }, G, O) }, theirs = { components: await ticketDmComponents({ id: t1, owner_id: O }, G, PART) };
    check(`${P}sous un message de l'équipe : fermer (demandeur) et répondre (tous)`, ids(mine)[0] === `memberclose_${t1}_${G}` && ids(mine).includes(`mt:answer:${t1}:${G}`) && ids(theirs).join() === `mt:answer:${t1}:${G}`, show([ids(mine), ids(theirs)]));
    r = await act(O, `mt:nimporte:${t1}:${G}`);
    check(`${P}un bouton inconnu répond clairement`, r.reply?.content === 'Interaction invalide.', show(r));
    const D = app('./utils/i18n'), langs = ['fr', 'en', 'es', 'de', 'it', 'pt'], keys = ['desk.count', 'desk.pick', 'desk.page', 'desk.prev', 'desk.next', 'desk.closed', 'desk.closedShort', 'desk.confirm', 'desk.gone', 'desk.you', 'desk.support', 'desk.older', 'desk.status', 'desk.opened', 'desk.rate', 'desk.reply', 'desk.answer', 'desk.open', 'desk.closedNow', 'desk.window', 'desk.text', 'desk.files', 'desk.filesHint', 'desk.yourText', 'route.page', 'route.more'];
    const marks = s => [...s.matchAll(/\{\w+\}/g)].map(m => m[0]).sort().join(), say = (l, k) => D.withLang(l, () => D.t(k));
    const holes = langs.flatMap(l => keys.filter(k => !say(l, k) || say(l, k) === k || marks(say(l, k)) !== marks(say('fr', k)) || (l === 'de' && k !== 'desk.support' && say(l, k) === say('fr', k))).map(k => `${l}.${k}`));
    check(`${P}chaque texte dans les six langues, avec les mêmes éléments`, holes.length === 0, holes.join());
    check(`${P}les titres de fenêtre et boutons tiennent dans les limites de Discord`, langs.every(l => D.withLang(l, () => D.t('desk.window', { id: 9999999 })).length <= 45 && ['desk.text', 'desk.files'].every(k => say(l, k).length <= 45) && ['desk.reply', 'desk.answer', 'desk.open'].every(k => say(l, k).length <= 80)), langs.map(l => D.withLang(l, () => D.t('desk.window', { id: 9999999 })).length).join());
    r = await act(O, 'mt:list:0', { lang: 'de' });
    check(`${P}la liste suit la langue de la personne`, embed(r.update).title === say('de', 'myTickets'), show(embed(r.update).title));
  } finally {
    N.setClient(realClient);
    for (const id of made.tickets) for (const [table, col] of [['ticket_notes', 'ticket_id'], ['ticket_participants', 'ticket_id'], ['ticket_field_values', 'ticket_id'], ['survey_requests', 'ticket_id'], ['ticket_ratings', 'ticket_id'], ['tickets', 'id']]) await db(`DELETE FROM ${table} WHERE ${col} = ?`, [id]).catch(() => null);
    for (const id of made.fields) await db('DELETE FROM ticket_fields WHERE id = ?', [id]);
    for (const id of made.blocked) await db('DELETE FROM blacklist WHERE user_id = ?', [id]);
    await setting({ member_reopen_days: cfg0.member_reopen_days });
  }
};
