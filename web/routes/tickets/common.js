// What the routes of the tickets share: reading a ticket with the rights of the reader, its assignees,
// the values accepted.
const { createManager } = require('../../../utils/ticketManager');
const { broadcast } = require('../../../utils/sse');
const { getVisibleGradeIds, visibilityFilter, canUserSeeTicket, holdsTicketRole } = require('../../../utils/gradePermissions');
const TL = require('../../../utils/ticketLinks');

const VALID_STATUS   = new Set(['open', 'closed']);
const VALID_PRIORITY = new Set(['low', 'normal', 'urgent']);
// Stages: built-in or « s_<id> » (custom statuses, utils/stages.js), checked against the space's list
const STAGE_RE       = /^(open|waiting|in_progress|s_\d{1,9})$/;
const isStage = async (db, key) => STAGE_RE.test(String(key || '')) && !!(await require('../../../utils/stages').stageOf(db, key));
const SNOWFLAKE_RE   = /^\d{17,20}$/;

async function checkAccess(req, ticketId, { trashed = false } = {}) {
  const [ticket] = await req.guildDb('SELECT * FROM tickets WHERE id = ?', [ticketId]);
  // v12: a ticket in the trash does not exist for the other routes (nothing changes it there)
  if (!ticket || !!ticket.deleted_at !== trashed) return { ticket: null, denied: false };
  if (req.userIsFondateur) return { ticket, denied: false };
  if (ticket.visibility_grade_id) {
    const visibleIds = await getVisibleGradeIds(req.session.user.id, req.guildDb);
    if (!visibleIds.includes(ticket.visibility_grade_id)) {
      return { ticket, denied: true };
    }
  }
  // Tag attached to a staff role: only the role's members
  if (!(await holdsTicketRole(req.guildDb, req.session.user.id, ticket.id))) return { ticket, denied: true };
  return { ticket, denied: false };
}

function hasPerm(req, perm) {
  return req.userIsFondateur || req.userPermissions?.has(perm);
}

// Loads req.params.id, enforcing view_tickets + grade visibility + any extra permission.
// Sends the error response itself and returns null when access is refused.
async function loadTicket(req, res, ...perms) {
  const missing = ['view_tickets', ...perms].find(p => !hasPerm(req, p));
  if (missing) { res.status(403).json({ error: 'Permission insuffisante' }); return null; }
  const { ticket, denied } = await checkAccess(req, req.params.id);
  if (!ticket) { res.status(404).json({ error: 'Ticket introuvable' }); return null; }
  if (denied)  { res.status(403).json({ error: 'Accès refusé' }); return null; }
  return ticket;
}

// A staff member who can be assigned to `ticket` (dashboard support/fondateur allowed to see it), or null.
async function findAssignableStaff(req, userId, ticket) {
  if (!SNOWFLAKE_RE.test(String(userId))) return null;
  const [u] = await req.guildDb("SELECT user_id, username FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [String(userId)]);
  if (!u) return null;
  if (ticket && !(await canUserSeeTicket(req.guildDb, u.user_id, ticket))) return null;
  return { id: u.user_id, username: u.username, tag: u.username };
}

function getManager(req) {
  return createManager(req.guildDb, req.app.locals.client, req.guildId);
}

const traceConfidential = (req, ticket, kind) => require('../../../utils/confidentialAccess')
  .logConfidentialAccess(req.guildDb, req.guildId, ticket, { id: req.session.user.id, tag: req.session.user.username }, kind, req.ip);
async function linkedTickets(req, ticketId) {
  return TL.listLinks(req.guildDb, ticketId, await visibilityFilter(req, 't.visibility_grade_id'));
}

// Channel message + topic refresh + live update after the assignee list changed.
async function notifyAssignment(req, ticket, message) {
  const tm = getManager(req);
  const client = req.app.locals.client;
  if (client && ticket.channel_id) {
    const channel = await client.channels.fetch(ticket.channel_id).catch(() => null);
    if (channel) await channel.send(message).catch(() => null);
  }
  await tm.updateChannelTopic(ticket.id).catch(() => null);
  const assignees = await tm.getAssignees(ticket.id);
  const [t] = await req.guildDb('SELECT claimed_by FROM tickets WHERE id = ?', [ticket.id]);
  broadcast('ticket', { id: ticket.id, claimed_by: t?.claimed_by || null, assignees }, req.guildId);
}

module.exports = {
  SNOWFLAKE_RE, STAGE_RE, VALID_PRIORITY, VALID_STATUS, checkAccess, findAssignableStaff, getManager, hasPerm, isStage, linkedTickets, loadTicket, notifyAssignment, traceConfidential,
};
