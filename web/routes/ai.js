// AI writing help (v12, utils/aiAssist.js).
//   GET  /api/ai                 → is it set on the instance, allowed in the space, which service
//   POST /api/tickets/:id/ai     { task: summary | reply | improve | translate, text, lang } → { text }
// The setting of the space (aiEnabled, aiInstructions) goes with the others: PATCH /api/config, founders.
const express = require('express');
const AI = require('../../utils/aiAssist');
const { dashboardActor } = require('../../utils/audit');

const router = express.Router();
router.get('/', async (req, res, next) => { try { res.json(await AI.status(req.guildDb, req.guildId)); } catch (err) { next(err); } });

function register(tickets, { loadTicket }) {
  tickets.post('/:id/ai', async (req, res, next) => {
    try {
      const ticket = await loadTicket(req, res, 'reply_ticket');
      if (!ticket) return;
      const r = await AI.run({ db: req.guildDb, guildId: req.guildId, ticket, task: req.body?.task, text: req.body?.text, lang: req.body?.lang, actor: dashboardActor(req) });
      if (r.error) return res.status(r.status).json({ error: r.error });
      res.json(r);
    } catch (err) { next(err); }
  });
}

module.exports = router;
module.exports.register = register;
