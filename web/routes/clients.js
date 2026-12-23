// Clients at a glance (v20.1, utils/clientCare.js): contacts written down twice, what is missing on an
// organisation. Read with view_tickets, like the contacts; the organisations, for who manages the
// settings; setting two cards apart needs reply_ticket, like merging them (web/routes/profiles.js).
const express = require('express');
const router = express.Router();
const Care = require('../../utils/clientCare');
const { visibilityFilter } = require('../../utils/gradePermissions');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const has = (req, p) => req.userIsFondateur || req.userPermissions?.has(p);
const need = p => (req, res, next) => (has(req, p) ? next() : res.status(403).json({ error: 'Permission insuffisante' }));
const ctxOf = async req => ({ vis: await visibilityFilter(req, 't.visibility_grade_id'), manage: has(req, 'manage_settings') });

router.use(need('view_tickets'));
router.get('/', async (req, res, next) => {
  try {
    const ctx = await ctxOf(req);
    await require('../../utils/contacts').sync(req.guildDb, { key: req.guildId });
    res.json({ ...(await Care.overview(req.guildDb, ctx)), recent: ctx.manage ? await Care.recent(req.guildDb) : [] });
  } catch (err) { next(err); }
});
// The other cards that look like this one
router.get('/duplicates/:contactId', async (req, res, next) => {
  try { res.json({ duplicates: await Care.duplicates(req.guildDb, await ctxOf(req), { contactId: parseInt(req.params.contactId) || 0 }) }); } catch (err) { next(err); }
});
// { a, b, apart } — « these are two people », or back in the list
router.put('/apart', need('reply_ticket'), async (req, res, next) => {
  try {
    const { a, b, apart } = req.body || {}, ctx = await ctxOf(req), actor = dashboardActor(req);
    const r = apart === false ? await Care.bringBack(req.guildDb, a, b, ctx) : await Care.setApart(req.guildDb, a, b, actor, ctx);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor, action: 'contact_not_duplicate', targetType: 'contact', targetId: r.a, details: { other: r.b, apart: apart !== false } });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;
