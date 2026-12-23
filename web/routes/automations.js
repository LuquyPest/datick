// Everything the space does on its own (v18.0, utils/automations.js): read only, for the founders —
// the list gathers settings that only they may all read. Changes go through the page of each one.
const express = require('express');
const router = express.Router();

router.get('/', async (req, res, next) => {
  try { res.json({ automations: await require('../../utils/automations').overview(req.guildDb, req.guildId) }); } catch (err) { next(err); }
});

// v18.3: what they did, and why a rule was ignored
router.get('/runs', async (req, res, next) => {
  const one = k => (typeof req.query[k] === 'string' ? req.query[k] : '');
  try { res.json(await require('../../utils/automationJournal').list(req.guildDb, { q: one('q'), automation: one('automation'), result: one('result'), days: parseInt(one('days')) || 0, limit: one('limit'), offset: one('offset') })); } catch (err) { next(err); }
});

module.exports = router;
