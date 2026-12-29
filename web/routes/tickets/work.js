// Work on a ticket: time spent, tasks, procedures
const express = require('express');
const router = express.Router();
const { broadcast } = require('../../../utils/sse');
const { dashboardActor } = require('../../../utils/audit');
const { hasPerm, loadTicket } = require('./common');

// ── Time spent (utils/ticketTime.js) ──
// GET /api/tickets/time/running — my running stopwatch, on any ticket I can still see
router.get('/time/running', async (req, res) => {
  try {
    const vis = await require('../../../utils/gradePermissions').visibilityFilter(req, 't.visibility_grade_id');
    const run = await require('../../../utils/ticketTime').runningTimer(req.guildDb, req.session.user.id, vis);
    res.json(run);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

router.get('/:id/time', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    res.json(await require('../../../utils/ticketTime').ticketTime(req.guildDb, ticket.id, req.session.user.id));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// POST /api/tickets/:id/time/start | stop — stopwatch (starting one stops my other one)
const timerAction = action => async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const tt = require('../../../utils/ticketTime');
    if (action === 'start') {
      if (ticket.status !== 'open') return res.status(400).json({ error: 'Ticket fermé' });
      // On one of its tasks (v5.4)
      const taskId = req.body?.taskId ? parseInt(req.body.taskId) : null;
      if (taskId && !(await req.guildDb('SELECT 1 FROM ticket_tasks WHERE id = ? AND ticket_id = ?', [taskId, ticket.id])).length) return res.status(400).json({ error: 'Tâche introuvable' });
      await tt.startTimer(req.guildDb, ticket.id, req.session.user, taskId);
    } else {
      await req.guildDb(`UPDATE ticket_time SET ended_at = NOW(), seconds = LEAST(TIMESTAMPDIFF(SECOND, started_at, NOW()), ?) WHERE ticket_id = ? AND user_id = ? AND ended_at IS NULL`,
        [tt.MAX_SESSION_S, ticket.id, req.session.user.id]);
    }
    res.json(await tt.ticketTime(req.guildDb, ticket.id, req.session.user.id));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
};
router.post('/:id/time/start', timerAction('start'));
router.post('/:id/time/stop', timerAction('stop'));

// POST /api/tickets/:id/time { minutes, note } — time added by hand (1 to 600 minutes)
router.post('/:id/time', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const minutes = parseInt(req.body?.minutes);
    if (!(minutes >= 1 && minutes <= 600)) return res.status(400).json({ error: 'Durée entre 1 et 600 minutes' });
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) || null : null;
    const taskId = req.body?.taskId ? parseInt(req.body.taskId) : null;
    if (taskId && !(await req.guildDb('SELECT 1 FROM ticket_tasks WHERE id = ? AND ticket_id = ?', [taskId, ticket.id])).length) return res.status(400).json({ error: 'Tâche introuvable' });
    await req.guildDb(`INSERT INTO ticket_time (ticket_id, user_id, user_tag, source, started_at, ended_at, seconds, note, task_id)
                       VALUES (?, ?, ?, 'manual', NOW() - INTERVAL ? MINUTE, NOW(), ?, ?, ?)`,
      [ticket.id, req.session.user.id, req.session.user.username, minutes, minutes * 60, note, taskId]);
    res.json(await require('../../../utils/ticketTime').ticketTime(req.guildDb, ticket.id, req.session.user.id));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// ── Tasks of a ticket (utils/tasks.js, v5.4): read with the ticket, written with reply_ticket ──
const tasksLib = () => require('../../../utils/tasks');
const tasksOut = async (req, ticketId) => { const tasks = await tasksLib().listTasks(req.guildDb, ticketId); return { tasks, progress: tasksLib().progress(tasks) }; };
router.get('/:id/tasks', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    res.json(await tasksOut(req, ticket.id));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
// v23.4: what a template would add, before adding it
router.get('/:id/tasks/preview', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const r = await tasksLib().previewTemplate(req.guildDb, ticket, parseInt(req.query.template) || 0);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(r);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
const refused = (res, r) => res.status(r.status || 400).json({ error: r.error, ...(r.conflict ? { conflict: r.conflict } : {}) });
router.post('/:id/tasks', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const r = req.body?.templateId
      ? await tasksLib().applyTemplate(req.guildDb, ticket.id, parseInt(req.body.templateId) || 0, dashboardActor(req), { guildId: req.guildId, last: req.body.last, version: req.body.version })
      : await tasksLib().addTask(req.guildDb, ticket.id, req.body || {}, dashboardActor(req), { guildId: req.guildId });
    if (r.error && !r.added) return refused(res, r);
    broadcast('ticket', { id: ticket.id, tasks: true }, req.guildId);
    res.json(await tasksOut(req, ticket.id));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.patch('/:id/tasks/:taskId', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const r = await tasksLib().updateTask(req.guildDb, ticket.id, parseInt(req.params.taskId) || 0, req.body || {}, dashboardActor(req), { guildId: req.guildId });
    if (r.error) return refused(res, r);
    broadcast('ticket', { id: ticket.id, tasks: true }, req.guildId);
    res.json(await tasksOut(req, ticket.id));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.delete('/:id/tasks/:taskId', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const r = await tasksLib().deleteTask(req.guildDb, ticket.id, parseInt(req.params.taskId) || 0, dashboardActor(req), { guildId: req.guildId });
    if (r.error) return refused(res, r);
    broadcast('ticket', { id: ticket.id, tasks: true }, req.guildId);
    res.json(await tasksOut(req, ticket.id));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// DELETE /api/tickets/time/:entryId — remove one of my entries (founders: any)
router.delete('/time/:entryId', async (req, res) => {
  try {
    if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
    const [e] = await req.guildDb('SELECT id, ticket_id, user_id FROM ticket_time WHERE id = ?', [parseInt(req.params.entryId) || 0]);
    if (!e) return res.status(404).json({ error: 'Entrée introuvable' });
    if (e.user_id !== req.session.user.id && !req.userIsFondateur) return res.status(403).json({ error: 'Seul son auteur peut la retirer' });
    await req.guildDb('DELETE FROM ticket_time WHERE id = ?', [e.id]);
    res.json({ ok: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// GET /api/tickets/:id/procedures — checklists of the ticket's subject with their progress
router.get('/:id/procedures', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    res.json(await require('../../../utils/procedures').ticketProcedures(req.guildDb, ticket));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// PUT /api/tickets/:id/procedures/:procId/steps/:stepId { checked } — check or uncheck a step
router.put('/:id/procedures/:procId/steps/:stepId', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const { applicableProcedures, ticketProcedures } = require('../../../utils/procedures');
    const proc = (await applicableProcedures(req.guildDb, ticket)).find(p => p.id === parseInt(req.params.procId));
    if (!proc || !proc.steps.some(s => s.id === req.params.stepId)) return res.status(404).json({ error: 'Étape introuvable' });
    if (req.body?.checked) {
      await req.guildDb(`INSERT INTO ticket_procedure_checks (ticket_id, procedure_id, step_id, checked_by_id, checked_by_tag) VALUES (?, ?, ?, ?, ?)
                         ON DUPLICATE KEY UPDATE checked_by_id = VALUES(checked_by_id), checked_by_tag = VALUES(checked_by_tag), checked_at = NOW()`,
        [ticket.id, proc.id, req.params.stepId, req.session.user.id, req.session.user.username]);
    } else {
      await req.guildDb('DELETE FROM ticket_procedure_checks WHERE ticket_id = ? AND procedure_id = ? AND step_id = ?', [ticket.id, proc.id, req.params.stepId]);
    }
    const procedures = await ticketProcedures(req.guildDb, ticket);
    broadcast('procedure', { ticketId: ticket.id, procedures }, req.guildId);
    res.json(procedures);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
