// v19.5: incidents, problems, changes, board and releases seen together. Read by the staff, each module as
// on its own page (utils/serviceLinks.js reader); the delays and the shared templates: « Paramètres ».
const express = require('express');
const router = express.Router();
const O = require('../../utils/serviceOverview');
const L = require('../../utils/serviceLinks');
const T = require('../../utils/serviceTemplates');
const { recordEvent, dashboardActor } = require('../../utils/audit');

router.use(async (req, res, next) => { try { req.who = await L.reader(req); next(); } catch (err) { next(err); } });
const manage = (req, res, next) => (req.who.manage ? next() : res.status(403).json({ error: 'Permission « Paramètres » requise' }));
const refuse = (res, r) => res.status(r.status || 400).json({ error: r.error });

router.get('/overview', async (req, res, next) => { try { res.json({ ...await O.overview(req.guildDb, req.who), canManage: req.who.manage }); } catch (err) { next(err); } });
router.put('/settings', manage, async (req, res, next) => {
  try {
    const r = await O.saveSettings(req.guildDb, req.body || {});
    if (r.error) return refuse(res, r);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'config_update', details: { fields: ['incident_silence_minutes', 'problem_cause_days'] } });
    res.json(r.value);
  } catch (err) { next(err); }
});

// GET /api/services/history?type&limit — the whole space · ?of=change&id=3[&linked=1] — a record, and what goes with it
router.get('/history', async (req, res, next) => {
  try {
    const { of, type } = req.query, id = parseInt(req.query.id) || 0, limit = parseInt(req.query.limit) || 60;
    if ((of && !L.TYPES.includes(of)) || (type && !L.TYPES.includes(type))) return res.status(400).json({ error: 'Type inconnu' });
    if (!of) return res.json(await L.history(req.guildDb, req.who, { type: type || null, limit }));
    if (!L.reads(req.who, of) || !(await L.titles(req.guildDb, of, [id])).has(id)) return res.status(404).json({ error: 'Fiche introuvable' });
    const targets = [{ type: of, id }];
    if (req.query.linked) {
      const r = await L.related(req.guildDb, of, id, req.who);
      for (const [t, l] of [['incident', r.incidents], ['problem', r.problems], ['change', r.changes], ['release', r.releases]]) targets.push(...l.map(x => ({ type: t, id: x.id })));
    }
    res.json(await L.history(req.guildDb, req.who, { targets, limit }));
  } catch (err) { next(err); }
});
router.get('/links/:type/:id', async (req, res, next) => {
  try {
    const { type } = req.params, id = parseInt(req.params.id) || 0;
    if (!L.TYPES.includes(type) || !L.reads(req.who, type) || !(await L.titles(req.guildDb, type, [id])).has(id)) return res.status(404).json({ error: 'Fiche introuvable' });
    res.json(await L.related(req.guildDb, type, id, req.who));
  } catch (err) { next(err); }
});

// Templates of the space: used by those who can create such a record, kept by « Paramètres »
router.get('/templates', async (req, res, next) => { try { res.json({ templates: (await T.list(req.guildDb)).filter(t => (t.kind === 'incident' ? req.who.manage : req.who.write && L.reads(req.who, t.kind))) }); } catch (err) { next(err); } });
router.post('/templates', manage, async (req, res, next) => {
  try {
    if (T.KINDS.includes(req.body?.kind) && !L.reads(req.who, req.body.kind)) return res.status(404).json({ error: 'Fiche introuvable' });
    const r = await T.saveFrom(req.guildDb, req.body || {}, req.session.user);
    if (r.error) return refuse(res, r);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'config_update', details: { serviceTemplate: r.id } });
    res.json(r);
  } catch (err) { next(err); }
});
router.delete('/templates/:id', manage, async (req, res, next) => {
  try {
    const r = await T.remove(req.guildDb, parseInt(req.params.id) || 0);
    if (r.error) return refuse(res, r);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'config_update', details: { serviceTemplate: parseInt(req.params.id), removed: true } });
    res.json(r);
  } catch (err) { next(err); }
});

module.exports = router;
