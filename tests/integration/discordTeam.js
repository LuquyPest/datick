// Discord for the team (v23.0, conception/v23-discord-equipe.md): the card of a ticket and its buttons. What is
// checked: the rules of the dashboard hold there too (grades, workflow, required fields, expected value), two clicks
// at the same moment do one thing, the card follows every change in few edits, and nothing private is shown on it.
// Nothing leaves: the channels and the people are doubles kept here.
const crypto = require('crypto');
module.exports.testDiscordTeam = async function testDiscordTeam({ check, req, app, db, G, sessions, mkSession, fakeClient, channels, mkChannel }) {
  const P = 'discord équipe v23.0: ', show = v => JSON.stringify(v)?.slice(0, 1500);
  const { createManager } = app('./utils/ticketManager'), Card = app('./utils/ticketCard'), redis = app('./utils/redis').getRedis();
  const { translate } = app('./utils/staffI18n'), inter = app('./events/interactionCreate');
  const F = '100000000000230001', A = '100000000000230002', B = '100000000000230003', R = '100000000000230004', MEMBER = '200000000000230001';
  const people = [[F, 'dt fondateur', 'fondateur'], [A, 'dt anna', 'support'], [B, 'dt bruno', 'support'], [R, 'dt lecture', 'support']];
  const [cfg0] = await db('SELECT * FROM guild_config WHERE id = 1');
  const made = { tickets: [], grades: [], fields: [], templates: [], teams: [] };
  const wait = ms => new Promise(ok => { setTimeout(ok, ms); });
  const until = async (test, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(40)) if (await test()) return true; return false; };

  // ── Doubles: channels that keep their messages, people who keep what they receive ──
  const dms = [], edits = [];
  let slow = 0;
  const N = app('./utils/notifications'), realClient = N.client();
  const client = { ...fakeClient,
    channels: { fetch: async id => channels.get(id) || null },
    users: { fetch: async id => ({ id, username: `dt${id.slice(-2)}`, tag: `dt${id.slice(-2)}`, send: async p => { dms.push({ id, p }); return { id: `dm${dms.length}` }; } }) } };
  N.setClient(client);
  let seq = 0;
  const PRE = `923${crypto.randomInt(1e9, 1e10)}`; // another set of channels at each run
  const room = () => {
    const id = `${PRE}${String(++seq).padStart(5, '0')}`, ch = mkChannel(id, G, 0, `dt-${seq}`), kept = new Map();
    ch.posts = [];
    ch.send = async p => {
      const m = { id: String(BigInt(id) * 10n + BigInt(kept.size)).slice(0, 20), embeds: p.embeds || [], components: p.components || [], content: p.content ?? (typeof p === 'string' ? p : ''), pin: async () => { m.pinned = true; } };
      m.edit = async q => { if (slow) await wait(slow); edits.push({ id: m.id, at: Date.now() }); Object.assign(m, q); return m; };
      kept.set(m.id, m); ch.posts.push(p); return m;
    };
    ch.kept = kept;
    ch.messages = { fetch: async q => (q && typeof q === 'object' ? new Map() : kept.get(q) || Promise.reject(Object.assign(new Error('Unknown Message'), { code: 10008 }))), delete: async () => {} };
    channels.set(id, ch);
    return ch;
  };
  const CAT = `${PRE}90001`; channels.set(CAT, mkChannel(CAT, G, 4, 'dt catégorie'));
  const rowOf = async id => (await db('SELECT * FROM tickets WHERE id = ?', [id]))[0];
  const withCard = async (o = {}) => {
    const ch = room(), t = { owner_id: MEMBER, owner_tag: 'dt membre', channel_id: ch.id, status: 'open', subject: 'dt sujet', ...o };
    const id = (await db(`INSERT INTO tickets (${Object.keys(t).join(', ')}) VALUES (${Object.keys(t).map(() => '?').join(', ')})`, Object.values(t))).insertId;
    made.tickets.push(id);
    const { EmbedBuilder } = require('discord.js');
    await Card.open({ db, client, guildId: G, channel: ch, ticketId: id, embed: new EmbedBuilder().setTitle('Ouverture dt') });
    const cardId = String((await rowOf(id)).card_message_id);
    return { id, ch, cardId, msg: () => ch.kept.get(cardId) };
  };
  const J = e => (e?.toJSON ? e.toJSON() : e);
  const cardText = t => JSON.stringify(J(t.msg().embeds[1]));
  const buttons = m => (m?.components || []).flatMap(r => J(r).components);
  // One person's client: a click, a choice or a window sent back, and what they alone see
  const act = async (uid, t, customId, { values, text, lang } = {}) => {
    const out = {}, name = people.find(p => p[0] === uid)?.[1] || 'x';
    const i = { customId, guildId: G, guild: await fakeClient.guilds.fetch(G), channelId: t.ch.id, channel: t.ch, locale: lang || 'fr', values: values || [], deferred: false, replied: false,
      user: { id: uid, username: name, tag: name, avatar: null },
      isButton: () => !values && text === undefined, isStringSelectMenu: () => !!values, isModalSubmit: () => text !== undefined, isChatInputCommand: () => false, isRepliable: () => true,
      fields: { getTextInputValue: () => text },
      reply: async p => { i.replied = true; out.reply = out.last = p; }, update: async p => { i.replied = true; out.update = out.last = p; }, showModal: async m => { i.replied = true; out.modal = J(m); },
      deferReply: async p => { i.deferred = true; out.flags = p?.flags; }, deferUpdate: async () => { i.deferred = true; }, editReply: async p => { out.last = p; }, followUp: async p => { out.last = p; }, deleteReply: async () => { out.deleted = true; } };
    await inter.execute(client, i);
    out.said = out.last?.content ?? '';
    out.ids = buttons(out.last).map(c => c.custom_id).filter(Boolean);
    out.id = step => out.ids.find(x => x.split(':')[3] === step);
    out.options = step => buttons(out.last).find(c => c.custom_id?.split(':')[3] === step)?.options || [];
    return out;
  };
  const S = (key, vars) => translate('fr', key, vars);
  const cardButton = (t, a) => buttons(t.msg()).map(b => b.custom_id).find(x => x === `tk:${a}` || x?.startsWith(`tk:${a}:`));
  const pick = async (uid, t, a, step, value) => { const o = await act(uid, t, cardButton(t, a)); return act(uid, t, o.id(step), { values: [value] }); };
  const setting = o => db(`UPDATE guild_config SET ${Object.keys(o).map(k => `${k} = ?`).join(', ')} WHERE id = 1`, Object.values(o));
  let r;
  try {
    for (const [id, name, role] of people) await db('INSERT INTO dashboard_users (user_id, username, role, first_login, last_login) VALUES (?, ?, ?, NOW(), NOW())', [id, name, role]);
    const gWork = (await db("INSERT INTO grades (name) VALUES ('dt travail')")).insertId, gRead = (await db("INSERT INTO grades (name) VALUES ('dt lecture')")).insertId;
    made.grades.push(gWork, gRead);
    for (const p of ['view_tickets', 'reply_ticket', 'claim_ticket', 'close_ticket']) await db('INSERT INTO grade_permissions VALUES (?, ?)', [gWork, p]);
    await db("INSERT INTO grade_permissions VALUES (?, 'view_tickets')", [gRead]);
    for (const [u, g] of [[A, gWork], [B, gWork], [R, gRead]]) await db('INSERT INTO user_grades (user_id, grade_id, assigned_by_id, assigned_by_tag) VALUES (?, ?, "x", "x")', [u, g]);
    await mkSession('DTF', { user: { id: F, username: 'dt fondateur', role: 'fondateur' }, currentGuildId: G });
    await mkSession('DTA', { user: { id: A, username: 'dt anna', role: 'support' }, currentGuildId: G });
    await setting({ ticket_buttons: null, internal_notes_enabled: 1, staff_language: 'fr', workflow_enabled: 0, priority_matrix_enabled: 0, support_role_ids: '[]', resolution_enabled: 1, reply_rate_limit_seconds: 0, secret_mode: 'warn', in_progress_category_id: CAT, waiting_category_id: CAT });
    app('./utils/staffI18n').clearStaffLangCache(G);

    // ── The opening message, through the real opening of a ticket ──
    const before = Date.now(), opened = await createManager(db, client, G).relayDmToTicket({ id: MEMBER, username: 'dt membre', tag: 'dt membre', send: async () => ({ id: 'x' }) }, 'bonjour', []);
    const [real] = await db("SELECT * FROM tickets WHERE owner_id = ? ORDER BY id DESC LIMIT 1", [MEMBER]);
    made.tickets.push(real.id);
    check(`${P}un ticket ouvert par un membre garde le message de sa carte`, !!real.card_message_id && !!opened && before > 0, show(real));
    await createManager(db, client, G).closeTicketWithTranscript(channels.get(real.channel_id), { id: F, tag: 'dt fondateur', username: 'dt fondateur' });

    const t = await withCard();
    let bar = buttons(t.msg());
    check(`${P}la barre : les huit actions, puis Transcript et Fermer, cinq par ligne au plus`, t.msg().components.length === 2 && bar.map(b => b.custom_id.split(':').slice(0, 2).join(':')).join() === 'tk:take,tk:reply,tk:stage,tk:priority,tk:assign,tk:wait,tk:note,tk:more,ticket_transcript,ticket_close_with_transcript', show(bar));
    check(`${P}la carte dit le statut, la priorité, l'attribution et le délai ; le message est épinglé`, [S('stage.open'), S('prio.normal'), S('card.nobody'), S('card.limit')].every(w => cardText(t).includes(w)) && t.msg().pinned, cardText(t));

    // ── Rights: those of the grade, checked again at each step ──
    for (const [a, need] of [['take', 'claim_ticket'], ['priority', 'reply_ticket'], ['stage', 'reply_ticket'], ['assign', 'claim_ticket'], ['wait', 'reply_ticket'], ['note', 'reply_ticket'], ['reply', 'reply_ticket']]) {
      const o = await act(R, t, cardButton(t, a));
      check(`${P}sans la permission, « ${a} » est refusé en privé`, o.said === S('perm.grade', { perm: S(`perm.${need}`) }) && !o.modal && Number(o.reply?.flags) === 64, show(o));
    }
    const lent = await act(A, t, cardButton(t, 'priority')), stolen = await act(R, t, lent.id('priority'), { values: ['urgent'] }), other = await act(B, t, lent.id('priority'), { values: ['urgent'] });
    check(`${P}le choix d'une personne ne sert à aucune autre`, stolen.said.startsWith('❌') && other.said === S('bar.expired') && (await rowOf(t.id)).priority === 'normal', show([stolen, other]));
    const outsider = await act('200000000000230009', t, cardButton(t, 'take'));
    check(`${P}une personne hors de l'équipe est refusée`, outsider.said === S('perm.denied'), show(outsider));

    // ── Two clicks at the same moment, for one person then two ──
    const twice = await Promise.all([act(A, t, cardButton(t, 'take')), act(A, t, cardButton(t, 'take'))]);
    const holders = async id => (await db('SELECT user_id FROM ticket_assignees WHERE ticket_id = ?', [id])).map(x => x.user_id);
    const took = await db("SELECT COUNT(*) AS n FROM audit_log WHERE ticket_id = ? AND action = 'ticket_claim'", [t.id]);
    check(`${P}deux clics sur Prendre : pris une fois, annoncé une fois`, (await holders(t.id)).join() === A && t.ch.posts.filter(p => typeof p === 'string' && p.includes('dt anna')).length === 1 && twice.every(o => [S('take.done'), S('take.mine')].includes(o.said)), show([twice, took, t.ch.posts.slice(1)]));
    const t2 = await withCard(), first = cardButton(t2, 'take');
    const race = await Promise.all([act(A, t2, first), act(B, t2, first)]);
    check(`${P}deux personnes au même moment : une le prend, l'autre apprend qui`, (await holders(t2.id)).length === 1 && race.filter(o => o.said === S('take.done')).length === 1 && race.filter(o => /entre-temps/.test(o.said) && o.id('join')).length === 1, show(race));
    const loser = race.findIndex(o => o.id('join')), too = await act([A, B][loser], t2, race[loser].id('join'));
    check(`${P}… et peut le prendre aussi, après l'avoir vu`, too.said === S('take.done') && (await holders(t2.id)).length === 2, show(too));
    const mine = await act(A, t2, cardButton(t2, 'take')), left = await act(A, t2, mine.id('leave'));
    check(`${P}Laisser rend le ticket`, mine.said === S('take.mine') && left.said === S('take.left') && (await holders(t2.id)).join() === B, show([mine, left]));

    // ── One choice open at a time, used once ──
    const c1 = await act(A, t, cardButton(t, 'priority')), c2 = await act(A, t, cardButton(t, 'stage'));
    const stale = await act(A, t, c1.id('priority'), { values: ['urgent'] });
    check(`${P}ouvrir un choix ferme le précédent, qui ne marche plus`, c1.deleted === true && stale.said === S('bar.expired') && c2.options('stage').length > 0, show([c1, stale]));
    const both = await Promise.all([act(A, t, c2.id('stage'), { values: ['in_progress'] }), act(A, t, c2.id('stage'), { values: ['in_progress'] })]);
    const moves = await db("SELECT COUNT(*) AS n FROM audit_log WHERE ticket_id = ? AND action = 'ticket_stage'", [t.id]);
    check(`${P}deux envois du même choix : un seul changement de statut`, (await rowOf(t.id)).stage === 'in_progress' && Number(moves[0].n) === 1 && both.filter(o => o.said === S('bar.expired')).length === 1, show([both, moves]));

    // ── Expected value: the dashboard changed it meanwhile ──
    const old = await act(A, t, cardButton(t, 'priority'));
    r = await req('PATCH', `/api/tickets/${t.id}/priority`, { sid: sessions.DTF, body: { priority: 'low', expected: 'normal' } });
    const late = await act(A, t, old.id('priority'), { values: ['urgent'] });
    check(`${P}priorité changée entre-temps depuis le dashboard : rien n'est écrasé, dit avec le nom, choix reproposé`, r.status === 200 && (await rowOf(t.id)).priority === 'low' && late.said.includes('dt fondateur') && late.said.includes(S('prio.low')) && !!late.id('priority'), show([r.body, late]));
    const again = await act(A, t, late.id('priority'), { values: ['urgent'] });
    check(`${P}… puis le choix fait en connaissance passe`, (await rowOf(t.id)).priority === 'urgent' && again.said.includes(S('prio.urgent')), show(again));
    r = await req('PATCH', `/api/tickets/${t.id}/priority`, { sid: sessions.DTF, body: { priority: 'normal', expected: 'low' } });
    check(`${P}et dans l'autre sens, le dashboard reçoit 409`, r.status === 409 && (await rowOf(t.id)).priority === 'urgent', show(r.body));

    // ── The card follows, in few edits ──
    const settled = async (x, word) => until(() => cardText(x).includes(word));
    check(`${P}la carte suit ce qui vient de Discord et du dashboard`, await settled(t, S('prio.urgent')) && cardText(t).includes(S('stage.in_progress')) && cardText(t).includes('dt anna'), cardText(t));
    await until(async () => !(await redis.zscore('tcard:due', `${G}:${t.id}`)));
    edits.length = 0;
    for (const p of ['low', 'normal', 'low', 'normal', 'low']) await req('PATCH', `/api/tickets/${t.id}/priority`, { sid: sessions.DTF, body: { priority: p } });
    await settled(t, S('prio.low'));
    await until(async () => !(await redis.zscore('tcard:due', `${G}:${t.id}`)));
    check(`${P}cinq changements de suite depuis le dashboard : une mise à jour, deux au plus`, edits.filter(e => e.id === t.cardId).length >= 1 && edits.filter(e => e.id === t.cardId).length <= 2 && cardText(t).includes(S('prio.low')), show(edits));
    edits.length = 0; slow = 150;
    await db("UPDATE tickets SET priority = 'urgent' WHERE id = ?", [t.id]);
    await redis.zadd('tcard:due', Date.now() + 60000, `${G}:${t.id}`);
    await Promise.all([Card.flush(client, Date.now() + 61000), Card.flush(client, Date.now() + 61000), Card.flush(client, Date.now() + 61000)]);
    slow = 0;
    check(`${P}trois serveurs regardent en même temps : une seule modification du message`, edits.filter(e => e.id === t.cardId).length === 1 && cardText(t).includes(S('prio.urgent')), show(edits));
    edits.length = 0;
    await redis.zadd('tcard:due', Date.now() - 1, `${G}:${t.id}`); await Card.flush(client);
    check(`${P}rien n'a changé : aucun appel à Discord`, edits.length === 0, show(edits));

    // Time limit: seen close, then passed, though nobody touches the ticket
    const [{ due }] = [{ due: new Date(Date.now() + 4 * 3600000) }], tl = await withCard({ ola_due_at: due });
    if (cardText(tl).includes(S('card.limit.ola'))) {
      const next = Number(await redis.zscore('tcard:due', `${G}:${tl.id}`));
      check(`${P}un délai proche remet la carte dans la file au bon moment`, next > Date.now() && next <= due.getTime() + 5000, show([next, due]));
      await Card.flush(client, due.getTime() + 2000);
      check(`${P}le délai passé est dit sur la carte`, cardText(tl).includes(S('card.breached')), cardText(tl));
    } else check(`${P}le délai de l'équipe est sur la carte`, false, cardText(tl));

    // A card to look at again in half a minute does not delay the change made now
    await Card.flush(client); await redis.zadd('tcard:due', Date.now() + 40000, `${G}:999999999`); await Card.flush(client);
    const soonest = Date.now();
    await req('PATCH', `/api/tickets/${t.id}/priority`, { sid: sessions.DTF, body: { priority: 'normal' } });
    check(`${P}un délai plus lointain dans la file ne retarde pas un changement`, await until(() => cardText(t).includes(S('prio.normal')), 15000), show([Date.now() - soonest, cardText(t)]));
    await redis.zrem('tcard:due', `${G}:999999999`);

    // Deleted by somebody: nothing posted again
    const gone = await withCard(), posts = gone.ch.posts.length;
    gone.ch.kept.clear();
    await db("UPDATE tickets SET priority = 'urgent' WHERE id = ?", [gone.id]); await redis.zadd('tcard:due', 1, `${G}:${gone.id}`); await Card.flush(client);
    check(`${P}carte supprimée par quelqu'un : oubliée, rien n'est reposté`, (await rowOf(gone.id)).card_message_id === null && gone.ch.posts.length === posts, show(gone.ch.posts.length));

    // ── Workflow and required fields ──
    const field = (await db("INSERT INTO ticket_fields (label, type) VALUES ('dt numéro', 'text')")).insertId; made.fields.push(field);
    const wf = app('./utils/workflow');
    await wf.save(db, { enabled: true, transitions: [{ from: 'open', to: 'in_progress', requiredFields: [field] }, { from: 'in_progress', to: 'waiting' }] });
    const w = await withCard(), choice = await act(A, w, cardButton(w, 'stage'));
    check(`${P}statut : ce que le workflow refuse est dit avec le champ à remplir, sans être proposé`, choice.options('stage').length === 0 && choice.said.includes('dt numéro') && choice.said.includes(S('err.workflow')), show(choice));
    await db('INSERT INTO ticket_field_values (ticket_id, field_id, value) VALUES (?, ?, ?)', [w.id, field, 'VALEUR-CHAMP-DT']);
    const now = await act(A, w, cardButton(w, 'stage'));
    await db('DELETE FROM ticket_field_values WHERE ticket_id = ?', [w.id]);
    const refused = await act(A, w, now.id('stage'), { values: ['in_progress'] });
    check(`${P}le workflow est contrôlé de nouveau à l'envoi`, now.options('stage').map(o => o.value).join() === 'in_progress' && refused.said.startsWith('❌') && refused.said.includes('dt numéro') && (await rowOf(w.id)).stage !== 'in_progress', show([now, refused]));
    await setting({ workflow_enabled: 0 }); await db('DELETE FROM workflow_transitions');

    // ── People and teams ──
    const team = (await db("INSERT INTO teams (name) VALUES ('dt réseau')")).insertId; made.teams.push(team);
    const p1 = await withCard(), given = await pick(A, p1, 'assign', 'person', B);
    check(`${P}attribuer à une personne`, given.said === S('assign.given', { name: 'dt bruno' }) && (await holders(p1.id)).join() === B, show(given));
    const tm = await pick(A, p1, 'assign', 'team', String(team));
    check(`${P}attribuer à une équipe, vue sur la carte`, tm.said === S('assign.teamDone', { name: 'dt réseau' }) && (await rowOf(p1.id)).team_id === team && await settled(p1, 'dt réseau'), show(tm));

    // ── Waiting until a date ──
    const soon = await pick(A, p1, 'wait', 'wait', '3');
    const zone = await Card.zoneOf(db, await rowOf(p1.id)), at = (await rowOf(p1.id)).snoozed_until;
    check(`${P}en attente : dans 3 jours à 9 h, à l'heure du ticket`, soon.said.startsWith('✅') && new Date(at).toLocaleTimeString('fr-FR', { timeZone: zone, hour: '2-digit', minute: '2-digit' }) === '09:00' && await settled(p1, S('card.waiting')), show([soon, at]));
    const w1 = await act(A, p1, cardButton(p1, 'wait')), form = await act(A, p1, w1.id('wait'), { values: ['custom'] });
    const bad = await act(A, p1, form.modal.custom_id, { text: '31/02/2099 10:00' });
    check(`${P}date libre : une date impossible est expliquée, le choix reste ouvert`, bad.said.includes(S('err.date', { format: S('wait.format') })) && !!bad.id('wake'), show([form, bad]));
    const woken = await act(A, p1, bad.id('wake'));
    check(`${P}reprendre maintenant`, woken.said === S('wait.woken') && (await rowOf(p1.id)).snoozed_until === null, show(woken));
    const { readDate } = app('./utils/ticketBar');
    check(`${P}dates lues dans l'heure du ticket`, readDate('01/02/2030 14:30', 'Europe/Paris')?.toISOString() === '2030-02-01T13:30:00.000Z' && readDate('2030-07-01 9h', 'Europe/Paris')?.toISOString() === '2030-07-01T07:00:00.000Z' && readDate('n importe quoi', 'Europe/Paris') === null);

    // ── Internal note: with the team, never to the requester ──
    dms.length = 0;
    const win = await act(A, p1, cardButton(p1, 'note')), noted = await act(A, p1, win.modal.custom_id, { text: 'NOTE-PRIVEE-DT' });
    const [note] = await db("SELECT * FROM ticket_notes WHERE ticket_id = ? AND content = 'NOTE-PRIVEE-DT'", [p1.id]);
    check(`${P}la note est enregistrée comme interne et marquée pour l'équipe seule`, noted.said === S('note.done') && note?.source === 'web' && JSON.stringify(p1.ch.posts.map(x => x.embeds?.map?.(J))).includes(S('note.staffOnly')), show([noted, note]));
    check(`${P}elle ne part pas au demandeur et n'est pas sur la carte`, !dms.some(d => d.id === MEMBER) && !cardText(p1).includes('NOTE-PRIVEE'), show(dms));
    const drawn = `${crypto.randomBytes(6).toString('hex')}Aa1!`, kept = `le mot de passe : ${drawn}`;
    const asked = await act(A, p1, win.modal.custom_id, { text: kept });
    if (asked.id('noteAs')) {
      const state = await redis.get(`tkopen:${G}:${A}:${p1.id}`);
      const masked = await act(A, p1, asked.id('noteAs'));
      const [last] = await db('SELECT content FROM ticket_notes WHERE ticket_id = ? ORDER BY id DESC LIMIT 1', [p1.id]);
      check(`${P}un secret écrit dans une note : choix demandé, gardé chiffré, puis masqué`, !state.includes(drawn) && masked.said === S('note.done') && !last.content.includes(drawn), show([asked.said, last]));
    } else check(`${P}un secret écrit dans une note est repéré`, false, show(asked));

    // ── Reply with a template: seen as it leaves, then sent once ──
    await setting({ support_role_ids: '[]' });
    const tpl = (await db("INSERT INTO reply_templates (name, content, scope, actions, created_by_id, created_by_tag) VALUES ('dt modèle', 'Bonjour {{username}}, ticket {{ticket_id}}', 'shared', ?, ?, 'dt')", [JSON.stringify({ stage: 'waiting' }), F])).insertId; made.templates.push(tpl);
    const q = await withCard(), list = await act(A, q, cardButton(q, 'reply')), seen = await act(A, q, list.id('template'), { values: [String(tpl)] });
    const text = `Bonjour dt membre, ticket ${q.id}`;
    check(`${P}modèle : aperçu du texte et des actions, rien d'envoyé`, J(seen.last.embeds[0]).description === text && show(seen.last.embeds.map(J)).includes(S('stage.waiting')) && !dms.some(d => d.id === MEMBER), show(seen));
    await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, ?, 'dt membre', 'encore une chose', 'user')", [q.id, MEMBER]);
    const news = await act(A, q, seen.id('send'));
    check(`${P}un message arrivé depuis l'aperçu est montré avant l'envoi`, news.said.includes('encore une chose') && !!news.id('send') && !dms.some(d => d.id === MEMBER), show(news));
    const sends = await Promise.all([act(A, q, news.id('send')), act(A, q, news.id('send'))]);
    const replies = await db("SELECT content FROM ticket_notes WHERE ticket_id = ? AND source = 'reply'", [q.id]);
    check(`${P}deux clics sur Envoyer : le demandeur reçoit un message`, dms.filter(d => d.id === MEMBER).length === 1 && replies.length === 1 && replies[0].content === text && sends.filter(o => o.said === S('bar.expired')).length === 1, show([sends, dms.length, replies]));
    check(`${P}puis l'action du modèle est faite`, (await rowOf(q.id)).stage === 'waiting', show(await rowOf(q.id)));
    const noRight = await act(R, q, cardButton(q, 'reply'));
    check(`${P}modèle : refusé sans la permission de répondre`, noRight.said.startsWith('❌'), show(noRight));

    // ── More ──
    const more = await act(A, q, cardButton(q, 'more')), named = await act(A, q, more.id('more'), { values: ['rename'] }), done = await act(A, q, named.modal.custom_id, { text: 'dt nouveau titre' });
    check(`${P}Plus : changer le titre`, more.options('more').some(o => o.value === 'resolve') && (await rowOf(q.id)).subject === 'dt nouveau titre' && done.said.includes('dt nouveau titre'), show([more, done]));
    const readMore = await act(R, q, cardButton(q, 'more'));
    check(`${P}Plus : seulement ce que la personne peut faire`, readMore.options('more').length === 0, show(readMore));

    // ── Confidential ──
    const secret = await withCard({ visibility_grade_id: -1, subject: 'dt confidentiel' }), no = await act(A, secret, cardButton(secret, 'priority')), yes = await act(F, secret, cardButton(secret, 'assign'));
    check(`${P}ticket confidentiel : refusé hors des fondateurs, aucune équipe ni personne sans accès proposée`, no.said === S('restricted') && yes.options('team').length === 0 && !yes.options('person').some(o => [A, B, R].includes(o.value)), show([no, yes]));

    // ── Custom fields never on the card ──
    await db('INSERT INTO ticket_field_values (ticket_id, field_id, value) VALUES (?, ?, ?)', [q.id, field, 'VALEUR-CHAMP-DT']);
    await db('UPDATE ticket_fields SET view_access = ? WHERE id = ?', ['founders', field]);
    const drawnCard = await Card.draw({ db, client, guildId: G, ticket: await rowOf(q.id) });
    check(`${P}aucun champ sur la carte`, !JSON.stringify(J(drawnCard.embed)).includes('VALEUR-CHAMP'), show(J(drawnCard.embed)));

    // ── The buttons of before ──
    const oldBar = app('./utils/components').ticketButtons();
    const closing = await act(A, q, J(oldBar).components[0].custom_id);
    check(`${P}les anciens messages gardent leurs boutons : Fermer demande confirmation`, buttons(closing.last).length > 0 && (await rowOf(q.id)).status === 'open', show(closing));

    // ── The choice of the space ──
    r = await req('GET', '/api/config', { sid: sessions.DTF });
    check(`${P}réglage : tout est montré au départ`, r.body.ticketButtons?.join() === Card.BUTTONS.join(), show(r.body.ticketButtons));
    const badSet = await req('PATCH', '/api/config', { sid: sessions.DTF, body: { ticketButtons: ['take', 'inconnu'] } }), staff = await req('PATCH', '/api/config', { sid: sessions.DTA, body: { ticketButtons: [] } });
    check(`${P}réglage : valeur contrôlée, réservé à qui règle l'espace`, badSet.status === 400 && staff.status === 403, show([badSet.status, staff.status]));
    r = await req('PATCH', '/api/config', { sid: sessions.DTF, body: { ticketButtons: ['take', 'more'], expected: { ticketButtons: Card.BUTTONS } } });
    const lateSet = await req('PATCH', '/api/config', { sid: sessions.DTF, body: { ticketButtons: [], expected: { ticketButtons: Card.BUTTONS } } });
    check(`${P}réglage : changé entre-temps par quelqu'un d'autre, 409`, r.status === 200 && lateSet.status === 409, show([r.status, lateSet.body]));
    check(`${P}les tickets ouverts prennent les nouveaux boutons`, await until(() => buttons(q.msg()).length === 4, 20000), show(buttons(q.msg()).map(b => b.custom_id)));
    const rest = await act(A, q, cardButton(q, 'more'));
    check(`${P}ce qui n'est plus sur la barre est dans Plus`, ['reply', 'stage', 'priority', 'assign', 'wait', 'note'].every(a => rest.options('more').some(o => o.value === a)), show(rest.options('more')));
    const viaMore = await act(A, q, rest.id('more'), { values: ['priority'] }), set = await act(A, q, viaMore.id('priority'), { values: ['low'] });
    check(`${P}… et y marche`, (await rowOf(q.id)).priority === 'low' && set.said.includes(S('prio.low')), show([viaMore, set]));
    await req('PATCH', '/api/config', { sid: sessions.DTF, body: { ticketButtons: [] } });
    const none = await withCard();
    check(`${P}« Comme avant » : Fermer et Transcript seulement, la carte reste`, buttons(none.msg()).map(b => b.custom_id).join() === 'ticket_transcript,ticket_close_with_transcript' && none.msg().embeds.length === 2, show(buttons(none.msg())));
    await setting({ ticket_buttons: null });

    // ── Languages: the card in that of the space, the answers in that of the person ──
    const { STRINGS } = app('./utils/staffI18n');
    const holes = Object.entries(STRINGS).filter(([, v]) => v.length !== 6 || v.some(x => !String(x).trim()) || v.some(x => [...String(x).matchAll(/\{\w+\}/g)].map(m => m[0]).sort().join() !== [...String(v[0]).matchAll(/\{\w+\}/g)].map(m => m[0]).sort().join())).map(([k]) => k);
    // Every refusal of « open for », « merge » and « split » is found by the list, in the reader's language
    const E = app('./utils/staffErrors'), german = await (async () => { const S = app('./utils/staffI18n'), l = (k, v) => S.translate('de', k, v); l.lang = 'de'; return l; })();
    const fsx = require('fs'), root = require('path').join(__dirname, '../..'), said = f => [...fsx.readFileSync(`${root}/${f}`, 'utf8').matchAll(/error: '((?:[^'\\]|\\.)+)'/g)].map(m => m[1].replace(/\\'/g, "'"));
    const refusals = [...said('utils/staffTicket.js'), ...said('utils/ticketSplit.js'), 'Impossible de fusionner un ticket avec lui-même', 'Les deux tickets doivent être ouverts', 'Les deux tickets doivent appartenir au même membre'];
    const unknown = refusals.filter(e => E.reason(german, e) === german('err.other'));
    check(`${P}ouvrir pour un membre, fusionner, découper : chaque refus est traduit`, refusals.length >= 10 && !unknown.length, unknown.join(' | '));
    check(`${P}chaque texte dans les six langues, avec les mêmes éléments`, holes.length === 0, holes.join());
    await setting({ staff_language: 'de' }); app('./utils/staffI18n').clearStaffLangCache(G);
    const de = await withCard();
    check(`${P}la carte est dans la langue de l'espace`, cardText(de).includes(translate('de', 'card.nobody')) && buttons(de.msg()).some(b => b.label === translate('de', 'bar.assign')), cardText(de));
    await setting({ staff_language: 'auto' }); app('./utils/staffI18n').clearStaffLangCache(G);
    const it = await act(A, de, cardButton(de, 'wait'), { lang: 'it' });
    check(`${P}la réponse privée est dans la langue de la personne`, it.said === translate('it', 'wait.hint'), show(it));

    // ── The other messages of the bot: no French left in an English space ──
    await setting({ staff_language: 'en', low_rating_threshold: 2 }); app('./utils/staffI18n').clearStaffLangCache(G);
    const FRENCH = /Ouvrir|Rapport|Semaine|Fermé|Ouvert|Statut|Précédent|Suivant|Historique|Aucun|Rappel|demandé|donné|Réglable|attribué|Désactivable|manquante|supprimé/;
    const closedOne = [{ id: 1, subject: 'x', status: 'closed', created_at: new Date(), closed_at: new Date(), closed_by_tag: 'z', transcript_ids: '4, 5' }], Len = await app('./utils/staffI18n').staffT(G);
    const page = app('./utils/embeds').buildOldTicketsPageEmbed('u', [...Array(7)].flatMap(() => closedOne), 0, 5, Len), oldRow = app('./utils/components').oldTicketsPaginationButtons('u', 0, 2, Len);
    check(`${P}/oldtickets : page, boutons et transcripts en anglais`, !FRENCH.test(JSON.stringify([J(page.embed), J(oldRow)])) && JSON.stringify(J(page.embed)).includes('4, 5') && !JSON.stringify(J(page.embed)).includes('undefined'), show([J(page.embed), J(oldRow)]));
    dms.length = 0;
    await app('./utils/lowRating').notifyLowRating(db, client, G, q.id, 1);
    await db('INSERT INTO ticket_reminders (ticket_id, user_id, note, remind_at) VALUES (?, ?, ?, NOW() - INTERVAL 1 MINUTE)', [q.id, F, 'call back']);
    await app('./utils/ticketReminders').sendDueReminders(client);
    await app('./utils/guildHealth').alertCapacity(db, client, G, 'health.capacity');
    const toF = dms.filter(d => d.id === F).map(d => d.p.embeds.map(J));
    check(`${P}note basse, rappel, place manquante : messages privés en anglais`, toF.length >= 2 && !FRENCH.test(JSON.stringify(toF)) && JSON.stringify(toF).includes('call back'), show(toF));
    const wk = room();
    await setting({ weekly_report_channel_id: wk.id });
    await app('./utils/weeklyReport').sendWeeklyReportForGuild(client, G);
    check(`${P}rapport de la semaine en anglais`, wk.posts.length > 0 && !FRENCH.test(JSON.stringify(wk.posts.flatMap(x => (x.embeds || []).map(J)))), show(wk.posts.flatMap(x => (x.embeds || []).map(J))));
  } catch (err) { check(`${P}le module va au bout`, false, err.stack); } finally {
    slow = 0;
    const back = ['ticket_buttons', 'internal_notes_enabled', 'staff_language', 'workflow_enabled', 'priority_matrix_enabled', 'support_role_ids', 'resolution_enabled', 'reply_rate_limit_seconds', 'secret_mode', 'low_rating_threshold', 'weekly_report_channel_id', 'in_progress_category_id', 'waiting_category_id'];
    await setting(Object.fromEntries(back.map(k => [k, cfg0[k] && typeof cfg0[k] === 'object' ? JSON.stringify(cfg0[k]) : cfg0[k]])));
    app('./utils/staffI18n').clearStaffLangCache(G);
    await db("UPDATE tickets SET status = 'closed', closed_at = NOW() WHERE id IN (?)", [[0, ...made.tickets]]);
    for (const id of made.tickets) await redis.zrem('tcard:due', `${G}:${id}`);
    for (const [table, ids] of [['ticket_fields', made.fields], ['reply_templates', made.templates], ['teams', made.teams]]) if (ids.length) await db(`DELETE FROM ${table} WHERE id IN (?)`, [ids]);
    if (made.grades.length) for (const x of ['grade_permissions', 'user_grades']) await db(`DELETE FROM ${x} WHERE grade_id IN (?)`, [made.grades]);
    if (made.grades.length) await db('DELETE FROM grades WHERE id IN (?)', [made.grades]);
    await db('DELETE FROM dashboard_users WHERE user_id IN (?)', [people.map(p => p[0])]);
    for (const [id] of [...channels]) if (id.startsWith(PRE)) channels.delete(id);
    N.setClient(realClient);
  }
};
