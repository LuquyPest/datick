// When a ticket was last looked at on this browser (set by the ticket page): a message newer than
// that is unread — the dot of the ticket list, the badge of a tab (v12.2)
export function isUnread(ticketId, lastMessageAt) {
  if (!lastMessageAt) return false;
  const seen = localStorage.getItem(`ticket_seen_${ticketId}`);
  if (!seen) return true;
  return new Date(lastMessageAt).getTime() > parseInt(seen, 10);
}
