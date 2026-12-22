// Consumables of the inventory (utils/consumables.js, v14.8), when the inventory is on: read by the
// staff, written with the reply_ticket permission
const express = require('express');
const router = express.Router();
const C = require('../../utils/consumables');
const { enabled } = require('../../utils/assets');
const { visibilityFilter } = require('../../utils/gradePermissions');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const id = req => parseInt(req.params.id) || 0;
router.use(async (req, res, next) => {
  if (!(await enabled(req.guildDb))) return res.status(404).json({ error: 'Le parc n\'est pas activé' });
  return req.method === 'GET' || req.userIsFondateur || req.userPermissions?.has('reply_ticket') ? next() : res.status(403).json({ error: 'Permission « Répondre » requise' });
});
const seenTicket = async (req, ids) => {
  if (!ids.length) return new Set();
  const vis = await visibilityFilter(req, 't.visibility_grade_id');
  return new Set((await req.guildDb(`SELECT t.id FROM tickets t WHERE t.id IN (?) AND ${vis.sql}`, [ids, ...vis.params])).map(t => t.id));
};
// One consumable with its moves; the ticket of a move only for those who may open it
const full = async (req, cid) => {
  const c = await C.get(req.guildDb, cid);
  if (!c) return null;
  const moves = await C.moves(req.guildDb, cid), ok = await seenTicket(req, [...new Set(moves.map(m => m.ticketId).filter(Boolean))]);
  return { ...c, moves: moves.map(m => (m.ticketId && !ok.has(m.ticketId) ? { ...m, ticketId: null } : m)) };
};
const act = (what, run) => async (req, res, next) => {
  try {
    const r = await run(req);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    if (what) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'consumable', targetType: 'consumable', targetId: r.id || id(req), details: { what, name: req.body?.name, delta: req.body?.delta } });
    res.json(await full(req, r.id || id(req)) || { ok: true });
  } catch (err) { next(err); }
};
router.get('/', async (req, res, next) => { try { res.json({ consumables: await C.list(req.guildDb) }); } catch (err) { next(err); } });
router.get('/:id', async (req, res, next) => { try { const c = await full(req, id(req)); if (!c) return res.status(404).json({ error: 'Consommable introuvable' }); res.json(c); } catch (err) { next(err); } });
router.post('/', act('create', req => C.save(req.guildDb, req.guildId, null, req.body || {}, dashboardActor(req))));
router.put('/:id', act('update', req => C.save(req.guildDb, req.guildId, id(req), req.body || {}, dashboardActor(req))));
router.post('/:id/moves', act('move', async req => {
  const ticketId = Number(req.body?.ticketId) || null;
  if (ticketId && !(await seenTicket(req, [ticketId])).has(ticketId)) return { error: 'Ticket introuvable', status: 404 };
  return C.move(req.guildDb, req.guildId, id(req), { ...req.body, ticketId }, dashboardActor(req));
}));
router.delete('/:id', act('delete', req => C.remove(req.guildDb, id(req))));

module.exports = router;
