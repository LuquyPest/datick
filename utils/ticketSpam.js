// « Spam » on a ticket (v12, ROADMAP 1.11): closed without a word to the requester (no closing
// message, no survey, not in the staff's closing stats), flagged, and, when asked, its requester
// blocked (blacklist: Discord, e-mail and member space alike). « Pas un spam » removes the flag only:
// the ticket stays closed and a block is lifted from the blacklist page.
const { recordEvent } = require('./audit');

// → { ok, blocked } or { error, status }
async function markSpam({ db, tm, ticket, actor, block = false }) {
  if (ticket.spam_at) return { error: 'Ticket déjà marqué comme spam', status: 400 };
  if (block) {
    // Never a member of the staff (a colleague's test ticket, a mistaken click)
    const [staff] = await db("SELECT 1 FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [String(ticket.owner_id)]);
    if (staff) return { error: 'Le demandeur fait partie du staff : il n\'est pas bloqué', status: 400 };
  }
  const r = await db('UPDATE tickets SET spam_at = NOW(), spam_by = ? WHERE id = ? AND spam_at IS NULL', [String(actor.tag || actor.username || '').slice(0, 100), ticket.id]);
  if (!r.affectedRows) return { error: 'Ticket déjà marqué comme spam', status: 400 };
  if (ticket.status === 'open') {
    const by = { ...actor, silent: true, reason: 'spam' };
    const channel = await tm.channelOf(ticket);
    if (channel) await tm.closeTicketWithTranscript(channel, by);
    else {
      await db("UPDATE tickets SET status = 'closed', closed_at = NOW(), closed_by_tag = ? WHERE id = ?", [by.tag, ticket.id]);
      await recordEvent(db, { actor: by, action: 'ticket_close', ticketId: ticket.id, details: { reason: 'spam' } });
    }
  }
  if (block) await tm.addToBlacklist(ticket.owner_id, ticket.owner_tag, `Spam (ticket #${ticket.id})`, actor);
  await recordEvent(db, { actor, action: 'ticket_spam', ticketId: ticket.id, details: { blocked: !!block } });
  return { ok: true, blocked: !!block };
}

async function unmarkSpam({ db, ticket, actor }) {
  const r = await db('UPDATE tickets SET spam_at = NULL, spam_by = NULL WHERE id = ? AND spam_at IS NOT NULL', [ticket.id]);
  if (!r.affectedRows) return false;
  await recordEvent(db, { actor, action: 'ticket_not_spam', ticketId: ticket.id });
  return true;
}

module.exports = { markSpam, unmarkSpam };
