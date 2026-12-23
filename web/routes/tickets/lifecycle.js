// Life of a ticket: status, resolution, merging, splitting, links, trash, spam
const express = require('express');
const router = express.Router();
const { broadcast } = require('../../../utils/sse');
const { visibilityFilter } = require('../../../utils/gradePermissions');
const { recordEvent, dashboardActor } = require('../../../utils/audit');
const TL = require('../../../utils/ticketLinks');
const { VALID_STATUS, checkAccess, getManager, hasPerm, isStage, linkedTickets, loadTicket } = require('./common');

// v12: the same, for a ticket that is in the trash (restore, purge)
async function loadTrashed(req, res, ...perms) {
  const missing = ['view_tickets', ...perms].find(p => !hasPerm(req, p));
  if (missing) { res.status(403).json({ error: 'Permission insuffisante' }); return null; }
  const { ticket, denied } = await checkAccess(req, req.params.id, { trashed: true });
  if (!ticket) { res.status(404).json({ error: 'Ticket introuvable' }); return null; }
  if (denied)  { res.status(403).json({ error: 'Accès refusé' }); return null; }
  return ticket;
}

// v12 (ROADMAP 2.1): GET /api/tickets/:id/transitions — the statuses this person can move the ticket
// to under the workflow of the space, each with the reason when it is refused
router.get('/:id/transitions', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    res.json(await require('../../../utils/workflow').options(req.guildDb, ticket, p => hasPerm(req, p)));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// v12: trash — GET /api/tickets/trash, POST /:id/trash (closed tickets), POST /:id/restore,
// DELETE /:id/trash (anonymised at once, founder only; otherwise after TRASH_DAYS days)
router.get('/trash', async (req, res) => {
  if (!hasPerm(req, 'view_tickets') || !hasPerm(req, 'close_ticket')) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const T = require('../../../utils/ticketTrash');
    res.json({ days: T.TRASH_DAYS, items: await T.list(req.guildDb, await visibilityFilter(req, 'visibility_grade_id', { trashed: true })) });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.post('/:id/trash', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'close_ticket');
    if (!ticket) return;
    const r = await require('../../../utils/ticketTrash').trash({ db: req.guildDb, guildId: req.guildId, ticket, actor: dashboardActor(req) });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(r);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.post('/:id/restore', async (req, res) => {
  try {
    const ticket = await loadTrashed(req, res, 'close_ticket');
    if (!ticket) return;
    const r = await require('../../../utils/ticketTrash').restore({ db: req.guildDb, guildId: req.guildId, ticket, actor: dashboardActor(req) });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(r);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.delete('/:id/trash', async (req, res) => {
  try {
    if (!req.userIsFondateur) return res.status(403).json({ error: 'Supprimer définitivement est réservé au fondateur' });
    const ticket = await loadTrashed(req, res, 'close_ticket');
    if (!ticket) return;
    const r = await require('../../../utils/ticketTrash').purge({ db: req.guildDb, guildId: req.guildId, ticket, actor: dashboardActor(req) });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(r);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// v12: POST /api/tickets/:id/spam { block } — closed silently, flagged, requester blocked if asked; DELETE: « Pas un spam »
router.post('/:id/spam', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'close_ticket');
    if (!ticket) return;
    const block = req.body?.block === true;
    if (block && !req.userIsFondateur) return res.status(403).json({ error: 'Bloquer le demandeur est réservé au fondateur (comme la blacklist)' });
    const r = await require('../../../utils/ticketSpam').markSpam({ db: req.guildDb, tm: getManager(req), ticket, actor: dashboardActor(req), block });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    broadcast('ticket', { id: ticket.id, status: 'closed', spam: true }, req.guildId);
    res.json(r);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.delete('/:id/spam', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'close_ticket');
    if (!ticket) return;
    if (!(await require('../../../utils/ticketSpam').unmarkSpam({ db: req.guildDb, ticket, actor: dashboardActor(req) }))) return res.status(400).json({ error: 'Ce ticket n\'est pas marqué comme spam' });
    broadcast('ticket', { id: ticket.id, spam: false }, req.guildId);
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// GET /api/tickets/:id/merge-candidates — other open tickets of the same member
router.get('/:id/merge-candidates', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'close_ticket');
    if (!ticket) return;
    const vis = await visibilityFilter(req);
    const rows = await req.guildDb(
      `SELECT id, subject, stage, created_at, last_message_at FROM tickets
       WHERE owner_id = ? AND status = 'open' AND id <> ? AND ${vis.sql} ORDER BY created_at DESC`,
      [ticket.owner_id, ticket.id, ...vis.params]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/tickets/:id/duplicates — open tickets of the same requester about the same thing (v7)
router.get('/:id/duplicates', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    res.json({ duplicates: await require('../../../utils/openDuplicates').forTicket(req.guildDb, ticket, await visibilityFilter(req, 't.visibility_grade_id')) });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
// POST /api/tickets/:id/duplicates/dismiss — « not a duplicate »: the banner goes away for this ticket
router.post('/:id/duplicates/dismiss', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    await require('../../../utils/openDuplicates').dismiss(req.guildDb, ticket.id);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'duplicate_dismiss', ticketId: ticket.id });
    res.json({ ok: true, duplicates: [] });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// POST /api/tickets/:id/merge { into } — merges this ticket into another one of the same member
router.post('/:id/merge', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'close_ticket', 'reply_ticket');
    if (!ticket) return;
    const intoId = parseInt(req.body.into);
    if (!intoId) return res.status(400).json({ error: 'Ticket cible requis' });
    const { ticket: target, denied } = await checkAccess(req, intoId);
    if (!target || denied) return res.status(404).json({ error: 'Ticket cible introuvable' });
    const result = await getManager(req).mergeTickets(ticket.id, target.id, dashboardActor(req));
    if (!result.ok) return res.status(400).json({ error: result.error });
    broadcast('ticket', { id: ticket.id, status: 'closed', merged_into: target.id }, req.guildId);
    broadcast('ticket', { id: target.id }, req.guildId);
    res.json({ ok: true, into: target.id, movedNotes: result.movedNotes, transcriptId: result.transcriptId });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/tickets/:id/split { subject, noteIds } — some messages become a new ticket of the same
// requester (utils/ticketSplit.js, v9); same rights as the merge
router.post('/:id/split', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'close_ticket', 'reply_ticket');
    if (!ticket) return;
    const client = req.app.locals.client;
    const r = await require('../../../utils/ticketSplit').splitTicket({
      db: req.guildDb, client, guildId: req.guildId, tm: getManager(req), source: ticket,
      subject: req.body?.subject, noteIds: req.body?.noteIds, byUser: dashboardActor(req),
      staffL: () => require('../../../utils/staffI18n').staffT(req.guildId, { client }),
    });
    if (!r.ok) return res.status(r.status || 400).json({ error: r.error });
    res.json({ ok: true, id: r.ticket.id, copied: r.copied, files: r.files });
  } catch (err) {
    console.error(err);
    if (err.code === 'TICKET_CAPACITY') return res.status(409).json({ error: 'Plus de place pour un salon de ticket sur le serveur (format « Salons uniquement »)' });
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.patch('/:id/status', async (req, res) => {
  const { status } = req.body;
  if (!VALID_STATUS.has(status)) return res.status(400).json({ error: 'Statut invalide' });

  try {
    const ticket = await loadTicket(req, res, 'close_ticket');
    if (!ticket) return;
    if (ticket.status === status) return res.json({ ok: true });

    const staffUser = dashboardActor(req);
    const tm = getManager(req);

    if (status === 'closed') {
      const channel = await tm.channelOf(ticket);
      if (channel) {
        await tm.closeTicketWithTranscript(channel, staffUser);
      } else {
        await req.guildDb(
          'UPDATE tickets SET status = "closed", closed_at = NOW(), closed_by_tag = ?, closed_by_id = ? WHERE id = ? AND status = "open"',
          [staffUser.tag, staffUser.id, ticket.id]
        );
      }
    } else {
      await tm.reopenTicket(ticket, staffUser);
    }
    broadcast('ticket', { id: ticket.id, status }, req.guildId);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/tickets/:id/links { ticketId, relation } — relation seen from this ticket
// (related, duplicate_of, has_duplicate, blocks, blocked_by, child, parent; utils/ticketLinks.js)
router.post('/:id/links', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const otherId = parseInt(req.body?.ticketId);
    if (!otherId || otherId === ticket.id) return res.status(400).json({ error: 'Numéro de ticket invalide' });
    const { ticket: other, denied } = await checkAccess(req, otherId);
    if (!other || denied) return res.status(404).json({ error: 'Ticket introuvable' });
    const relation = typeof req.body?.relation === 'string' ? req.body.relation : 'related';
    const r = await TL.setLink(req.guildDb, ticket.id, other.id, relation, dashboardActor(req));
    if (r.error) return res.status(400).json({ error: r.error });
    if (r.changed) for (const id of [ticket.id, other.id]) broadcast('ticket', { id }, req.guildId);
    res.json({ links: await linkedTickets(req, ticket.id), children: await TL.progress(req.guildDb, ticket.id) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.delete('/:id/links/:otherId', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const otherId = parseInt(req.params.otherId);
    if (!otherId) return res.status(400).json({ error: 'Numéro de ticket invalide' });
    const r = await TL.removeLink(req.guildDb, ticket.id, otherId, dashboardActor(req));
    if (r.changed) for (const id of [ticket.id, otherId]) broadcast('ticket', { id }, req.guildId);
    res.json({ links: await linkedTickets(req, ticket.id), children: await TL.progress(req.guildDb, ticket.id) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── Resolution (utils/resolution.js, v5.1) ──
// POST /api/tickets/:id/resolve { solution } — close permission ; POST /:id/unresolve — reply permission
router.post('/:id/resolve', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'close_ticket');
    if (!ticket) return;
    await require('../../../utils/resolution').resolveTicket({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, ticket, solution: req.body?.solution, actor: dashboardActor(req) });
    res.json({ ok: true, resolved: true });
  } catch (err) { if (err.status) return res.status(err.status).json({ error: err.message }); console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.post('/:id/unresolve', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const ok = await require('../../../utils/resolution').reopenResolution({ db: req.guildDb, guildId: req.guildId, ticket, by: dashboardActor(req), fromRequester: false });
    if (!ok) return res.status(400).json({ error: 'Ce ticket n\'est pas résolu' });
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

router.patch('/:id/move', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    if (ticket.status !== 'open') return res.status(400).json({ error: 'Ticket fermé' });

    const { stage } = req.body;
    if (!(await isStage(req.guildDb, stage))) return res.status(400).json({ error: 'Statut invalide' });
    // v12: the workflow of the space (allowed transitions and their conditions)
    const wf = await require('../../../utils/workflow').check(req.guildDb, ticket, stage, p => hasPerm(req, p));
    if (!wf.ok) return res.status(wf.status).json({ error: wf.error, workflow: true });
    if (!req.app.locals.client) return res.status(503).json({ error: 'Bot Discord non disponible' });
    if (!(await require('../../../utils/ticketEditGuard').claimField(req, res, ticket, 'stage'))) return;

    const tm = getManager(req);
    const result = await tm.moveToStage(ticket.id, stage, dashboardActor(req));
    if (!result.ok) return res.status(400).json({ error: result.error });
    await tm.updateChannelTopic(ticket.id).catch(() => null);
    broadcast('ticket', { id: ticket.id, stage }, req.guildId);
    res.json({ ok: true, stage, label: result.label });

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
