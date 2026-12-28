// The buttons under the card of a ticket, in its Discord channel (v23.0, utils/ticketCard.js draws them).
// Everything the person chooses is asked and answered in messages only they see, in their language. The rules are
// those of the dashboard (utils/ticketActions.js, utils/workflow.js, utils/macroPlan.js): none is written here.
//
// Ids: « tk:<action> » on the card, « tkc:<ticket>:<nonce>:<step>[:<argument>] » in a choice. One choice at a time per
// person and ticket: opening another one closes the first, and its nonce no longer works. What the person was shown
// (the expected value) is kept with it, in Redis, for the fifteen minutes Discord lets such a message live.
const crypto = require('crypto');
const {
  EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, MessageFlags, escapeMarkdown,
} = require('discord.js');
const { getTenantDb } = require('./tenantDb');
const { createManager } = require('./ticketManager');
const { ensureSupport, staffPermissionChecker } = require('./permissions');
const { CONFIDENTIAL } = require('./gradePermissions');
const { refusal, reason } = require('./staffErrors');
const { seal, open: unseal } = require('./secretBox');
const A = require('./ticketActions');
const C = require('./ticketCard');

const LIFE_S = 15 * 60;
const PAGE = 25; // what a Discord list holds
const NEEDS = { take: A.NEEDS.assignees, assign: A.NEEDS.assignees, reply: A.NEEDS.template, stage: A.NEEDS.stage, priority: A.NEEDS.priority, wait: A.NEEDS.snooze, note: A.NEEDS.note, rename: A.NEEDS.subject, resolve: A.NEEDS.resolve, escalate: A.NEEDS.escalate, voice: 'reply_ticket', more: 'view_tickets' };
const isOurs = customId => /^tk[cm]?:/.test(customId || '');
const redis = () => require('./redis').getRedis();
const cut = (s, n) => { const t = String(s ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// ── One choice at a time ──
const keyOf = x => `tkopen:${x.guildId}:${x.user.id}:${x.ticket.id}`;
const shown = new Map(); // the message of the choice open now, to close it (this container only: the nonce holds everywhere)
async function start(x, action, data = {}) {
  x.nonce = crypto.randomBytes(5).toString('hex');
  await redis().set(keyOf(x), JSON.stringify({ ...data, nonce: x.nonce, action }), 'EX', LIFE_S);
}
const id = (x, step, arg) => `tkc:${x.ticket.id}:${x.nonce}:${step}${arg === undefined ? '' : `:${arg}`}`;
// The state of the choice this click comes from, or null. take: also closes it, so a second click finds nothing
const TAKE = "local v = redis.call('get', KEYS[1]); if v and cjson.decode(v).nonce == ARGV[1] then redis.call('del', KEYS[1]); return v end; return false";
async function stateOf(x, nonce, { take = false } = {}) {
  const raw = take ? await redis().eval(TAKE, 1, keyOf(x), nonce) : await redis().get(keyOf(x));
  const s = raw ? JSON.parse(raw) : null;
  return s?.nonce === nonce ? s : null;
}

// ── Answers ──
const inChoice = i => i.customId.startsWith('tkc:') || i.customId.startsWith('tkm:');
const body = p => ({ content: '', embeds: [], components: [], allowedMentions: { parse: [] }, ...(typeof p === 'string' ? { content: p } : p) });
async function say(x, p) {
  const i = x.interaction, payload = body(p);
  if (i.deferred || i.replied || x.held) return i.editReply(payload).catch(() => null);
  if (inChoice(i)) return i.update(payload);
  // A new choice: the one that was open goes away
  const k = keyOf(x), before = shown.get(k);
  shown.delete(k);
  if (payload.components.length) { shown.set(k, i); setTimeout(() => { if (shown.get(k) === i) shown.delete(k); }, LIFE_S * 1000).unref?.(); }
  before?.deleteReply?.().catch(() => null);
  return i.reply({ ...payload, flags: MessageFlags.Ephemeral });
}
// More time than the three seconds Discord gives
async function hold(x) {
  if (x.held) return;
  x.held = true;
  if (inChoice(x.interaction)) await x.interaction.deferUpdate();
  else await x.interaction.deferReply({ flags: MessageFlags.Ephemeral });
}
const row = (...c) => new ActionRowBuilder().addComponents(...c);
const button = (cid, label, style = ButtonStyle.Secondary) => new ButtonBuilder().setCustomId(cid).setLabel(cut(label, 80)).setStyle(style);
const select = (cid, placeholder, options) => row(new StringSelectMenuBuilder().setCustomId(cid).setPlaceholder(cut(placeholder, 150)).addOptions(options.map(o => ({ ...o, label: cut(o.label, 100), ...(o.description ? { description: cut(o.description, 100) } : {}) }))));
const modal = (cid, title, inputs) => new ModalBuilder().setCustomId(cid).setTitle(cut(title, 45)).addComponents(...inputs.map(f => {
  const t = new TextInputBuilder().setCustomId(f.id).setLabel(cut(f.label, 45)).setStyle(f.long ? TextInputStyle.Paragraph : TextInputStyle.Short).setRequired(true).setMaxLength(f.max);
  if (f.value) t.setValue(cut(f.value, f.max));
  if (f.placeholder) t.setPlaceholder(cut(f.placeholder, 100));
  return row(t);
}));
const pager = (x, step, page, total) => (total > 1 ? [row(button(id(x, step, page - 1), `◀ ${x.L('bar.prev')}`).setDisabled(page <= 0), button(id(x, step, page + 1), `${x.L('bar.next')} ▶`).setDisabled(page >= total - 1))] : []);

// Somebody changed the ticket since the choice was shown: said, then the choice again with what it is now
const meanwhile = (x, r) => (r.conflict?.by ? x.L('bar.changedBy', { by: escapeMarkdown(r.conflict.by) }) : x.L('bar.changed'));
async function settle(x, r, done, again) {
  if (!r.error) return say(x, await done(r));
  if (!r.conflict || r.conflict.busy) return say(x, refusal(x.L, r.error));
  [x.ticket] = await x.db('SELECT * FROM tickets WHERE id = ?', [x.ticket.id]);
  return x.ticket?.status === 'open' ? again(meanwhile(x, r)) : say(x, x.L('err.closed'));
}

const ACTIONS = {};
const STEPS = {};

// ── Take, leave ──
const holders = async x => createManager(x.db, x.client, x.guildId).getAssignees(x.ticket.id);
const idsOf = list => list.map(a => String(a.user_id));
ACTIONS.take = async (x, onCard) => {
  const list = await holders(x), expected = idsOf(list);
  if (expected.includes(x.user.id)) {
    await start(x, 'take', { expected });
    return say(x, { content: x.L('take.mine'), components: [row(button(id(x, 'leave'), x.L('take.leave')))] });
  }
  // The card said something else: somebody took it a moment ago
  if (onCard && list.length && C.peopleKey(expected) !== onCard) return takeToo(x, list);
  await hold(x);
  return settle(x, await A.assign(x.ctx, x.ticket, { userId: x.user.id, expected }), () => x.L('take.done'), async () => takeToo(x, await holders(x)));
};
async function takeToo(x, list) {
  if (idsOf(list).includes(x.user.id)) return say(x, x.L('take.done')); // a second click arrived first
  await start(x, 'take', { expected: idsOf(list) });
  return say(x, { content: list.length ? x.L('take.others', { names: list.map(a => `**${escapeMarkdown(a.username)}**`).join(', ') }) : x.L('bar.changed'), components: [row(button(id(x, 'join'), x.L(list.length ? 'take.too' : 'bar.take'), ButtonStyle.Primary))] });
}
STEPS.join = { final: true, run: async (x, s) => { await hold(x); return settle(x, await A.assign(x.ctx, x.ticket, { userId: x.user.id, expected: s.expected }), () => x.L('take.done'), async () => takeToo(x, await holders(x))); } };
STEPS.leave = { final: true, run: async (x, s) => { await hold(x); return settle(x, await A.unassign(x.ctx, x.ticket, { userId: x.user.id, expected: s.expected }), () => x.L('take.left'), () => ACTIONS.take(x)); } };

// ── Status ──
ACTIONS.stage = async (x, arg, notice = '') => {
  const { L, ticket } = x, stages = await require('./stages').listStages(x.db), now = ticket.stage || 'open';
  const { options } = await require('./workflow').options(x.db, ticket, x.ctx.can);
  const name = key => C.stageName(L, stages.find(s => s.key === key), key);
  const open = options.filter(o => o.allowed), refused = options.filter(o => !o.allowed);
  const text = [notice, L('bar.now', { value: escapeMarkdown(name(now)) }), !open.length && L('stage.nowhere'),
    refused.length && `${L('stage.refused')}\n${refused.map(o => `• **${escapeMarkdown(name(o.stage))}** : ${reason(L, o.reason)}`).join('\n')}`].filter(Boolean).join('\n');
  if (!open.length) return say(x, cut(text, 2000));
  await start(x, 'stage', { expected: now });
  return say(x, { content: cut(text, 2000), components: [select(id(x, 'stage'), L('stage.pick'), open.slice(0, PAGE).map(o => ({ label: name(o.stage), value: o.stage })))] });
};
STEPS.stage = { final: true, run: async (x, s, _, [stage]) => {
  await hold(x);
  const info = await require('./stages').stageOf(x.db, stage);
  return settle(x, await A.moveStage(x.ctx, x.ticket, { stage, expected: s.expected }), () => x.L('move.done', { stage: escapeMarkdown(C.stageName(x.L, info, stage)) }), n => ACTIONS.stage(x, null, n));
} };

// ── Priority: three of them, or the six levels when the space computes it from urgency and impact ──
const matrixOf = t => ({ urgency: t.urgency ?? null, impact: t.impact ?? null, level: t.priority_level ?? null, forced: !!t.priority_forced });
ACTIONS.priority = async (x, arg, notice = '') => {
  const { L, ticket } = x, pm = require('./priorityMatrix'), matrix = (await pm.matrixSettings(x.db)).enabled;
  const options = matrix ? pm.LEVELS.filter(l => l !== ticket.priority_level).map(l => ({ label: L(`level.${l}`), value: String(l), emoji: C.PRIO_EMOJI[pm.bucketOf(l)] }))
    : A.PRIORITIES.filter(p => p !== ticket.priority).map(p => ({ label: L(`prio.${p}`), value: p, emoji: C.PRIO_EMOJI[p] }));
  await start(x, 'priority', { matrix, expected: matrix ? matrixOf(ticket) : ticket.priority });
  return say(x, { content: [notice, L('bar.now', { value: C.prioName(L, ticket, matrix) })].filter(Boolean).join('\n'), components: [select(id(x, 'priority'), L('priority.pick'), options)] });
};
STEPS.priority = { final: true, run: async (x, s, _, [value]) => {
  await hold(x);
  const r = s.matrix ? await A.setMatrix(x.ctx, x.ticket, { level: Number(value), expected: s.expected }) : await A.setPriority(x.ctx, x.ticket, { priority: value, expected: s.expected });
  return settle(x, r, () => x.L('priority.done', { emoji: C.PRIO_EMOJI[s.matrix ? r.priority : value], label: x.L(s.matrix ? `level.${value}` : `prio.${value}`) }), n => ACTIONS.priority(x, null, n));
} };

// ── A person or a team ──
ACTIONS.assign = async (x, arg, notice = '') => {
  const { L, ticket, db } = x, list = await holders(x), has = idsOf(list);
  const { canUserSeeTicket } = require('./gradePermissions');
  const staff = [];
  for (const u of await db("SELECT user_id, username FROM dashboard_users WHERE role IN ('support', 'fondateur') ORDER BY username")) if (await canUserSeeTicket(db, u.user_id, ticket)) staff.push(u);
  staff.sort((a, b) => (b.user_id === x.user.id) - (a.user_id === x.user.id));
  // A confidential ticket stays with the founders: no team
  const teams = ticket.visibility_grade_id === CONFIDENTIAL ? [] : (await require('./teams').listTeams(db)).map(t => ({ id: t.id, name: t.name }));
  const groups = [...(ticket.team_id ? [{ id: 0, name: L('assign.noTeam') }] : []), ...teams.filter(t => t.id !== ticket.team_id)];
  const pages = Math.max(1, Math.ceil(staff.length / PAGE), Math.ceil(groups.length / PAGE)), page = Math.min(Math.max(Number(arg) || 0, 0), pages - 1);
  const part = l => l.slice(page * PAGE, (page + 1) * PAGE);
  await start(x, 'assign', { people: has, team: ticket.team_id ?? null });
  const now = list.map(a => a.username).join(', ') || L('card.nobody'), team = teams.find(t => t.id === ticket.team_id);
  return say(x, {
    content: [notice, L('bar.now', { value: escapeMarkdown(cut([now, team?.name].filter(Boolean).join(' · '), 300)) }), !staff.length && L('assign.none'), pages > 1 && L('bar.page', { n: page + 1, total: pages })].filter(Boolean).join('\n'),
    components: [
      ...(part(staff).length ? [select(id(x, 'person'), L('assign.pick'), part(staff).map(u => ({ label: u.username || u.user_id, value: String(u.user_id), ...(has.includes(String(u.user_id)) ? { emoji: '✅', description: L('assign.has') } : {}) })))] : []),
      ...(part(groups).length ? [select(id(x, 'team'), L('assign.team'), part(groups).map(t => ({ label: t.name, value: String(t.id) })))] : []),
      ...pager(x, 'people', page, pages),
    ],
  });
};
STEPS.people = { run: (x, s, page) => ACTIONS.assign(x, page) };
STEPS.person = { final: true, run: async (x, s, _, [userId]) => {
  await hold(x);
  const out = s.people.includes(userId), r = await A[out ? 'unassign' : 'assign'](x.ctx, x.ticket, { userId, expected: s.people });
  return settle(x, r, () => x.L(out ? 'assign.removed' : 'assign.given', { name: escapeMarkdown(out ? r.name : r.target.username) }), n => ACTIONS.assign(x, 0, n));
} };
STEPS.team = { final: true, run: async (x, s, _, [value]) => {
  await hold(x);
  const team = Number(value) ? await require('./teams').teamOf(x.db, value) : null;
  return settle(x, await A.setTeam(x.ctx, x.ticket, { teamId: Number(value) || null, expected: s.team }), () => x.L('assign.teamDone', { name: team ? escapeMarkdown(team.name) : x.L('assign.noTeam') }), n => ACTIONS.assign(x, 0, n));
} };

// ── Waiting until a date ──
const iso = d => (d ? new Date(d).toISOString() : null);
ACTIONS.wait = async (x, arg, notice = '') => {
  const { L, ticket } = x, expected = iso(ticket.snoozed_until);
  await start(x, 'wait', { expected });
  const now = expected && L('bar.now', { value: `${L('card.waiting')} ${C.dateText(L, expected, await C.zoneOf(x.db, ticket))}` });
  return say(x, {
    content: [notice, now || L('wait.hint')].filter(Boolean).join('\n'),
    components: [select(id(x, 'wait'), L('wait.pick'), [...[1, 3, 7].map(n => ({ label: L(`wait.${n}`), value: String(n) })), { label: L('wait.custom'), value: 'custom' }]), ...(expected ? [row(button(id(x, 'wake'), L('wait.wake'), ButtonStyle.Primary))] : [])],
  });
};
async function waitUntil(x, s, until) {
  await hold(x);
  return settle(x, await A.snooze(x.ctx, x.ticket, { until, expected: s.expected }), async () => x.L('wait.done', { when: C.dateText(x.L, until, await C.zoneOf(x.db, x.ticket)) }), n => ACTIONS.wait(x, null, n));
}
const { zoned, parts } = require('./calendars');
// Day n from today, at that time, where the ticket's hours are counted
const dayAt = (n, tz, h = 9, mi = 0) => { const p = parts(Date.now(), tz), d = new Date(Date.UTC(p.y, p.m - 1, p.d + n)); return new Date(zoned(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), h, mi, tz)); };
// « 31/12/2026 14:30 », « 31.12.2026 14h30 », « 2026-12-31 14:30 » → a date, or null
function readDate(text, tz) {
  const s = String(text).trim(), m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\D+(\d{1,2})[:hH.](\d{2})?$/.exec(s), n = /^(\d{4})-(\d{1,2})-(\d{1,2})\D+(\d{1,2})[:hH.](\d{2})?$/.exec(s);
  const [y, mo, d, h, mi] = (m ? [m[3], m[2], m[1], m[4], m[5] || 0] : n ? [n[1], n[2], n[3], n[4], n[5] || 0] : []).map(Number);
  if (!y || mo > 12 || h > 23 || mi > 59 || !mo || !d || new Date(Date.UTC(y, mo - 1, d)).getUTCDate() !== d) return null;
  return new Date(zoned(y, mo, d, h, mi, tz));
}
STEPS.wait = { run: async (x, s, _, [value]) => {
  const tz = await C.zoneOf(x.db, x.ticket);
  if (value !== 'custom') return (await stateOf(x, s.nonce, { take: true })) ? waitUntil(x, s, dayAt(Number(value), tz)) : say(x, x.L('bar.expired'));
  const p = parts(dayAt(1, tz).getTime(), tz), two = n => String(n).padStart(2, '0');
  return x.interaction.showModal(modal(`tkm:${x.ticket.id}:${s.nonce}:until`, x.L('bar.wait'), [{ id: 'when', label: x.L('wait.field', { tz }), placeholder: x.L('wait.format'), max: 25, value: `${two(p.d)}/${two(p.m)}/${p.y} 09:00` }]));
} };
STEPS.until = { run: async (x, s) => {
  const at = readDate(x.field('when'), await C.zoneOf(x.db, x.ticket));
  if (!at) return ACTIONS.wait(x, null, `❌ ${x.L('err.date', { format: x.L('wait.format') })}`);
  return (await stateOf(x, s.nonce, { take: true })) ? waitUntil(x, s, at) : say(x, x.L('bar.expired'));
} };
STEPS.wake = { final: true, run: async (x, s) => { await hold(x); return settle(x, await A.snooze(x.ctx, x.ticket, { until: null, expected: s.expected }), () => x.L('wait.woken'), n => ACTIONS.wait(x, null, n)); } };

// ── Internal note: in the channel as /note writes it, never for the requester ──
const notesOn = async x => Number((await x.db('SELECT internal_notes_enabled AS n FROM guild_config WHERE id = 1'))[0]?.n ?? 1) === 1;
const noteWindow = (x, value) => modal(inChoice(x.interaction) ? `tkm:${x.ticket.id}:${x.nonce}:note` : 'tk:note', x.L('note.title'), [{ id: 'text', label: x.L('note.label'), long: true, max: A.NOTE_MAX, value }]);
ACTIONS.note = async x => {
  if (!(await notesOn(x))) return say(x, x.L('note.disabled'));
  return x.interaction.showModal(noteWindow(x));
};
async function writeNote(x, content, secrets) {
  await hold(x);
  const Ls = await require('./staffI18n').forInteraction(x.interaction, { shared: true });
  const r = await A.addNote(x.ctx, x.ticket, { content, secrets, post: (channel, text) => channel.send({ allowedMentions: { parse: [] }, embeds: [new EmbedBuilder().setColor(0xfee75c)
    .setAuthor({ name: `${require('./notePrefix').NOTE_EMBED_AUTHOR} — ${Ls('note.staffOnly')}` }).setDescription(text).setFooter({ text: `${x.user.username} · ${Ls.time()}` })] }) });
  if (!r.secret) return say(x, r.error ? refusal(x.L, r.error) : x.L('note.done'));
  await start(x, 'note', { text: seal(content) });
  return say(x, { content: x.L('secret.found'), components: [row(button(id(x, 'noteAs', 'mask'), x.L('secret.mask'), ButtonStyle.Primary), button(id(x, 'noteAs', 'send'), x.L('secret.asIs')))] });
}
STEPS.note = { final: true, run: x => writeNote(x, x.field('text')) };
STEPS.noteAs = { final: true, run: (x, s, how) => writeNote(x, unseal(s.text), how === 'mask' ? 'mask' : 'send') };

// ── Reply with a template: chosen, shown as it will leave, then sent ──
ACTIONS.reply = async (x, arg, notice = '') => {
  const { L, ticket } = x, { matchesSubject } = require('../web/routes/templates');
  const all = (await require('../commands/template').visibleTemplates(x.db, x.user.id, x.guildId))
    .map(t => ({ ...t, fits: ticket.subject ? matchesSubject(t.subject, ticket.subject) : false }))
    .sort((a, b) => (b.fits - a.fits) || (b.use_count - a.use_count) || a.name.localeCompare(b.name));
  if (!all.length) return say(x, L('reply.none'));
  const pages = Math.ceil(all.length / PAGE), page = Math.min(Math.max(Number(arg) || 0, 0), pages - 1);
  await start(x, 'reply');
  return say(x, {
    content: [notice || L('reply.pick'), pages > 1 && L('bar.page', { n: page + 1, total: pages })].filter(Boolean).join('\n'),
    components: [select(id(x, 'template'), L('reply.pick'), all.slice(page * PAGE, (page + 1) * PAGE).map(t => ({ label: t.name, value: String(t.id), description: String(t.content).replace(/\s+/g, ' ').trim() || undefined, ...(t.fits ? { emoji: '⭐' } : {}) }))), ...pager(x, 'templates', page, pages)],
  });
};
STEPS.templates = { run: (x, s, page) => ACTIONS.reply(x, page) };
STEPS.again = { run: x => ACTIONS.reply(x) };
const templateOf = (x, templateId) => require('../web/routes/templates').visibleTemplate({ guildDb: x.db, guildId: x.guildId, session: { user: { id: x.user.id } } }, templateId);
const lastPublic = async x => Number((await x.db("SELECT COALESCE(MAX(id), 0) AS n FROM ticket_notes WHERE ticket_id = ? AND source IN ('user', 'reply', 'scheduled', 'discord')", [x.ticket.id]))[0].n);

async function preview(x, templateId, text = null, notice = '') {
  const { L, db, ticket } = x, template = await templateOf(x, templateId);
  if (!template) return say(x, L('template.notFound'));
  const plan = await require('./macroPlan').planTemplate({ db, tm: createManager(db, x.client, x.guildId), client: x.client, ticket, template, actor: x.ctx.actor, viewer: await require('./fieldAccess').viewerOfUser(db, x.user.id), can: x.ctx.can });
  const said = text ?? plan.text, long = said.length > 2000;
  await start(x, 'reply', { templateId, since: await lastPublic(x), text: seal(said) });
  const word = async a => {
    const info = a.type === 'stage' ? await require('./stages').stageOf(db, a.value) : null;
    const what = L(`act.${a.type}`, { value: escapeMarkdown(a.type === 'priority' ? L(`prio.${a.value}`) : a.type === 'stage' ? C.stageName(L, info, a.value) : a.name || '?') });
    return a.state === 'do' ? `• ${what}` : `• ~~${what}~~ : ${a.state === 'same' ? L('act.same') : reason(L, a.reason)}`;
  };
  const actions = await Promise.all(plan.actions.map(word));
  const embed = new EmbedBuilder().setColor(0x5865f2).setAuthor({ name: L('reply.preview') }).setDescription(cut(said, 4000) || '—').setFooter({ text: cut(template.name, 200) });
  if (actions.length) embed.addFields({ name: L('reply.then'), value: cut(actions.join('\n'), 1024) });
  return say(x, { content: [notice, long && L('reply.tooLong')].filter(Boolean).join('\n'), embeds: [embed],
    components: [row(button(id(x, 'send'), L('reply.send'), ButtonStyle.Primary).setDisabled(long || !said.trim()), button(id(x, 'edit'), L('reply.edit')), button(id(x, 'again'), L('reply.other')))] });
}
STEPS.template = { run: (x, s, _, [templateId]) => preview(x, templateId) };
STEPS.edit = { run: (x, s) => x.interaction.showModal(modal(`tkm:${x.ticket.id}:${s.nonce}:edited`, x.L('reply.edit'), [{ id: 'text', label: x.L('reply.text'), long: true, max: 2000, value: unseal(s.text) }])) };
STEPS.edited = { run: (x, s) => preview(x, s.templateId, x.field('text')) };

// how: 'force' (new messages were shown), 'link' or 'as' (a secret was found)
STEPS.send = { final: true, run: async (x, s, how) => {
  const { L, db, ctx } = x, template = await templateOf(x, s.templateId), text = unseal(s.text);
  if (!template) return say(x, L('template.notFound'));
  const tm = createManager(db, x.client, x.guildId), cfg = await tm.getGuildConfig(db);
  const retry = (content, buttons) => start(x, 'reply', { ...s, forced: s.forced || how === 'force', secrets: { link: 'link', as: 'send' }[how] || s.secrets })
    .then(() => say(x, { content: cut(content, 2000), components: [row(...buttons())] }));
  const left = await require('./rateLimit').checkRateLimit(`reply:${x.user.id}:${x.guildId}`, (cfg.reply_rate_limit_seconds ?? 3) * 1000);
  if (left > 0) return retry(L('cooldown', { s: left }), () => [button(id(x, 'send'), L('reply.send'), ButtonStyle.Primary)]);
  await hold(x);
  const r = await A.sendTemplate(ctx, x.ticket, {
    template, content: text, since: s.since, force: s.forced || how === 'force', secrets: { link: 'link', as: 'send' }[how] || s.secrets,
    send: content => require('./discordReply').sendDiscordReply({ client: x.client, db, tm, guildId: x.guildId, ticket: x.ticket, author: x.user, channel: x.interaction.channel, content }),
  });
  if (r.secret) return retry(L('secret.found'), () => [button(id(x, 'send', 'link'), L('secret.link'), ButtonStyle.Primary), button(id(x, 'send', 'as'), L('secret.asIs'))]);
  if (r.conflict?.notes) return retry(`${L('reply.news')}\n${r.conflict.notes.map(n => `> **${escapeMarkdown(n.author_tag || '?')}** : ${String(n.excerpt || '').replace(/\s+/g, ' ')}`).join('\n')}`,
    () => [button(id(x, 'send', 'force'), L('reply.anyway'), ButtonStyle.Primary), button(id(x, 'edit'), L('reply.edit'))]);
  if (r.error) return say(x, refusal(L, r.error));
  return say(x, [L('template.sent', { name: escapeMarkdown(template.name) }), ...r.warnings.map(w => refusal(L, w).replace('❌', '⚠️'))].join('\n'));
} };

// ── The rest ──
ACTIONS.more = async x => {
  const { L, ticket, db } = x, can = x.ctx.can, [cfg] = await db('SELECT ticket_buttons, internal_notes_enabled, resolution_enabled FROM guild_config WHERE id = 1');
  const onBar = C.buttonsOf(cfg), next = await require('./supportLevels').nextTeam(db, ticket);
  const items = [
    ...C.BUTTONS.filter(b => b !== 'more' && !onBar.includes(b) && (b !== 'note' || Number(cfg?.internal_notes_enabled))).map(b => [b, L(`bar.${b}`), C.EMOJI[b]]),
    ...(Number(cfg?.resolution_enabled) && !ticket.resolved_at ? [['resolve', L('more.resolve'), '✅']] : []),
    ...(next && ticket.visibility_grade_id !== CONFIDENTIAL ? [['escalate', L('more.escalate', { team: next.name }), '⬆️']] : []),
    ['rename', L('more.rename'), '✏️'], ['voice', L('more.voice'), '🔊'],
  ].filter(([a]) => can(NEEDS[a]));
  const base = require('./config').config.webServerBaseUrl?.replace(/\/$/, '');
  const link = base ? [row(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(L('more.open')).setURL(`${base}/tickets/${ticket.id}`))] : [];
  await start(x, 'more', { team: ticket.team_id ?? null, subject: ticket.subject ?? null });
  return say(x, { content: L(items.length ? 'more.pick' : 'more.empty'), components: [...(items.length ? [select(id(x, 'more'), L('more.pick'), items.map(([value, label, emoji]) => ({ value, label, emoji })))] : []), ...link] });
};
STEPS.more = { run: async (x, s, _, [action]) => {
  if (!NEEDS[action] || action === 'more') return say(x, x.L('bar.expired'));
  if (!x.ctx.can(NEEDS[action])) return say(x, x.L('perm.grade', { perm: x.L(`perm.${NEEDS[action]}`) }));
  x.nonce = s.nonce;
  const window = (step, title, input) => x.interaction.showModal(modal(`tkm:${x.ticket.id}:${s.nonce}:${step}`, title, [input]));
  if (action === 'resolve') return window('resolve', x.L('more.resolve'), { id: 'text', label: x.L('resolve.label'), long: true, max: 2000 });
  if (action === 'escalate') return window('escalate', x.L('escalate.label'), { id: 'text', label: x.L('escalate.label'), long: true, max: 500 });
  if (action === 'rename') return window('rename', x.L('more.rename'), { id: 'text', label: x.L('title.label'), max: 100, value: x.ticket.subject || undefined });
  if (action === 'voice') {
    await hold(x);
    const r = await createManager(x.db, x.client, x.guildId).openVoiceChannel(x.ticket.id, x.ctx.actor);
    return say(x, r.ok ? `🔊 <#${r.channel.id}>` : refusal(x.L, r.error));
  }
  return ACTIONS[action](x);
} };
STEPS.resolve = { final: true, run: async x => {
  await hold(x);
  const r = await require('./resolution').resolveTicket({ db: x.db, client: x.client, guildId: x.guildId, ticket: x.ticket, solution: x.field('text'), actor: x.ctx.actor }).catch(e => { if (!e.status) throw e; return { error: e.message }; });
  return say(x, r.error ? refusal(x.L, r.error) : x.L('resolve.done'));
} };
STEPS.escalate = { final: true, run: async (x, s) => { await hold(x); return settle(x, await A.escalate(x.ctx, x.ticket, { reason: x.field('text'), expected: s.team }), r => x.L('assign.teamDone', { name: escapeMarkdown(r.team.name) }), n => say(x, n)); } };
STEPS.rename = { final: true, run: async (x, s) => { await hold(x); return settle(x, await A.setSubject(x.ctx, x.ticket, { subject: x.field('text'), expected: s.subject }), r => (r.subject ? x.L('rename.done', { subject: escapeMarkdown(r.subject) }) : x.L('rename.invalid')), n => say(x, n)); } };
const STEP_ACTION = { join: 'take', leave: 'take', people: 'assign', person: 'assign', team: 'assign', until: 'wait', wake: 'wait', noteAs: 'note', templates: 'reply', template: 'reply', again: 'reply', edit: 'reply', edited: 'reply', send: 'reply' };

// ── Entry: a click on the card, a choice, or a window sent back ──
const isCard = i => /^tk:/.test(i.customId || '');
async function handle(client, interaction) {
  const parts2 = interaction.customId.split(':');
  const [step, nonce, arg] = isCard(interaction) ? [null, null, parts2[2]] : [parts2[3], parts2[2], parts2[4]];
  const action = step ? STEP_ACTION[step] || step : parts2[1];
  if (!NEEDS[action] || (step && !STEPS[step])) return;
  const db = getTenantDb(interaction.guildId);
  if (!(await ensureSupport(interaction, client, db, NEEDS[action]))) return;
  const L = await require('./staffI18n').forInteraction(interaction);
  const ticket = await createManager(db, client, interaction.guildId).getOpenTicketByChannelId(interaction.channelId);
  const { user } = interaction;
  const x = {
    client, interaction, db, L, ticket, user, guildId: interaction.guildId, field: name => interaction.fields.getTextInputValue(name),
    ctx: { db, guildId: interaction.guildId, client, actor: { id: user.id, username: user.username, tag: user.tag || user.username, source: 'discord' }, can: await staffPermissionChecker(db, user.id), via: 'discord' },
  };
  if (!ticket || ticket.deleted_at || (step && String(ticket.id) !== parts2[1])) return interaction.reply({ content: L('notTicket'), flags: MessageFlags.Ephemeral });
  if (isCard(interaction) && !interaction.isModalSubmit?.()) return ACTIONS[action](x, arg);
  if (isCard(interaction)) return writeNote(x, x.field('text')); // the note's window, opened from the card
  const state = await stateOf(x, nonce, { take: !!STEPS[step].final });
  if (!state) return say(x, L('bar.expired'));
  x.nonce = nonce;
  return STEPS[step].run(x, state, arg, interaction.values || []);
}

module.exports = { isOurs, handle, readDate };
