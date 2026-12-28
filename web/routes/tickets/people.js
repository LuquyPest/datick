// People around a ticket: assignees, participants, copies, approvals, voice channel
const express = require('express');
const router = express.Router();
const { broadcast } = require('../../../utils/sse');
const { recordEvent, dashboardActor } = require('../../../utils/audit');
const { ticketNoticeDmEmbed } = require('../../../utils/dmEmbeds');
const { t, sendToMember } = require('../../../utils/i18n');
const { findAssignableStaff, getManager, loadTicket, notifyAssignment } = require('./common');

// POST /api/tickets/:id/assignees — { user_id } : assign another staff member
router.post('/:id/assignees', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'claim_ticket');
    if (!ticket) return;
    if (ticket.status !== 'open') return res.status(400).json({ error: 'Ticket fermé' });
    const target = await findAssignableStaff(req, req.body.user_id, ticket);
    if (!target) return res.status(400).json({ error: 'Membre du staff introuvable ou sans accès à ce ticket' });
    if (!(await require('../../../utils/ticketEditGuard').claimList(req, res, ticket, 'assignees'))) return; // v22.4: « expected », the people shown

    const me = dashboardActor(req);
    const added = await getManager(req).addAssignee(ticket.id, target, me);
    if (added) {
      await notifyAssignment(req, ticket, target.id === me.id
        ? `✅ **${me.username}** s'est assigné au ticket (dashboard).`
        : `👥 <@${target.id}> a été assigné au ticket par **${me.username}** (dashboard).`);
    }
    res.json({ ok: true, assignees: await getManager(req).getAssignees(ticket.id) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// DELETE /api/tickets/:id/assignees/:userId
router.delete('/:id/assignees/:userId', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'claim_ticket');
    if (!ticket) return;
    if (ticket.status !== 'open') return res.status(400).json({ error: 'Ticket fermé' });
    if (!(await require('../../../utils/ticketEditGuard').claimList(req, res, ticket, 'assignees'))) return;
    const removed = await getManager(req).removeAssignee(ticket.id, String(req.params.userId), dashboardActor(req));
    if (removed) {
      const [u] = await req.guildDb('SELECT username FROM dashboard_users WHERE user_id = ?', [String(req.params.userId)]);
      const name = u?.username || req.params.userId;
      await notifyAssignment(req, ticket, String(req.params.userId) === req.session.user.id
        ? `🔓 **${name}** s'est retiré du ticket (dashboard).`
        : `🔓 **${name}** a été retiré du ticket par **${req.session.user.username}** (dashboard).`);
    }
    res.json({ ok: true, assignees: await getManager(req).getAssignees(ticket.id) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.post('/:id/participants', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'manage_participants');
    if (!ticket) return;
    if (ticket.status !== 'open') return res.status(400).json({ error: 'Ticket fermé' });

    const { discord_id } = req.body;
    if (!discord_id || !/^\d{17,20}$/.test(String(discord_id))) {
      return res.status(400).json({ error: 'Discord ID invalide (17-20 chiffres)' });
    }
    if (discord_id === ticket.owner_id) {
      return res.status(400).json({ error: 'Cet utilisateur est déjà le propriétaire du ticket' });
    }

    const client = req.app.locals.client;
    const discordUser = await client?.users.fetch(discord_id).catch(() => null);
    if (!discordUser) return res.status(400).json({ error: 'Utilisateur Discord introuvable' });
    if (discordUser.bot) return res.status(400).json({ error: 'Impossible d\'ajouter un bot' });

    const tm = getManager(req);
    const existingTicket = await tm.getAnyOpenTicketForUser(discord_id);
    if (existingTicket && existingTicket.id !== ticket.id) {
      return res.status(400).json({ error: `Cet utilisateur a déjà un ticket ouvert (#${existingTicket.id})` });
    }

    await tm.addParticipant(ticket.id, discord_id);

    const staffUser = dashboardActor(req);
    await tm.logAddUser(ticket.id, discord_id, staffUser);
    broadcast('participant_add', { ticketId: ticket.id, userId: discord_id, tag: discordUser.username }, req.guildId);

    await sendToMember(client, discordUser, req.guildId, () => ({ embeds: [ticketNoticeDmEmbed(client, req.guildId, ticket, {
      title: t('added.title'), description: t('added.body'), footer: t('reply.footer', { id: ticket.id }),
    })] }), { ticketId: ticket.id });

    if (client && ticket.channel_id) {
      const channel = await client.channels.fetch(ticket.channel_id).catch(() => null);
      if (channel) await channel.send(
        `--- ${req.session.user.username} : a ajouté ${discordUser.username} comme participant DM lié au ticket`
      ).catch(() => null);
    }

    res.json({ id: discord_id, tag: discordUser.username });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.delete('/:id/participants/:userId', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'manage_participants');
    if (!ticket) return;
    if (ticket.status !== 'open') return res.status(400).json({ error: 'Ticket fermé' });

    const { userId } = req.params;
    if (userId === ticket.owner_id) {
      return res.status(400).json({ error: 'Impossible de retirer le propriétaire principal' });
    }

    const tm = getManager(req);
    await tm.removeParticipant(ticket.id, userId);

    const staffUser = dashboardActor(req);
    await tm.logRemoveUser(ticket.id, userId, staffUser);
    broadcast('participant_remove', { ticketId: ticket.id, userId }, req.guildId);

    const client = req.app.locals.client;
    if (client && ticket.channel_id) {
      const channel = await client.channels.fetch(ticket.channel_id).catch(() => null);
      if (channel) await channel.send(
        `--- ${req.session.user.username} : a retiré l'utilisateur ${userId} des participants DM liés au ticket`
      ).catch(() => null);
    }

    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ── Copies of a ticket by e-mail (utils/ticketCc.js, v5.0) ──
// GET /api/tickets/:id/cc ; POST { address, name } ; DELETE /:ccId — reply permission
router.get('/:id/cc', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    res.json({ available: String(ticket.owner_id).startsWith('mail:') && ticket.visibility_grade_id !== -1, cc: await require('../../../utils/ticketCc').listCc(req.guildDb, ticket.id) });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.post('/:id/cc', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const cc = require('../../../utils/ticketCc');
    const r = await cc.addCc(req.guildDb, ticket, { address: req.body?.address, name: req.body?.name, hidden: req.body?.hidden === true }, req.session.user.username || 'staff');
    if (r.error) return res.status(400).json({ error: r.error });
    if (r.added) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ticket_cc_add', ticketId: ticket.id, details: { address: r.address, ...(req.body?.hidden === true ? { hidden: true } : {}) } });
    res.json({ cc: await cc.listCc(req.guildDb, ticket.id) });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.delete('/:id/cc/:ccId', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const cc = require('../../../utils/ticketCc');
    const r = await cc.removeCc(req.guildDb, ticket.id, parseInt(req.params.ccId) || 0);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ticket_cc_remove', ticketId: ticket.id, details: { address: r.address } });
    res.json({ cc: await cc.listCc(req.guildDb, ticket.id) });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// ── Rules that wait (utils/ruleFlows.js, v14.7) ──
// GET /api/tickets/:id/flows: those of the ticket, step by step; POST /:id/flows/:flowId/stop ends one
router.get('/:id/flows', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (ticket) res.json({ flows: await require('../../../utils/ruleFlows').listForTicket(req.guildDb, ticket.id) });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.post('/:id/flows/:flowId/stop', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const F = require('../../../utils/ruleFlows');
    const r = await F.stop({ db: req.guildDb, guildId: req.guildId, ticketId: ticket.id, id: parseInt(req.params.flowId) || 0, actor: dashboardActor(req) });
    if (r.error) return res.status(r.status).json({ error: r.error });
    res.json({ flows: await F.listForTicket(req.guildDb, ticket.id) });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// ── Approvals (utils/approvals.js, v4.2) ──
// GET /api/tickets/:id/approvals ; POST { approverId | approverEmail, approverName, reason, nextStage }
// POST /:aid/decide { decision, comment } (the approver) ; /:aid/remind ; /:aid/cancel (who asked, founders)
const approvalErr = (res, e) => (e.status ? res.status(e.status).json({ error: e.message }) : (console.error(e), res.status(500).json({ error: 'Erreur serveur' })));
async function approvalOf(req, res, ticket) {
  const [a] = await req.guildDb('SELECT * FROM ticket_approvals WHERE id = ? AND ticket_id = ?', [parseInt(req.params.aid) || 0, ticket.id]);
  if (!a) res.status(404).json({ error: 'Validation introuvable' });
  return a || null;
}
router.get('/:id/approvals', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    res.json(await require('../../../utils/approvals').listForTicket(req.guildDb, ticket.id));
  } catch (e) { approvalErr(res, e); }
});
router.post('/:id/approvals', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const a = await require('../../../utils/approvals').requestApproval({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, ticket, input: req.body || {}, actor: dashboardActor(req) });
    res.json(a);
  } catch (e) { approvalErr(res, e); }
});
router.post('/:id/approvals/:aid/decide', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    const a = await approvalOf(req, res, ticket);
    if (!a) return;
    // Only the person whose agreement is asked
    if (!a.approver_id || a.approver_id !== req.session.user.id) return res.status(403).json({ error: 'Seule la personne sollicitée peut répondre' });
    res.json(await require('../../../utils/approvals').decide({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, approval: a, decision: req.body?.decision, comment: req.body?.comment, decider: dashboardActor(req), tm: getManager(req) }));
  } catch (e) { approvalErr(res, e); }
});
router.post('/:id/approvals/:aid/remind', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const a = await approvalOf(req, res, ticket);
    if (!a) return;
    res.json(await require('../../../utils/approvals').remind({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, approval: a, actor: dashboardActor(req) }));
  } catch (e) { approvalErr(res, e); }
});
router.post('/:id/approvals/:aid/cancel', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const a = await approvalOf(req, res, ticket);
    if (!a) return;
    if (a.requested_by_id !== req.session.user.id && !req.userIsFondateur) return res.status(403).json({ error: 'Seule la personne qui a demandé, ou un fondateur, peut annuler' });
    res.json(await require('../../../utils/approvals').cancel({ db: req.guildDb, guildId: req.guildId, approval: a, actor: dashboardActor(req) }));
  } catch (e) { approvalErr(res, e); }
});

// POST / DELETE /api/tickets/:id/voice — temporary voice channel of the ticket
router.post('/:id/voice', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    if (!req.app.locals.client) return res.status(503).json({ error: 'Bot Discord non disponible' });
    const r = await getManager(req).openVoiceChannel(ticket.id, dashboardActor(req));
    if (!r.ok) return res.status(400).json({ error: r.error });
    res.json({ ok: true, channelId: r.channel.id, url: `https://discord.com/channels/${req.guildId}/${r.channel.id}` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});
router.delete('/:id/voice', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    res.json({ ok: true, closed: await getManager(req).closeVoiceChannel(ticket.id, dashboardActor(req)) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
