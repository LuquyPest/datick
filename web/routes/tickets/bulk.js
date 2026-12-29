// The same action on several tickets
const express = require('express');
const router = express.Router();
const { broadcast } = require('../../../utils/sse');
const { visibilityFilter } = require('../../../utils/gradePermissions');
const { syncAfterTagChange } = require('../../../utils/channelVisibility');
const { recordEvent, dashboardActor } = require('../../../utils/audit');
const A = require('../../../utils/ticketActions');
const { VALID_PRIORITY, ctxOf, findAssignableStaff, getManager, hasPerm, isStage } = require('./common');
const { sendStaffReply } = require('./messages');

// Permission needed by each bulk action (on top of view_tickets); tickets the user cannot see are ignored
const BULK_PERMS = {
  priority: 'reply_ticket', stage: 'reply_ticket', add_tag: 'reply_ticket', remove_tag: 'reply_ticket', send_template: 'reply_ticket',
  team: 'claim_ticket', snooze: 'reply_ticket', // v20
  assign: 'claim_ticket', close: 'close_ticket', reopen: 'close_ticket', merge: 'close_ticket',
};

// The checks shared by the preview and the action. → the ids, or null when the answer was sent
function checkedIds(req, res) {
  const { ids, action } = req.body;
  const refuse = (status, error) => { res.status(status).json({ error }); return null; };
  if (!Object.hasOwn(BULK_PERMS, action)) return refuse(400, 'Action invalide');
  if (!hasPerm(req, 'view_tickets') || !hasPerm(req, BULK_PERMS[action]) || (action === 'merge' && !hasPerm(req, 'reply_ticket'))) return refuse(403, 'Permission insuffisante');
  if (!Array.isArray(ids) || ids.length === 0) return refuse(400, 'IDs requis');
  if (ids.length > 100) return refuse(400, 'Maximum 100 tickets');
  const clean = [...new Set(ids.map(Number).filter(n => Number.isInteger(n) && n > 0))];
  return clean.length ? clean : refuse(400, 'IDs invalides');
}

// v20: POST /api/tickets/bulk/preview { ids, action, value } — what the action would do, ticket by ticket
// (utils/bulkPreview.js); same permissions, nothing is written
router.post('/bulk/preview', async (req, res) => {
  const ids = checkedIds(req, res);
  if (!ids) return;
  const { action, value } = req.body;
  try {
    if (action === 'priority' && !VALID_PRIORITY.has(value)) return res.status(400).json({ error: 'Priorité invalide' });
    if (action === 'stage' && !(await isStage(req.guildDb, value))) return res.status(400).json({ error: 'Statut invalide' });
    const template = action === 'send_template' ? await require('../templates').visibleTemplate(req, value) : null;
    if (action === 'send_template' && !template) return res.status(400).json({ error: 'Modèle introuvable' });
    const r = await require('../../../utils/bulkPreview').bulkPreview({
      db: req.guildDb, tm: getManager(req), client: req.app.locals.client, ids, vis: await visibilityFilter(req), action, value, template,
      actor: dashboardActor(req), viewer: await require('../../../utils/fieldAccess').viewerOfReq(req), can: p => hasPerm(req, p), assignable: t => findAssignableStaff(req, value, t),
    });
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

router.post('/bulk', async (req, res) => {
  let cleanIds = checkedIds(req, res);
  if (!cleanIds) return;
  const { action, value } = req.body;
  try {
    const vis = await visibilityFilter(req);
    cleanIds = (await req.guildDb(`SELECT id FROM tickets WHERE id IN (?) AND ${vis.sql}`, [cleanIds, ...vis.params])).map(t => t.id);
    if (!cleanIds.length) return res.json({ ok: true, affected: 0 });
    // v11: merge every selected open ticket of the same requester into the most recent one
    if (action === 'merge') {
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
          await A.assignmentChanged(ctxOf(req), ticket, 'tm.given', { uid: target.id, by: me.username });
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
      if (!tpl) return res.status(400).json({ error: 'Modèle introuvable' });
      const tickets = await req.guildDb("SELECT * FROM tickets WHERE id IN (?) AND status = 'open'", [cleanIds]);
      // v20: the variables are filled in for each ticket, and the actions of a macro follow its reply
      const PLAN = require('../../../utils/macroPlan'), tm = getManager(req), actor = dashboardActor(req);
      const viewer = await require('../../../utils/fieldAccess').viewerOfReq(req);
      let affected = 0;
      const errors = new Set();
      for (const ticket of tickets) {
        const content = await PLAN.fillVars(req.guildDb, ticket, tpl.content, { staffName: actor.username, viewer });
        if (content.length > PLAN.MAX_TEXT) { errors.add(`#${ticket.id} : trop long une fois rempli (${PLAN.MAX_TEXT} caractères au plus)`); continue; }
        await sendStaffReply(req, ticket, { content, anonymous: false });
        affected++;
        if (tpl.scope === 'instance') await require('../../../utils/instanceTemplates').countInstanceTemplateUse(tpl.id);
        else await req.guildDb('UPDATE reply_templates SET use_count = use_count + 1 WHERE id = ?', [tpl.id]);
        if (!tpl.actions) continue;
        const { warnings } = await require('../../../utils/macroActions').applyMacroActions({ client: req.app.locals.client, db: req.guildDb, guildId: req.guildId, tm, ticket, actions: tpl.actions, actor, can: p => hasPerm(req, p) });
        warnings.forEach(w => errors.add(w));
        const [fresh] = await req.guildDb('SELECT status, stage, priority FROM tickets WHERE id = ?', [ticket.id]);
        broadcast('ticket', { id: ticket.id, ...fresh, assignees: await tm.getAssignees(ticket.id) }, req.guildId);
      }
      return res.json({ ok: true, affected, ...(errors.size ? { errors: [...errors] } : {}) });
    }
    if (action === 'team') {
      const teams = require('../../../utils/teams'), teamId = parseInt(value) || null, actor = dashboardActor(req);
      if (teamId && !(await teams.teamOf(req.guildDb, teamId))) return res.status(400).json({ error: 'Équipe introuvable' });
      const tm = getManager(req);
      let affected = 0;
      for (const ticket of await req.guildDb("SELECT * FROM tickets WHERE id IN (?) AND status = 'open'", [cleanIds])) {
        if ((ticket.team_id || null) === teamId) continue;
        const r = await teams.setTeam({ db: req.guildDb, tm, ticket, teamId, actor });
        if (teamId && !r.teamId) continue; // confidential
        affected++;
        broadcast('ticket', { id: ticket.id, team_id: r.teamId }, req.guildId);
        if (r.assignee) broadcast('assigned', { ticketId: ticket.id, userId: r.assignee }, req.guildId);
      }
      return res.json({ ok: true, affected });
    }
    if (action === 'snooze') {
      let affected = 0;
      for (const ticket of await req.guildDb("SELECT * FROM tickets WHERE id IN (?) AND status = 'open'", [cleanIds])) {
        const r = await require('../../../utils/snooze').snooze({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, ticket, until: value, actor: dashboardActor(req) });
        if (r.error) return res.status(400).json({ error: r.error });
        affected++;
      }
      return res.json({ ok: true, affected });
    }
    return res.status(400).json({ error: 'Action invalide' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
