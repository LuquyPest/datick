// Home page of the member space (v14, utils/portalHome.js), arranged by who manages the settings.
// ?org= an organisation; none: the page of the space.
const express = require('express');
const router = express.Router();
const H = require('../../utils/portalHome');
const { recordEvent, dashboardActor } = require('../../utils/audit');

router.use((req, res, next) => (req.userIsFondateur || req.userPermissions?.has('manage_settings') ? next() : res.status(403).json({ error: 'Réservé aux fondateurs et à la permission « Paramètres »' })));
router.use((req, res, next) => {
  if (req.query.org === undefined || req.query.org === '') req.orgId = H.SPACE;
  else if (/^[1-9]\d{0,9}$/.test(String(req.query.org))) req.orgId = Number(req.query.org);
  else return res.status(404).json({ error: 'Organisation introuvable' });
  next();
});

// v20.1: the member space at a glance, and its look as a client receives it (utils/portalView.js)
router.get('/overview', async (req, res, next) => {
  try {
    const V = require('../../utils/portalView');
    res.json({ ...(await V.overview(req.guildDb)), brand: await V.brand(req.guildDb, null, req.app.locals.client, req.guildId) });
  } catch (err) { next(err); }
});

async function send(req, res) {
  const db = req.guildDb, org = req.orgId;
  const [o] = org ? await db('SELECT id, name, parent_id FROM organizations WHERE id = ?', [org]) : [];
  if (org && !o) return res.status(404).json({ error: 'Organisation introuvable' });
  const line = o ? [o.id, o.parent_id].filter(Boolean).map(Number) : [];
  const catalog = require('../../utils/catalog');
  const articles = await db(`SELECT id, question, category FROM faq_entries WHERE ${require('../../utils/knowledgeBase').LIVE} AND translation_of IS NULL
    AND (visibility IN ('public', 'members')${line.length ? " OR (visibility = 'organization' AND organization_id IN (?))" : ''}) ORDER BY ${require('../../utils/kbTree').ORDER}, solved_count DESC, id ASC LIMIT 200`, line.length ? [line] : []);
  const guild = await require('../../utils/portalBranding').brandingFor(db);
  const own = o ? await require('../../utils/portalBranding').getOrgPortal(db, o.id) : null;
  res.json({
    home: await H.get(db, org), starter: H.starter(require('../../utils/i18n').LANGS.includes(req.query.lang) ? req.query.lang : 'fr'), pages: await H.list(db), max: H.MAX,
    // What the preview shows: what a member of this organisation is offered
    services: (await catalog.listServices(db, { activeOnly: true })).filter(s => catalog.visibleTo(s, line)).map(({ id, name, description, icon, category }) => ({ id, name, description, icon, category })),
    articles, status: await require('../../utils/statusPage').summary(db),
    color: own?.color || guild.color || null,
    portalEnabled: Number((await db('SELECT member_portal_enabled AS on_ FROM guild_config WHERE id = 1'))[0]?.on_) === 1,
    shared: org ? (await H.get(db, H.SPACE))?.page || null : null, // to start the page of an organisation from
  });
}
router.get('/', (req, res, next) => send(req, res).catch(next));
router.put('/', async (req, res, next) => {
  try {
    const r = await H.save(req.guildDb, req.orgId, req.body || {}, req.session.user.username);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'portal_home', targetType: req.orgId ? 'organization' : null, targetId: req.orgId || null, details: { enabled: r.enabled, blocks: r.blocks } });
    await send(req, res);
  } catch (err) { next(err); }
});
// An organisation goes back to the page of the space; the space, to the list of tickets
router.delete('/', async (req, res, next) => {
  try {
    if (await H.remove(req.guildDb, req.orgId)) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'portal_home', targetType: req.orgId ? 'organization' : null, targetId: req.orgId || null, details: { removed: true } });
    await send(req, res);
  } catch (err) { next(err); }
});

module.exports = router;
