// What the space is connected to, and what it exchanged (v20.3, utils/integrations.js and exchanges.js).
// Read only, for the founders, like the settings it gathers: each connection changes on its own page.
const express = require('express');
const router = express.Router();

router.get('/', async (req, res, next) => {
  try { res.json({ integrations: await require('../../utils/integrations').overview(req.guildDb, req.guildId) }); } catch (err) { next(err); }
});
router.get('/exchanges', async (req, res, next) => {
  const one = k => (typeof req.query[k] === 'string' ? req.query[k] : '');
  try { res.json(await require('../../utils/exchanges').list(req.guildDb, { connector: one('connector'), direction: one('direction'), result: one('result'), days: parseInt(one('days')) || 0, q: one('q'), limit: one('limit'), offset: one('offset') })); } catch (err) { next(err); }
});

module.exports = router;
