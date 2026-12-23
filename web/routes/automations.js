// Everything the space does on its own (v18.0, utils/automations.js): read only, for the founders —
// the list gathers settings that only they may all read. Changes go through the page of each one.
const express = require('express');
const router = express.Router();

router.get('/', async (req, res, next) => {
  try { res.json({ automations: await require('../../utils/automations').overview(req.guildDb, req.guildId) }); } catch (err) { next(err); }
});

module.exports = router;
