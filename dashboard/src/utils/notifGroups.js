// v12 (ROADMAP 3.4): the notifications of one ticket together, in the order of the most recent one.
// Those without a ticket stay alone. → [{ key, ticketId, items (newest first), unread }]
export function groupByTicket(items) {
  const groups = [];
  const byTicket = new Map();
  for (const n of items) {
    if (n.ticketId && !n.hidden) {
      const g = byTicket.get(Number(n.ticketId));
      if (g) { g.items.push(n); if (!n.read) g.unread++; continue; }
    }
    const g = { key: n.ticketId && !n.hidden ? `t${n.ticketId}` : `n${n.id}`, ticketId: n.ticketId && !n.hidden ? Number(n.ticketId) : null, items: [n], unread: n.read ? 0 : 1 };
    if (g.ticketId) byTicket.set(g.ticketId, g);
    groups.push(g);
  }
  return groups;
}

export function timeAgo(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'à l\'instant';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return `${Math.floor(s / 86400)} j`;
}
