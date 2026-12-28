// Properties of a ticket: priority, type, title, team, visibility, skills, fields
const express = require('express');
const router = express.Router();
const { broadcast } = require('../../../utils/sse');
const { logAudit } = require('../../../utils/gradePermissions');
const { syncTicketChannel } = require('../../../utils/channelVisibility');
const { fieldsForTicket, saveFieldValues, checkValue, REFUSED } = require('../../../utils/ticketFields');
const FA = require('../../../utils/fieldAccess');
const { recordEvent, dashboardActor } = require('../../../utils/audit');
const A = require('../../../utils/ticketActions');
const { ctxOf, loadTicket, refused } = require('./common');

// PUT /api/tickets/:id/skills { skillIds } — skills the ticket asks for, besides those of its subject (v7)
router.put('/:id/skills', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    if (!(await require('../../../utils/ticketEditGuard').claimList(req, res, ticket, 'skills'))) return;
    const S = require('../../../utils/skills');
    const r = await S.setTicketSkills(req.guildDb, ticket.id, req.body?.skillIds);
    if (r.error) return res.status(400).json({ error: r.error });
    const skills = await S.ofTicket(req.guildDb, ticket);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ticket_skills', ticketId: ticket.id, details: { skills: skills.filter(s => s.from === 'ticket').map(s => s.name) } });
    broadcast('ticket', { id: ticket.id }, req.guildId);
    res.json({ skills });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

router.patch('/:id/priority', async (req, res) => {
  try {
    // Same permission as the other ticket edits (and as /priority on Discord, open to support)
    const ticket = await loadTicket(req, res, A.NEEDS.priority);
    if (!ticket) return;
    if (!refused(res, await A.setPriority(ctxOf(req), ticket, req.body || {}))) res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// PUT /api/tickets/:id/fields { values: { fieldId: value } } — staff edit of the custom fields
router.put('/:id/fields', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const values = req.body.values && typeof req.body.values === 'object' ? req.body.values : null;
    if (!values) return res.status(400).json({ error: 'values requis' });
    const known = new Map((await req.guildDb('SELECT id, type, choices FROM ticket_fields')).map(f => [String(f.id), f]));
    // v12 (ROADMAP 2.6): every value is checked before anything is written; a field the person may
    // not change (or not see) is refused as a whole
    const rights = await FA.fieldRights(req.guildDb, await FA.viewerOfReq(req));
    for (const [id, v] of Object.entries(values)) {
      const f = known.get(String(id));
      if (f && !rights.editable.has(f.id)) return res.status(403).json({ error: 'Tu ne peux pas modifier ce champ' });
      if (!f) return res.status(400).json({ error: `Champ ${id} inconnu` });
      const r = checkValue(f, v);
      if (r.error) return res.status(400).json({ error: REFUSED[r.error] });
      values[id] = r.value;
    }
    // v12.3: « expected », the values the page showed: a field changed by someone else meanwhile is told, not
    // overwritten. Check and write under the ticket's lock (utils/ticketEditGuard.js)
    if (!(await require('../../../utils/ticketEditGuard').claimFields(req, res, ticket, Object.keys(values).map(id => known.get(String(id)).id)))) return;
    for (const [id, v] of Object.entries(values)) {
      if (v === '' || v === null) await req.guildDb('DELETE FROM ticket_field_values WHERE ticket_id = ? AND field_id = ?', [ticket.id, known.get(String(id)).id]);
    }
    await saveFieldValues(req.guildDb, ticket.id, Object.fromEntries(Object.entries(values).filter(([, v]) => v)));
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ticket_fields_update', ticketId: ticket.id, details: { fields: Object.keys(values) } });
    res.json({ fields: await fieldsForTicket(req.guildDb, ticket.id, await FA.viewerOfReq(req)) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// PATCH /api/tickets/:id/team { teamId | null } — the team of the ticket; a team that assigns
// gives it to one of its members if nobody has it (v4.2)
router.patch('/:id/team', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, A.NEEDS.team);
    if (!ticket) return;
    const r = await A.setTeam(ctxOf(req), ticket, req.body || {});
    if (!refused(res, r)) res.json(r);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/tickets/:id/escalate { reason, keepAssignees, expected? } — to the team of the next level (v7).
// v21: « expected », the team shown: two people escalating at the same moment do not climb two levels
router.post('/:id/escalate', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, A.NEEDS.escalate);
    if (!ticket) return;
    const r = await A.escalate(ctxOf(req), ticket, { reason: req.body?.reason, keepAssignees: !!req.body?.keepAssignees, expected: req.body?.expected });
    if (!refused(res, r)) res.json(r);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// PATCH /api/tickets/:id/priority-matrix { urgency, impact, level, expected? } (v5.1) — level null = computed.
// expected (v21.5.1): { urgency, impact, level, forced } as shown; changed meanwhile → 409 and nothing is written
router.patch('/:id/priority-matrix', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, A.NEEDS.priority);
    if (!ticket) return;
    const r = await A.setMatrix(ctxOf(req), ticket, req.body || {});
    if (refused(res, r)) return;
    const { ok, ...body } = r;
    res.json(body);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// PATCH /api/tickets/:id/type { type: 'incident' | 'request' } (v5.1)
router.patch('/:id/type', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const tt = require('../../../utils/ticketTypes');
    const type = req.body?.type;
    if (!tt.TYPES.includes(type)) return res.status(400).json({ error: 'Type invalide' });
    if (!(await tt.typeSettings(req.guildDb)).enabled) return res.status(400).json({ error: 'Les types de tickets ne sont pas activés (Paramètres → Tickets)' });
    if (!(await require('../../../utils/ticketEditGuard').claimField(req, res, ticket, 'type'))) return;
    if (type !== ticket.ticket_type) {
      await req.guildDb('UPDATE tickets SET ticket_type = ? WHERE id = ?', [type, ticket.id]);
      await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ticket_type', ticketId: ticket.id, details: { from: ticket.ticket_type, to: type } });
      await require('../../../utils/slaPolicies').refreshQuietly(req.guildDb, ticket.id);
      broadcast('ticket', { id: ticket.id, ticket_type: type }, req.guildId);
    }
    res.json({ ok: true, type });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// PATCH /api/tickets/:id/subject — the title: also the Discord channel name (kept identical)
router.patch('/:id/subject', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const r = await A.setSubject(ctxOf(req), ticket, req.body || {});
    if (!refused(res, r)) res.json(r);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.patch('/:id/visibility', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'manage_grades');
    if (!ticket) return;

    const { visibility_grade_id } = req.body;
    const gradeId = visibility_grade_id ? parseInt(visibility_grade_id) : null;
    const { CONFIDENTIAL } = require('../../../utils/gradePermissions');

    // Confidential (founders only): set or lifted by a founder only
    if ((gradeId === CONFIDENTIAL || ticket.visibility_grade_id === CONFIDENTIAL) && !req.userIsFondateur) {
      return res.status(403).json({ error: 'Seul un fondateur peut changer la confidentialité d\'un ticket' });
    }
    if (gradeId && gradeId !== CONFIDENTIAL) {
      const [grade] = await req.guildDb('SELECT id FROM grades WHERE id = ?', [gradeId]);
      if (!grade) return res.status(400).json({ error: 'Grade introuvable' });
    }

    if (!(await require('../../../utils/ticketEditGuard').claimField(req, res, ticket, 'visibility'))) return;
    await req.guildDb('UPDATE tickets SET visibility_grade_id = ? WHERE id = ?', [gradeId, ticket.id]);
    await logAudit(
      req.session.user.id, req.session.user.username,
      'ticket_visibility_change', 'ticket', ticket.id,
      { visibility_grade_id: gradeId }, req.guildDb
    );
    broadcast('ticket', { id: ticket.id, visibility_grade_id: gradeId }, req.guildId);
    // Hide / show the Discord channel accordingly
    const channelSync = await syncTicketChannel(req.guildDb, req.app.locals.client, req.guildId, { ...ticket, visibility_grade_id: gradeId });
    res.json({ ok: true, visibility_grade_id: gradeId, channelSync: channelSync.ok ? 'ok' : channelSync.reason });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
