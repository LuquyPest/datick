// v20: what is expected on an open ticket. « Waiting for our reply »: the last message is the requester's
// and the ticket is not put off until a date. Same meaning in the list (filter « waiting »), « Ma file »,
// the team inbox and the ticket page.
const MEMBER_AT = "(SELECT MAX(n.created_at) FROM ticket_notes n WHERE n.ticket_id = tickets.id AND n.source = 'user')";
const STAFF_AT = "(SELECT MAX(n.created_at) FROM ticket_notes n WHERE n.ticket_id = tickets.id AND n.source IN ('reply', 'scheduled'))";

// On the table `tickets`, not aliased
const WAITING_SQL = {
  staff: `tickets.status = 'open' AND tickets.snoozed_until IS NULL AND ${MEMBER_AT} > COALESCE(${STAFF_AT}, '1970-01-01')`,
  requester: `tickets.status = 'open' AND ${STAFF_AT} >= COALESCE(${MEMBER_AT}, '1970-01-01')`,
};

const newer = (a, b) => !!a && (!b || new Date(a) > new Date(b));
// t: a ticket with last_member_at and last_staff_at
const waitingSince = t => (t.status === 'open' && !t.snoozed_until && newer(t.last_member_at, t.last_staff_at) ? new Date(t.last_member_at) : null);

// The next thing to do: { type, since }
//   snoozed   put off until a date       confirm  solved, the requester has to confirm
//   first     nobody has answered yet    reply    the requester wrote last
//   requester we wrote last: the answer is expected from the requester
function nextStep(t) {
  if (t.status !== 'open') return null;
  if (t.snoozed_until) return { type: 'snoozed', since: t.snoozed_until };
  const since = waitingSince(t);
  if (since) return { type: t.last_staff_at ? 'reply' : 'first', since };
  if (t.resolved_at) return { type: 'confirm', since: t.resolved_at };
  if (!t.last_staff_at) return t.first_response_at ? { type: 'requester', since: t.first_response_at } : { type: 'first', since: t.created_at };
  return { type: 'requester', since: t.last_staff_at };
}

// Adds last_member_at and last_staff_at to the tickets of a page
async function withLastMessages(db, tickets) {
  if (!tickets.length) return tickets;
  const rows = await db(`SELECT ticket_id, MAX(IF(source = 'user', created_at, NULL)) AS last_member_at, MAX(IF(source <> 'user', created_at, NULL)) AS last_staff_at
    FROM ticket_notes WHERE ticket_id IN (?) AND source IN ('user', 'reply', 'scheduled') GROUP BY ticket_id`, [tickets.map(t => t.id)]);
  const by = new Map(rows.map(r => [r.ticket_id, r]));
  return tickets.map(t => ({ ...t, last_member_at: by.get(t.id)?.last_member_at || null, last_staff_at: by.get(t.id)?.last_staff_at || null }));
}

module.exports = { WAITING_SQL, waitingSince, nextStep, withLastMessages };
