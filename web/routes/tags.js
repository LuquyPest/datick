const express = require('express');
const router = express.Router();
const { recordEvent, dashboardActor } = require('../../utils/audit');
const { visibilityFilter } = require('../../utils/gradePermissions');
const { syncAfterTagChange, syncTicketChannel } = require('../../utils/channelVisibility');
const T = require('../../utils/tags');

const { claimList } = require('../../utils/ticketEditGuard');

const hasPerm = (req, perm) => req.userIsFondateur || req.userPermissions.has(perm);

// Tag definitions are guild settings; assigning tags edits the ticket.
function requireSettings(req, res, next) {
  if (!hasPerm(req, 'manage_settings')) return res.status(403).json({ error: 'Permission insuffisante' });
  next();
}

async function requireTicketAccess(req, res, next) {
  const perms = req.method === 'GET' ? ['view_tickets'] : ['view_tickets', 'reply_ticket'];
  if (!perms.every(p => hasPerm(req, p))) return res.status(403).json({ error: 'Permission insuffisante' });
  try {
    const vis = await visibilityFilter(req);
    const [t] = await req.guildDb(`SELECT id FROM tickets WHERE id = ? AND ${vis.sql}`, [parseInt(req.params.ticketId), ...vis.params]);
    if (!t) return res.status(404).json({ error: 'Ticket introuvable' });
    req.ticketId = t.id;
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
}

const fail = (res, err) => { if (!err.status) console.error(err); res.status(err.status || 500).json({ error: err.status ? err.message : 'Erreur serveur' }); };

// ?counts=1 (v16.5): the tickets of each tag, for those who manage them
router.get('/', async (req, res) => {
  try {
    const tags = await req.guildDb('SELECT * FROM ticket_tags ORDER BY name ASC');
    if (req.query.counts !== '1' || !hasPerm(req, 'manage_settings')) return res.json(tags);
    const n = await T.counts(req.guildDb);
    res.json(tags.map(t => ({ ...t, tickets: 0, open: 0, lastAt: null, ...n.get(t.id) })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// One tag, its tickets, and what else names it (rules, macros, teams, addresses, groups)
router.get('/:id/usage', requireSettings, async (req, res) => {
  try {
    const tag = await T.tagOf(req.guildDb, req.params.id);
    res.json({ ...tag, tickets: 0, open: 0, lastAt: null, ...(await T.counts(req.guildDb)).get(tag.id), usage: await T.usage(req.guildDb, tag.id) });
  } catch (err) { fail(res, err); }
});
// What a merge would change (GET), and doing it: the first tag goes into « into », then disappears
router.get('/:id/merge', requireSettings, async (req, res) => {
  try { res.json(await T.mergePreview(req.guildDb, req.params.id, req.query.into)); } catch (err) { fail(res, err); }
});
router.post('/:id/merge', requireSettings, async (req, res) => {
  try {
    const r = await T.merge(req.guildDb, req.params.id, req.body?.into);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'tag_merge', targetType: 'tag', targetId: r.into.id, details: { name: r.from.name, into: r.into.name, tickets: r.tickets, rules: r.rules } });
    res.json({ ok: true, ...r });
  } catch (err) { fail(res, err); }
});

router.post('/', requireSettings, async (req, res) => {
  try {
    const { name, color } = req.body;
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Nom requis' });
    }
    const cleanName = name.trim().slice(0, 50);
    const cleanColor = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#6366f1';
    const result = await req.guildDb(
      'INSERT INTO ticket_tags (name, color) VALUES (?, ?)',
      [cleanName, cleanColor]
    );
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'tag_create', targetType: 'tag', targetId: result.insertId, details: { name: cleanName } });
    res.json({ id: result.insertId, name: cleanName, color: cleanColor });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Ce tag existe déjà' });
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.patch('/:id', requireSettings, async (req, res) => {
  try {
    const { name, color } = req.body;
    const updates = [];
    const params = [];
    if (typeof name === 'string' && name.trim()) { updates.push('name = ?'); params.push(name.trim().slice(0, 50)); }
    if (color && /^#[0-9a-fA-F]{6}$/.test(color)) { updates.push('color = ?'); params.push(color); }
    if (!updates.length) return res.json({ ok: true });
    params.push(req.params.id);
    await req.guildDb(`UPDATE ticket_tags SET ${updates.join(', ')} WHERE id = ?`, params);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'tag_update', targetType: 'tag', targetId: req.params.id, details: { name: name || undefined, color: color || undefined } });
    res.json({ ok: true });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Ce tag existe déjà' });
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.delete('/:id', requireSettings, async (req, res) => {
  try {
    const [tag] = await req.guildDb('SELECT name FROM ticket_tags WHERE id = ?', [req.params.id]);
    // Its tickets lose the restriction of the roles attached to it: resynced once it is gone
    const affected = await req.guildDb(
      "SELECT DISTINCT t.id, t.channel_id, t.visibility_grade_id FROM tickets t JOIN ticket_tag_assignments ta ON ta.ticket_id = t.id JOIN access_role_tags srt ON srt.tag_id = ta.tag_id WHERE ta.tag_id = ? AND t.status = 'open'",
      [req.params.id]);
    await req.guildDb('DELETE FROM ticket_tags WHERE id = ?', [req.params.id]);
    (async () => { for (const t of affected) await syncTicketChannel(req.guildDb, req.app.locals.client, req.guildId, t); })().catch(() => null);
    if (tag) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'tag_delete', targetType: 'tag', targetId: req.params.id, details: { name: tag.name } });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.get('/ticket/:ticketId', requireTicketAccess, async (req, res) => {
  try {
    const tags = await req.guildDb(
      `SELECT t.id, t.name, t.color FROM ticket_tag_assignments a
       JOIN ticket_tags t ON t.id = a.tag_id
       WHERE a.ticket_id = ?`,
      [req.ticketId]
    );
    res.json(tags);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.post('/ticket/:ticketId', requireTicketAccess, async (req, res) => {
  try {
    const { tag_id } = req.body;
    if (!tag_id) return res.status(400).json({ error: 'tag_id requis' });
    if (!(await claimList(req, res, { id: req.ticketId }, 'tags'))) return; // v21: « expected », the tags shown
    const r = await req.guildDb(
      'INSERT IGNORE INTO ticket_tag_assignments (ticket_id, tag_id) VALUES (?, ?)',
      [req.ticketId, parseInt(tag_id)]
    );
    if (r.affectedRows) {
      const [tag] = await req.guildDb('SELECT name FROM ticket_tags WHERE id = ?', [parseInt(tag_id)]);
      await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ticket_tag_add', ticketId: req.ticketId, targetType: 'tag', targetId: tag_id, details: { tag: tag?.name } });
      syncAfterTagChange(req.guildDb, req.app.locals.client, req.guildId, req.ticketId, parseInt(tag_id)).catch(() => null);
      require('../../utils/ruleEngine').tagChanged({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, ticketId: req.ticketId, tagId: parseInt(tag_id), added: true, actor: dashboardActor(req) });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.delete('/ticket/:ticketId/:tagId', requireTicketAccess, async (req, res) => {
  try {
    if (!(await claimList(req, res, { id: req.ticketId }, 'tags'))) return;
    const r = await req.guildDb(
      'DELETE FROM ticket_tag_assignments WHERE ticket_id = ? AND tag_id = ?',
      [req.ticketId, req.params.tagId]
    );
    if (r.affectedRows) {
      const [tag] = await req.guildDb('SELECT name FROM ticket_tags WHERE id = ?', [req.params.tagId]);
      await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ticket_tag_remove', ticketId: req.ticketId, targetType: 'tag', targetId: req.params.tagId, details: { tag: tag?.name } });
      syncAfterTagChange(req.guildDb, req.app.locals.client, req.guildId, req.ticketId, parseInt(req.params.tagId)).catch(() => null);
      require('../../utils/ruleEngine').tagChanged({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, ticketId: req.ticketId, tagId: parseInt(req.params.tagId), added: false, actor: dashboardActor(req) });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
