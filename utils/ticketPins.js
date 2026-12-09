// Pinned tickets (v12, ROADMAP 1.11): each staff member pins the tickets they follow, shown on top
// of the ticket list. Personal: nobody else sees them. Only tickets the person can see are listed.
const MAX = 50;

async function pin(db, userId, ticketId) {
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM ticket_pins WHERE user_id = ?', [String(userId)]);
  if (Number(n) >= MAX) return { error: `${MAX} tickets épinglés au plus` };
  await db('INSERT IGNORE INTO ticket_pins (user_id, ticket_id) VALUES (?, ?)', [String(userId), ticketId]);
  return { ok: true };
}
async function unpin(db, userId, ticketId) {
  return (await db('DELETE FROM ticket_pins WHERE user_id = ? AND ticket_id = ?', [String(userId), ticketId])).affectedRows > 0;
}
async function isPinned(db, userId, ticketId) {
  return (await db('SELECT 1 FROM ticket_pins WHERE user_id = ? AND ticket_id = ?', [String(userId), ticketId])).length > 0;
}
// vis: { sql, params } from visibilityFilter (columns of tickets)
async function list(db, userId, vis) {
  return db(`SELECT id, subject, status, priority, stage, owner_tag, snoozed_until, last_message_at, created_at
    FROM tickets WHERE id IN (SELECT ticket_id FROM ticket_pins WHERE user_id = ?) AND ${vis.sql}
    ORDER BY status = 'open' DESC, COALESCE(last_message_at, created_at) DESC LIMIT ${MAX}`, [String(userId), ...vis.params]);
}

module.exports = { pin, unpin, isPinned, list, MAX };
