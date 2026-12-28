const { EmbedBuilder, escapeMarkdown } = require('discord.js');

const fr = Object.assign((key, vars) => require('./staffI18n').translate('fr', key, vars), { locale: 'fr-FR' });

// /oldtickets: the closed tickets of a person, in the language of whoever asks (L: utils/staffI18n.js)
function buildOldTicketsPageEmbed(userId, tickets, page = 0, pageSize = 5, L = fr) {
  const totalPages = Math.max(1, Math.ceil(tickets.length / pageSize));
  const safePage = Math.min(Math.max(page, 0), totalPages - 1);
  const start = safePage * pageSize;
  const date = d => new Date(d).toLocaleString(L.locale, { dateStyle: 'medium', timeStyle: 'short' });

  const embed = new EmbedBuilder()
    .setTitle(L('old.title'))
    .setDescription(L('old.user', { user: userId }))
    .setFooter({ text: L('bar.page', { n: safePage + 1, total: totalPages }) })
    .setTimestamp();
  for (const ticket of tickets.slice(start, start + pageSize)) {
    embed.addFields({
      name: `#${ticket.id} · ${ticket.subject || L('notSet')}`.slice(0, 256),
      value: [
        L('old.opened', { when: date(ticket.created_at) }),
        ticket.closed_at && L('old.closed', { when: date(ticket.closed_at), by: escapeMarkdown(ticket.closed_by_tag || '—') }),
        ticket.transcript_ids && L('old.transcripts', { list: ticket.transcript_ids }),
      ].filter(Boolean).join('\n').slice(0, 1024),
      inline: false
    });
  }
  return { embed, totalPages, safePage };
}

function closeConfirmationEmbed(L = fr) {
  return new EmbedBuilder()
    .setTitle(L('close.confirmTitle'))
    .setDescription(L('close.confirmBody'))
    .setTimestamp();
}

module.exports = {
  buildOldTicketsPageEmbed,
  closeConfirmationEmbed
};
