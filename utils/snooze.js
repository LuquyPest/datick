// Waiting until a date (v12): « en attente jusqu'au … ». The ticket gets a wake-up time, moves to
// the stage « En attente » when the space can move it (kind waiting: the resolution objective
// pauses, utils/slaPolicies.js) and leaves the personal queue. At that time — or as soon as the
// requester writes — it wakes up: back to the stage it had, the event in its log, a live update,
// and a reminder (bell, push) to its assignees.
const { recordEvent } = require('./audit');

const MAX_DAYS = 365;
const SYSTEM = { id: 'system', username: 'Mise en attente', tag: 'Mise en attente' };

const managerOf = (db, client, guildId) => require('./ticketManager').createManager(db, client, guildId);

// until: Date or ISO string. → { ok, until, moved } or { error }
async function snooze({ db, client, guildId, ticket, until, actor }) {
  const at = new Date(until);
  if (Number.isNaN(at.getTime())) return { error: 'Date invalide' };
  if (at.getTime() < Date.now() + 60 * 1000) return { error: 'Choisis une date dans le futur' };
  if (at.getTime() > Date.now() + MAX_DAYS * 86400 * 1000) return { error: `Un an au plus (${MAX_DAYS} jours)` };
  if (ticket.status !== 'open') return { error: 'Ticket fermé' };
  const prev = ticket.stage || 'open';
  // Snoozed again: the stage to come back to stays the one before the first snooze
  await db('UPDATE tickets SET snoozed_until = ?, snooze_prev_stage = COALESCE(snooze_prev_stage, ?) WHERE id = ?', [at, prev, ticket.id]);
  let moved = false;
  if ((await require('./stages').kindOf(db, prev)) !== 'waiting') {
    const r = await managerOf(db, client, guildId).moveToStage(ticket.id, 'waiting', actor).catch(() => ({ ok: false }));
    moved = !!r.ok;
  }
  await recordEvent(db, { actor, action: 'ticket_snooze', ticketId: ticket.id, details: { until: at.toISOString(), moved } });
  require('./sse').broadcast('ticket', { id: ticket.id, snoozed_until: at, ...(moved ? { stage: 'waiting' } : {}) }, guildId);
  return { ok: true, until: at, moved };
}

// reason: 'time' (the date came), 'reply' (the requester wrote), 'manual'. → true when it woke up
async function wake({ db, client, guildId, ticketId, actor = SYSTEM, reason = 'time' }) {
  const [t] = await db('SELECT id, status, stage, subject, snoozed_until, snooze_prev_stage FROM tickets WHERE id = ?', [ticketId]);
  if (!t?.snoozed_until) return false;
  // Only one waker wins (the job and a reply at the same moment)
  const r = await db('UPDATE tickets SET snoozed_until = NULL, snooze_prev_stage = NULL WHERE id = ? AND snoozed_until IS NOT NULL', [ticketId]);
  if (!r.affectedRows) return false;
  if (t.status !== 'open') return true; // closed meanwhile: nothing more to do
  let stage = t.stage;
  // Back to the stage it had — only if it is still where the snooze put it
  if (t.stage === 'waiting' && t.snooze_prev_stage && t.snooze_prev_stage !== 'waiting') {
    const m = await managerOf(db, client, guildId).moveToStage(ticketId, t.snooze_prev_stage, actor).catch(() => ({ ok: false }));
    if (m.ok) stage = t.snooze_prev_stage;
  }
  await recordEvent(db, { actor, action: 'ticket_wake', ticketId, details: { reason } });
  const { broadcast, sendToUser } = require('./sse');
  broadcast('ticket', { id: ticketId, snoozed_until: null, stage }, guildId);
  const note = reason === 'reply' ? 'Le demandeur a répondu : fin de la mise en attente' : 'Fin de la mise en attente';
  const assignees = await db('SELECT user_id FROM ticket_assignees WHERE ticket_id = ?', [ticketId]).catch(() => []);
  for (const { user_id: userId } of assignees) {
    sendToUser(guildId, userId, 'reminder', { ticketId, subject: t.subject, note });
    require('../web/routes/push').sendPushToUser(guildId, userId, { type: 'reminder', title: '⏰ Rappel', body: `#${ticketId} · ${note}`, ticketId }).catch(() => null);
  }
  return true;
}

// Job « ticket-wake » (every minute): the snoozed tickets whose time came, in every active space
async function runWakeups(client) {
  const { globalQuery } = require('./globalDb');
  const { getTenantDb } = require('./tenantDb');
  const guilds = await globalQuery("SELECT guild_id FROM guilds WHERE status = 'active'");
  let woken = 0;
  for (const { guild_id: guildId } of guilds) {
    const db = getTenantDb(guildId);
    const due = await db('SELECT id FROM tickets WHERE snoozed_until IS NOT NULL AND snoozed_until <= NOW() ORDER BY snoozed_until LIMIT 100').catch(() => []);
    for (const { id } of due) {
      if (await wake({ db, client, guildId, ticketId: id, reason: 'time' }).catch(err => { console.error('ticket-wake', guildId, id, err.message); return false; })) woken++;
    }
  }
  return { woken };
}

module.exports = { snooze, wake, runWakeups, MAX_DAYS };
