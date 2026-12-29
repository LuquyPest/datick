// « Mes tickets » in private messages (command /mestickets, button on every message about a ticket). v23.1: the list
// by pages — open tickets, then those closed lately — and the record of a ticket: where it stands, the last messages
// its requester may read, and what they may do. Each step reads the ticket again: an old button never does more
// than the person may do now, and says why when it does nothing.
//
// What is shown comes from utils/memberPortal.js memberTicket, as in the member space on the web: never an internal
// note, a restricted field or a ticket the person has left. Closing, confirming, reopening and rating keep the
// buttons they always had (events/interactionCreate.js).
//
// Ids: « mt:<step>[:<ticket>…]:<space> », the space last so that the texts are in its language (guildFromCustomId).
const crypto = require('crypto');
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ModalBuilder, LabelBuilder, TextInputBuilder, TextInputStyle, FileUploadBuilder, MessageFlags,
} = require('discord.js');
const { getActiveGuilds, isGuildOperational, isBlacklistedIn } = require('./guildScan');
const { getTenantDb } = require('./tenantDb');
const { t, inMemberLang } = require('./i18n');

const PAGE = 8;
const CLOSED_DAYS = 30;
const LAST = 5; // messages shown on a record
const FILES = 5;
const isOurs = customId => /^mt:/.test(customId || '');
const stamp = d => `<t:${Math.floor(new Date(d).getTime() / 1000)}:R>`;
const cut = (s, n) => { const x = String(s ?? ''); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };
const row = (...c) => new ActionRowBuilder().addComponents(...c);
const button = (id, label, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(id).setLabel(cut(label, 80)).setStyle(style);
const line = text => ({ embeds: [new EmbedBuilder().setColor(0x4e5058).setDescription(cut(text, 4096))] });
const backButton = () => button('mt:list:0', t('myTickets'));
const openButton = (ticketId, guildId) => button(`mt:open:${ticketId}:${guildId}`, t('desk.open'));

// Where a ticket stands, in the words of its requester (stage: the built-in status it behaves like)
function memberStatus(ticket, assigned) {
  if (ticket.status === 'closed') return t('desk.closed', { when: stamp(ticket.closed_at || ticket.created_at) });
  if (ticket.resolved_at) return t('desk.confirm');
  if (ticket.stage === 'waiting') return t('status.waiting');
  if (ticket.stage === 'in_progress') return t('status.inProgress');
  return assigned ? t('status.assigned') : t('status.received');
}

// ── The list ──
async function collect(userId) {
  const out = [], { STAGE_KIND } = require('./memberPortal');
  for (const { guild_id, guild_name } of await getActiveGuilds()) {
    const rows = await getTenantDb(guild_id)(
      `SELECT t.id, t.subject, t.status, ${STAGE_KIND} AS stage, t.owner_id, t.created_at, t.closed_at, t.last_message_at, t.resolved_at,
              EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = t.id) AS assigned
       FROM tickets t WHERE (t.owner_id = ? OR t.id IN (SELECT ticket_id FROM ticket_participants WHERE user_id = ?)) AND t.deleted_at IS NULL
         AND (t.status = 'open' OR (t.status = 'closed' AND t.merged_into IS NULL AND t.closed_at >= NOW() - INTERVAL ? DAY))`,
      [userId, userId, CLOSED_DAYS]).catch(() => []);
    for (const ticket of rows) out.push({ ticket, guildId: guild_id, guildName: guild_name || guild_id });
  }
  const at = x => new Date(x.ticket.status === 'open' ? x.ticket.last_message_at || x.ticket.created_at : x.ticket.closed_at).getTime();
  return out.sort((a, b) => (b.ticket.status === 'open') - (a.ticket.status === 'open') || at(b) - at(a));
}

async function myTickets(user, client, wanted = 0) {
  const all = await collect(user.id), portal = require('./memberPortal').portalUrl();
  const embed = new EmbedBuilder().setColor(0x5865f2).setTitle(t('myTickets')).setTimestamp();
  if (!all.length) return { embeds: [embed.setDescription([t('myTickets.none'), portal && t('portal.list', { url: portal })].filter(Boolean).join('\n\n'))], components: [] };
  const pages = Math.ceil(all.length / PAGE), page = Math.min(Math.max(Number(wanted) || 0, 0), pages - 1), shown = all.slice(page * PAGE, (page + 1) * PAGE);
  const open = all.filter(x => x.ticket.status === 'open').length;
  embed.setDescription([t('desk.count', { open, closed: all.length - open, days: CLOSED_DAYS }), portal && t('portal.list', { url: portal })].filter(Boolean).join('\n'));
  const names = [];
  for (const { ticket, guildName } of shown) {
    const status = memberStatus(ticket, Number(ticket.assigned) > 0), mine = ticket.owner_id === user.id ? '' : t('route.participant');
    names.push(status);
    embed.addFields({
      name: cut(`${guildName} · #${ticket.id} — ${ticket.subject || t('route.noSubject')}`, 256),
      value: `${status}${ticket.status === 'open' ? `\n${t('myTickets.last', { when: ticket.last_message_at ? stamp(ticket.last_message_at) : '—' })}` : ''}${mine}`,
    });
  }
  embed.setFooter({ text: [pages > 1 && t('desk.page', { n: page + 1, total: pages }), t('myTickets.footer')].filter(Boolean).join(' · ') });
  const menu = new StringSelectMenuBuilder().setCustomId('mt:pick').setPlaceholder(cut(t('desk.pick'), 150)).addOptions(shown.map(({ ticket, guildId, guildName }, i) => ({
    label: cut(`#${ticket.id} — ${ticket.subject || t('route.noSubject')}`, 100), value: `${ticket.id}:${guildId}`,
    description: cut(`${guildName} · ${ticket.status === 'closed' ? t('desk.closedShort') : names[i]}`, 100), emoji: ticket.status === 'open' ? '🎫' : '🔒',
  })));
  return { embeds: [embed], components: [row(menu), ...(pages > 1 ? [row(
    button(`mt:list:${page - 1}`, `◀ ${t('desk.prev')}`).setDisabled(page <= 0),
    button(`mt:list:${page + 1}`, `${t('desk.next')} ▶`).setDisabled(page >= pages - 1),
  )] : [])] };
}

// ── The record of a ticket ──
// A file is named, not linked: the address of a file sent on Discord stops working after a while
const readable = text => String(text || '').replace(/https?:\/\/(?:cdn|media)\.discordapp\.(?:com|net)\/\S*?\/([^/\s?]+)(?:\?\S*)?/g, '📎 $1').trim();
const quoted = text => cut(readable(text), 600).split('\n').map(l => `> ${l}`).join('\n');

// The requester's ticket closed since few enough days to be reopened, or null (same rule for the button and its click)
async function reopenable(db, ticketId, userId) {
  const [cfg] = await db('SELECT member_reopen_days FROM guild_config WHERE id = 1');
  const days = Number(cfg?.member_reopen_days ?? 7);
  if (!(days > 0)) return null;
  const [ticket] = await db(`SELECT * FROM tickets WHERE id = ? AND owner_id = ? AND status = 'closed' AND merged_into IS NULL
    AND closed_at >= DATE_SUB(NOW(), INTERVAL ? DAY)`, [ticketId, userId, days]);
  return ticket || null;
}
// The survey of the space was sent for this ticket and nobody answered it yet
async function toRate(db, ticketId, userId) {
  if ((await require('./surveys').settings(db)).mode !== 'builtin') return false;
  const [r] = await db(`SELECT 1 AS x FROM survey_requests s JOIN tickets t ON t.id = s.ticket_id WHERE s.ticket_id = ? AND t.owner_id = ? AND t.status = 'closed'
    AND s.sent_at IS NOT NULL AND s.answered_at IS NULL AND s.expires_at > NOW() AND NOT EXISTS (SELECT 1 FROM ticket_ratings r WHERE r.ticket_id = t.id AND r.owner_id = t.owner_id) LIMIT 1`, [ticketId, userId]);
  return !!r;
}

async function seen(user, guildId, ticketId, client) {
  if (!(await isGuildOperational(guildId))) return null;
  // follow: the private messages work even when the space has no member space on the web
  return require('./memberPortal').memberTicket({ id: user.id, follow: true }, guildId, Number(ticketId), client);
}

// notice: what just happened, said above. → the message to show
async function record(user, guildId, ticketId, client, notice = '') {
  const data = await seen(user, guildId, ticketId, client);
  if (!data) return { ...line([notice, t('desk.gone')].filter(Boolean).join('\n\n')), components: [row(backButton())] };
  const { ticket, guild } = data, db = getTenantDb(guildId), components = require('./components');
  const open = ticket.status === 'open', owner = !ticket.participant, blocked = await isBlacklistedIn(db, user.id);
  const talk = data.messages.filter(m => m.kind !== 'event' && !m.deleted), last = talk.slice(-LAST);
  const web = await require('./memberPortal').ticketWebUrl(guildId, ticket.id).catch(() => null);
  const who = m => (m.kind === 'me' ? t('desk.you') : m.author || t(m.kind === 'staff' ? 'desk.support' : 'portal.member'));
  const said = last.map(m => `**${who(m)}** · ${stamp(m.created_at)}\n${quoted(m.content) || '> —'}`);
  // What was just said (a text given back) takes its place first: Discord refuses a description over 4096 characters
  while (said.join('\n\n').length > Math.min(3200, 3900 - notice.length)) said.shift();
  const older = talk.length - said.length;
  const rate = !open && owner && await toRate(db, ticket.id, user.id);
  const embed = new EmbedBuilder().setColor(open ? 0x5865f2 : 0x4e5058).setAuthor({ name: cut(guild.name, 256) })
    .setTitle(cut(`#${ticket.id} — ${ticket.subject || t('route.noSubject')}`, 256))
    .setDescription([notice, older > 0 && `_${t('desk.older', { n: older })}_`, said.join('\n\n') || `_${t('portal.noMessages')}_`].filter(Boolean).join('\n\n'))
    .addFields({ name: t('desk.status'), value: `${memberStatus(ticket, ticket.assigned)}${owner ? '' : t('route.participant')}`, inline: true }, { name: t('desk.opened'), value: stamp(ticket.created_at), inline: true });
  if (rate) embed.addFields({ name: t('desk.rate'), value: t('rating.ask') });
  if (blocked) embed.addFields({ name: '\u200b', value: t('portal.blocked') });
  const actions = [
    ...(open && !blocked ? [button(`mt:reply:${ticket.id}:${guildId}`, t('desk.reply'), ButtonStyle.Primary)] : []),
    ...(open && owner ? [button(`memberclose_${ticket.id}_${guildId}`, t('close.button'))] : []),
    ...(!open && owner && !blocked && await reopenable(db, ticket.id, user.id) ? [components.memberReopenButton(ticket.id, guildId).components[0]] : []),
    backButton(),
    ...(web ? [new ButtonBuilder().setLabel(t('portal.view')).setStyle(ButtonStyle.Link).setURL(web)] : []),
  ];
  return { embeds: [embed], components: [...(open && ticket.resolved_at ? [components.resolutionButtons(ticket.id, guildId)] : []), ...(rate ? [components.ratingButtons(ticket.id, guildId)] : []), row(...actions)] };
}

// ── A message to one ticket ──
// Used by the menu that follows a private message too (events/interactionCreate.js). → { ticket, guildName } or { why }: a key of the texts
async function deliver(client, user, { guildId, ticketId, content, attachments = [] }) {
  if (!(await isGuildOperational(guildId))) return { why: 'ticketInvalid' };
  const db = getTenantDb(guildId);
  // Still open and still linked to this member?
  const [ticket] = await db("SELECT * FROM tickets WHERE id = ? AND status = 'open' AND deleted_at IS NULL AND (owner_id = ? OR id IN (SELECT ticket_id FROM ticket_participants WHERE user_id = ?))", [Number(ticketId), user.id, user.id]);
  if (!ticket) return { why: 'ticketNotOpen' };
  if (await isBlacklistedIn(db, user.id)) return { why: 'portal.blocked' };
  const sent = await require('./ticketManager').createManager(db, client, guildId).relayToTicket(ticket, user, content, attachments);
  return sent ? { ticket, guildName: client.guilds.cache.get(guildId)?.name || guildId } : { why: 'ticketUnreachable' };
}
const sentText = (r, ticket = r.ticket) => t('relayed', { id: ticket.id, subject: ticket.subject ? ` — ${ticket.subject}` : '', guild: r.guildName });

// from: « r » a ticket's record, which is then shown again; « m » a message, which stays as it is
async function askMessage(interaction, client, ticketId, guildId, from) {
  const { user } = interaction, data = await seen(user, guildId, ticketId, client);
  if (!data || data.ticket.status !== 'open' || await isBlacklistedIn(getTenantDb(guildId), user.id)) {
    const p = await record(user, guildId, ticketId, client, data && data.ticket.status !== 'open' ? t('desk.closedNow') : '');
    return from === 'r' ? interaction.update({ content: '', ...p }) : interaction.reply({ ...p, flags: MessageFlags.Ephemeral });
  }
  const { ticket, guild } = data;
  return interaction.showModal(new ModalBuilder().setCustomId(`mt:send:${ticket.id}:${from}:${crypto.randomBytes(6).toString('hex')}:${guildId}`).setTitle(cut(t('desk.window', { id: ticket.id }), 45)).addLabelComponents(
    new LabelBuilder().setLabel(cut(t('desk.text'), 45)).setDescription(cut(`${ticket.subject || t('route.noSubject')} · ${guild.name}`, 100))
      .setTextInputComponent(new TextInputBuilder().setCustomId('text').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(2000)),
    new LabelBuilder().setLabel(cut(t('desk.files'), 45)).setDescription(cut(t('desk.filesHint', { n: FILES }), 100))
      .setFileUploadComponent(new FileUploadBuilder().setCustomId('files').setRequired(false).setMinValues(0).setMaxValues(FILES)),
  ));
}

async function send(interaction, client, ticketId, from, nonce, guildId) {
  const { user, fields } = interaction;
  if (from === 'r') await interaction.deferUpdate(); else await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const say = p => interaction.editReply({ content: '', embeds: [], components: [], ...p });
  const content = String(fields.getTextInputValue('text') || '').trim();
  const attachments = [...(fields.getUploadedFiles?.('files')?.values() || [])].map(f => ({ url: f.url, name: f.name }));
  // One window, one message, even when it arrives twice
  if (!(await require('./redis').getRedis().set(`mtsent:${user.id}:${nonce}`, '1', 'EX', 86400, 'NX'))) return say(await record(user, guildId, ticketId, client));
  const { DM_MAX, DM_WINDOW_MS, allowBurst } = require('./rateLimit');
  const r = !content && !attachments.length ? { why: 'empty' }
    : !(await allowBurst(`dm:${user.id}`, DM_MAX, DM_WINDOW_MS)) ? { why: 'flood' }
      : await deliver(client, user, { guildId, ticketId, content, attachments });
  if (r.ticket) return say(from === 'r' ? await record(user, guildId, ticketId, client, sentText(r)) : { ...line(sentText(r)), components: [row(openButton(ticketId, guildId))] });
  // Not sent: what was written is given back
  const kept = content ? `\n\n${t('desk.yourText')}\n${cut(content.split('\n').map(l => `> ${l}`).join('\n'), 2100)}` : '';
  return say(await record(user, guildId, ticketId, client, `⚠️ ${t(r.why)}${kept}`));
}

// ── Entry: every button, list and window of this file ──
async function handle(client, interaction) {
  const [, step, ...rest] = interaction.customId.split(':'), { user } = interaction;
  if (step === 'list') return interaction.update({ content: '', ...(await myTickets(user, client, rest[0])) });
  if (step === 'pick') {
    const [ticketId, guildId] = String(interaction.values?.[0] || '').split(':');
    return interaction.update({ content: '', ...(await inMemberLang(user.id, guildId, client, () => record(user, guildId, ticketId, client))) });
  }
  const ticketId = rest[0], guildId = rest.at(-1);
  if (step === 'open') return interaction.update({ content: '', ...(await record(user, guildId, ticketId, client)) });
  if (step === 'reply') return askMessage(interaction, client, ticketId, guildId, 'r');
  if (step === 'answer') return askMessage(interaction, client, ticketId, guildId, 'm');
  if (step === 'send' && interaction.isModalSubmit()) return send(interaction, client, ticketId, rest[1], rest[2], guildId);
  return interaction.reply({ content: t('invalidInteraction'), flags: MessageFlags.Ephemeral });
}

module.exports = { isOurs, handle, myTickets, record, deliver, sentText, reopenable, openButton, PAGE, CLOSED_DAYS };
