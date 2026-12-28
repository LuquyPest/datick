const { Events, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, MessageFlags } = require('discord.js');
const { getTenantDb } = require('../utils/tenantDb');
const { createManager } = require('../utils/ticketManager');
const { getActiveGuilds, isGuildOperational } = require('../utils/guildScan');
const { ensureSupport } = require('../utils/permissions');
const { takePending, getPending } = require('../utils/pendingStore');
const { t, inMemberLang, rememberLocale } = require('../utils/i18n');
const { hostTranscript, buildUrl } = require('../utils/transcriptServer');
const { closeConfirmationButtons, oldTicketsPaginationButtons } = require('../utils/components');
const { closeConfirmationEmbed, buildOldTicketsPageEmbed } = require('../utils/embeds');
const {
  sessionExpiredEmbed, relayedToTicketEmbed, subjectAskEmbed, choiceEmbed,
  ticketCreatingEmbed, ratingConfirmEmbed, ratingCommentEmbed, memberCloseConfirmEmbed, alreadyRatedEmbed,
  blacklistedEmbed,
} = require('../utils/dmEmbeds');
const { ratingCommentButton, memberCloseConfirmButtons } = require('../utils/components');
const ticketBar = require('../utils/ticketBar');
const memberTickets = require('../utils/memberTickets');

// « View this ticket », under what a click just did (private messages)
const viewRow = (ticketId, guildId) => new ActionRowBuilder().addComponents(memberTickets.openButton(ticketId, guildId));

// Open ticket owned by the member on an active guild (member close button).
async function findOpenOwnedTicket(ticketId, ownerId, guildId) {
  if (!ticketId || !guildId || !(await isGuildOperational(guildId))) return null;
  const db = getTenantDb(guildId);
  const [ticket] = await db("SELECT id, channel_id, subject FROM tickets WHERE id = ? AND owner_id = ? AND status = 'open'", [ticketId, ownerId]).catch(() => []);
  return ticket ? { db, ticket } : null;
}

async function findGuildForClosedTicket(ticketId, ownerId, guildId) {
  const guilds = await getActiveGuilds();
  for (const { guild_id } of guilds) {
    if (guildId && guild_id !== guildId) continue; // legacy buttons carry no guildId
    try {
      const db = getTenantDb(guild_id);
      const [ticket] = await db(
        'SELECT id, claimed_by, closed_by_id, closed_by_tag FROM tickets WHERE id = ? AND owner_id = ? AND status = "closed"',
        [ticketId, ownerId]
      );
      if (ticket) return { db, ticket, guildId: guild_id };
    } catch {}
  }
  return null;
}

// Server referenced by a member button (…_<ticketId>_<guildId>, or mt:…:<guildId>), when there is one.
function guildFromCustomId(customId) {
  const m = /[_:](\d{17,20})$/.exec(customId || '');
  return m ? m[1] : null;
}

module.exports = {
  name: Events.InteractionCreate,
  haKey: interaction => `i:${interaction.id}`, // utils/haActive.js
  haLive: true, // answered within 3 s or not at all
  // Member-facing replies use the member's language (utils/i18n.js); their Discord language is
  // remembered for later DMs, which carry no locale.
  async execute(client, interaction) {
    if (interaction.locale) rememberLocale(interaction.user?.id, interaction.locale).catch(() => {});
    const guildId = interaction.guildId || guildFromCustomId(interaction.customId);
    return inMemberLang(interaction.user?.id, guildId, client, () => handleInteraction(client, interaction));
  },
};

async function handleInteraction(client, interaction) {
    try {
      // Slash command option suggestions (/template, /merge)
      if (interaction.isAutocomplete?.()) {
        if (!interaction.guildId || !(await isGuildOperational(interaction.guildId))) return interaction.respond([]).catch(() => {});
        const command = client.commands?.get(interaction.commandName);
        if (!command?.autocomplete) return interaction.respond([]).catch(() => {});
        return command.autocomplete(client, interaction).catch(() => interaction.respond([]).catch(() => {}));
      }

      // Pending, suspended or maintenance guilds: the bot stays inert (commands, buttons, panels, modals)
      if (interaction.guildId && !(await isGuildOperational(interaction.guildId))) {
        if (interaction.isRepliable()) {
          const L = await require('../utils/staffI18n').forInteraction(interaction);
          await interaction.reply({ content: L('guildInactive'), flags: MessageFlags.Ephemeral }).catch(() => null);
        }
        return;
      }
      if (interaction.isChatInputCommand() && !interaction.guildId && !client.commands?.get(interaction.commandName)?.dm) {
        const { translate } = require('../utils/staffI18n');
        return interaction.reply({ content: translate(require('../utils/i18n').fromLocale(interaction.locale), 'guildOnly'), flags: MessageFlags.Ephemeral });
      }

      // Setup wizard (/setup): its buttons and select menus
      if ((interaction.isButton() || interaction.isAnySelectMenu?.()) && interaction.guildId && interaction.customId?.startsWith('setup:')) {
        return require('../commands/setup').handleComponent(client, interaction);
      }
      // The card of a ticket, for the team (v23.0): its buttons, their lists and their windows
      if (interaction.guildId && ticketBar.isOurs(interaction.customId)) return ticketBar.handle(client, interaction);

      // « My tickets », in private messages (v23.1): the list, the record of a ticket and its window
      if (memberTickets.isOurs(interaction.customId)) return memberTickets.handle(client, interaction);

      if (interaction.isButton()) {

        // ── Sujet (DM) ── configured subject, or « Autre sujet » to type it
        // Confidential request: the ticket opens visible to the founders only
        if (interaction.customId === 'subject_confidential') {
          const pending = await takePending('subject', interaction.user.id) || await takePending('subjectText', interaction.user.id);
          if (!pending) return interaction.reply({ embeds: [sessionExpiredEmbed()], flags: MessageFlags.Ephemeral });
          await interaction.update({ embeds: [ticketCreatingEmbed(null)], components: [] });
          const { openTicketInGuild } = require('./messageCreate');
          await openTicketInGuild(interaction.user, pending.content, pending.attachments, pending.guildId, client, t('confidential.subject'), { skipFaq: true, confidential: true });
          return;
        }
        if (interaction.customId === 'subject_other') {
          const { switchToTextSubject } = require('./messageCreate');
          const state = await switchToTextSubject(interaction.user);
          if (!state) return interaction.reply({ embeds: [sessionExpiredEmbed()], flags: MessageFlags.Ephemeral });
          const guildName = client.guilds.cache.get(state.guildId)?.name;
          return interaction.update({ embeds: [subjectAskEmbed(guildName)], components: [require('../utils/components').confidentialRow()] });
        }
        if (interaction.customId.startsWith('subject_')) {
          const { openTicketInGuild } = require('./messageCreate');
          const pending = await takePending('subject', interaction.user.id);
          const subject = pending?.subjects?.[parseInt(interaction.customId.slice('subject_'.length))];
          if (!pending || !subject) {
            return interaction.reply({ embeds: [sessionExpiredEmbed()], flags: MessageFlags.Ephemeral });
          }
          // A category with sub-categories: choose one of them (or the category itself)
          const tree = require('../utils/subjectTree');
          const children = !pending.parent ? tree.childrenOf(pending.all || [], subject) : [];
          if (children.length) {
            const next = [subject, ...children];
            await require('../utils/pendingStore').setPending('subject', interaction.user.id, { ...pending, subjects: next, parent: subject }, 10 * 60 * 1000, { onExpire: true });
            const { subjectSelectEmbed } = require('../utils/dmEmbeds');
            const guildName = client.guilds.cache.get(pending.guildId)?.name;
            return interaction.update({ embeds: [subjectSelectEmbed(guildName)], components: require('../utils/components').subjectButtons(next, (s, i) => (i === 0 ? t('subject.general', { subject }) : tree.leafOf(s))) });
          }
          await interaction.update({ embeds: [ticketCreatingEmbed(null)], components: [] });
          // openTicketForGuild handles the intake form before creating
          await openTicketInGuild(interaction.user, pending.content, pending.attachments, pending.guildId, client, subject);
          return;
        }

        // ── FAQ automatique (DM) ── solved, or open the ticket anyway
        if (interaction.customId === 'faq_continue' || interaction.customId.startsWith('faq_solved_')) {
          const faq = await takePending('faq', interaction.user.id);
          if (!faq) return interaction.update({ embeds: [sessionExpiredEmbed()], components: [] });
          if (interaction.customId === 'faq_continue') {
            await interaction.update({ embeds: [interaction.message?.embeds?.[0], choiceEmbed(t('faq.opening'))].filter(Boolean), components: [] });
            const { openTicketInGuild } = require('./messageCreate');
            await openTicketInGuild(interaction.user, faq.content, faq.attachments, faq.guildId, client, null, { skipFaq: true });
            return;
          }
          const entryId = parseInt(interaction.customId.slice('faq_solved_'.length));
          if (faq.entryIds.includes(entryId) && await isGuildOperational(faq.guildId)) {
            const db = getTenantDb(faq.guildId);
            await db('UPDATE faq_entries SET solved_count = solved_count + 1 WHERE id = ?', [entryId]).catch(() => null);
            const { recordEvent } = require('../utils/audit');
            await recordEvent(db, { actor: interaction.user, action: 'faq_solved', targetType: 'faq', targetId: entryId });
          }
          return interaction.update({ embeds: [interaction.message?.embeds?.[0], choiceEmbed(t('faq.great'))].filter(Boolean), components: [] });
        }

        // ── Notation (DM) ──
        if (interaction.customId.startsWith('rating_')) {
          const parts = interaction.customId.split('_');
          const rating = parseInt(parts[1]);
          const ticketId = parseInt(parts[2]);
          if (isNaN(rating) || rating < 1 || rating > 5 || isNaN(ticketId)) {
            return interaction.reply({ content: t('invalidInteraction'), flags: MessageFlags.Ephemeral });
          }
          const found = await findGuildForClosedTicket(ticketId, interaction.user.id, parts[3]);
          if (!found) {
            return interaction.reply({ content: t('rating.cannot'), flags: MessageFlags.Ephemeral });
          }
          const { db, ticket, guildId } = found;
          const [existing] = await db(
            'SELECT id FROM ticket_ratings WHERE ticket_id = ? AND owner_id = ?',
            [ticketId, interaction.user.id]
          );
          if (existing) {
            return interaction.update({ embeds: [alreadyRatedEmbed()], components: [] });
          }
          // Credit the staff member who handled the ticket: the claimer, else whoever closed it
          const closedById = ticket.claimed_by || ticket.closed_by_id || null;
          const closedByUser = closedById ? await client.users.fetch(closedById).catch(() => null) : null;
          const closedByTag = closedByUser?.username || ticket.closed_by_tag || closedById;
          const tm = createManager(db, client, guildId);
          try { await tm.saveRating(ticketId, interaction.user.id, closedById, rating, closedByTag); } catch (e) {
            if (e.code !== 'ER_DUP_ENTRY') throw e; // two clicks at the same moment: the first one counts
            return interaction.update({ embeds: [alreadyRatedEmbed()], components: [] });
          }
          return interaction.update({ embeds: [ratingConfirmEmbed(rating)], components: [ratingCommentButton(ticketId, guildId), viewRow(ticketId, guildId)] });
        }

        // ── Commentaire de satisfaction (DM) ── button → modal
        if (interaction.customId.startsWith('ratecomment_')) {
          const [, ticketId, guildId] = interaction.customId.split('_');
          const modal = new ModalBuilder()
            .setCustomId(`ratecomment_modal_${ticketId}_${guildId}`)
            .setTitle(t('rating.modalTitle'))
            .addComponents(new ActionRowBuilder().addComponents(
              new TextInputBuilder().setCustomId('comment').setLabel(t('rating.modalLabel')).setStyle(TextInputStyle.Paragraph)
                .setRequired(true).setMinLength(2).setMaxLength(1000).setPlaceholder(t('rating.modalPlaceholder'))
            ));
          return interaction.showModal(modal);
        }

        // ── Solution proposée (DM, demandeur) : « C'est résolu » ferme, « Pas encore » reprend (utils/resolution.js) ──
        if (interaction.customId.startsWith('resok_') || interaction.customId.startsWith('resno_')) {
          const accept = interaction.customId.startsWith('resok_');
          const [, ticketId, guildId] = interaction.customId.split('_');
          const done = text => interaction.update({ embeds: [choiceEmbed(text)], components: [viewRow(ticketId, guildId)] });
          if (!(await isGuildOperational(guildId))) return done(t('resolution.expired'));
          const db = getTenantDb(guildId);
          // The owner or a participant of the ticket, which still waits for a confirmation
          const [ticket] = await db(`SELECT * FROM tickets WHERE id = ? AND status = 'open' AND resolved_at IS NOT NULL
            AND (owner_id = ? OR id IN (SELECT ticket_id FROM ticket_participants WHERE user_id = ?))`, [parseInt(ticketId), interaction.user.id, interaction.user.id]);
          if (!ticket) return done(t('resolution.expired'));
          const by = { id: interaction.user.id, tag: interaction.user.username, username: interaction.user.username, source: 'discord' };
          const res = require('../utils/resolution');
          if (accept) {
            await done(t('resolution.accepted', { id: ticket.id }));
            await res.acceptResolution({ db, client, guildId, ticket, by }).catch(e => console.error('résolution: acceptation', e.message));
          } else {
            await res.reopenResolution({ db, guildId, ticket, by });
            await done(t('resolution.refused', { id: ticket.id }));
          }
          return;
        }

        // ── Rouvrir mon ticket (DM, propriétaire, quelques jours après la fermeture) ──
        if (interaction.customId.startsWith('memberreopen_')) {
          const [, ticketId, guildId] = interaction.customId.split('_');
          const expired = () => interaction.update({ embeds: [choiceEmbed(t('reopen.expired'))], components: [viewRow(ticketId, guildId)] });
          if (!(await isGuildOperational(guildId))) return expired();
          const db = getTenantDb(guildId);
          const ticket = await memberTickets.reopenable(db, parseInt(ticketId), interaction.user.id);
          if (!ticket) return expired();
          const { isBlacklistedIn } = require('../utils/guildScan');
          if (await isBlacklistedIn(db, interaction.user.id)) return interaction.update({ embeds: [blacklistedEmbed()], components: [] });
          await interaction.update({ embeds: [choiceEmbed(t('reopen.done', { id: ticket.id }))], components: [viewRow(ticketId, guildId)] });
          // Two clicks at the same moment reopen once, and are written once in the ticket
          const once = `mtreopen:${guildId}:${ticket.id}:${new Date(ticket.closed_at).getTime()}`, redis = require('../utils/redis').getRedis();
          if (!(await redis.set(once, '1', 'EX', 120, 'NX'))) return;
          const tm = createManager(db, client, guildId);
          const member = { id: interaction.user.id, tag: interaction.user.username, username: interaction.user.username, source: 'discord', member: true, reason: 'Rouvert par le membre' };
          try { await tm.reopenTicket(ticket, member); } catch (e) { await redis.del(once).catch(() => null); throw e; }
          await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, ?, ?, '🔄 Ticket rouvert par le membre.', 'system')",
            [ticket.id, interaction.user.id, interaction.user.username]).catch(() => null);
          const { broadcast } = require('../utils/sse');
          broadcast('ticket', { id: ticket.id, status: 'open' }, guildId);
          return;
        }

        // ── Mes tickets (DM) ──
        if (interaction.customId === 'my_tickets') {
          return interaction.reply({ ...(await memberTickets.myTickets(interaction.user, client)), flags: MessageFlags.Ephemeral });
        }

        // ── Fermer mon ticket (DM, propriétaire du ticket) ──
        if (interaction.customId === 'memberclose_cancel') {
          return interaction.update({ embeds: [choiceEmbed(t('close.cancelled'))], components: [] });
        }
        if (interaction.customId.startsWith('memberclose_')) {
          const confirm = interaction.customId.startsWith('memberclose_confirm_');
          const [ticketId, guildId] = interaction.customId.split('_').slice(confirm ? 2 : 1);
          const found = await findOpenOwnedTicket(parseInt(ticketId), interaction.user.id, guildId);
          if (!found) {
            const payload = { content: t('close.already'), embeds: [], components: [] };
            return confirm ? interaction.update(payload) : interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
          }
          if (!confirm) {
            return interaction.reply({ embeds: [memberCloseConfirmEmbed(found.ticket)], components: [memberCloseConfirmButtons(found.ticket.id, guildId)], flags: MessageFlags.Ephemeral });
          }
          const channel = await require('../utils/virtualChannel').ticketChannel(client, found.db, found.ticket);
          if (!channel) return interaction.update({ content: t('close.unavailable'), embeds: [], components: [] });
          await interaction.update({ embeds: [choiceEmbed(t('close.closing', { id: found.ticket.id }))], components: [viewRow(ticketId, guildId)] });
          const tm = createManager(found.db, client, guildId);
          await tm.closeTicketWithTranscript(channel, {
            id: interaction.user.id, tag: interaction.user.username, username: interaction.user.username,
            source: 'discord', member: true, reason: 'Fermé par le membre',
          });
          return;
        }

        // ── Boutons en contexte serveur ──
        if (!interaction.guild) return;
        const db = getTenantDb(interaction.guildId);
        const tm = createManager(db, client, interaction.guildId);

        // ── Bouton panel (guild) ──
        // Public: any member can open a ticket from a panel, so this runs before ensureSupport.
        if (interaction.customId.startsWith('panel_btn_')) {
          return require('../utils/panelTicket').choose(interaction, client, db, parseInt(interaction.customId.slice('panel_btn_'.length)), interaction.component?.label);
        }
        // An answer was refused: the window again, with what was written
        if (interaction.customId.startsWith('panel_fix_')) return require('../utils/panelTicket').again(interaction, client, db, parseInt(interaction.customId.slice('panel_fix_'.length)));

        // Staff buttons: same grade permissions as the matching commands
        const buttonPermission = interaction.customId === 'ticket_transcript' ? 'view_transcripts'
          : interaction.customId.startsWith('ticket_close_with_transcript') ? 'close_ticket'
          : 'view_tickets';
        if (!(await ensureSupport(interaction, client, db, buttonPermission))) return;
        const L = await require('../utils/staffI18n').forInteraction(interaction);

        if (interaction.customId.startsWith('oldtickets_')) {
          const parts = interaction.customId.split('_');
          const action = parts[1];
          const userId = parts[2];
          const currentPage = Number(parts[3]) || 0;
          const tickets = await tm.getOldTicketsByUserId(userId, interaction.user.id);
          if (!tickets.length) {
            return interaction.reply({ content: L('oldtickets.empty'), flags: MessageFlags.Ephemeral });
          }
          let newPage = currentPage;
          if (action === 'prev') newPage -= 1;
          if (action === 'next') newPage += 1;
          const { embed, totalPages, safePage } = buildOldTicketsPageEmbed(userId, tickets, newPage, 5, L);
          return interaction.update({ embeds: [embed], components: [oldTicketsPaginationButtons(userId, safePage, totalPages, L)] });
        }

        const ticket = await tm.getOpenTicketByChannelId(interaction.channelId);
        if (!ticket) {
          return interaction.reply({ content: L('notTicket'), flags: MessageFlags.Ephemeral });
        }

        if (interaction.customId === 'ticket_transcript') {
          await interaction.deferReply({ flags: MessageFlags.Ephemeral });
          const saved = await tm.saveTranscriptSnapshot(interaction.channel, interaction.user);
          if (!saved) {
            return interaction.editReply({ content: L('transcript.failed') });
          }
          const token = await hostTranscript(saved.html);
          const url = buildUrl(client.config.webServerBaseUrl, token);
          return interaction.editReply({ content: L('transcript.saved', { id: saved.transcriptId, url }) });
        }

        if (interaction.customId === 'ticket_close_with_transcript') {
          return interaction.reply({ embeds: [closeConfirmationEmbed(L)], components: [closeConfirmationButtons(L)], flags: MessageFlags.Ephemeral });
        }

        if (interaction.customId === 'ticket_close_with_transcript_confirm') {
          await interaction.update({ content: L('close.running'), embeds: [], components: [] });
          await tm.closeTicketWithTranscript(interaction.channel, interaction.user);
          return;
        }

        if (interaction.customId === 'ticket_close_with_transcript_cancel') {
          return interaction.update({ content: L('close.cancelled'), embeds: [], components: [] });
        }
      }

      // ── Panel en liste déroulante (v16.2) ── the value is the number of its button
      if (interaction.isStringSelectMenu() && interaction.guildId && interaction.customId.startsWith('panel_select_')) {
        const value = interaction.values[0];
        return require('../utils/panelTicket').choose(interaction, client, getTenantDb(interaction.guildId), parseInt(value), interaction.component?.options?.find(o => o.value === value)?.label);
      }

      // ── Choix du ticket pour un message privé (DM) ── existing ticket or a new one
      if (interaction.isStringSelectMenu() && interaction.customId === 'ticket_route') {
        const { startNewTicket, ticketRouteMessage } = require('./messageCreate');
        const value = interaction.values[0];
        // Another page of the menu: the message keeps waiting for its ticket
        const pending = value.startsWith('page:') ? await getPending('route', interaction.user.id) : await takePending('route', interaction.user.id);
        if (!pending) return interaction.update({ embeds: [sessionExpiredEmbed()], components: [] });
        if (value.startsWith('page:')) return interaction.update(ticketRouteMessage(pending.tickets, value.slice(5)));

        if (value === 'new') {
          await interaction.update({ embeds: [choiceEmbed(t('newTicketChosen'))], components: [] });
          await startNewTicket(interaction.user, pending.content, pending.attachments, client);
          return;
        }
        const [, guildId, ticketId] = value.split(':');
        const entry = pending.tickets.find(t => t.guildId === guildId && String(t.ticketId) === ticketId);
        if (!entry) return interaction.update({ content: t('ticketInvalid'), embeds: [], components: [] });
        const sent = await memberTickets.deliver(client, interaction.user, { guildId, ticketId: entry.ticketId, content: pending.content, attachments: pending.attachments });
        if (sent.why) return interaction.update({ content: t(sent.why), embeds: [], components: [] });
        await interaction.update({ embeds: [relayedToTicketEmbed(sent.guildName, sent.ticket)], components: [viewRow(ticketId, guildId)] });
        return;
      }

      // ── Sélection de serveur pour un nouveau ticket (DM) ──
      if (interaction.isStringSelectMenu() && interaction.customId === 'guild_select') {
        const guildId = interaction.values[0];
        const { openTicketInGuild } = require('./messageCreate');
        const pending = await takePending('guildSelect', interaction.user.id);
        if (!pending) {
          return interaction.update({ embeds: [sessionExpiredEmbed()], components: [] });
        }
        const choice = pending.guilds.find(g => g.guildId === guildId);
        if (!choice) return interaction.update({ content: t('serverInvalid'), components: [] });
        await interaction.update({ embeds: [choiceEmbed(t('serverChosen', { guild: choice.name || guildId }))], components: [] });
        await openTicketInGuild(interaction.user, pending.content, pending.attachments, guildId, client, null);
        return;
      }

      // ── Soumission de formulaire panel (modal) ──
      if (interaction.isModalSubmit() && interaction.customId.startsWith('ratecomment_modal_')) {
        const [ticketId, guildId] = interaction.customId.split('_').slice(2);
        const found = await findGuildForClosedTicket(parseInt(ticketId), interaction.user.id, guildId);
        const comment = interaction.fields.getTextInputValue('comment').trim().slice(0, 1000);
        if (!found || !comment) return interaction.reply({ content: t('rating.commentError'), flags: MessageFlags.Ephemeral });
        const [rating] = await found.db('SELECT rating FROM ticket_ratings WHERE ticket_id = ? AND owner_id = ?', [found.ticket.id, interaction.user.id]);
        const saved = rating && await createManager(found.db, client, found.guildId).saveRatingComment(found.ticket.id, interaction.user.id, comment);
        if (!saved) return interaction.reply({ content: t('rating.commentSaved'), flags: MessageFlags.Ephemeral });
        return interaction.update({ embeds: [ratingCommentEmbed(rating.rating, comment)], components: [] });
      }

      if (interaction.isModalSubmit() && interaction.customId.startsWith('panel_form_')) {
        return require('../utils/panelTicket').submit(interaction, client, getTenantDb(interaction.guildId), parseInt(interaction.customId.slice('panel_form_'.length)));
      }

      if (interaction.isModalSubmit() && require('../commands/createTicketFromMessage').isModal(interaction.customId)) {
        return require('../commands/createTicketFromMessage').handleModal(client, interaction);
      }

      if (!interaction.isChatInputCommand() && !interaction.isMessageContextMenuCommand()) return;
      const command = client.commands.get(interaction.commandName);
      if (!command) return;
      await command.execute(client, interaction);
    } catch (error) {
      console.error('Erreur interactionCreate:', error);
      if (interaction.replied || interaction.deferred) {
        await interaction.followUp({ content: t('error'), flags: MessageFlags.Ephemeral }).catch(() => null);
      } else {
        await interaction.reply({ content: t('error'), flags: MessageFlags.Ephemeral }).catch(() => null);
      }
    }
}
