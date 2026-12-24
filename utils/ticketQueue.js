// The open tickets to handle, the most pressing first: SLA breached (most overdue first), SLA close to
// expiry, requester waiting for an answer (oldest first), then priority. Each ticket carries the reasons
// shown in the dashboard. Used by « Ma file » (GET /api/tickets/queue) and the home page (utils/todoNow.js).
const { slaStatus } = require('./sla');
const NEXT = require('./ticketNext');

const PRIORITY_RANK = { urgent: 2, normal: 1, low: 0 };
const MINE = 'EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = tickets.id AND a.user_id = ?)';
const NOBODY = 'NOT EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = tickets.id)';

// where: { sql, params } on `tickets`; vis: utils/gradePermissions.js visibilityFilter
async function workQueue(db, where, vis) {
  const rows = await db(
    `SELECT id, owner_id, owner_tag, channel_id, status, stage, stage_changed_at, subject, priority, created_at, last_message_at,
            first_response_at, resolved_at, closed_at, snoozed_until, sla_policy_id, tto_due_at, ttr_due_at, sla_paused_at, nrt_since, nrt_due_at, team_since, ola_due_at,
            (SELECT MAX(created_at) FROM ticket_notes n WHERE n.ticket_id = tickets.id AND n.source = 'user') AS last_member_at,
            (SELECT MAX(created_at) FROM ticket_notes n WHERE n.ticket_id = tickets.id AND n.source IN ('reply', 'scheduled')) AS last_staff_at
     FROM tickets WHERE status = 'open' AND snoozed_until IS NULL AND ${where.sql} AND ${vis.sql} LIMIT 300`,
    [...where.params, ...vis.params]
  );
  const slaCfg = await require('./stages').withStageSla(db, (await db('SELECT sla_open_hours, sla_waiting_hours, sla_in_progress_hours FROM guild_config WHERE id = 1'))[0]);
  const now = Date.now();
  const objectivesOf = require('./slaPolicies').objectives;
  const queue = rows.map(t => {
    // The stage deadline, or else the most pressing SLA objective (first response, then resolution)
    let sla = slaStatus(t, slaCfg, now);
    const ob = objectivesOf(t, now);
    const all = [ob?.tto, ob?.nrt, ob?.ttr, ob?.ola].filter(Boolean);
    const worst = all.find(o => o.state === 'breached') || all.find(o => o.state === 'warning');
    if (worst && sla?.state !== 'breached' && !(sla?.state === 'warning' && worst.state === 'warning')) {
      sla = worst.state === 'breached' ? { state: 'breached', hours: 0, elapsedMinutes: worst.minutesLate } : { state: 'warning', hours: worst.minutesLeft / 60, elapsedMinutes: 0 };
    }
    const waitingSince = NEXT.waitingSince(t), next = NEXT.nextStep(t);
    const reasons = [];
    if (sla?.state === 'breached') reasons.push({ type: 'breached', minutes: sla.elapsedMinutes - sla.hours * 60 });
    else if (sla?.state === 'warning') reasons.push({ type: 'warning', minutes: sla.hours * 60 - sla.elapsedMinutes });
    if (waitingSince) reasons.push({ type: 'member_waiting', minutes: Math.floor((now - waitingSince.getTime()) / 60000) });
    if (t.priority === 'urgent') reasons.push({ type: 'urgent' });
    const overdue = sla?.state === 'breached' ? sla.elapsedMinutes - sla.hours * 60 : 0;
    return {
      ...t, sla, waitingSince, reasons, next,
      // v20: what is expected, for « Ma file »: a deadline first, then the requesters who wait, then the rest
      group: ['breached', 'warning'].includes(sla?.state) ? 'late' : ['reply', 'first'].includes(next?.type) ? 'reply' : 'rest',
      _rank: [sla?.state === 'breached' ? 3 : sla?.state === 'warning' ? 2 : waitingSince ? 1 : 0, overdue, waitingSince ? now - waitingSince.getTime() : 0, PRIORITY_RANK[t.priority] ?? 1],
    };
  });
  queue.sort((a, b) => {
    for (let i = 0; i < a._rank.length; i++) if (a._rank[i] !== b._rank[i]) return b._rank[i] - a._rank[i];
    return new Date(a.created_at) - new Date(b.created_at);
  });
  return queue.map(({ _rank, ...t }) => t);
}

module.exports = { workQueue, MINE, NOBODY };
