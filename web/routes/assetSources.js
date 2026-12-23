// Inventory filled by itself (utils/assetSources.js, v14.8), when the inventory is on.
//   staff: /api/asset-sources — founders and « Paramètres » (the addresses hold secrets)
//   agents: POST /api/inventory/:guildId/:sourceId/:secret — before the CSRF guard, secret in the URL
const express = require('express');
const S = require('../../utils/assetSources');
const { enabled } = require('../../utils/assets');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const staff = express.Router();
const id = req => parseInt(req.params.id) || 0;
staff.use(async (req, res, next) => {
  if (!req.userIsFondateur && !req.userPermissions?.has('manage_settings')) return res.status(403).json({ error: 'Réservé aux fondateurs et à la permission « Paramètres »' });
  return (await enabled(req.guildDb)) ? next() : res.status(404).json({ error: 'Le parc n\'est pas activé' });
});
const all = async req => ({ sources: await S.listSources(req.guildDb, req.guildId) });
const act = (what, run) => async (req, res, next) => {
  try {
    const r = await run(req);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'asset_source', targetType: 'asset_source', targetId: r.id || id(req), details: { what, name: req.body?.name } });
    res.json({ ...(r.id ? { id: r.id } : {}), ...(await all(req)) });
  } catch (err) { next(err); }
};
staff.get('/', async (req, res, next) => { try { res.json(await all(req)); } catch (err) { next(err); } });
staff.post('/', act('create', req => S.saveSource(req.guildDb, null, req.body || {})));
staff.put('/:id', act('update', req => S.saveSource(req.guildDb, id(req), req.body || {})));
staff.delete('/:id', act('delete', req => S.deleteSource(req.guildDb, id(req))));
// v19.4: GET /:id?q=&offset= — its devices and its last readings · POST /:id/preview — what a reading of
// Intune would do, without writing
const reading = async (req, res) => { const ok = await require('../../utils/rateLimit').allowBurst(`assetsource:${req.guildId}`, 10, 10 * 60 * 1000); if (!ok) res.status(429).json({ error: 'Dix essais au plus toutes les 10 minutes' }); return ok; };
staff.get('/:id', async (req, res, next) => {
  try { const { ok, ...r } = await S.detail(req.guildDb, id(req), { q: String(req.query.q || ''), offset: req.query.offset }); res.status(ok ? 200 : r.status || 400).json(r); } catch (err) { next(err); }
});
staff.post('/:id/preview', async (req, res, next) => {
  try { if (!(await reading(req, res))) return; const { ok, ...r } = await S.preview(req.guildDb, id(req)); res.status(ok ? 200 : r.status || 400).json(r); } catch (err) { next(err); }
});
// POST …/run — read Intune now, in the background (the list says when it is over)
staff.post('/:id/run', async (req, res, next) => {
  try {
    const src = (await S.listSources(req.guildDb, req.guildId)).find(s => s.id === id(req) && s.kind === 'intune');
    if (!src) return res.status(404).json({ error: 'Source introuvable' });
    if (src.running) return res.status(409).json({ error: 'Lecture déjà en cours' });
    if (!(await reading(req, res))) return;
    S.run(req.guildDb, src.id).catch(err => console.error('parc, source:', req.guildId, err.message));
    res.status(202).json({ ok: true });
  } catch (err) { next(err); }
});

const hooks = express.Router();
hooks.post('/:guildId/:sourceId/:secret', express.raw({ type: () => true, limit: S.MAX_BODY, inflate: false }), async (req, res) => {
  const say = (status, message) => res.status(status).json({ status: 'error', message });
  try {
    if (!/^\d{17,20}$/.test(req.params.guildId)) return say(404, 'unknown source');
    const { allowBurst } = require('../../utils/rateLimit');
    if (!(await allowBurst(`inventory:${req.params.guildId}`, 600, 60 * 1000))) return say(429, 'too many requests');
    const [g] = await require('../../utils/globalDb').globalQuery("SELECT guild_id FROM guilds WHERE guild_id = ? AND status = 'active'", [req.params.guildId]).catch(() => []);
    const db = g && require('../../utils/tenantDb').getTenantDb(g.guild_id);
    if (!db || !(await enabled(db))) return say(404, 'unknown source');
    const r = await S.receive({ db, sourceId: parseInt(req.params.sourceId) || 0, secret: req.params.secret, body: req.body, contentType: req.get('content-type') });
    res.status(r.status).json(r.body);
  } catch (err) { console.error('inventory hook:', err.message); say(500, 'server error'); }
});

module.exports = { staff, hooks };
