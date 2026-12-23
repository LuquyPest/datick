// v15.2: who asked, seen from a ticket — the contact card and the other tickets of the same person,
// whatever the address they wrote from (utils/contacts.js), within what the reader may see.
const RECENT = 8;

async function of(db, ticket, vis) {
  // Anonymised: every such ticket has the same owner, who is nobody
  if (ticket.anonymized_at) return { memberId: null, contact: null, total: 0, open: 0, tickets: [] };
  const card = await require('./contacts').resolve(db, ticket.owner_id);
  const ids = card.identities.map(i => i.value);
  const where = `owner_id IN (?) AND id <> ? AND ${vis.sql}`, params = [ids, ticket.id, ...vis.params];
  const tickets = await db(`SELECT id, subject, status, stage, priority, created_at, closed_at, last_message_at FROM tickets WHERE ${where} ORDER BY status = 'open' DESC, created_at DESC, id DESC LIMIT ${RECENT}`, params);
  const [n] = await db(`SELECT COUNT(*) AS total, COALESCE(SUM(status = 'open'), 0) AS open FROM tickets WHERE ${where}`, params);
  const c = card.contact;
  const [org] = c ? await db('SELECT o.id, o.name FROM contacts c JOIN organizations o ON o.id = c.organization_id WHERE c.id = ?', [c.id]).catch(() => []) : [];
  return {
    memberId: card.primary,
    contact: { name: c?.display_name || ticket.owner_tag, email: c?.email || null, since: c?.created_at || null, kinds: [...new Set(card.identities.map(i => i.kind))], organization: org || null },
    total: Number(n.total), open: Number(n.open), tickets,
  };
}

module.exports = { of };
