// Trash for tickets (v12, ROADMAP 1.10). Only a closed ticket goes to the trash: it then disappears
// from every list, search, report, the member space and the API (gradePermissions.visibilityFilter,
// checkAccess, NOT_CONFIDENTIAL), but stays restorable for TRASH_DAYS days. After that, or when a
// founder empties it at once, it is anonymised the way retention does (ticketRetention.anonymize):
// the row stays for the figures already computed, nothing personal is left. Never a hard DELETE.
const { recordEvent } = require('./audit');

const TRASH_DAYS = 30;
const BATCH = 200;

const by = actor => String(actor?.tag || actor?.username || '').slice(0, 100);
const sse = (guildId, id, extra) => { if (guildId) require('./sse').broadcast('ticket', { id, ...extra }, guildId); };

// → { ok } or { error, status }
async function trash({ db, guildId, ticket, actor }) {
  if (ticket.status !== 'closed') return { error: 'Seul un ticket fermé peut aller à la corbeille', status: 400 };
  const r = await db("UPDATE tickets SET deleted_at = NOW(), deleted_by = ? WHERE id = ? AND status = 'closed' AND deleted_at IS NULL", [by(actor), ticket.id]);
  if (!r.affectedRows) return { error: 'Ticket déjà à la corbeille', status: 400 };
  // A pinned ticket in the trash would leave an empty row in everyone's « Épinglés »
  await db('DELETE FROM ticket_pins WHERE ticket_id = ?', [ticket.id]).catch(() => null);
  await recordEvent(db, { actor, action: 'ticket_trash', ticketId: ticket.id });
  sse(guildId, ticket.id, { trashed: true });
  return { ok: true };
}

async function restore({ db, guildId, ticket, actor }) {
  if (ticket.anonymized_at) return { error: 'Ticket déjà purgé : il ne peut plus être restauré', status: 400 };
  const r = await db('UPDATE tickets SET deleted_at = NULL, deleted_by = NULL WHERE id = ? AND deleted_at IS NOT NULL', [ticket.id]);
  if (!r.affectedRows) return { error: 'Ce ticket n\'est pas à la corbeille', status: 400 };
  await recordEvent(db, { actor, action: 'ticket_restore', ticketId: ticket.id });
  sse(guildId, ticket.id, { restored: true });
  return { ok: true };
}

async function purge({ db, guildId, ticket, actor }) {
  if (!ticket.deleted_at) return { error: 'Ce ticket n\'est pas à la corbeille', status: 400 };
  if (ticket.anonymized_at) return { error: 'Ticket déjà purgé', status: 400 };
  await require('./ticketRetention').anonymize(db, [ticket.id], guildId);
  await recordEvent(db, { actor, action: 'ticket_purge', ticketId: ticket.id });
  sse(guildId, ticket.id, { purged: true });
  return { ok: true };
}

// The trash of what the person sees (vis: visibilityFilter(req, 'visibility_grade_id', { trashed: true }))
async function list(db, vis) {
  return db(`SELECT id, subject, owner_tag, closed_at, deleted_at, deleted_by,
      DATE_ADD(deleted_at, INTERVAL ${TRASH_DAYS} DAY) AS purge_at
    FROM tickets WHERE ${vis.sql} AND anonymized_at IS NULL ORDER BY deleted_at DESC LIMIT 200`, vis.params);
}

// One space: tickets past TRASH_DAYS anonymised, in batches
async function purgeDue(db, guildId) {
  const rows = await db(`SELECT id FROM tickets WHERE deleted_at IS NOT NULL AND deleted_at < DATE_SUB(NOW(), INTERVAL ${TRASH_DAYS} DAY) AND anonymized_at IS NULL ORDER BY deleted_at LIMIT ?`, [BATCH]);
  const ids = rows.map(r => r.id);
  if (!ids.length) return 0;
  await require('./ticketRetention').anonymize(db, ids, guildId);
  await recordEvent(db, { actor: { id: 'system', tag: 'Corbeille' }, action: 'ticket_purge', details: { count: ids.length, days: TRASH_DAYS } }).catch(() => null);
  for (const id of ids) sse(guildId, id, { purged: true });
  return ids.length;
}

async function runPurge() {
  const { globalQuery } = require('./globalDb');
  const { getTenantDb } = require('./tenantDb');
  const guilds = await globalQuery("SELECT guild_id FROM guilds WHERE status = 'active'");
  let purged = 0;
  for (const { guild_id: guildId } of guilds) {
    purged += await purgeDue(getTenantDb(guildId), guildId).catch(err => { console.error('trash-purge', guildId, err.message); return 0; });
  }
  return { purged };
}

module.exports = { trash, restore, purge, list, purgeDue, runPurge, TRASH_DAYS };
