// Drafts of replies and internal notes, kept on the server per person and ticket (v12, ROADMAP 1.15)
// so that a reply started on one device goes on on another. The browser keeps its own copy for an
// instant restore (hooks/useDraft.js); the most recent of the two wins (last write wins: they are
// the same person's texts). Removed when the reply or note is sent, after DRAFT_DAYS days without a
// change, with the ticket, and when the ticket is anonymised.
const KINDS = ['reply', 'note'];
const MAX_LEN = 20000;
const DRAFT_DAYS = 30;

async function get(db, userId, ticketId) {
  const rows = await db('SELECT kind, content, updated_at FROM ticket_drafts WHERE user_id = ? AND ticket_id = ?', [String(userId), ticketId]);
  const out = {};
  for (const r of rows) out[r.kind] = { text: r.content, updatedAt: new Date(r.updated_at).toISOString() };
  return out;
}

// → { ok, updatedAt } or { error }
async function save(db, userId, ticketId, kind, text) {
  if (!KINDS.includes(kind)) return { error: 'Type de brouillon inconnu' };
  if (typeof text !== 'string') return { error: 'Texte attendu' };
  if (text.length > MAX_LEN) return { error: `Brouillon trop long (${MAX_LEN} caractères au plus)` };
  if (!text.trim()) { await clear(db, userId, ticketId, kind); return { ok: true, updatedAt: null }; }
  await db(`INSERT INTO ticket_drafts (user_id, ticket_id, kind, content) VALUES (?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE content = VALUES(content), updated_at = CURRENT_TIMESTAMP(3)`, [String(userId), ticketId, kind, text]);
  const [r] = await db('SELECT updated_at FROM ticket_drafts WHERE user_id = ? AND ticket_id = ? AND kind = ?', [String(userId), ticketId, kind]);
  return { ok: true, updatedAt: new Date(r.updated_at).toISOString() };
}

const clear = (db, userId, ticketId, kind) => db('DELETE FROM ticket_drafts WHERE user_id = ? AND ticket_id = ? AND kind = ?', [String(userId), ticketId, kind]).catch(() => null);

// The tickets where the person has a draft (markers of the ticket list), among those they see
async function mine(db, userId, vis) {
  return (await db(`SELECT DISTINCT d.ticket_id FROM ticket_drafts d JOIN tickets ON tickets.id = d.ticket_id
    WHERE d.user_id = ? AND ${vis.sql}`, [String(userId), ...vis.params])).map(r => r.ticket_id);
}

async function runPurge() {
  const { globalQuery } = require('./globalDb');
  const { getTenantDb } = require('./tenantDb');
  const guilds = await globalQuery("SELECT guild_id FROM guilds WHERE status = 'active'");
  let removed = 0;
  for (const { guild_id: g } of guilds) {
    const r = await getTenantDb(g)(`DELETE FROM ticket_drafts WHERE updated_at < DATE_SUB(NOW(), INTERVAL ${DRAFT_DAYS} DAY)`).catch(() => null);
    removed += r?.affectedRows || 0;
  }
  return { removed };
}

module.exports = { KINDS, MAX_LEN, DRAFT_DAYS, get, save, clear, mine, runPurge };
