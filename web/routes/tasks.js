// Every task, on one page (utils/taskBoard.js, v23.4): read with view_tickets, only those of the tickets the
// reader may see; each one is changed through its ticket (web/routes/tickets/work.js).
const express = require('express');
const router = express.Router();
const { visibilityFilter } = require('../../utils/gradePermissions');

const one = v => (typeof v === 'string' ? v : '');
router.get('/', async (req, res, next) => {
  try {
    if (!req.userIsFondateur && !req.userPermissions?.has('view_tickets')) return res.status(403).json({ error: 'Permission insuffisante' });
    const q = req.query, vis = await visibilityFilter(req, 't.visibility_grade_id');
    res.json(await require('../../utils/taskBoard').board(req.guildDb, { me: req.session.user.id, vis, view: one(q.view) || 'mine', q: one(q.q), person: one(q.person), team: one(q.team), due: one(q.due), state: one(q.state),
      sort: one(q.sort) || 'due', dir: one(q.dir), limit: one(q.limit) || 50, offset: one(q.offset) || 0 }));
  } catch (err) { next(err); }
});

module.exports = router;
