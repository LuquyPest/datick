// Service catalogue (utils/catalog.js): read by the staff, written by the founders and the
// manage_settings permission (Réglages → Catalogue et formulaires). Each change in the journal.
// v19.2 (utils/catalogAdmin.js): overview, requests received, draft, versions, order and a try.
const express = require('express');
const router = express.Router();
const catalog = require('../../utils/catalog');
const admin = require('../../utils/catalogAdmin');
const FA = require('../../utils/fieldAccess');
const { visibilityFilter } = require('../../utils/gradePermissions');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const canManage = req => req.userIsFondateur || req.userPermissions?.has('manage_settings');
const manage = (req, res, next) => (canManage(req) ? next() : res.status(403).json({ error: 'Réservé aux fondateurs et à la permission « Paramètres »' }));
// The requests are tickets: seen by who may see tickets, and only theirs
const seesTickets = req => req.userIsFondateur || req.userPermissions?.has('view_tickets');
const hidden = { sql: '1 = 0', params: [] };
const ticketsOf = req => (seesTickets(req) ? visibilityFilter(req, 't.visibility_grade_id') : hidden);
// forms: where the addresses of the forms start, and whether one can be open to all (its answers leave by e-mail)
const list = async req => ({
  services: (await catalog.listServices(req.guildDb)).map(s => (canManage(req) ? s : { ...s, draft: null, draftBy: null, draftAt: null })),
  forms: { base: `${(require('../../utils/config').config.webServerBaseUrl || '').replace(/\/$/, '')}/formulaire/${req.guildId}/`, mail: !!(await require('../../utils/instanceMail').mailSettings().catch(() => ({}))).enabled },
});
const one = (req, k) => (typeof req.query[k] === 'string' ? req.query[k] : '');
const idOf = req => parseInt(req.params.id) || 0;
// A question fills a custom field only if its author may fill it: those already there stay
async function fieldsAllowed(req, id) {
  if (req.userIsFondateur) return true;
  const { editable } = await FA.fieldRights(req.guildDb, await FA.viewerOfReq(req)), s = id ? await catalog.serviceOf(req.guildDb, id) : null;
  const before = new Set([...(s?.fields || []), ...(s?.draft?.fields || [])].map(f => f.fieldId));
  return (Array.isArray(req.body?.fields) ? req.body.fields : []).every(f => !f?.fieldId || editable.has(Number(f.fieldId)) || before.has(Number(f.fieldId)));
}
// Runs a change, writes it in the journal, answers the list
const change = (action, run) => async (req, res, next) => {
  try {
    if (req.body?.fields && !(await fieldsAllowed(req, idOf(req)))) return res.status(403).json({ error: 'Tu ne peux pas remplir ce champ personnalisé' });
    const r = await run(req, idOf(req));
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    const id = r.id || idOf(req) || null;
    const name = req.body?.name || (id && (await catalog.serviceOf(req.guildDb, id))?.name) || undefined;
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action, targetType: 'service', targetId: id, details: { name, ...(r.details || {}) } });
    res.json({ ...(r.id ? { id: r.id } : {}), ...(await list(req)) });
  } catch (err) { next(err); }
};

router.get('/', async (req, res, next) => { try { res.json(await list(req)); } catch (err) { next(err); } });
router.get('/overview', manage, async (req, res, next) => { try { res.json(await admin.overview(req.guildDb, req.guildId, await ticketsOf(req))); } catch (err) { next(err); } });
router.get('/requests', manage, async (req, res, next) => {
  if (!seesTickets(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  try { res.json(await admin.requests(req.guildDb, req.guildId, await ticketsOf(req), { q: one(req, 'q'), service: one(req, 'service'), state: one(req, 'state'), days: parseInt(one(req, 'days')) || 0, limit: one(req, 'limit'), offset: one(req, 'offset') })); } catch (err) { next(err); }
});
// POST /api/catalog/try { service, answers } — what a request would become; nothing is written
router.post('/try', manage, async (req, res, next) => {
  try {
    const r = await admin.attempt(req.guildDb, req.body?.service, req.body?.answers);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r);
  } catch (err) { next(err); }
});
router.post('/', manage, change('catalog_save', req => admin.publish(req.guildDb, null, req.body || {}, dashboardActor(req))));
router.put('/order', manage, change('catalog_order', req => admin.reorder(req.guildDb, req.body?.ids)));
router.put('/:id', manage, change('catalog_save', (req, id) => admin.publish(req.guildDb, id, req.body || {}, dashboardActor(req))));
router.patch('/:id', manage, change('catalog_active', async (req, id) => (typeof req.body?.active !== 'boolean' ? { error: 'Aucune modification' }
  : { ...(await admin.setActive(req.guildDb, id, req.body.active, dashboardActor(req))), details: { active: req.body.active } })));
router.put('/:id/draft', manage, change('catalog_draft', (req, id) => admin.saveDraft(req.guildDb, id, req.body || {}, dashboardActor(req))));
router.delete('/:id/draft', manage, change('catalog_draft_drop', (req, id) => admin.dropDraft(req.guildDb, id)));
router.get('/:id/versions', manage, async (req, res, next) => { try { res.json({ versions: await admin.versions(req.guildDb, idOf(req)) }); } catch (err) { next(err); } });
router.post('/:id/versions/:versionId/restore', manage, change('catalog_restore', (req, id) => admin.restore(req.guildDb, id, parseInt(req.params.versionId) || 0, dashboardActor(req))));
router.delete('/:id', manage, change('catalog_delete', (req, id) => catalog.deleteService(req.guildDb, id)));

module.exports = router;
