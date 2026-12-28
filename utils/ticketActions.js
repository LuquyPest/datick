// What a member of the team does on a ticket (v23.0): one place for the rules, used by the routes of the
// dashboard (web/routes/tickets) and by the buttons of Discord (utils/ticketBar.js). Who may reach the ticket is
// checked before (loadTicket there, ensureSupport here); the permission of each action is in NEEDS.
//
// ctx: { db, guildId, client, actor: { id, username, tag, source }, can(permission), via: 'dashboard' | 'discord' }
// Every function → { ok: true, … } or { status, error, conflict?, secret?, workflow? }: the error in French, as the
// dashboard expects it (Discord says it in the reader's language, utils/staffErrors.js).
// expected: the value the person was shown; undefined compares nothing (utils/ticketEditGuard.js).
const { broadcast } = require('./sse');
const { recordEvent } = require('./audit');
const { parseJsonField } = require('./jsonField');
const G = require('./ticketEditGuard');

const NEEDS = {
  priority: 'reply_ticket', stage: 'reply_ticket', team: 'claim_ticket', assignees: 'claim_ticket',
  note: 'reply_ticket', template: 'reply_ticket', snooze: 'reply_ticket', subject: 'reply_ticket', escalate: 'claim_ticket', resolve: 'close_ticket',
};
const PRIORITIES = ['low', 'normal', 'urgent'];
const NOTE_MAX = 2000;
const CLOSED = { status: 400, error: 'Ticket fermé' };
const no = (status, error) => ({ status, error });
const managerOf = ctx => require('./ticketManager').createManager(ctx.db, ctx.client, ctx.guildId);
const base = (ctx, ticket) => ({ db: ctx.db, guildId: ctx.guildId, ticket });

// Runs act() while the ticket is held for this change
async function guarded(held, act) {
  const h = await held;
  if (h.error) return h;
  try { return await act(); } finally { await h.release(); }
}

// ── Messages of the ticket's channel ──
async function channelOf(ctx, ticket) {
  return ctx.client && ticket.channel_id ? ctx.client.channels.fetch(ticket.channel_id).catch(() => null) : null;
}
const spaceText = ctx => require('./staffI18n').staffT(ctx.guildId, { client: ctx.client });

// Someone takes, gives, leaves a ticket: said in its channel, the topic and the open pages follow.
// key: tm.took, tm.given, tm.left, tm.removed
async function assignmentChanged(ctx, ticket, key, vars) {
  const channel = await channelOf(ctx, ticket);
  if (channel) {
    const L = await spaceText(ctx);
    await channel.send(L(key, { ...vars, via: ctx.via === 'discord' ? '' : L('tm.viaDashboard') })).catch(() => null);
  }
  const tm = managerOf(ctx);
  await tm.updateChannelTopic(ticket.id).catch(() => null);
  const assignees = await tm.getAssignees(ticket.id);
  const [t] = await ctx.db('SELECT claimed_by FROM tickets WHERE id = ?', [ticket.id]);
  broadcast('ticket', { id: ticket.id, claimed_by: t?.claimed_by || null, assignees }, ctx.guildId);
  return assignees;
}

// ── Priority ──
async function setPriority(ctx, ticket, { priority, expected }) {
  if (!PRIORITIES.includes(priority)) return no(400, 'Priorité invalide');
  return guarded(G.holdField({ ...base(ctx, ticket), field: 'priority', expected }), async () => {
    const tm = managerOf(ctx);
    await tm.setPriority(ticket.id, priority, ctx.actor);
    await tm.updateChannelTopic(ticket.id).catch(() => null);
    broadcast('ticket', { id: ticket.id, priority }, ctx.guildId);
    if (priority === 'urgent') await pingUrgent(ctx, ticket);
    return { ok: true, priority };
  });
}
// The support roles are called when a ticket becomes urgent
async function pingUrgent(ctx, ticket) {
  const [cfg] = await ctx.db('SELECT support_role_ids FROM guild_config WHERE id = 1');
  const roles = parseJsonField(cfg?.support_role_ids);
  const channel = roles.length ? await channelOf(ctx, ticket) : null;
  if (channel) await channel.send({ content: (await spaceText(ctx))('priority.urgentPing', { mentions: roles.map(id => `<@&${id}>`).join(' ') }), allowedMentions: { roles } }).catch(() => null);
}

// Urgency × impact (v5.1). level null: computed
async function setMatrix(ctx, ticket, { urgency, impact, level, expected }) {
  const pm = require('./priorityMatrix');
  if (!(await pm.matrixSettings(ctx.db)).enabled) return no(400, 'La matrice de priorité n\'est pas activée (Paramètres → Tickets)');
  const n = v => (v === undefined || v === null ? v : Number(v));
  return guarded(G.holdMatrix({ ...base(ctx, ticket), expected }), async () => {
    try { return { ok: true, ...(await pm.setMatrixPriority({ db: ctx.db, client: ctx.client, guildId: ctx.guildId, ticket, urgency: n(urgency), impact: n(impact), level: n(level) ?? null, actor: ctx.actor })) }; }
    catch (err) { if (err.status) return no(err.status, err.message); throw err; }
  });
}

// ── Status: the workflow of the space decides ──
async function moveStage(ctx, ticket, { stage, expected }) {
  if (ticket.status !== 'open') return CLOSED;
  if (!/^(open|waiting|in_progress|s_\d{1,9})$/.test(String(stage || '')) || !(await require('./stages').stageOf(ctx.db, stage))) return no(400, 'Statut invalide');
  const wf = await require('./workflow').check(ctx.db, ticket, stage, ctx.can);
  if (!wf.ok) return { status: wf.status, error: wf.error, workflow: true };
  if (!ctx.client) return no(503, 'Bot Discord non disponible');
  return guarded(G.holdField({ ...base(ctx, ticket), field: 'stage', expected }), async () => {
    const tm = managerOf(ctx);
    const r = await tm.moveToStage(ticket.id, stage, ctx.actor);
    if (!r.ok) return no(400, r.error);
    await tm.updateChannelTopic(ticket.id).catch(() => null);
    broadcast('ticket', { id: ticket.id, stage }, ctx.guildId);
    return { ok: true, stage, label: r.label };
  });
}

// ── Team: one that assigns gives the ticket to one of its members if nobody has it (v4.2) ──
function announceTeam(ctx, ticket, r, teamId) {
  broadcast('ticket', { id: ticket.id, team_id: teamId }, ctx.guildId);
  if (r.assignee) broadcast('assigned', { ticketId: ticket.id, userId: r.assignee }, ctx.guildId);
}
async function setTeam(ctx, ticket, { teamId, expected }) {
  if (ticket.status !== 'open') return CLOSED;
  const teams = require('./teams');
  const id = teamId ? parseInt(teamId) : null;
  if (id && !(await teams.teamOf(ctx.db, id))) return no(400, 'Équipe introuvable');
  return guarded(G.holdField({ ...base(ctx, ticket), field: 'team', expected }), async () => {
    const r = await teams.setTeam({ db: ctx.db, tm: managerOf(ctx), ticket, teamId: id, actor: ctx.actor });
    announceTeam(ctx, ticket, r, r.teamId);
    return { ok: true, ...r };
  });
}
// To the team of the next level (v7). expected: the team shown, so two people do not climb two levels (v21)
async function escalate(ctx, ticket, { reason, keepAssignees = false, expected }) {
  return guarded(G.holdField({ ...base(ctx, ticket), field: 'team', expected }), async () => {
    const r = await require('./supportLevels').escalate({ db: ctx.db, tm: managerOf(ctx), ticket, reason, keepAssignees, actor: ctx.actor });
    if (r.error) return no(r.status || 400, r.error);
    announceTeam(ctx, ticket, r, r.team.id);
    return r;
  });
}

// ── Waiting until a date (utils/snooze.js) ──
// until: a date, or null to go on now. expected: the end of the waiting shown (ISO), null for none
async function snooze(ctx, ticket, { until, expected }) {
  const S = require('./snooze'), who = { db: ctx.db, client: ctx.client, guildId: ctx.guildId, actor: ctx.actor };
  return guarded(G.holdField({ ...base(ctx, ticket), field: 'snooze', expected }), async () => {
    if (until === null) return await S.wake({ ...who, ticketId: ticket.id, reason: 'manual' }) ? { ok: true } : no(400, 'Ce ticket n\'est pas en attente');
    const r = await S.snooze({ ...who, ticket, until });
    return r.error ? no(400, r.error) : r;
  });
}

// ── Title: also the name of the Discord channel ──
async function setSubject(ctx, ticket, { subject, expected }) {
  if (subject !== undefined && subject !== null && typeof subject !== 'string') return no(400, 'Titre invalide');
  return guarded(G.holdField({ ...base(ctx, ticket), field: 'subject', expected }), async () => {
    const r = await managerOf(ctx).setSubject(ticket.id, subject, ctx.actor);
    await require('./slaPolicies').refreshQuietly(ctx.db, ticket.id);
    return { ok: true, subject: r.subject, channelName: r.channelName };
  });
}

// ── People ──
// A member of the team who can be given this ticket (support or founder, allowed to see it), or null
async function assignable(db, userId, ticket) {
  if (!/^\d{17,20}$/.test(String(userId))) return null;
  const [u] = await db("SELECT user_id, username FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [String(userId)]);
  if (!u) return null;
  if (ticket && !(await require('./gradePermissions').canUserSeeTicket(db, u.user_id, ticket))) return null;
  return { id: u.user_id, username: u.username, tag: u.username };
}
async function assign(ctx, ticket, { userId, expected }) {
  if (ticket.status !== 'open') return CLOSED;
  const target = await assignable(ctx.db, userId, ticket);
  if (!target) return no(400, 'Membre du staff introuvable ou sans accès à ce ticket');
  return guarded(G.holdList({ ...base(ctx, ticket), list: 'assignees', expected }), async () => {
    const added = await managerOf(ctx).addAssignee(ticket.id, target, ctx.actor);
    if (added) await assignmentChanged(ctx, ticket, target.id === String(ctx.actor.id) ? 'tm.took' : 'tm.given', { name: target.username, uid: target.id, by: ctx.actor.username });
    return { ok: true, added, target, assignees: await managerOf(ctx).getAssignees(ticket.id) };
  });
}
async function unassign(ctx, ticket, { userId, expected }) {
  if (ticket.status !== 'open') return CLOSED;
  const uid = String(userId);
  return guarded(G.holdList({ ...base(ctx, ticket), list: 'assignees', expected }), async () => {
    const removed = await managerOf(ctx).removeAssignee(ticket.id, uid, ctx.actor);
    const [u] = await ctx.db('SELECT username FROM dashboard_users WHERE user_id = ?', [uid]);
    const name = u?.username || uid;
    if (removed) await assignmentChanged(ctx, ticket, uid === String(ctx.actor.id) ? 'tm.left' : 'tm.removed', { name, by: ctx.actor.username });
    return { ok: true, removed, name, assignees: await managerOf(ctx).getAssignees(ticket.id) };
  });
}

// ── Internal note ──
// secrets: what to do with a password found in it ('mask' or 'send'); without it, a refusal with what was found.
// post(channel, text): how the note shows in the ticket's channel
async function addNote(ctx, ticket, { content, secrets, post }) {
  const { db, guildId, actor, client } = ctx;
  if (!content || typeof content !== 'string' || !content.trim()) return no(400, 'Contenu requis');
  if (content.length > NOTE_MAX) return no(400, 'Contenu trop long (max 2000 caractères)');
  const S = require('./ticketSecrets');
  const safe = await S.checkOutgoing({ db, guildId, ticket, content: content.trim(), choice: secrets, internal: true, actor });
  if (safe.error) return safe;
  const text = safe.content;
  await recordEvent(db, { actor, action: 'ticket_note', ticketId: ticket.id, details: { excerpt: text.slice(0, 120) } });
  const r = await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, ?, ?, ?, 'web')", [ticket.id, actor.id, actor.username, text]);
  await S.keep(db, { ticketId: ticket.id, noteId: r.insertId, sealed: safe.sealed, author: actor });
  if (ctx.via !== 'discord') await require('./ticketDrafts').clear(db, actor.id, ticket.id, 'note');
  require('./webhookEmitter').fireNoteWebhook(db, { ticketId: ticket.id, noteId: r.insertId, author: actor.username, via: ctx.via });
  const channel = ticket.status === 'open' ? await channelOf(ctx, ticket) : null;
  if (channel) await post(channel, text).catch(() => null);
  const note = {
    id: r.insertId, author_id: actor.id, author_tag: actor.username, content: text, source: 'web', created_at: new Date(),
    ...(safe.sealed.length ? { hidden: await S.hiddenOf(db, ticket.id, r.insertId) } : {}),
  };
  broadcast('note', { ticketId: ticket.id, note }, guildId);
  require('./followers').notifyFollowers(db, guildId, ticket, { kind: 'note', by: actor.username, byId: actor.id, excerpt: text }).catch(() => null);
  const mentioned = await require('./mentions').notifyMentions(db, client, guildId, ticket, text, { id: actor.id, username: actor.username });
  return { ok: true, note, mentioned };
}

// ── Reply with a template, then its actions ──
// Each action asks for its own permission; one refused or impossible is reported, not fatal.
// since / force: the last message shown, and « send it all the same »; send(content): how the reply leaves
async function sendTemplate(ctx, ticket, { template, content, since, force, secrets, send }) {
  const { db, guildId, actor, client } = ctx;
  if (ticket.status !== 'open') return CLOSED;
  const text = typeof content === 'string' ? content.trim() : '';
  if (!text) return no(400, 'Contenu requis');
  if (text.length > 2000) return no(400, 'Contenu trop long (max 2000)');
  return guarded(G.holdReply({ ...base(ctx, ticket), userId: actor.id, since, force }), async () => {
    const safe = await require('./ticketSecrets').checkOutgoing({ db, guildId, ticket, content: text, choice: secrets, actor });
    if (safe.error) return safe;
    await send(safe.content);
    if (template.scope === 'instance') await require('./instanceTemplates').countInstanceTemplateUse(template.id);
    else await db('UPDATE reply_templates SET use_count = use_count + 1 WHERE id = ?', [template.id]);
    const tm = managerOf(ctx);
    const { applied, warnings } = await require('./macroActions').applyMacroActions({ client, db, guildId, tm, ticket, actions: parseJsonField(template.actions, null), actor, can: ctx.can });
    const [fresh] = await db('SELECT status, stage, priority FROM tickets WHERE id = ?', [ticket.id]);
    broadcast('ticket', { id: ticket.id, ...fresh, assignees: await tm.getAssignees(ticket.id) }, guildId);
    return { ok: true, applied, warnings, ticket: fresh };
  });
}

module.exports = { NEEDS, PRIORITIES, NOTE_MAX, setPriority, setMatrix, moveStage, setTeam, escalate, snooze, setSubject, assignable, assign, unassign, assignmentChanged, addNote, sendTemplate };
