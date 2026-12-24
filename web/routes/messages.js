const express = require('express');
const router = express.Router();
const { recordEvent, dashboardActor } = require('../../utils/audit');
const { visibilityFilter } = require('../../utils/gradePermissions');

const hasPerm = (req, perm) => req.userIsFondateur || req.userPermissions.has(perm);

// The one who wrote it, or a founder
const canChange = (req, msg) => req.userIsFondateur || msg.sender_id === req.session.user.id;

router.get('/', async (req, res) => {
  if (!hasPerm(req, 'view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const { ticket_id } = req.query;
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    const where = ['WHERE ' + vis.sql];
    const params = [...vis.params];
    if (ticket_id) { where.push('sm.ticket_id = ?'); params.push(String(ticket_id)); }
    // v17: ?state=pending, or sent (the last 100). « sent » without a date: the ticket was closed, nothing left
    const state = ['pending', 'sent'].includes(req.query.state) ? req.query.state : null;
    if (state) where.push(`sm.sent = ${state === 'sent' ? 1 : 0}`);
    const rows = await req.guildDb(
      `SELECT sm.*, t.owner_tag, t.subject, t.status AS ticket_status FROM scheduled_messages sm
       JOIN tickets t ON t.id = sm.ticket_id
       ${where.join(' AND ')}
       ORDER BY sm.send_at ${state === 'sent' ? 'DESC LIMIT 100' : 'ASC'}`,
      params
    );
    res.json(rows.map(m => ({ ...m, editable: !m.sent && canChange(req, m) })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.post('/', async (req, res) => {
  if (!hasPerm(req, 'view_tickets') || !hasPerm(req, 'reply_ticket')) {
    return res.status(403).json({ error: 'Permission insuffisante' });
  }
  try {
    const { ticket_id, content, send_at } = req.body;
    if (!ticket_id || typeof content !== 'string' || !content.trim() || !send_at) {
      return res.status(400).json({ error: 'ticket_id, content et send_at requis' });
    }
    const sendDate = new Date(send_at);
    if (isNaN(sendDate) || sendDate <= new Date()) {
      return res.status(400).json({ error: 'send_at doit être dans le futur' });
    }
    const vis = await visibilityFilter(req);
    const [ticket] = await req.guildDb(
      `SELECT id, status FROM tickets WHERE id = ? AND ${vis.sql}`,
      [parseInt(ticket_id), ...vis.params]
    );
    if (!ticket) return res.status(404).json({ error: 'Ticket introuvable' });
    if (ticket.status !== 'open') return res.status(400).json({ error: 'Ticket fermé' });
    // v20: the same question as before an answer sent at once
    const safe = await require('../../utils/ticketSecrets').guardOutgoing(req, res, ticket, content.trim().slice(0, 2000));
    if (!safe) return;

    const result = await req.guildDb(
      'INSERT INTO scheduled_messages (ticket_id, sender_id, sender_tag, content, send_at) VALUES (?, ?, ?, ?, ?)',
      [ticket.id, req.session.user.id, req.session.user.username, safe.content, sendDate]
    );
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'scheduled_create', ticketId: ticket.id, targetType: 'scheduled_message', targetId: result.insertId,
      details: { send_at: sendDate.toISOString(), excerpt: safe.content.slice(0, 120) } });
    res.json({ id: result.insertId, ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// PATCH /api/messages/:id { content?, send_at? } — before it leaves (v17)
router.patch('/:id', async (req, res) => {
  if (!hasPerm(req, 'view_tickets') || !hasPerm(req, 'reply_ticket')) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    const [msg] = await req.guildDb(`SELECT sm.*, t.status AS ticket_status FROM scheduled_messages sm JOIN tickets t ON t.id = sm.ticket_id WHERE sm.id = ? AND ${vis.sql}`, [parseInt(req.params.id) || 0, ...vis.params]);
    if (!msg) return res.status(404).json({ error: 'Message introuvable' });
    if (!canChange(req, msg)) return res.status(403).json({ error: 'Accès refusé' });
    if (msg.sent) return res.status(409).json({ error: 'Message déjà envoyé' });
    if (msg.ticket_status !== 'open') return res.status(400).json({ error: 'Ticket fermé' });
    let content = req.body?.content === undefined ? msg.content : typeof req.body.content === 'string' ? req.body.content.trim().slice(0, 2000) : '';
    if (!content) return res.status(400).json({ error: 'Message vide' });
    const moved = req.body?.send_at !== undefined, sendDate = moved ? new Date(req.body.send_at) : msg.send_at;
    if (moved && (isNaN(sendDate) || sendDate <= new Date())) return res.status(400).json({ error: 'send_at doit être dans le futur' });
    if (content !== msg.content) {
      const safe = await require('../../utils/ticketSecrets').guardOutgoing(req, res, { id: msg.ticket_id }, content);
      if (!safe) return;
      content = safe.content;
    }
    // Gone while it was being changed: nothing is written, and the page says it left as it was
    const done = await req.guildDb('UPDATE scheduled_messages SET content = ?, send_at = ? WHERE id = ? AND sent = 0', [content, sendDate, msg.id]);
    if (!done.affectedRows) return res.status(409).json({ error: 'Message déjà envoyé' });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'scheduled_update', ticketId: msg.ticket_id, targetType: 'scheduled_message', targetId: msg.id,
      details: { send_at: new Date(sendDate).toISOString(), excerpt: content.slice(0, 120) } });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const [msg] = await req.guildDb('SELECT * FROM scheduled_messages WHERE id = ?', [req.params.id]);
    if (!msg) return res.status(404).json({ error: 'Message introuvable' });
    if (msg.sent) return res.status(400).json({ error: 'Message déjà envoyé' });
    if (!canChange(req, msg)) {
      return res.status(403).json({ error: 'Accès refusé' });
    }
    await req.guildDb('DELETE FROM scheduled_messages WHERE id = ?', [req.params.id]);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'scheduled_delete', ticketId: msg.ticket_id, targetType: 'scheduled_message', targetId: msg.id, details: { excerpt: String(msg.content).slice(0, 120) } });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
