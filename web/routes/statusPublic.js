// Public status page (utils/statusPage.js, v7), rendered by the server — it reads without JavaScript:
//   GET  /statut/:guildId                   the page (404 when the space has not turned it on)
//   POST /statut/:guildId/abonnement        e-mail subscription (form), confirmed by a link
//   GET  /statut/:guildId/confirmer?t=…     confirms it
//   GET  /statut/:guildId/abonnement?t=…    what this subscriber follows (v23.3), saved by POST …/choix
//   GET  /statut/:guildId/desabonner?t=…    leaves
//   GET  /api/public/status/:guildId        the same data in JSON
const express = require('express');
const router = express.Router();
const S = require('../../utils/statusPage');
const { TEXTS, LANGS, page, choicePage } = require('../statusHtml');
const { allowBurst } = require('../../utils/rateLimit');

const SNOWFLAKE = /^\d{17,20}$/;
async function spaceOf(guildId) {
  if (!SNOWFLAKE.test(String(guildId))) return null;
  const [g] = await require('../../utils/globalDb').globalQuery("SELECT guild_id, guild_name FROM guilds WHERE guild_id = ? AND status = 'active'", [guildId]).catch(() => []);
  return g ? { id: g.guild_id, name: g.guild_name, db: require('../../utils/tenantDb').getTenantDb(g.guild_id) } : null;
}
// v12.3: the page speaks the visitor's language — ?lang=, else the browser's, else English
function langOf(req) {
  const asked = typeof req.query.lang === 'string' ? req.query.lang.toLowerCase() : typeof req.body?.lang === 'string' ? req.body.lang.toLowerCase() : '';
  if (LANGS.includes(asked)) return asked;
  return req.acceptsLanguages(LANGS) || (req.get('Accept-Language') ? 'en' : 'fr');
}
// notice: a key of the texts
async function render(req, res, notice = '') {
  const lang = langOf(req);
  const space = await spaceOf(req.params.guildId);
  const view = space ? await S.publicView(space.db).catch(() => null) : null;
  if (!view) return res.status(404).type('text/plain').send(TEXTS[langOf(req)].notFound);
  res.setHeader('Cache-Control', 'no-store');
  res.type('html').set('Content-Language', lang).vary('Accept-Language').send(page(space, view, lang, notice ? TEXTS[lang][notice] : ''));
}

router.get('/statut/:guildId', (req, res) => render(req, res).catch(() => res.status(500).end()));
router.post('/statut/:guildId/abonnement', express.urlencoded({ extended: false, limit: '4kb' }), express.json({ limit: '4kb' }), async (req, res) => {
  try {
    const space = await spaceOf(req.params.guildId);
    if (!space || !(await S.settings(space.db)).enabled) return res.status(404).type('text/plain').send(TEXTS[langOf(req)].notFound);
    if (!(await allowBurst(`statussub:${req.ip}`, 5, 3600 * 1000))) return render(req, res, 'tooMany');
    const r = await S.subscribe(space.db, space.id, req.body?.email, langOf(req), req.body?.c);
    return render(req, res, r.code || 'sent');
  } catch { res.status(500).end(); }
});
router.get('/statut/:guildId/confirmer', async (req, res) => {
  try {
    const space = await spaceOf(req.params.guildId);
    if (!space) return res.status(404).type('text/plain').send(TEXTS[langOf(req)].notFound);
    const ok = typeof req.query.t === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(req.query.t) && await S.confirm(space.db, req.query.t);
    return render(req, res, ok ? 'confirmed' : 'badLink');
  } catch { res.status(500).end(); }
});
// v23.3: the services a subscriber follows, by the link of their e-mails (the same key as the one to leave)
const choice = async (req, res, token, saved = false) => {
  const lang = langOf(req), space = await spaceOf(req.params.guildId);
  if (!space || !(await S.settings(space.db)).enabled) return res.status(404).type('text/plain').send(TEXTS[lang].notFound);
  if (saved && !(await S.choose(space.db, token, req.body?.c))) return render(req, res, 'leftBad');
  const own = typeof token === 'string' ? await S.choiceOf(space.db, token) : null;
  if (!own) return render(req, res, 'leftBad');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  const title = (await S.settings(space.db)).title || space.name;
  res.type('html').set('Content-Language', lang).send(choicePage({ ...space, title }, await S.listComponents(space.db), own.componentIds, token, lang, saved));
};
router.get('/statut/:guildId/abonnement', (req, res) => choice(req, res, req.query.t).catch(() => res.status(500).end()));
router.post('/statut/:guildId/choix', express.urlencoded({ extended: false, limit: '8kb' }), express.json({ limit: '8kb' }), (req, res) => choice(req, res, typeof req.body?.t === 'string' ? req.body.t : '', true).catch(() => res.status(500).end()));
router.get('/statut/:guildId/desabonner', async (req, res) => {
  try {
    const space = await spaceOf(req.params.guildId);
    if (!space) return res.status(404).type('text/plain').send(TEXTS[langOf(req)].notFound);
    const ok = typeof req.query.t === 'string' && await S.unsubscribe(space.db, req.query.t);
    return render(req, res, ok ? 'left' : 'leftBad');
  } catch { res.status(500).end(); }
});
router.get('/api/public/status/:guildId', async (req, res) => {
  try {
    const space = await spaceOf(req.params.guildId);
    const view = space ? await S.publicView(space.db) : null;
    if (!view) return res.status(404).json({ error: 'Page introuvable' });
    res.json(view);
  } catch { res.status(500).json({ error: 'Erreur serveur' }); }
});

module.exports = router;
