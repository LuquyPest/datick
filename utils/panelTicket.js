const { createManager } = require('./ticketManager');
const { broadcast } = require('./sse');
const { t } = require('./i18n');
const { MessageFlags } = require('discord.js');
const store = require('./pendingStore');
const intake = require('./intakeForms');

const RETRY_MS = 15 * 60 * 1000;
const gone = interaction => interaction.reply({ content: t('invalidButton'), flags: MessageFlags.Ephemeral });
const formOf = async (db, btn) => (btn.form_id ? (await intake.fieldsOf(db, btn.form_id).catch(() => [])).slice(0, intake.MAX_FIELDS) : []);
// The window asks the subject too, unless the button sets one or the form already fills it
const asksSubject = (btn, fields) => !btn.subject && fields.length < intake.MAX_FIELDS;

// A button of a panel was clicked, or its line picked in the list: the ticket opens, after the window if
// there is something to ask. Public: any member can.
async function choose(interaction, client, db, id, label) {
  const btn = await require('./panels').clickedButton(db, id, { messageId: interaction.message?.id, label }).catch(() => null);
  if (!btn) return gone(interaction);
  const fields = await formOf(db, btn), subject = asksSubject(btn, fields);
  if (!subject && !fields.length) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await openTicketFromPanel(interaction, client, db, btn, '', btn.subject || btn.label);
  } else await interaction.showModal(intake.modal(`panel_form_${btn.id}`, btn.label, fields, { subject }));
  // Discord keeps the line picked, which could then not be picked again: the list is put back
  if (interaction.isStringSelectMenu?.()) await interaction.message?.edit?.({ components: interaction.message.components }).catch(() => null);
}

async function again(interaction, client, db, id) {
  const [btn] = await db('SELECT * FROM panel_buttons WHERE id = ?', [id || 0]).catch(() => []);
  if (!btn) return gone(interaction);
  const kept = await store.getPending('panelform', interaction.user.id);
  const fields = await formOf(db, btn);
  return interaction.showModal(intake.modal(`panel_form_${btn.id}`, btn.label, fields, { subject: asksSubject(btn, fields), values: kept?.btnId === btn.id ? kept.values : {} }));
}

async function submit(interaction, client, db, id) {
  const [btn] = await db('SELECT * FROM panel_buttons WHERE id = ?', [id || 0]).catch(() => []);
  if (!btn) return gone(interaction);
  const fields = await formOf(db, btn);
  const typed = (() => { try { return interaction.fields.getTextInputValue('ticket_subject').trim(); } catch { return ''; } })();
  const { answers, files } = intake.readModal(fields, interaction.fields);
  const checked = intake.check(fields, answers);
  if (checked.error) {
    const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
    await store.setPending('panelform', interaction.user.id, { btnId: btn.id, values: { ...answers, ticket_subject: typed } }, RETRY_MS);
    return interaction.reply({
      content: t(intake.REASONS[checked.error.reason], { label: checked.error.label, ...checked.error.params }), flags: MessageFlags.Ephemeral,
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(`panel_fix_${btn.id}`).setLabel(t('form.fix')).setStyle(ButtonStyle.Primary))],
    });
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await store.takePending('panelform', interaction.user.id);
  await openTicketFromPanel(interaction, client, db, btn, intake.linesOf(fields, checked.value), btn.subject || typed || btn.label, files.map(a => ({ url: a.url, name: a.name })));
}

async function openTicketFromPanel(interaction, client, db, btn, formContent, subjectOverride = null, attachments = []) {
  const user = interaction.user;
  const guildId = interaction.guildId;

  const tm = createManager(db, client, guildId);

  // Daily limit check
  const dailyCount = await tm.getDailyTicketCount(user.id);
  const [cfg] = await db('SELECT max_tickets_per_day FROM guild_config LIMIT 1').catch(() => [{}]);
  const maxPerDay = cfg?.max_tickets_per_day ?? 3;
  if (dailyCount >= maxPerDay) {
    return interaction.editReply({ content: t('panel.dailyLimit', { max: maxPerDay }) });
  }

  // Blacklist check
  const [bl] = await db('SELECT id FROM blacklist WHERE user_id = ? AND (expires_at IS NULL OR expires_at > NOW())', [user.id]).catch(() => [null]);
  if (bl) return interaction.editReply({ content: t('panel.blacklisted') });

  const userObj = { id: user.id, username: user.username, tag: user.tag || user.username };
  const subject = (subjectOverride || btn.subject || '').replace(/\s+/g, ' ').trim().slice(0, 100) || null;

  let content = '';
  if (formContent) content = `${t('panel.form')}\n${formContent}`;

  try {
    // A member may have several tickets: a panel click always opens a new one (daily limit applies)
    const result = await tm.createTicket(userObj, content, attachments, subject, { forceNew: true });
    if (result.created) {
      broadcast('new_ticket', { id: result.ticket.id, ownerTag: user.username, subject: result.ticket.subject }, guildId);
      await tm.sendWelcomeDm(user, true, subject, result.ticket.id).catch(() => null);
      // The ticket channel is private to the staff: the member follows the ticket in DM
      await interaction.editReply({ content: t('panel.created', { id: result.ticket.id }) });
    } else {
      await interaction.editReply({ content: t('panel.exists', { id: result.ticket.id }) });
    }
  } catch (err) {
    if (err.code === 'TICKET_CAPACITY') return interaction.editReply({ content: t('panel.serverLimit') });
    console.error('[panelTicket] error:', err);
    await interaction.editReply({ content: t('panel.failed') });
  }
}

module.exports = { openTicketFromPanel, choose, again, submit };
