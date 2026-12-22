// Properties of a ticket: priority, type, title, team, visibility, skills, fields
const express = require('express');
const router = express.Router();
const { broadcast } = require('../../../utils/sse');
const { logAudit } = require('../../../utils/gradePermissions');
const { syncTicketChannel } = require('../../../utils/channelVisibility');
const { fieldsForTicket, saveFieldValues } = require('../../../utils/ticketFields');
const FA = require('../../../utils/fieldAccess');
const { recordEvent, dashboardActor } = require('../../../utils/audit');
const { parseJsonField } = require('../../../utils/jsonField');
const { VALID_PRIORITY, getManager, loadTicket } = require('./common');

// PUT /api/tickets/:id/skills { skillIds } — skills the ticket asks for, besides those of its subject (v7)
router.put('/:id/skills', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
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
    const { priority } = req.body;
    if (!VALID_PRIORITY.has(priority)) return res.status(400).json({ error: 'Priorité invalide' });
    // Same permission as the other ticket edits (and as /priority on Discord, open to support)
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const ticketId = ticket.id;
    if (!(await require('../../../utils/ticketEditGuard').claimField(req, res, ticket, 'priority'))) return;

    await getManager(req).setPriority(ticketId, priority, dashboardActor(req));
    await getManager(req).updateChannelTopic(ticketId).catch(() => null);
    broadcast('ticket', { id: ticketId, priority }, req.guildId);

    // Mention support roles when escalated to urgent
    if (priority === 'urgent') {
      const client = req.app.locals.client;
      if (client && ticket.channel_id) {
        const [cfg] = await req.guildDb('SELECT support_role_ids FROM guild_config WHERE id = 1');
        const roleIds = parseJsonField(cfg?.support_role_ids);
        if (roleIds.length) {
          const channel = await client.channels.fetch(ticket.channel_id).catch(() => null);
          if (channel) {
            const mentions = roleIds.map(id => `<@&${id}>`).join(' ');
            await channel.send({ content: `🚨 **Ticket passé en priorité Urgente** — ${mentions}`, allowedMentions: { roles: roleIds } }).catch(() => null);
          }
        }
      }
    }

    res.json({ ok: true });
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
    const known = new Map((await req.guildDb('SELECT id, type FROM ticket_fields')).map(f => [String(f.id), f]));
    // v12 (ROADMAP 2.6): every value is checked before anything is written; a field the person may
    // not change (or not see) is refused as a whole
    const rights = await FA.fieldRights(req.guildDb, await FA.viewerOfReq(req));
    for (const [id, v] of Object.entries(values)) {
      const f = known.get(String(id));
      if (f && !rights.editable.has(f.id)) return res.status(403).json({ error: 'Tu ne peux pas modifier ce champ' });
      if (!f) return res.status(400).json({ error: `Champ ${id} inconnu` });
      if (v !== '' && v !== null && (typeof v !== 'string' || v.length > 200)) return res.status(400).json({ error: 'Valeur invalide (200 caractères max)' });
      if (v && f.type === 'number' && !Number.isFinite(Number(String(v).replace(',', '.')))) return res.status(400).json({ error: 'Ce champ attend un nombre' });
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
    const ticket = await loadTicket(req, res, 'claim_ticket');
    if (!ticket) return;
    if (ticket.status !== 'open') return res.status(400).json({ error: 'Ticket fermé' });
    const teams = require('../../../utils/teams');
    const teamId = req.body?.teamId ? parseInt(req.body.teamId) : null;
    if (teamId && !(await teams.teamOf(req.guildDb, teamId))) return res.status(400).json({ error: 'Équipe introuvable' });
    if (!(await require('../../../utils/ticketEditGuard').claimField(req, res, ticket, 'team'))) return;
    if (!teamId) {
      if (ticket.team_id) {
        await req.guildDb('UPDATE tickets SET team_id = NULL WHERE id = ?', [ticket.id]);
        await require('../../../utils/slaEscalation').onTeamChange(req.guildDb, ticket.id);
        await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ticket_team', ticketId: ticket.id, details: { team: null } });
        await require('../../../utils/slaPolicies').refreshQuietly(req.guildDb, ticket.id);
      }
      broadcast('ticket', { id: ticket.id, team_id: null }, req.guildId);
      return res.json({ ok: true, teamId: null, assignee: null });
    }
    const r = await teams.routeTicket({ db: req.guildDb, tm: getManager(req), ticket, teamId, actor: dashboardActor(req) });
    broadcast('ticket', { id: ticket.id, team_id: r.teamId }, req.guildId);
    if (r.assignee) broadcast('assigned', { ticketId: ticket.id, userId: r.assignee }, req.guildId);
    res.json({ ok: true, ...r });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/tickets/:id/escalate { reason, keepAssignees } — to the team of the next level (v7)
router.post('/:id/escalate', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'claim_ticket');
    if (!ticket) return;
    const r = await require('../../../utils/supportLevels').escalate({ db: req.guildDb, tm: getManager(req), ticket, reason: req.body?.reason, keepAssignees: !!req.body?.keepAssignees, actor: dashboardActor(req) });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    broadcast('ticket', { id: ticket.id, team_id: r.team.id }, req.guildId);
    if (r.assignee) broadcast('assigned', { ticketId: ticket.id, userId: r.assignee }, req.guildId);
    res.json(r);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// PATCH /api/tickets/:id/priority-matrix { urgency, impact, level } (v5.1) — level null = computed
router.patch('/:id/priority-matrix', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const pm = require('../../../utils/priorityMatrix');
    if (!(await pm.matrixSettings(req.guildDb)).enabled) return res.status(400).json({ error: 'La matrice de priorité n\'est pas activée (Paramètres → Tickets)' });
    const b = req.body || {};
    const r = await pm.setMatrixPriority({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, ticket,
      urgency: b.urgency === undefined ? undefined : (b.urgency === null ? null : Number(b.urgency)),
      impact: b.impact === undefined ? undefined : (b.impact === null ? null : Number(b.impact)),
      level: b.level === undefined || b.level === null ? null : Number(b.level), actor: dashboardActor(req) });
    res.json(r);
  } catch (err) { if (err.status) return res.status(err.status).json({ error: err.message }); console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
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

    const { subject } = req.body;
    if (subject !== undefined && subject !== null && typeof subject !== 'string') {
      return res.status(400).json({ error: 'Titre invalide' });
    }
    if (!(await require('../../../utils/ticketEditGuard').claimField(req, res, ticket, 'subject'))) return;
    const result = await getManager(req).setSubject(ticket.id, subject, dashboardActor(req));
    await require('../../../utils/slaPolicies').refreshQuietly(req.guildDb, ticket.id);
    res.json({ ok: true, subject: result.subject, channelName: result.channelName });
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
