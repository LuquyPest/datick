// The team and its access (v20.2, utils/teamCare.js): what waits for someone, a change of rights tried
// before it is made, why a person sees a ticket, the history of the rights. Read only: the changes stay
// in users.js, grades.js, roles.js and invitations.js, with their own checks.
//   GET  /api/team-care                              → manage_users; more for founders
//   GET  /api/team-care/history?kind=&user=&before=  → view_audit, like the journal it comes from
//   POST /api/team-care/people/:id/preview           → manage_users { grades: [ids] }; { role }: founders
//   GET  /api/team-care/people/:id/tickets/:ticketId → manage_users, on a ticket one sees oneself
//   POST /api/team-care/groups/preview               → founders { id?, userIds?, tagIds?, remove? }
const express = require('express');
const router = express.Router();
const Care = require('../../utils/teamCare');
const { visibilityFilter } = require('../../utils/gradePermissions');

const has = (req, p) => req.userIsFondateur || req.userPermissions?.has(p);
const need = p => (req, res, next) => (has(req, p) ? next() : res.status(403).json({ error: 'Permission insuffisante' }));
const founders = (req, res, next) => (req.userIsFondateur ? next() : res.status(403).json({ error: 'Réservé aux fondateurs' }));
const ids = list => (Array.isArray(list) ? [...new Set(list.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 500) : undefined);

router.get('/', need('manage_users'), async (req, res, next) => {
  try { res.json(await Care.overview(req.guildDb, { founder: !!req.userIsFondateur, seen: await visibilityFilter(req, 't.visibility_grade_id') })); } catch (err) { next(err); }
});

router.get('/history', need('view_audit'), async (req, res, next) => {
  try {
    const { kind, user, before } = req.query;
    res.json(await Care.history(req.guildDb, { kind: Object.hasOwn(Care.KINDS, String(kind)) ? String(kind) : undefined, userId: user ? String(user).slice(0, 50) : undefined, before }));
  } catch (err) { next(err); }
});

router.post('/people/:id/preview', need('manage_users'), async (req, res, next) => {
  try {
    const { grades, role } = req.body || {};
    if (role !== undefined && !req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
    if (role !== undefined && !['nouveau', 'support', 'fondateur'].includes(role)) return res.status(400).json({ error: 'Rôle invalide' });
    const r = await Care.personPreview(req.guildDb, String(req.params.id), { grades: ids(grades), role });
    return r ? res.json(r) : res.status(404).json({ error: 'Personne introuvable' });
  } catch (err) { return next(err); }
});

router.get('/people/:id/tickets/:ticketId', need('manage_users'), async (req, res, next) => {
  try {
    const id = parseInt(req.params.ticketId) || 0, vis = await visibilityFilter(req, 't.visibility_grade_id');
    // A ticket this person cannot see does not exist for them
    const [mine] = has(req, 'view_tickets') ? await req.guildDb(`SELECT t.id FROM tickets t WHERE t.id = ? AND ${vis.sql}`, [id, ...vis.params]) : [];
    if (!mine) return res.status(404).json({ error: 'Ticket introuvable' });
    const r = await Care.explainTicket(req.guildDb, String(req.params.id), id);
    return r ? res.json(r) : res.status(404).json({ error: 'Personne introuvable' });
  } catch (err) { return next(err); }
});

router.post('/groups/preview', founders, async (req, res, next) => {
  try {
    const { id, userIds, tagIds, remove } = req.body || {};
    const r = await Care.groupPreview(req.guildDb, parseInt(id) || null, { userIds: Array.isArray(userIds) ? userIds.map(String).slice(0, 500) : undefined, tagIds: ids(tagIds), remove: remove === true });
    return r ? res.json(r) : res.status(404).json({ error: 'Groupe introuvable' });
  } catch (err) { return next(err); }
});

module.exports = router;
