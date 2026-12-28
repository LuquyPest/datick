// Réglages → Messages envoyés (v22.1, utils/outgoing.js and utils/outgoingEdit.js). Founders only (web/server.js).
const express = require('express');
const router = express.Router();
const E = require('../../utils/outgoingEdit');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const refuse = (res, r) => res.status(r.status || 400).json({ error: r.error, ...(r.conflict ? { conflict: r.conflict } : {}), ...(r.problem ? { problem: r.problem } : {}) });

router.get('/', async (req, res, next) => {
  try {
    const lang = require('../../utils/i18n').LANGS.includes(req.query.lang) ? req.query.lang : 'fr';
    res.json(await require('../../utils/outgoing').list(req.guildDb, req.guildId, lang));
  } catch (err) { next(err); }
});
router.get('/:id', async (req, res, next) => {
  try {
    const m = await E.sheet(req.guildDb, req.guildId, req.params.id);
    if (!m) return res.status(404).json({ error: 'Message introuvable' });
    res.json(m);
  } catch (err) { next(err); }
});
router.put('/:id', async (req, res, next) => {
  try {
    const r = await E.save(req.guildDb, req.guildId, req.params.id, req.body || {}, req.session.user);
    if (r.error) return refuse(res, r);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'notification_templates_update', details: { message: req.params.id } });
    res.json(await E.sheet(req.guildDb, req.guildId, req.params.id));
  } catch (err) { next(err); }
});
router.post('/:id/preview', async (req, res, next) => {
  try {
    const r = await E.preview(req.guildDb, req.guildId, req.params.id, req.body || {});
    if (r.error) return refuse(res, r);
    res.json(r);
  } catch (err) { next(err); }
});
// To the person asking and nobody else
router.post('/:id/try', async (req, res, next) => {
  try {
    if (!(await require('../../utils/rateLimit').allowBurst(`outgoingtry:${req.session.user.id}`, 10, 10 * 60 * 1000))) return res.status(429).json({ error: 'Trop d\'essais, réessaie dans quelques minutes' });
    const r = await E.tryOne(req.guildDb, req.guildId, req.session.user, req.params.id, req.body || {});
    if (r.error) return refuse(res, r);
    res.json(r);
  } catch (err) { next(err); }
});

module.exports = router;
