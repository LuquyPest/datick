// What each person keeps on a ticket: pins, drafts, reminders, waiting, follow; who is on the page
const express = require('express');
const router = express.Router();
const { broadcast } = require('../../../utils/sse');
const { visibilityFilter } = require('../../../utils/gradePermissions');
const presence = require('../../../utils/ticketPresence');
const A = require('../../../utils/ticketActions');
const { ctxOf, hasPerm, loadTicket, refused } = require('./common');

// v12: POST /api/tickets/:id/snooze { until } — waiting until a date (utils/snooze.js); DELETE: wake up now
router.post('/:id/snooze', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const r = await A.snooze(ctxOf(req), ticket, { until: req.body?.until ?? undefined, expected: req.body?.expected });
    if (!refused(res, r)) res.json(r);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.delete('/:id/snooze', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const r = await A.snooze(ctxOf(req), ticket, { until: null, expected: req.body?.expected });
    if (!refused(res, r)) res.json(r);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// v12: personal pins — GET /api/tickets/pinned (visible ones only), POST/DELETE /api/tickets/:id/pin
router.get('/pinned', async (req, res) => {
  if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
  try { res.json(await require('../../../utils/ticketPins').list(req.guildDb, req.session.user.id, await visibilityFilter(req))); }
  catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.post('/:id/pin', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    const r = await require('../../../utils/ticketPins').pin(req.guildDb, req.session.user.id, ticket.id);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json({ pinned: true });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.delete('/:id/pin', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    await require('../../../utils/ticketPins').unpin(req.guildDb, req.session.user.id, ticket.id);
    res.json({ pinned: false });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// v12 (ROADMAP 1.15): drafts kept on the server — GET /api/tickets/drafts (ids of my tickets with a
// draft), GET /api/tickets/:id/drafts, PUT /api/tickets/:id/drafts/:kind { text } (empty: removed)
router.get('/drafts', async (req, res) => {
  if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
  try { res.json(await require('../../../utils/ticketDrafts').mine(req.guildDb, req.session.user.id, await visibilityFilter(req))); }
  catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.get('/:id/drafts', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    res.json(await require('../../../utils/ticketDrafts').get(req.guildDb, req.session.user.id, ticket.id));
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});
router.put('/:id/drafts/:kind', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    const r = await require('../../../utils/ticketDrafts').save(req.guildDb, req.session.user.id, ticket.id, req.params.kind, req.body?.text);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Erreur serveur' }); }
});

// GET /api/tickets/presence — { ticketId: [viewers] } for the visible tickets open in a dashboard
router.get('/presence', async (req, res) => {
  if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const all = await presence.allViewers(req.guildId);
    const ids = Object.keys(all).map(Number);
    if (!ids.length) return res.json({});
    const vis = await visibilityFilter(req);
    const visible = await req.guildDb(`SELECT id FROM tickets WHERE id IN (?) AND ${vis.sql}`, [ids, ...vis.params]);
    res.json(Object.fromEntries(visible.map(t => [t.id, all[t.id]])));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/tickets/:id/typing { mode: 'reply' | 'note', stop } — "X is writing" signal, sent by
// the dashboard every few seconds while composing; relayed live to the others seeing the ticket.
router.post('/:id/typing', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res, 'reply_ticket');
    if (!ticket) return;
    const mode = req.body.mode === 'note' ? 'note' : 'reply';
    // v23.2: the visitor of a live chat sees that an answer is being written (utils/liveChat.js), never a note
    if (mode === 'reply' && require('../../../utils/webRequesters').isWebOwner(ticket.owner_id)) await require('../../../utils/liveChat').staffTyping(req.guildId, ticket.id, !req.body.stop);
    broadcast('typing', {
      ticketId: ticket.id, userId: req.session.user.id, username: req.session.user.username,
      mode, stop: !!req.body.stop,
    }, req.guildId);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/tickets/:id/presence { leave } — heartbeat of an open ticket page (every 20 s) and
// departure signal; returns who else has the ticket open
router.post('/:id/presence', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    const me = req.session.user;
    if (req.body?.leave) { await presence.leave(req.guildId, ticket.id, me.id); return res.json({ viewers: [] }); }
    const viewers = await presence.touch(req.guildId, ticket.id, { id: me.id, username: me.username, avatar: me.avatar });
    res.json({ viewers });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Personal reminders: GET/POST /api/tickets/:id/reminders, DELETE /api/tickets/reminders/:rid
const REMINDER_DELAYS = { '1h': 60, '4h': 240, '1d': 1440, '2d': 2880, '1w': 10080 };
router.get('/:id/reminders', async (req, res) => {
  const ticket = await loadTicket(req, res);
  if (!ticket) return;
  res.json(await req.guildDb('SELECT id, remind_at, note, sent_at FROM ticket_reminders WHERE ticket_id = ? AND user_id = ? ORDER BY remind_at DESC LIMIT 20', [ticket.id, req.session.user.id]));
});

router.post('/:id/reminders', async (req, res) => {
  const ticket = await loadTicket(req, res);
  if (!ticket) return;
  let remindAt = null;
  if (REMINDER_DELAYS[req.body.in]) remindAt = new Date(Date.now() + REMINDER_DELAYS[req.body.in] * 60000);
  else if (typeof req.body.at === 'string') remindAt = new Date(req.body.at);
  if (!remindAt || isNaN(remindAt) || remindAt < Date.now() - 60000 || remindAt > Date.now() + 365 * 864e5) {
    return res.status(400).json({ error: 'Date de rappel invalide (dans l\'année à venir)' });
  }
  const note = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 200) || null : null;
  const [{ n }] = await req.guildDb('SELECT COUNT(*) AS n FROM ticket_reminders WHERE user_id = ? AND sent_at IS NULL', [req.session.user.id]);
  if (Number(n) >= 100) return res.status(400).json({ error: 'Trop de rappels en attente (100 max)' });
  const r = await req.guildDb('INSERT INTO ticket_reminders (ticket_id, user_id, remind_at, note) VALUES (?, ?, ?, ?)', [ticket.id, req.session.user.id, remindAt, note]);
  res.json({ id: r.insertId, remind_at: remindAt, note, sent_at: null });
});

router.delete('/reminders/:rid', async (req, res) => {
  const r = await req.guildDb('DELETE FROM ticket_reminders WHERE id = ? AND user_id = ?', [parseInt(req.params.rid), req.session.user.id]);
  if (!r.affectedRows) return res.status(404).json({ error: 'Rappel introuvable' });
  res.json({ ok: true });
});

// POST /api/tickets/:id/follow { follow } — be told about the ticket's new messages without being assigned
router.post('/:id/follow', async (req, res) => {
  try {
    const ticket = await loadTicket(req, res);
    if (!ticket) return;
    const follow = req.body.follow !== false;
    await require('../../../utils/followers').setFollowing(req.guildDb, ticket.id, req.session.user.id, follow);
    res.json({ ok: true, following: follow });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
