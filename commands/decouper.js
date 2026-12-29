// /decouper (v11): the last messages of the requester become a new ticket of the same requester,
// as the « Découper » window of the dashboard (utils/ticketSplit.js); same rights as /merge
const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { getTenantDb } = require('../utils/tenantDb');
const { createManager } = require('../utils/ticketManager');
const { ensureSupport, staffPermissionChecker } = require('../utils/permissions');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('decouper')
    .setDescription('Fait un nouveau ticket des derniers messages du demandeur')
    .addStringOption(o => o.setName('sujet').setDescription('Sujet du nouveau ticket').setRequired(true).setMaxLength(100))
    .addIntegerOption(o => o.setName('messages').setDescription('Nombre de ses derniers messages à reprendre (1 par défaut)').setMinValue(1).setMaxValue(20)),

  async execute(client, interaction) {
    const L = await require('../utils/staffI18n').forInteraction(interaction);
    const db = getTenantDb(interaction.guildId);
    if (!(await ensureSupport(interaction, client, db, 'close_ticket'))) return;
    const can = await staffPermissionChecker(db, interaction.user.id);
    if (!can('reply_ticket')) return interaction.reply({ content: L('perm.grade', { perm: L('perm.reply_ticket') }), flags: MessageFlags.Ephemeral });
    const [ticket] = await db("SELECT * FROM tickets WHERE channel_id = ? AND status = 'open'", [interaction.channelId]);
    if (!ticket) return interaction.reply({ content: L('notTicket'), flags: MessageFlags.Ephemeral });
    const n = interaction.options.getInteger('messages') || 1;
    const notes = await db("SELECT id FROM ticket_notes WHERE ticket_id = ? AND source = 'user' AND author_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT ?", [ticket.id, ticket.owner_id, n]);
    if (!notes.length) return interaction.reply({ content: L('split.noMessage'), flags: MessageFlags.Ephemeral });
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const r = await require('../utils/ticketSplit').splitTicket({
      db, client, guildId: interaction.guildId, tm: createManager(db, client, interaction.guildId), source: ticket,
      subject: interaction.options.getString('sujet', true), noteIds: notes.map(x => x.id),
      byUser: { id: interaction.user.id, username: interaction.user.username, tag: interaction.user.tag || interaction.user.username, source: 'discord' },
      staffL: () => require('../utils/staffI18n').staffT(interaction.guildId, { client }),
    });
    return interaction.editReply({ content: r.ok ? L('split.made', { id: r.ticket.id, n: r.copied }) : require('../utils/staffErrors').refusal(L, r.error) });
  },
};
