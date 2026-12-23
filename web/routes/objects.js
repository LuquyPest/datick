// Custom objects (utils/objects.js, v13). Read by the staff who may see the type; written with the
// reply_ticket permission; types by the founders and the manage_settings permission.
//   GET/POST /types, PUT/DELETE /types/:id · GET / · POST / · GET/PUT/DELETE /:id
//   GET /ticket/:ticketId, POST /ticket/:ticketId { objectId }, DELETE /ticket/:ticketId/:id
//   GET /types/:id/export.csv, POST /types/:id/import { csv }
const express = require('express');
const router = express.Router();
const O = require('../../utils/objects');
const { getUserPermissions, getUserGradeIds, visibilityFilter } = require('../../utils/gradePermissions');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const perms = async req => req.userPermissions || await getUserPermissions(req.session.user.id, req.guildDb);
const may = async (req, p) => req.userIsFondateur || (await perms(req)).has(p);
const num = v => parseInt(v, 10) || 0;
const log = (req, action, details, extra = {}) => recordEvent(req.guildDb, { actor: dashboardActor(req), action, details, ...extra });
const stop = (status, error) => Object.assign(new Error(error), { status });
// Handlers return what to send; { error, status } is an answer too
const handle = fn => async (req, res, next) => {
  try {
    const r = await fn(req, res);
    if (r?.error) return res.status(r.status || 400).json({ error: r.error });
    if (r !== undefined) res.json(r);
  } catch (err) { if (err.status) return res.status(err.status).json({ error: err.message }); next(err); }
};
const needs = p => async (req, res, next) => { try { if (await may(req, p)) return next(); res.status(403).json({ error: p === 'manage_settings' ? 'Permission « Paramètres » requise' : 'Permission « Répondre » requise' }); } catch (err) { next(err); } };

router.use(async (req, res, next) => {
  try { req.objectTypes = await O.typesFor(req.guildDb, { founder: !!req.userIsFondateur, gradeIds: await getUserGradeIds(req.session.user.id, req.guildDb) }); next(); } catch (err) { next(err); }
});

// ── Types ── (who manages the settings defines them all, and sees the objects of those open to them)
const typesView = async req => {
  const manage = await may(req, 'manage_settings');
  const seen = new Set(req.objectTypes.map(t => t.id));
  return { types: (manage ? await O.listTypes(req.guildDb) : req.objectTypes).map(t => ({ ...t, readable: seen.has(t.id) })), canManage: manage, canWrite: await may(req, 'reply_ticket') };
};
router.get('/types', handle(typesView));
router.post('/types', needs('manage_settings'), handle(async req => {
  const r = await O.saveType(req.guildDb, null, req.body || {});
  if (r.error) return r;
  await log(req, 'object_type_save', { name: req.body.name });
  return { id: r.id, ...await typesView(req) };
}));
router.put('/types/:id', needs('manage_settings'), handle(async req => {
  const r = await O.saveType(req.guildDb, num(req.params.id), req.body || {});
  if (r.error) return r;
  await log(req, 'object_type_save', { name: req.body.name });
  return typesView(req);
}));
router.delete('/types/:id', needs('manage_settings'), handle(async req => {
  const r = await O.deleteType(req.guildDb, num(req.params.id));
  if (r.error) return r;
  await log(req, 'object_type_delete', { id: num(req.params.id) });
  return typesView(req);
}));
const typeOf = req => { const t = req.objectTypes.find(x => x.id === num(req.params.id)); if (!t) throw stop(404, 'Type introuvable'); return t; };
router.get('/types/:id/export.csv', handle(async (req, res) => {
  const t = typeOf(req);
  await log(req, 'object_export', { type: t.name });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${O.keyOf(t.plural) || 'objets'}.csv"`);
  res.send(`\ufeff${await O.exportCsv(req.guildDb, req.objectTypes, t)}`);
}));
router.post('/types/:id/import', needs('reply_ticket'), handle(async req => {
  const t = typeOf(req);
  const r = await O.importCsv(req.guildDb, req.objectTypes, t, typeof req.body?.csv === 'string' ? req.body.csv : '', dashboardActor(req));
  if (!r.error) await log(req, 'object_import', { type: t.name, created: r.created, updated: r.updated, errors: r.errors.length });
  return r;
}));

// ── Tickets: through the reader's visibility ──
const ticketOf = async req => {
  const vis = await visibilityFilter(req, 't.visibility_grade_id');
  const [t] = await req.guildDb(`SELECT t.id, t.owner_id, t.organization_id FROM tickets t WHERE t.id = ? AND ${vis.sql}`, [num(req.params.ticketId), ...vis.params]);
  if (!t) throw stop(404, 'Introuvable');
  return t;
};
const ticketView = async (req, t) => ({ types: req.objectTypes.map(({ id, name, icon }) => ({ id, name, icon })), objects: await O.ofTicket(req.guildDb, req.objectTypes, t.id), suggested: await O.suggested(req.guildDb, req.objectTypes, t) });
router.get('/ticket/:ticketId', handle(async req => ticketView(req, await ticketOf(req))));
router.post('/ticket/:ticketId', needs('reply_ticket'), handle(async req => {
  const t = await ticketOf(req), id = num(req.body?.objectId);
  const r = await O.link(req.guildDb, req.objectTypes, id, t.id);
  if (r.error) return r;
  if (r.changed) await log(req, 'object_link', { object: id }, { ticketId: t.id });
  return ticketView(req, t);
}));
router.delete('/ticket/:ticketId/:id', needs('reply_ticket'), handle(async req => {
  const t = await ticketOf(req), id = num(req.params.id);
  const r = await O.unlink(req.guildDb, req.objectTypes, id, t.id);
  if (r.error) return r;
  if (r.changed) await log(req, 'object_unlink', { object: id }, { ticketId: t.id });
  return ticketView(req, t);
}));

// ── Objects ──
router.get('/', handle(req => {
  const q = req.query, s = k => (typeof q[k] === 'string' ? q[k] : null);
  return O.list(req.guildDb, req.objectTypes, { typeId: s('type'), q: s('q') || '', contactId: s('contact'), organizationId: s('organization'), limit: s('limit'), offset: s('offset'),
    // v15.3: « f_<key>=value » filters on a field of the type
    sort: s('sort') || 'name', dir: s('dir'), values: Object.fromEntries(Object.keys(q).filter(k => k.startsWith('f_') && s(k)).map(k => [k.slice(2), s(k)])) });
}));
const view = async (req, id) => {
  const o = await O.get(req.guildDb, req.objectTypes, id);
  return o ? { ...o, tickets: await O.ticketsOf(req.guildDb, o.id, await visibilityFilter(req, 't.visibility_grade_id')) } : { error: 'Objet introuvable', status: 404 };
};
router.get('/:id', handle(req => view(req, num(req.params.id))));
router.post('/', needs('reply_ticket'), handle(async req => {
  const r = await O.save(req.guildDb, req.objectTypes, null, req.body || {}, dashboardActor(req));
  if (r.error) return r;
  await log(req, 'object_save', { id: r.id, created: true }, { targetType: 'object', targetId: r.id });
  return view(req, r.id);
}));
router.put('/:id', needs('reply_ticket'), handle(async req => {
  const r = await O.save(req.guildDb, req.objectTypes, num(req.params.id) || -1, req.body || {}, dashboardActor(req));
  if (r.error) return r;
  if (r.changed) await log(req, 'object_save', { id: r.id }, { targetType: 'object', targetId: r.id });
  return view(req, r.id);
}));
router.delete('/:id', needs('reply_ticket'), handle(async req => {
  const r = await O.remove(req.guildDb, req.objectTypes, num(req.params.id));
  if (r.error) return r;
  await log(req, 'object_delete', { name: r.name }, { targetType: 'object', targetId: num(req.params.id) });
  return { ok: true };
}));

module.exports = router;
