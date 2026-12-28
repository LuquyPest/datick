// « C'est résolu » by e-mail link (utils/resolution.js), public: the link /solution#<space>.<token>
// keeps the token in the fragment; the page sends it in the body.
//   POST /api/resolution/link   { token } → the ticket and its solution
//   POST /api/resolution/accept { token, attempt } → closes the ticket (once; the same attempt sent again is told « done »)
const express = require('express');
const router = express.Router();
const res_ = require('../../utils/resolution');

const { gone } = require('../../utils/closedLinks');
const { clientBrand } = require('../../utils/clientBrand');

router.post('/link', async (req, res) => {
  try {
    const found = await res_.findByToken(req.body?.token);
    if (!found) return gone(res, await res_.whyGone(req.body?.token));
    const t = found.ticket;
    // Only what the confirmation needs: the subject and the solution, never the conversation
    res.json({ space: found.space || 'Support', ticketId: t.id, subject: t.subject || null, solution: t.resolution, by: t.resolved_by_tag, resolvedAt: t.resolved_at,
      brand: await clientBrand(found.db, found.space, [t.owner_id]) });
  } catch (err) { console.error('resolution link:', err.message); res.status(500).json({ error: 'Erreur serveur' }); }
});

router.post('/accept', async (req, res) => {
  try {
    const found = await res_.findByToken(req.body?.token);
    if (!found) {
      const closed = await res_.whyGone(req.body?.token, req.body?.attempt);
      return closed?.again ? res.json({ ok: true, again: true }) : gone(res, closed);
    }
    const owner = found.ticket.owner_id;
    await res_.acceptResolution({ db: found.db, client: req.app.locals.client, guildId: found.guildId, ticket: found.ticket, by: { id: owner, tag: found.ticket.owner_tag, username: found.ticket.owner_tag, source: 'member' }, attempt: req.body?.attempt });
    res.json({ ok: true, ticketId: found.ticket.id });
  } catch (err) {
    if (err.status === 410) { const closed = await res_.whyGone(req.body?.token, req.body?.attempt).catch(() => null); return closed?.again ? res.json({ ok: true, again: true }) : gone(res, closed); }
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error('resolution accept:', err.message);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
