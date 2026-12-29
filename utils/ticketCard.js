// The ticket in its Discord channel (v23.0): the opening message carries a card (status, priority, people, team,
// time limit) and a bar of buttons (utils/ticketBar.js handles them). The card follows the ticket whoever changes
// it: every event sent to the open dashboards goes through utils/sse.js, which calls touch().
//
// Grouped: the changes of the three seconds after the first one make a single edit; one edit at a time per ticket,
// none when nothing changes on the card. What waits is in Redis (a sorted set, by the time it is due): it survives a
// restart, and with several containers each update is taken by one of them. A time limit about to pass is in the same
// set, at that moment; the job « ticket-cards » looks every minute.
//
// Never on the card: a custom field, a note, the text of a message.
const crypto = require('crypto');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, escapeMarkdown } = require('discord.js');
const { parseJsonField } = require('./jsonField');
const logger = require('./logger');

// In the order of the bar. « more » keeps what is taken off it
const BUTTONS = ['take', 'reply', 'stage', 'priority', 'assign', 'wait', 'note', 'more'];
const EMOJI = { take: '✋', reply: '💬', stage: '🔁', priority: '🚩', assign: '👥', wait: '⏳', note: '📝', more: '➕' };
const PRIO_EMOJI = { low: '🟢', normal: '🔵', urgent: '🔴' };
const STATE_COLOR = { breached: 0xed4245, warning: 0xf59e0b };
const WAITING = 'tcard:due';
const DELAY_MS = 3000;
const BATCH = 25;
const TRIES = 3;

const redis = () => require('./redis').getRedis();
const dbOf = guildId => require('./tenantDb').getTenantDb(guildId);
const validButtons = v => Array.isArray(v) && new Set(v).size === v.length && v.every(b => BUTTONS.includes(b));
// What the space shows: everything until it chooses
function buttonsOf(cfg) {
  const v = parseJsonField(cfg?.ticket_buttons, null);
  return BUTTONS.filter(b => (validButtons(v) ? v.includes(b) : true) && (b !== 'note' || Number(cfg?.internal_notes_enabled ?? 1)));
}
// Who had the ticket when the card was drawn, short enough for a button
const peopleKey = ids => crypto.createHash('sha1').update([...new Set(ids.map(String))].sort().join()).digest('hex').slice(0, 10);

// ── What the card says ──
const stageName = (L, info, key) => (!info || info.builtin ? L(`stage.${info?.key || key}`) : info.label);
const prioName = (L, ticket, matrix) => (matrix ? L(`level.${ticket.priority_level || require('./priorityMatrix').levelOfBucket(ticket.priority)}`) : L(`prio.${ticket.priority || 'normal'}`));
const stamp = d => Math.floor(new Date(d).getTime() / 1000);
async function zoneOf(db, ticket) {
  const cal = await require('./calendars').calendarForTicket(db, ticket).catch(() => null);
  return cal?.tz || 'Europe/Paris';
}
const dateText = (L, d, timeZone) => new Date(d).toLocaleString(L.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone });

// The time limits still running, the closest first: [{ kind, dueAt, state, from }]
function limitsOf(ticket, cfg, now = Date.now()) {
  const o = require('./slaPolicies').objectives(ticket, now);
  const start = { ola: ticket.team_since || ticket.created_at, nrt: ticket.nrt_since };
  const list = ['tto', 'nrt', 'ttr', 'ola'].filter(k => o?.[k] && !['met', 'missed'].includes(o[k].state)).map(k => ({ kind: k, dueAt: o[k].dueAt, state: o[k].state, from: start[k] || ticket.created_at }));
  const s = require('./sla').slaStatus(ticket, cfg, now);
  if (s) list.push({ kind: 'stage', dueAt: s.dueAt, state: s.state, from: s.since });
  return list.sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
}
// When the card must be looked at again though nobody touches the ticket: a limit about to be close, or passed.
// Both ways of counting (utils/sla.js, utils/slaPolicies.js) warn in the last quarter
function nextTurn(limits, now = Date.now()) {
  const at = limits.filter(l => l.state !== 'paused').flatMap(l => {
    const due = new Date(l.dueAt).getTime(), from = new Date(l.from).getTime();
    return [due - (due - from) / 4, due];
  }).filter(t => t > now);
  return at.length ? Math.min(...at) + 1000 : null;
}

async function draw({ db, client, guildId, ticket, now = Date.now() }) {
  const L = await require('./staffI18n').staffT(guildId, { client });
  const [cfgRow] = await db('SELECT * FROM guild_config WHERE id = 1');
  const cfg = await require('./stages').withStageSla(db, cfgRow);
  const people = await db('SELECT a.user_id, COALESCE(u.username, a.user_id) AS username FROM ticket_assignees a LEFT JOIN dashboard_users u ON u.user_id = a.user_id WHERE a.ticket_id = ? ORDER BY a.assigned_at', [ticket.id]);
  const info = await require('./stages').stageOf(db, ticket.stage || 'open');
  const [team] = ticket.team_id ? await db('SELECT name FROM teams WHERE id = ?', [ticket.team_id]).catch(() => []) : [];
  const limits = limitsOf(ticket, cfg, now), tz = await zoneOf(db, ticket);
  const when = d => `${dateText(L, d, tz)} (<t:${stamp(d)}:R>)`;
  const names = people.slice(0, 5).map(p => `**${escapeMarkdown(String(p.username))}**`).join(', ') + (people.length > 5 ? ` +${people.length - 5}` : '');
  const worst = limits.some(l => l.state === 'breached') ? 'breached' : limits.some(l => l.state === 'warning') ? 'warning' : null;
  const embed = new EmbedBuilder().setColor(STATE_COLOR[worst] || 0x6366f1).setTitle(L('card.title')).addFields(
    { name: L('card.stage'), value: ticket.resolved_at ? L('card.resolved') : String(stageName(L, info, 'open')).slice(0, 1024), inline: true },
    { name: L('field.priority'), value: `${PRIO_EMOJI[ticket.priority] || ''} ${prioName(L, ticket, Number(cfgRow?.priority_matrix_enabled))}`.trim(), inline: true },
    { name: L('card.people'), value: (names || L('card.nobody')).slice(0, 1024), inline: true },
    ...(team ? [{ name: L('card.team'), value: escapeMarkdown(String(team.name)).slice(0, 1024), inline: true }] : []),
    ...(ticket.snoozed_until ? [{ name: L('card.waiting'), value: when(ticket.snoozed_until), inline: false }] : []),
    { name: L('card.limit'), value: limits.length ? limits.slice(0, 3).map(l => `${{ breached: '🔴', warning: '🟠', paused: '⏸️' }[l.state] || '🟢'} ${L(`card.limit.${l.kind}`)} · ${l.state === 'paused' ? L('card.paused') : `${when(l.dueAt)}${l.state === 'ok' ? '' : ` · ${L(`card.${l.state}`)}`}`}`).join('\n') : L('card.noLimit'), inline: false },
  );
  return { embed, components: rows(L, buttonsOf(cfgRow), people.map(p => p.user_id)), next: nextTurn(limits, now) };
}

// The bar: the buttons of the space, then the two that were always there, five to a line
function rows(L, buttons, assignees) {
  const all = [
    ...buttons.map(b => new ButtonBuilder().setCustomId(b === 'take' ? `tk:take:${peopleKey(assignees)}` : `tk:${b}`).setLabel(L(`bar.${b}`)).setEmoji(EMOJI[b])
      .setStyle(b === 'take' && !assignees.length ? ButtonStyle.Primary : ButtonStyle.Secondary)),
    ...require('./components').ticketButtons(L).components.reverse(),
  ];
  const out = [];
  for (let i = 0; i < all.length; i += 5) out.push(new ActionRowBuilder().addComponents(all.slice(i, i + 5)));
  return out;
}

const markOf = card => crypto.createHash('sha1').update(JSON.stringify([card.embed.toJSON(), card.components.map(c => c.toJSON())])).digest('hex');
const shownKey = guildId => `tcard:shown:${guildId}`;

// The opening (or reopening) message of a ticket. Whatever happens to the card, the message leaves
async function open({ db, client, guildId, channel, ticketId, embed }) {
  const L = await require('./staffI18n').staffT(guildId, { client });
  const plain = { embeds: [embed], components: [require('./components').ticketButtons(L)] };
  if (channel.virtual) return channel.send(plain);
  let card = null;
  try {
    const [ticket] = await db('SELECT * FROM tickets WHERE id = ?', [ticketId]);
    card = await draw({ db, client, guildId, ticket });
  } catch (err) { logger.error('Carte du ticket', { guildId, ticketId, err: err.message }); }
  const msg = await channel.send(card ? { embeds: [embed, card.embed], components: card.components } : plain);
  if (!card || !msg?.id) return msg;
  await db('UPDATE tickets SET card_message_id = ? WHERE id = ?', [String(msg.id), ticketId]);
  await redis().hset(shownKey(guildId), String(ticketId), markOf(card)).catch(() => null);
  if (card.next) await wait(guildId, ticketId, card.next);
  await msg.pin?.().catch?.(() => null); // found again from the top of the channel; without the permission, it stays where it is
  return msg;
}

// ── Keeping it right ──
// The earliest moment asked for wins: the first change of a burst decides, the others are read with it
const wait = (guildId, ticketId, at) => redis().zadd(WAITING, 'LT', at, `${guildId}:${ticketId}`).catch(() => null);

let timer = null, wakesAt = Infinity;
function wake(ms) {
  const at = Date.now() + ms;
  if (at >= wakesAt) return; // something sooner is already planned
  clearTimeout(timer);
  wakesAt = at;
  timer = setTimeout(() => { wakesAt = Infinity; flush().catch(err => logger.error('Cartes des tickets', { err: err.message })); }, ms);
  timer.unref?.();
}
function touch(guildId, ticketId) {
  if (!guildId || !Number(ticketId)) return;
  wait(guildId, Number(ticketId), Date.now() + DELAY_MS).then(() => wake(DELAY_MS + 50));
}
// A setting that shows on every card: the open tickets one after the other, two a second
async function touchAll(guildId) {
  const list = await dbOf(guildId)("SELECT id FROM tickets WHERE status = 'open' AND card_message_id IS NOT NULL ORDER BY id DESC").catch(() => []);
  for (const [i, t] of list.entries()) await wait(guildId, t.id, Date.now() + 500 * i);
  if (list.length) wake(50);
  return list.length;
}

// Every card whose time has come. Each one is taken by the container that removes it from the set
async function flush(client = require('./notifications').client(), now = Date.now()) {
  if (!client?.isReady?.()) return 0;
  const due = await redis().zrangebyscore(WAITING, 0, now, 'LIMIT', 0, BATCH);
  let done = 0;
  for (const key of due) {
    if (!(await redis().zrem(WAITING, key))) continue;
    const [guildId, id] = key.split(':');
    if (await refresh(client, guildId, Number(id), now).catch(err => failed(guildId, id, err))) done++;
  }
  const [, at] = await redis().zrange(WAITING, 0, 0, 'WITHSCORES');
  if (at && Number(at) - Date.now() < 60000) wake(Math.max(50, Number(at) - Date.now() + 20));
  return done;
}
// Discord did not answer: tried again later, three times
async function failed(guildId, id, err) {
  const key = `tcard:tries:${guildId}:${id}`, n = await redis().incr(key).catch(() => TRIES);
  await redis().expire(key, 900).catch(() => null);
  if (n < TRIES) await wait(guildId, id, Date.now() + 30000 * n);
  else logger.warn('Carte du ticket non mise à jour', { guildId, ticketId: id, err: err.message });
  return false;
}

// → true when the message was edited
async function refresh(client, guildId, ticketId, now = Date.now()) {
  const db = dbOf(guildId);
  const [seen] = await db('SELECT id, status, card_message_id FROM tickets WHERE id = ?', [ticketId]);
  if (!seen?.card_message_id) return false;
  if (seen.status !== 'open') { await redis().hdel(shownKey(guildId), String(ticketId)); return false; }
  // Suspended or in maintenance: the bot does nothing there, the card waits
  if (!(await require('./guildScan').isGuildOperational(guildId))) { await wait(guildId, ticketId, now + 600000); return false; }
  const release = await require('./ticketEditGuard').lockTicket(guildId, `card-${ticketId}`);
  if (!release) { await wait(guildId, ticketId, Date.now() + DELAY_MS); return false; }
  try {
    const [ticket] = await db('SELECT * FROM tickets WHERE id = ?', [ticketId]);
    const card = await draw({ db, client, guildId, ticket, now });
    if (card.next) await wait(guildId, ticketId, card.next);
    const mark = markOf(card);
    if (await redis().hget(shownKey(guildId), String(ticketId)) === mark) return false;
    const channel = await client.channels.fetch(ticket.channel_id).catch(gone);
    const msg = channel && await channel.messages.fetch(ticket.card_message_id).catch(gone);
    // Deleted by somebody: nothing is posted again in their place
    if (!msg) { await db('UPDATE tickets SET card_message_id = NULL WHERE id = ? AND card_message_id = ?', [ticketId, ticket.card_message_id]); return false; }
    await msg.edit({ embeds: [msg.embeds[0], card.embed].filter(Boolean), components: card.components });
    await redis().hset(shownKey(guildId), String(ticketId), mark);
    await redis().del(`tcard:tries:${guildId}:${ticketId}`);
    return true;
  } finally { await release(); }
}
// Unknown channel (10003) or message (10008): gone. Anything else is a failure to try again
const gone = err => { if ([10003, 10008].includes(err?.code)) return null; throw err; };

module.exports = { BUTTONS, EMOJI, PRIO_EMOJI, DELAY_MS, validButtons, buttonsOf, peopleKey, stageName, prioName, zoneOf, dateText, limitsOf, nextTurn, draw, open, touch, touchAll, flush };
