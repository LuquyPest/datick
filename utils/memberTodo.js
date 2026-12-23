// What a requester has to do (v15.5): answer, confirm a resolution, give an agreement. Told by the
// server from the kind of the status and from the last message the requester can read, so that the page
// never needs the status given by the space nor why the staff waits.
const { getActiveGuilds } = require('./guildScan');
const { getTenantDb } = require('./tenantDb');

const TALK = ['user', 'reply', 'scheduled'];
// ticket: { status, merged_into, resolved_at, stage (its kind) }; last: source of the last message exchanged
function todoOf(ticket, last) {
  if (ticket.status !== 'open' || ticket.merged_into) return null;
  if (ticket.resolved_at) return 'confirm';
  return ticket.stage === 'waiting' && last && last !== 'user' ? 'reply' : null;
}
// The last message the requester can read of each ticket: ticket id → { source, at }
async function lastTalk(db, ids) {
  return new Map(ids.length ? (await db(`SELECT n.ticket_id, n.source, n.created_at FROM ticket_notes n JOIN (SELECT MAX(id) AS id FROM ticket_notes
    WHERE ticket_id IN (?) AND source IN (?) AND deleted_at IS NULL GROUP BY ticket_id) x ON x.id = n.id`, [ids, TALK])).map(r => [r.ticket_id, { source: r.source, at: r.created_at }]) : []);
}
// todo, and the latest news (v20.1): { from: 'client' | 'support', at }, null without any message
async function withTodo(db, tickets) {
  const last = await lastTalk(db, tickets.map(t => t.id));
  return tickets.map(t => { const l = last.get(t.id); return { ...t, todo: todoOf(t, l?.source), last: l ? { from: l.source === 'user' ? 'client' : 'support', at: l.at } : null }; });
}

// The agreements asked from this person by e-mail (utils/approvals.js), once their address is proven by
// the sign-in: the same ones as their links open, with the same few things about the ticket
const ASKED = `FROM ticket_approvals a JOIN tickets t ON t.id = a.ticket_id
  WHERE a.approver_email = ? AND a.status = 'pending' AND a.expires_at > NOW() AND t.status = 'open' AND t.deleted_at IS NULL`;
async function approvalsOf(member) {
  if (!member?.email) return [];
  const { portalEnabled, guildView, memberIds } = require('./memberPortal');
  const out = [];
  for (const { guild_id, guild_name } of await getActiveGuilds()) {
    try {
      const db = getTenantDb(guild_id);
      if (!(await portalEnabled(db))) continue;
      const rows = await db(`SELECT a.id, a.ticket_id, a.reason, a.requested_by_tag, a.created_at, t.subject, t.owner_tag ${ASKED} ORDER BY a.id LIMIT 50`, [member.email]);
      if (!rows.length) continue;
      const { name } = await guildView(db, { id: guild_id, name: guild_name || 'Support' }, memberIds(member));
      for (const a of rows) out.push({ id: a.id, guild: { id: guild_id, name }, ticketId: a.ticket_id, subject: a.subject, requester: a.owner_tag, reason: a.reason, by: a.requested_by_tag, createdAt: a.created_at });
    } catch { /* tenant DB unavailable */ }
  }
  return out;
}
// → { db, approval } or null: unknown, already answered, expired or asked from someone else look the same
async function approvalFor(member, guildId, id) {
  if (!member?.email || !(await getActiveGuilds()).some(g => g.guild_id === guildId)) return null;
  const db = getTenantDb(guildId);
  if (!(await require('./memberPortal').portalEnabled(db))) return null;
  const [approval] = await db(`SELECT a.* ${ASKED} AND a.id = ?`, [member.email, Number(id) || 0]);
  return approval ? { db, approval } : null;
}

module.exports = { todoOf, withTodo, approvalsOf, approvalFor };
