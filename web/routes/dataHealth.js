// State of the data of the space (utils/dataHealth.js, v20.4): founders only (web/server.js).
//   GET /api/data-health → { cards, waiting }
const express = require('express');
const router = express.Router();
router.get('/', async (req, res, next) => { try { res.json(await require('../../utils/dataHealth').overview(req.guildDb, req.guildId)); } catch (err) { next(err); } });

module.exports = router;
