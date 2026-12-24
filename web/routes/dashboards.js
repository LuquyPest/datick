// Dashboards (utils/dashboards.js) and wall screens (utils/wallScreens.js): each staff member's own and
// those shared with them; the data of a block, computed through the viewer's visibility.
const express = require('express');
const router = express.Router();
const D = require('../../utils/dashboards');
const W = require('../../utils/wallScreens');
const { visibilityFilter } = require('../../utils/gradePermissions');

const me = req => String(req.session.user.id);
const idOf = req => parseInt(req.params.id, 10) || 0;
const who = req => ({ isFounder: req.userIsFondateur, tag: req.session.user.username });
const wrap = fn => async (req, res, next) => { try { await fn(req, res); } catch (err) { next(err); } };
const refused = (res, r) => (r.error ? (res.status(r.status || 400).json({ error: r.error }), true) : false);

// The same routes for both kinds: /api/dashboards → { boards }, /api/dashboards/screens → { screens }
function kind(path, key, list, save, remove, sort) {
  const answer = async (req, res, more = {}) => res.json({ ...more, [key]: await list(req.guildDb, me(req)) });
  router.get(path || '/', wrap(async (req, res) => answer(req, res)));
  router.post(path || '/', wrap(async (req, res) => { const r = await save(req.guildDb, null, req.body || {}, me(req), who(req)); if (!refused(res, r)) await answer(req, res, { id: r.id }); }));
  router.put(`${path}/:id`, wrap(async (req, res) => { const r = await save(req.guildDb, idOf(req) || -1, req.body || {}, me(req), who(req)); if (!refused(res, r)) await answer(req, res); }));
  router.delete(`${path}/:id`, wrap(async (req, res) => { const r = await remove(req.guildDb, idOf(req), me(req)); if (!refused(res, r)) await answer(req, res); }));
  router.get(`${path}/:id/versions`, wrap(async (req, res) => { const r = await D.listVersions(req.guildDb, idOf(req), me(req), sort); if (!refused(res, r)) res.json(r); }));
}
kind('/screens', 'screens', W.list, W.save, W.remove, 'wall');

// POST /api/dashboards/data { widgets: [...] } — the figures of several blocks at once (24 at most)
router.post('/data', wrap(async (req, res) => {
  const widgets = Array.isArray(req.body?.widgets) ? req.body.widgets.slice(0, 24) : [];
  const vis = await visibilityFilter(req, 't.visibility_grade_id');
  const out = [];
  for (const w of widgets) {
    const r = await D.widgetData(req.guildDb, w, { userId: me(req), vis });
    out.push(r.error ? { error: r.error } : r.value);
  }
  res.json({ data: out });
}));
// POST /api/dashboards/tickets { widget } — the tickets behind a counter (v21.4)
router.post('/tickets', wrap(async (req, res) => {
  const r = await D.ticketsBehind(req.guildDb, req.body?.widget, { userId: me(req), vis: await visibilityFilter(req, 't.visibility_grade_id') });
  if (!refused(res, r)) res.json(r.value);
}));
kind('', 'boards', D.listBoards, D.saveBoard, D.deleteBoard, 'board');

module.exports = router;
