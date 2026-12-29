// Contracts of the organisations (utils/contracts.js, v7): read by the staff (ticket view, balance),
// written by the founders and the manage_settings permission, like the organisations.
// v23.4: « every » is the same for the page of all the contracts (/api/contracts).
const express = require('express');
const router = express.Router({ mergeParams: true });
const C = require('../../utils/contracts');
const { dashboardActor } = require('../../utils/audit');

const canManage = req => req.userIsFondateur || req.userPermissions?.has('manage_settings');
const manage = (req, res, next) => (canManage(req) ? next() : res.status(403).json({ error: 'Réservé aux fondateurs et à la permission « Paramètres »' }));
const orgId = req => parseInt(req.params.orgId) || 0;
const out = async (req, res, r) => {
  if (r?.error) return res.status(r.status || 400).json({ error: r.error, ...(r.conflict ? { conflict: r.conflict } : {}) });
  res.json({ contracts: await C.listContracts(req.guildDb, orgId(req)), active: await C.activeFor(req.guildDb, orgId(req)) });
};

router.get('/', async (req, res, next) => { try { await out(req, res); } catch (err) { next(err); } });
router.post('/', manage, async (req, res, next) => {
  try { await out(req, res, await C.saveContract(req.guildDb, orgId(req), null, req.body || {}, dashboardActor(req))); } catch (err) { next(err); }
});
router.put('/:id', manage, async (req, res, next) => {
  try { await out(req, res, await C.saveContract(req.guildDb, orgId(req), parseInt(req.params.id) || 0, req.body || {}, dashboardActor(req))); } catch (err) { next(err); }
});
router.delete('/:id', manage, async (req, res, next) => {
  try { await out(req, res, await C.deleteContract(req.guildDb, orgId(req), parseInt(req.params.id) || 0, dashboardActor(req))); } catch (err) { next(err); }
});

const every = express.Router(), cid = req => parseInt(req.params.id) || 0;
const answer = (res, r) => (r.error ? res.status(r.status || 400).json({ error: r.error, ...(r.conflict ? { conflict: r.conflict } : {}) }) : res.json(r));
every.get('/', async (req, res, next) => { try { res.json({ contracts: await C.board(req.guildDb, { manage: canManage(req) }), manage: !!canManage(req) }); } catch (err) { next(err); } });
every.get('/:id', async (req, res, next) => {
  try {
    // The tickets that make it up: those this person may see
    const vis = req.userIsFondateur || req.userPermissions?.has('view_tickets') ? await require('../../utils/gradePermissions').visibilityFilter(req, 't.visibility_grade_id') : { sql: '1 = 0', params: [] };
    const r = await C.record(req.guildDb, cid(req), { vis, manage: canManage(req) });
    if (!r) return res.status(404).json({ error: 'Contrat introuvable' });
    res.json(r);
  } catch (err) { next(err); }
});
every.post('/:id/renewal', manage, async (req, res, next) => { try { answer(res, await C.planRenewal(req.guildDb, cid(req), req.body || {})); } catch (err) { next(err); } });
every.post('/:id/renew', manage, async (req, res, next) => { try { answer(res, await C.renew(req.guildDb, cid(req), req.body || {}, dashboardActor(req))); } catch (err) { next(err); } });

module.exports = router;
module.exports.every = every;
