// The same action on several tickets
const express = require('express');
const router = express.Router();
const { broadcast } = require('../../../utils/sse');
const { visibilityFilter } = require('../../../utils/gradePermissions');
const { syncAfterTagChange } = require('../../../utils/channelVisibility');
const { recordEvent, dashboardActor } = require('../../../utils/audit');
const { VALID_PRIORITY, findAssignableStaff, getManager, hasPerm, isStage, notifyAssignment } = require('./common');
const { sendStaffReply } = require('./messages');

// Permission needed by each bulk action (on top of view_tickets); tickets the user cannot see are ignored
const BULK_PERMS = {
  priority: 'reply_ticket', stage: 'reply_ticket', add_tag: 'reply_ticket', remove_tag: 'reply_ticket', send_template: 'reply_ticket',
  assign: 'claim_ticket', close: 'close_ticket', reopen: 'close_ticket', merge: 'close_ticket',
};

router.post('/bulk', async (req, res) => {
  const { ids, action, value } = req.body;
  if (!BULK_PERMS[action]) return res.status(400).json({ error: 'Action invalide' });
  if (!hasPerm(req, 'view_tickets') || !hasPerm(req, BULK_PERMS[action])) return res.status(403).json({ error: 'Permission insuffisante' });
  if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: 'IDs requis' });
  if (ids.length > 100) return res.status(400).json({ error: 'Maximum 100 tickets' });
  let cleanIds = ids.map(Number).filter(n => Number.isInteger(n) && n > 0);
  if (!cleanIds.length) return res.status(400).json({ error: 'IDs invalides' });

  try {
    const vis = await visibilityFilter(req);
    cleanIds = (await req.guildDb(`SELECT id FROM tickets WHERE id IN (?) AND ${vis.sql}`, [cleanIds, ...vis.params])).map(t => t.id);
    if (!cleanIds.length) return res.json({ ok: true, affected: 0 });
    // v11: merge every selected open ticket of the same requester into the most recent one
    if (action === 'merge') {
      if (!hasPerm(req, 'reply_ticket')) return res.status(403).json({ error: 'Permission insuffisante' });
      const rows = await req.guildDb("SELECT id, owner_id FROM tickets WHERE id IN (?) AND status = 'open' ORDER BY id DESC", [cleanIds]);
      if (rows.length < 2) return res.status(400).json({ error: 'Choisis au moins deux tickets ouverts' });
      if (new Set(rows.map(r => r.owner_id)).size > 1) return res.status(400).json({ error: 'Les tickets doivent appartenir au même demandeur' });
      const into = rows[0].id;
      const tm = getManager(req);
      let affected = 0;
      const errors = new Set();
      for (const r of rows.slice(1)) {
        const m = await tm.mergeTickets(r.id, into, dashboardActor(req)).catch(err => ({ ok: false, error: err.message }));
        if (m.ok) { affected++; broadcast('ticket', { id: r.id, status: 'closed', merged_into: into }, req.guildId); } else errors.add(m.error);
      }
      broadcast('ticket', { id: into }, req.guildId);
      return res.json({ ok: true, affected, into, ...(errors.size ? { errors: [...errors] } : {}) });
    }
    if (action === 'stage') {
      if (!(await isStage(req.guildDb, value))) return res.status(400).json({ error: 'Statut invalide' });
      const tm = getManager(req);
      let affected = 0;
      const errors = new Set();
      const WF = require('../../../utils/workflow');
      const wfCfg = await WF.settings(req.guildDb);
      for (const id of cleanIds) {
        const [cur] = wfCfg.enabled ? await req.guildDb('SELECT id, stage FROM tickets WHERE id = ?', [id]) : [{ id }];
        const wf = cur ? await WF.check(req.guildDb, cur, value, p => hasPerm(req, p), wfCfg) : { ok: false, error: 'Ticket introuvable' };
        if (!wf.ok) { errors.add(wf.error); continue; }
        const r = await tm.moveToStage(id, value, dashboardActor(req)).catch(err => ({ ok: false, error: err.message }));
        if (r.ok) { affected++; broadcast('ticket', { id, stage: value }, req.guildId); } else errors.add(r.error);
      }
      return res.json({ ok: true, affected, ...(errors.size ? { errors: [...errors] } : {}) });
    }
    if (action === 'remove_tag') {
      const [tag] = await req.guildDb('SELECT id, name FROM ticket_tags WHERE id = ?', [parseInt(value) || 0]);
      if (!tag) return res.status(400).json({ error: 'Tag introuvable' });
      let affected = 0;
      for (const id of cleanIds) {
        const r = await req.guildDb('DELETE FROM ticket_tag_assignments WHERE ticket_id = ? AND tag_id = ?', [id, tag.id]);
        if (r.affectedRows) {
          affected++;
          await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ticket_tag_remove', ticketId: id, targetType: 'tag', targetId: tag.id, details: { tag: tag.name } });
          syncAfterTagChange(req.guildDb, req.app.locals.client, req.guildId, id, tag.id).catch(() => null);
          require('../../../utils/ruleEngine').tagChanged({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, ticketId: id, tagId: tag.id, added: false, actor: dashboardActor(req) });
        }
      }
      return res.json({ ok: true, affected });
    }
    if (action === 'priority') {
      if (!VALID_PRIORITY.has(value)) return res.status(400).json({ error: 'Priorité invalide' });
      const tm = getManager(req);
      for (const id of cleanIds) await tm.setPriority(id, value, dashboardActor(req)); // one journal entry per ticket
      cleanIds.forEach(id => broadcast('ticket', { id, priority: value }, req.guildId));
      return res.json({ ok: true, affected: cleanIds.length });
    }
    if (action === 'close') {
      const tickets = await req.guildDb("SELECT id, channel_id, status FROM tickets WHERE id IN (?) AND status = 'open'", [cleanIds]);
      if (!tickets.length) return res.json({ ok: true, affected: 0 });
      const tm = getManager(req);
      const client = req.app.locals.client;
      const staffUser = dashboardActor(req);
      for (const ticket of tickets) {
        const channel = await tm.channelOf(ticket);
        if (channel) {
          await channel.send((await require('../../../utils/staffI18n').staffT(req.guildId, { client }))('bulk.closed', { by: staffUser.tag })).catch(() => null);
          await tm.closeTicketWithTranscript(channel, staffUser).catch(() => null);
        } else {
          await req.guildDb("UPDATE tickets SET status='closed', closed_at=NOW(), closed_by_tag=?, closed_by_id=? WHERE id=?", [staffUser.tag, staffUser.id, ticket.id]);
          broadcast('ticket', { id: ticket.id, status: 'closed' }, req.guildId);
        }
      }
      return res.json({ ok: true, affected: tickets.length });
    }
    if (action === 'assign') {
      const tickets = await req.guildDb("SELECT * FROM tickets WHERE id IN (?) AND status = 'open'", [cleanIds]);
      const tm = getManager(req);
      const me = dashboardActor(req);
      let affected = 0;
      for (const ticket of tickets) {
        const target = await findAssignableStaff(req, value, ticket);
        if (!target) continue;
        if (await tm.addAssignee(ticket.id, target, me)) {
          affected++;
          await notifyAssignment(req, ticket, `👥 <@${target.id}> a été assigné au ticket par **${me.username}** (dashboard).`);
        }
      }
      return res.json({ ok: true, affected });
    }
    if (action === 'add_tag') {
      const [tag] = await req.guildDb('SELECT id, name FROM ticket_tags WHERE id = ?', [parseInt(value) || 0]);
      if (!tag) return res.status(400).json({ error: 'Tag introuvable' });
      let affected = 0;
      for (const id of cleanIds) {
        const r = await req.guildDb('INSERT IGNORE INTO ticket_tag_assignments (ticket_id, tag_id) VALUES (?, ?)', [id, tag.id]);
        if (r.affectedRows) {
          affected++;
          await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ticket_tag_add', ticketId: id, targetType: 'tag', targetId: tag.id, details: { tag: tag.name } });
          syncAfterTagChange(req.guildDb, req.app.locals.client, req.guildId, id, tag.id).catch(() => null);
          require('../../../utils/ruleEngine').tagChanged({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, ticketId: id, tagId: tag.id, added: true, actor: dashboardActor(req) });
        }
      }
      return res.json({ ok: true, affected });
    }
    if (action === 'reopen') {
      const tickets = await req.guildDb("SELECT * FROM tickets WHERE id IN (?) AND status = 'closed'", [cleanIds]);
      const tm = getManager(req);
      const staffUser = dashboardActor(req);
      let affected = 0;
      for (const ticket of tickets) {
        try { await tm.reopenTicket(ticket, staffUser); affected++; broadcast('ticket', { id: ticket.id, status: 'open' }, req.guildId); } catch { /* channel creation failed */ }
      }
      return res.json({ ok: true, affected });
    }
    if (action === 'send_template') {
      // Shared templates, or the user's own personal ones
      const tpl = await require('../templates').visibleTemplate(req, value);
      if (!tpl) return res.status(400).json({ error: 'Template introuvable' });
      const tickets = await req.guildDb("SELECT * FROM tickets WHERE id IN (?) AND status = 'open'", [cleanIds]);
      for (const ticket of tickets) await sendStaffReply(req, ticket, { content: tpl.content, anonymous: false });
      return res.json({ ok: true, affected: tickets.length });
    }
    return res.status(400).json({ error: 'Action invalide' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
