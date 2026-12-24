// Réglages → SLA et horaires (v19.0): what is held, missed or about to be, the history, and « which
// objective for this ticket, and why ». Read only, for the founders (web/server.js), who see every ticket.
// GET /overview ; GET /history?q=&kind=&objective=&policy=&state=&days=&limit=&offset= ;
// POST /test { ticketId } or { ticket: { priority, type, … } }, with « policy » or « team »: an
// objective, or the internal limit of a team, not saved
const express = require('express');
const router = express.Router();
const board = require('../../utils/slaBoard');
const { visibilityFilter } = require('../../utils/gradePermissions');

const visible = req => visibilityFilter(req, 't.visibility_grade_id');
const text = v => (typeof v === 'string' ? v : '');

router.get('/overview', async (req, res, next) => {
  try { res.json(await board.overview(req.guildDb, { vis: await visible(req) })); } catch (err) { next(err); }
});
router.get('/history', async (req, res, next) => {
  try {
    const q = Object.fromEntries(['q', 'kind', 'objective', 'policy', 'state', 'days', 'limit', 'offset'].map(k => [k, text(req.query[k])]));
    res.json(await board.history(req.guildDb, { ...q, vis: await visible(req) }));
  } catch (err) { next(err); }
});
router.post('/test', async (req, res, next) => {
  try {
    const { ticketId, ticket, policy, team } = req.body || {};
    const object = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : null);
    let real = null;
    if (ticketId !== undefined && ticketId !== null) {
      const vis = await visible(req);
      [real] = await req.guildDb(`SELECT t.* FROM tickets t WHERE t.id = ? AND ${vis.sql}`, [Number(ticketId) || 0, ...vis.params]);
      if (!real) return res.status(404).json({ error: 'Ticket introuvable' });
    }
    const r = await require('../../utils/slaExplain').explain(req.guildDb, { ticket: real, draft: object(ticket), policy: object(policy), team: object(team) });
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r.value);
  } catch (err) { next(err); }
});

module.exports = router;
