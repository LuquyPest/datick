// Test space for the settings (utils/testSpace.js, v13), founders only, from the real space:
//   GET    /api/test-space          → { space: { id, name, createdAt } | null }
//   POST   /api/test-space          → creates it, with a copy of the settings
//   GET    /api/test-space/changes  → { items } what was changed there
//   POST   /api/test-space/apply    { items: [id] } → brings the chosen changes back here
//   DELETE /api/test-space          → removes it
const express = require('express');
const router = express.Router();
const S = require('../../utils/testSpace');
const { recordEvent, dashboardActor } = require('../../utils/audit');
const { allowBurst } = require('../../utils/rateLimit');

router.use((req, res, next) => {
  if (req.guild?.demo) return res.status(403).json({ error: 'Indisponible dans la démonstration', demo: true });
  if (req.guild?.test_of) return res.status(409).json({ error: 'Reviens dans l\'espace réel pour comparer et appliquer' });
  next();
});
const handle = fn => async (req, res, next) => {
  try { res.json(await fn(req)); } catch (err) { if (err.status) return res.status(err.status).json({ error: err.message }); next(err); }
};
const log = (req, details) => recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'test_space', details });
const view = async req => {
  const g = await S.of(req.guildId);
  return { space: g ? { id: g.guild_id, name: g.guild_name, createdAt: g.created_at } : null };
};

router.get('/', handle(view));
router.post('/', handle(async req => {
  if (!(await allowBurst(`testspace:new:${req.guildId}`, 10, 3600 * 1000))) throw Object.assign(new Error('Trop de demandes : réessaie plus tard'), { status: 429 });
  await S.create(req);
  await log(req, { created: true });
  return view(req);
}));
router.get('/changes', handle(async req => ({ items: (await S.compare(req)).items })));
router.post('/apply', handle(async req => {
  const ids = (Array.isArray(req.body?.items) ? req.body.items : []).filter(x => typeof x === 'string').slice(0, 2000);
  const r = await S.apply(req, ids);
  await log(req, { applied: r.applied, items: ids.slice(0, 50) });
  return r;
}));
router.delete('/', handle(async req => {
  await S.remove(req.guildId);
  await log(req, { removed: true });
  return { space: null };
}));

module.exports = router;
