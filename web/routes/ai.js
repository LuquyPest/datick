// AI writing help (v12, utils/aiAssist.js).
//   GET  /api/ai                 → is it set on the instance, allowed in the space, which service
//   POST /api/tickets/:id/ai     { task: summary | reply | improve | translate, text, lang } → { text }
//   POST /api/tickets/:id/translations { lang } → { translations: { noteId: { from, text } }, more }
//   GET  /api/ai/search          → the search by meaning: set, allowed, articles ready (utils/kbSemantic.js)
//   POST /api/ai/search/refresh  → brings the vectors up to date now instead of within ten minutes (founders)
// The setting of the space (aiEnabled, aiInstructions, kbSemantic) goes with the others: PATCH /api/config, founders.
const express = require('express');
const AI = require('../../utils/aiAssist');
const S = require('../../utils/kbSemantic');
const { dashboardActor } = require('../../utils/audit');

const router = express.Router();
router.get('/', async (req, res, next) => { try { res.json(await AI.status(req.guildDb, req.guildId)); } catch (err) { next(err); } });

router.get('/search', async (req, res, next) => { try { res.json(await S.status(req.guildDb, req.guildId)); } catch (err) { next(err); } });
router.post('/search/refresh', async (req, res, next) => {
  try {
    if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé aux fondateurs' });
    const r = await S.sync(req.guildDb, req.guildId);
    if (r.error) return res.status(r.status).json({ error: r.error });
    res.json(await S.status(req.guildDb, req.guildId));
  } catch (err) { next(err); }
});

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
  // The requester's messages in the language of the reader (v12.4, utils/aiTranslate.js)
  tickets.post('/:id/translations', async (req, res, next) => {
    try {
      const ticket = await loadTicket(req, res, 'reply_ticket');
      if (!ticket) return;
      const r = await require('../../utils/aiTranslate').translate({ db: req.guildDb, guildId: req.guildId, ticket, lang: req.body?.lang, actor: dashboardActor(req) });
      if (r.error) return res.status(r.status).json({ error: r.error });
      res.json(r);
    } catch (err) { next(err); }
  });
}

module.exports = router;
module.exports.register = register;
