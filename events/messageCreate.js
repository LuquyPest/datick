const { ActionRowBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder } = require('discord.js');
const { getTenantDb } = require('../utils/tenantDb');
const { createManager } = require('../utils/ticketManager');
const { findAllOpenTickets, isBlacklistedIn, isGuildOperational, findGuildsForUser } = require('../utils/guildScan');
const { DM_MAX, DM_WINDOW_MS, allowBurst, firstOverflow } = require('../utils/rateLimit');
const { parseJsonField } = require('../utils/jsonField');
const { fetchGuildChannel } = require('../utils/discordGuard');
const { subjectButtons, faqButtons } = require('../utils/components');
const { findFaqMatches } = require('../utils/faq');
const { applicableFields, parseFieldAnswer, saveFieldValues, fieldsForTicket } = require('../utils/ticketFields');
const { broadcast } = require('../utils/sse');
const {
  emptyMessageEmbed, blacklistedEmbed, notInGuildEmbed,
  serverLimitEmbed, dailyLimitEmbed, serverSelectEmbed,
  subjectSelectEmbed, subjectAskEmbed, ticketRouteEmbed,
  intakeFormStartEmbed, intakeFormStepEmbed, faqSuggestEmbed, fieldQuestionEmbed,
} = require('../utils/dmEmbeds');

// DM conversation states, per user, kept in Redis (utils/pendingStore.js) so an answer sent
// while the bot restarts is not lost. Flow for a new ticket:
//   first message → (server choice) → subject (buttons or free text) → (intake form) → ticket created
// States hold plain data only; the guild entry is rebuilt from guildId when used.
//   subject      { guildId, content, attachments, subjects }         subject buttons
//   subjectText  { guildId, content, attachments }                   free-text subject
//   guildSelect  { content, attachments, guilds: [{ guildId, name }] } server for a new ticket
//   route        { content, attachments, tickets: [{ guildId, ticketId, subject, guildName, participant }] } which ticket to write in
//   intake       { guildId, content, attachments, subject, fields: [question], step, answers: { key: value } }
const store = require('../utils/pendingStore');
const { t, inMemberLang } = require('../utils/i18n');
const intake = require('../utils/intakeForms');

const PENDING_TTL_MS = 10 * 60 * 1000;
const INTAKE_TTL_MS = 15 * 60 * 1000;

// { guildId, db, tm, config } for a guild, or null if it is no longer operational.
async function loadGuildEntry(guildId, client) {
  if (!(await isGuildOperational(guildId))) return null;
  try {
    const db = getTenantDb(guildId);
    const [cfg] = await db('SELECT * FROM guild_config LIMIT 1');
    return { guildId, db, tm: createManager(db, client, guildId), config: cfg || {} };
  } catch { return null; }
}

// Continues the flow on a guild known by its id (states restored from Redis).
async function openTicketInGuild(user, content, attachments, guildId, client, subject, opts = {}) {
  const entry = await loadGuildEntry(guildId, client);
  if (!entry) return user.send({ embeds: [notInGuildEmbed()] }).catch(() => null);
  return openTicketForGuild(user, content, attachments, entry, client, subject, opts);
}

// One question of the form; an explanation (« info ») is written above the question that follows it
const asked = fields => fields.filter(f => f.type !== 'info');
async function askQuestion(user, fields, step, first = false) {
  const list = asked(fields), f = list[step], at = fields.indexOf(f);
  const before = fields.slice(step ? fields.indexOf(list[step - 1]) + 1 : 0, at).map(i => [`**${i.label}**`, i.help].filter(Boolean).join('\n')).join('\n\n');
  await user.send({ embeds: [(first ? intakeFormStartEmbed : intakeFormStepEmbed)(f.label, step + 1, list.length, { before, after: intake.questionText(f, t) })] }).catch(() => null);
}

// Starts intake form questioning sequence, returns true if form was triggered
async function checkIntakeForm(user, content, attachments, guildEntry, client, subject, fieldValues = null, confidential = false) {
  const { db, config } = guildEntry;
  if (!config.intake_form_enabled) return false;

  const form = await intake.formFor(db, subject).catch(() => null);
  const questions = form?.fields || [];
  if (!questions.some(q => q.type !== 'info')) return false;

  await store.setPending('intake', user.id, {
    guildId: guildEntry.guildId, content, attachments, subject, fieldValues, confidential,
    fields: questions.map(({ key, label, type, choices, required, help, placeholder, min_length, max_length }) => ({ key, label, type, choices, required, help, placeholder, min_length, max_length })), step: 0, answers: {},
  }, INTAKE_TTL_MS);

  await askQuestion(user, questions, 0, true);
  return true;
}

// Opens a new ticket on a guild. subject: null = not asked yet (the member is asked),
// '' = asked but none given (ticket opened without subject), otherwise the subject.
// opts.skipFaq: the member already saw the FAQ suggestions and chose to open a ticket.
async function openTicketForGuild(user, content, attachments, guildEntry, client, subject = null, opts = {}) {
  // From here the server is known: its language setting applies
  return inMemberLang(user.id, guildEntry.guildId, client, () => openTicketForGuildInLang(user, content, attachments, guildEntry, client, subject, opts));
}

async function openTicketForGuildInLang(user, content, attachments, guildEntry, client, subject, opts) {
  const { guildId, db, tm, config } = guildEntry;

  // Every entry point (DM, subject/guild buttons, timeouts) ends here, so the per-guild checks live here
  if (!(await isGuildOperational(guildId))) {
    await user.send({ embeds: [notInGuildEmbed()] }).catch(() => null);
    return;
  }
  if (await isBlacklistedIn(db, user.id)) {
    await user.send({ embeds: [blacklistedEmbed()] }).catch(() => null);
    return;
  }

  const maxPerDay = config.max_tickets_per_day ?? 3;
  const dailyCount = await tm.getDailyTicketCount(user.id);
  if (dailyCount >= maxPerDay) {
    await user.send({ embeds: [dailyLimitEmbed(maxPerDay)] }).catch(() => null);
    if (config.spam_alert_channel_id) {
      const alertCh = await fetchGuildChannel(client, guildId, config.spam_alert_channel_id);
      if (alertCh?.isTextBased()) {
        await alertCh.send(
          (await require('../utils/staffI18n').staffT(guildId, { client }))('spam.alert', { name: user.username, uid: user.id, n: dailyCount + 1, max: maxPerDay })
        ).catch(() => null);
      }
    }
    return;
  }

  // Ask the subject after the first message; if nobody answers, open the ticket without subject
  // Automatic FAQ: suggest answers before asking the subject (the member may not need a ticket)
  if (subject === null && config.faq_enabled && !opts.skipFaq) {
    const matches = await findFaqMatches(db, content);
    const kb = require('../utils/knowledgeBase');
    if (matches.some(m => m.visibility === 'public') && await kb.kbEnabled(db)) {
      for (const m of matches) if (m.visibility === 'public' && /^https?:\/\//.test(kb.kbUrl(guildId, m.id))) m.url = kb.kbUrl(guildId, m.id);
    }
    if (matches.length) {
      await db('UPDATE faq_entries SET shown_count = shown_count + 1 WHERE id IN (?)', [matches.map(m => m.id)]).catch(() => null);
      await store.setPending('faq', user.id, { guildId, content, attachments, entryIds: matches.map(m => m.id) }, PENDING_TTL_MS);
      const guildName = client.guilds.cache.get(guildId)?.name;
      await user.send({ embeds: [faqSuggestEmbed(guildName, matches)], components: faqButtons(matches) }).catch(() => null);
      return;
    }
  }

  if (subject === null) {
    // No answer within the TTL: the 'pending-expiry' job opens the ticket without subject
    const guildName = client.guilds.cache.get(guildId)?.name;
    const subjects = parseJsonField(config.ticket_subjects);
    if (subjects.length > 0) {
      // Categories first; a category with sub-categories asks for one of them next
      const tree = require('../utils/subjectTree');
      const shown = tree.roots(subjects);
      await store.setPending('subject', user.id, { guildId, content, attachments, subjects: shown, all: subjects }, PENDING_TTL_MS, { onExpire: true });
      await user.send({ embeds: [subjectSelectEmbed(guildName)], components: subjectButtons(shown, s => (tree.childrenOf(subjects, s).length ? `${s} ›` : s)) }).catch(() => null);
    } else {
      await store.setPending('subjectText', user.id, { guildId, content, attachments }, PENDING_TTL_MS, { onExpire: true });
      await user.send({ embeds: [subjectAskEmbed(guildName)], components: [require('../utils/components').confidentialRow()] }).catch(() => null);
    }
    return;
  }

  // Intake form check before creating the ticket
  // Custom fields (asked once, after the subject)
  if (!opts.fieldsDone) {
    const fields = await applicableFields(db, subject);
    if (fields.length) {
      await store.setPending('fields', user.id, { guildId, content, attachments, subject, fields, step: 0, values: {}, confidential: !!opts.confidential }, INTAKE_TTL_MS);
      await user.send({ embeds: [fieldQuestionEmbed(fields[0], 1, fields.length)] }).catch(() => null);
      return;
    }
  }

  // Intake form check before creating the ticket
  if (!opts.intakeDone) {
    const intakeHandled = await checkIntakeForm(user, content, attachments, { guildId, db, tm, config }, client, subject, opts.fieldValues || null, !!opts.confidential);
    if (intakeHandled) return;
  }

  let result;
  try {
    result = await tm.createTicket(user, content, attachments, subject || null, { forceNew: true, confidential: !!opts.confidential });
  } catch (err) {
    // « Salons uniquement » and no room left on the server: the member is told, the founders were alerted
    if (err.code !== 'TICKET_CAPACITY') throw err;
    await user.send({ embeds: [serverLimitEmbed()] }).catch(() => null);
    return;
  }
  if (result.created && opts.fieldValues) {
    await saveFieldValues(db, result.ticket.id, opts.fieldValues);
    // v12: the restricted fields stay out of the channel (seen by all the Discord staff)
    const lines = (await fieldsForTicket(db, result.ticket.id)).filter(f => f.value && !f.restricted).map(f => `**${f.label}** : ${f.value}`);
    if (lines.length) await result.channel?.send(`${(await require('../utils/staffI18n').staffT(guildId, { client }))('tm.memberInfo')}\n${lines.join('\n')}`.slice(0, 2000)).catch(() => null);
  }
  await tm.sendWelcomeDm(user, result.created, subject || null, result.ticket?.id);
  if (result.created) {
    broadcast('new_ticket', { id: result.ticket.id, ownerTag: user.username, subject: result.ticket.subject }, guildId);
  }
}

// "Autre sujet" button: the member will type the subject. Returns the pending state, or null if expired.
async function switchToTextSubject(user) {
  const state = await store.takePending('subject', user.id);
  if (!state) return null;
  const { guildId, content, attachments } = state;
  await store.setPending('subjectText', user.id, { guildId, content, attachments }, PENDING_TTL_MS, { onExpire: true });
  return state;
}

// Subject questions nobody answered: open those tickets without subject (job 'pending-expiry').
async function runPendingExpiry(client) {
  for (const { kind, userId, data } of await store.claimExpired()) {
    if (kind !== 'subject' && kind !== 'subjectText') continue;
    const user = await client.users.fetch(userId).catch(() => null);
    if (!user) continue;
    await openTicketInGuild(user, data.content, data.attachments, data.guildId, client, '')
      .catch(err => console.error('pending expiry:', err.message));
  }
}

// New ticket: pick the server (or ask which one), then openTicketForGuild asks the subject.
async function startNewTicket(user, content, attachments, client) {
  const memberGuilds = await findGuildsForUser(user.id, client);
  const candidateGuilds = [];
  for (const g of memberGuilds) if (!(await isBlacklistedIn(g.db, user.id).catch(() => false))) candidateGuilds.push(g);

  if (candidateGuilds.length === 0) {
    await user.send({ embeds: [memberGuilds.length ? blacklistedEmbed() : notInGuildEmbed()] }).catch(() => null);
    return;
  }
  if (candidateGuilds.length === 1) {
    await openTicketForGuild(user, content, attachments, candidateGuilds[0], client, null);
    return;
  }
  await store.setPending('guildSelect', user.id, {
    content, attachments, guilds: candidateGuilds.map(g => ({ guildId: g.guildId, name: g.discordGuild.name })),
  }, PENDING_TTL_MS);
  const menu = new StringSelectMenuBuilder()
    .setCustomId('guild_select')
    .setPlaceholder(t('serverSelect.placeholder'))
    .addOptions(candidateGuilds.slice(0, 25).map(g =>
      new StringSelectMenuOptionBuilder()
        .setLabel(g.discordGuild.name.slice(0, 100))
        .setValue(g.guildId)
        .setDescription(t('serverSelect.option'))
    ));
  await user.send({ embeds: [serverSelectEmbed()], components: [new ActionRowBuilder().addComponents(menu)] }).catch(() => null);
}

// Menu: one option per open ticket (server · #id — subject) + "new ticket". Discord takes 25 options: beyond 24
// tickets, the menu goes by pages (v23.1) and the message says which one is shown.
const ROUTE_ALL = 24, ROUTE_PAGE = 23;
function ticketRouteMessage(tickets, wanted = 0) {
  const pages = tickets.length <= ROUTE_ALL ? 1 : Math.ceil(tickets.length / ROUTE_PAGE);
  const page = Math.min(Math.max(Number(wanted) || 0, 0), pages - 1);
  const options = (pages === 1 ? tickets : tickets.slice(page * ROUTE_PAGE, (page + 1) * ROUTE_PAGE)).map(tk =>
    new StringSelectMenuOptionBuilder()
      .setLabel(`#${tk.ticketId} — ${tk.subject || t('route.noSubject')}`.slice(0, 100))
      .setValue(`t:${tk.guildId}:${tk.ticketId}`)
      .setDescription(`${tk.guildName || tk.guildId}${tk.participant ? t('route.participant') : ''}`.slice(0, 100))
      .setEmoji('🎫')
  );
  if (pages > 1) options.push(new StringSelectMenuOptionBuilder().setLabel(t('route.more')).setValue(`page:${(page + 1) % pages}`).setEmoji('➡️'));
  options.push(new StringSelectMenuOptionBuilder().setLabel(t('route.new')).setValue('new').setEmoji('➕'));
  const menu = new StringSelectMenuBuilder()
    .setCustomId('ticket_route')
    .setPlaceholder(t('route.placeholder'))
    .addOptions(options);
  const embed = ticketRouteEmbed(tickets.length);
  if (pages > 1) embed.setDescription([embed.data.description, t('route.page', { n: page + 1, total: pages })].filter(Boolean).join('\n\n'));
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(menu)] };
}

// Private message from a member (runs in the member's language, see utils/i18n.js).
async function handleDm(client, user, data) {
  const content = data.content?.trim() || '';
  const attachments = Array.isArray(data.attachments)
    ? data.attachments.map(a => ({ url: a.url, name: a.filename }))
    : [];

  if (!content && attachments.length === 0) {
    await user.send({ embeds: [emptyMessageEmbed()] }).catch(() => null);
    return;
  }

  // Remembered so that a later edit/deletion of this DM can be traced in the ticket
  await require('../utils/dmEdits').rememberDm(user.id, data.id, require('../utils/dmEdits').noteText(content, attachments)).catch(() => null);

  if (!(await allowBurst(`dm:${user.id}`, DM_MAX, DM_WINDOW_MS))) {
    if (await firstOverflow(`dm:${user.id}`)) {
      await user.send(t('flood')).catch(() => null);
    }
    return;
  }

  // New message while FAQ suggestions are shown: the member still needs help → open the ticket
  const faq = await store.takePending('faq', user.id);
  if (faq) {
    await openTicketInGuild(user, [faq.content, content].filter(Boolean).join('\n'), [...(faq.attachments || []), ...attachments], faq.guildId, client, null, { skipFaq: true });
    return;
  }

  // Answer to "what is the subject of your ticket?"
  if (await store.hasPending('subjectText', user.id)) {
    if (!content) {
      await user.send(t('subject.textOnly')).catch(() => null);
      return;
    }
    const state = await store.takePending('subjectText', user.id);
    if (state) {
      const subject = content.replace(/\s+/g, ' ').slice(0, 100);
      await openTicketInGuild(user, state.content, state.attachments, state.guildId, client, subject);
      return;
    }
  }

  // Intake form — step-by-step question reply
  // Custom fields — one answer per message, validated
  const fstate = await store.takePending('fields', user.id);
  if (fstate) {
    const field = fstate.fields[fstate.step];
    const parsed = parseFieldAnswer(field, content, [t('fields.skip'), 'passer', 'skip']);
    if (parsed.error) {
      const { expiresAt, ...rest } = fstate;
      await store.setPending('fields', user.id, rest, INTAKE_TTL_MS);
      await user.send(['number', 'empty'].includes(parsed.error) ? t(parsed.error === 'number' ? 'fields.number' : 'fields.empty') : { embeds: [fieldQuestionEmbed(field, fstate.step + 1, fstate.fields.length)] }).catch(() => null);
      return;
    }
    fstate.values[field.id] = parsed.value;
    fstate.step += 1;
    if (fstate.step < fstate.fields.length) {
      const { expiresAt, ...rest } = fstate;
      await store.setPending('fields', user.id, rest, INTAKE_TTL_MS);
      await user.send({ embeds: [fieldQuestionEmbed(fstate.fields[fstate.step], fstate.step + 1, fstate.fields.length)] }).catch(() => null);
    } else {
      await openTicketInGuild(user, fstate.content, fstate.attachments, fstate.guildId, client, fstate.subject ?? '',
        { skipFaq: true, fieldsDone: true, fieldValues: fstate.values, confidential: !!fstate.confidential });
    }
    return;
  }

  // Taken then stored back: two quick answers never count for the same question
  const state = await store.takePending('intake', user.id);
  if (state?.fields) {
    const { expiresAt, ...rest } = state;
    const list = asked(state.fields), field = list[state.step];
    const answers = { ...state.answers, [field.key]: intake.readMessage(field, content, attachments, t) };
    const checked = intake.check([field], answers);
    if (checked.error) { // the same question again, with what is wrong
      await store.setPending('intake', user.id, rest, INTAKE_TTL_MS);
      await user.send(`${t(intake.REASONS[checked.error.reason], { label: field.label, ...checked.error.params })}\n${intake.questionText(field, t)}`.trim().slice(0, 2000)).catch(() => null);
      return;
    }
    const next = { ...rest, answers, step: state.step + 1, attachments: [...(state.attachments || []), ...attachments] };
    if (next.step < list.length) {
      await store.setPending('intake', user.id, next, INTAKE_TTL_MS);
      await askQuestion(user, state.fields, next.step);
    } else {
      // All questions answered — build intake summary and open ticket
      const summary = intake.linesOf(state.fields, intake.check(state.fields, answers).value || []);
      const enrichedContent = `${state.content || ''}\n\n📋 **Formulaire d'intake :**\n${summary}`.trim();
      await openTicketInGuild(user, enrichedContent, next.attachments, state.guildId, client, state.subject ?? '',
        { skipFaq: true, fieldsDone: true, intakeDone: true, fieldValues: state.fieldValues || null, confidential: !!state.confidential });
    }
    return;
  }

  // Open tickets of the member (owner or participant), except on servers where they are blacklisted
  const allOpen = await findAllOpenTickets(user.id, client);
  const openTickets = [];
  for (const t of allOpen) if (!(await isBlacklistedIn(t.db, user.id).catch(() => false))) openTickets.push(t);

  // At least one open ticket: ask, for every message, which ticket it goes to (or a new ticket)
  if (openTickets.length) {
    const tickets = openTickets.map(({ guildId, guildName, ticket }) => ({ guildId, guildName, ticketId: ticket.id, subject: ticket.subject, participant: ticket.owner_id !== user.id }));
    await store.setPending('route', user.id, { content, attachments, tickets }, PENDING_TTL_MS);
    await user.send(ticketRouteMessage(tickets)).catch(() => null);
    return;
  }
  if (allOpen.length) {
    await user.send({ embeds: [blacklistedEmbed()] }).catch(() => null);
    return;
  }

  await startNewTicket(user, content, attachments, client);
}

module.exports = {
  name: 'raw',

  haKey: packet => (packet.t === 'MESSAGE_CREATE' && !packet.d.author?.bot ? `m:${packet.d.id}` : null), // utils/haActive.js
  async execute(client, packet) {
    try {
      if (packet.t !== 'MESSAGE_CREATE') return;
      const data = packet.d;
      if (data.author?.bot) return;

      // ── Message dans un salon de ticket (staff → note web) ──
      if (data.guild_id) {
        // Skip pending/suspended guilds (no tenant DB, or must stay inert)
        if (!(await isGuildOperational(data.guild_id))) return;
        const db = getTenantDb(data.guild_id);
        const tm = createManager(db, client, data.guild_id);
        const ticket = await tm.getOpenTicketByChannelId(data.channel_id);
        if (!ticket) return;

        const content = data.content?.trim() || '';
        const attachments = Array.isArray(data.attachments) && data.attachments.length > 0
          ? data.attachments.map(a => a.url).join('\n')
          : '';
        const written = [content, attachments].filter(Boolean).join('\n');
        if (!written) return;
        // v12: masked in the ticket when the space asks for it (the Discord message is the person's own)
        const secrets = require('../utils/ticketSecrets');
        const [{ text: noteContent, sealed }] = await secrets.hideOnArrival(db, written);

        const authorTag = data.member?.nick || data.author.username;
        const nr = await db(
          'INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, ?, ?, ?, "discord")',
          [ticket.id, data.author.id, authorTag, noteContent]
        );
        await secrets.keep(db, { ticketId: ticket.id, noteId: nr.insertId, sealed, author: { id: data.author.id, tag: authorTag } });
        broadcast('note', {
          ticketId: ticket.id,
          note: {
            id: nr.insertId,
            ticket_id: ticket.id,
            author_id: data.author.id,
            author_tag: authorTag,
            content: noteContent,
            source: 'discord',
            created_at: new Date(),
            ...(sealed.length ? { hidden: await secrets.hiddenOf(db, ticket.id, nr.insertId) } : {}),
          }
        }, data.guild_id);
        require('../utils/followers').notifyFollowers(db, data.guild_id, ticket, { kind: 'note', by: authorTag, byId: data.author.id, excerpt: noteContent }).catch(() => null);
        return;
      }

      // ── Message privé ──
      const user = await client.users.fetch(data.author.id).catch(() => null);
      if (!user) return;

      // Member's language (no server known yet: their Discord language when remembered)
      await inMemberLang(user.id, null, client, () => handleDm(client, user, data));
    } catch (error) {
      console.error('Erreur RAW handler:', error);
    }
  },

  openTicketForGuild,
  openTicketInGuild,
  runPendingExpiry,
  startNewTicket,
  ticketRouteMessage,
  switchToTextSubject,
};
