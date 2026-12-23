// Inventory / CMDB (utils/assets.js, v7), when the space turned it on (founders). Read by the staff;
// elements and relations written with the reply_ticket permission; types by the founders and the
// manage_settings permission. Each element keeps its history.
const express = require('express');
const router = express.Router();
const A = require('../../utils/assets');
const { getUserPermissions } = require('../../utils/gradePermissions');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const perms = async req => req.userPermissions || await getUserPermissions(req.session.user.id, req.guildDb);
const canWrite = async req => req.userIsFondateur || (await perms(req)).has('reply_ticket');
const canTypes = async req => req.userIsFondateur || (await perms(req)).has('manage_settings');
const send = (res, r, ok) => (r.error ? res.status(r.status || 400).json({ error: r.error }) : ok());
const id = req => parseInt(req.params.id) || 0;

router.get('/settings', async (req, res, next) => { try { res.json({ enabled: await A.enabled(req.guildDb) }); } catch (err) { next(err); } });
router.put('/settings', async (req, res, next) => {
  try {
    if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé aux fondateurs' });
    await req.guildDb('UPDATE guild_config SET assets_enabled = ? WHERE id = 1', [req.body?.enabled ? 1 : 0]);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'assets_toggle', details: { enabled: !!req.body?.enabled } });
    res.json({ enabled: !!req.body?.enabled });
  } catch (err) { next(err); }
});
// Everything below: only when turned on
router.use(async (req, res, next) => ((await A.enabled(req.guildDb).catch(() => false)) ? next() : res.status(404).json({ error: 'Le parc n\'est pas activé' })));

router.get('/types', async (req, res, next) => { try { res.json({ types: await A.listTypes(req.guildDb), statuses: A.STATUSES, relations: A.RELATIONS }); } catch (err) { next(err); } });
router.post('/types', async (req, res, next) => {
  try {
    if (!(await canTypes(req))) return res.status(403).json({ error: 'Permission « Paramètres » requise' });
    const r = await A.saveType(req.guildDb, null, req.body || {});
    send(res, r, async () => { await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'asset_type_save', details: { name: req.body?.name } }); res.json({ id: r.id, types: await A.listTypes(req.guildDb) }); });
  } catch (err) { next(err); }
});
router.put('/types/:id', async (req, res, next) => {
  try {
    if (!(await canTypes(req))) return res.status(403).json({ error: 'Permission « Paramètres » requise' });
    const r = await A.saveType(req.guildDb, id(req), req.body || {});
    send(res, r, async () => { await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'asset_type_save', details: { id: id(req), name: req.body?.name } }); res.json({ types: await A.listTypes(req.guildDb) }); });
  } catch (err) { next(err); }
});
router.delete('/types/:id', async (req, res, next) => {
  try {
    if (!(await canTypes(req))) return res.status(403).json({ error: 'Permission « Paramètres » requise' });
    const r = await A.deleteType(req.guildDb, id(req));
    send(res, r, async () => res.json({ types: await A.listTypes(req.guildDb) }));
  } catch (err) { next(err); }
});

// ── Links to tickets, problems and changes (utils/assetLinks.js) ──
const L = require('../../utils/assetLinks');
const { visibilityFilter } = require('../../utils/gradePermissions');
const targetOk = async (req, type, targetId) => {
  if (!L.TARGETS.includes(type)) return false;
  if (type !== 'ticket') return true;
  const vis = await visibilityFilter(req, 't.visibility_grade_id');
  return !!(await req.guildDb(`SELECT 1 FROM tickets t WHERE t.id = ? AND ${vis.sql}`, [targetId, ...vis.params])).length;
};
router.get('/links/:type/:targetId', async (req, res, next) => {
  try {
    const type = String(req.params.type), targetId = parseInt(req.params.targetId) || 0;
    if (!(await targetOk(req, type, targetId))) return res.status(404).json({ error: 'Introuvable' });
    res.json({ assets: await L.ofTarget(req.guildDb, type, targetId) });
  } catch (err) { next(err); }
});
router.post('/links/:type/:targetId', async (req, res, next) => {
  try {
    if (!(await canWrite(req))) return res.status(403).json({ error: 'Permission « Répondre » requise' });
    const type = String(req.params.type), targetId = parseInt(req.params.targetId) || 0;
    if (!(await targetOk(req, type, targetId))) return res.status(404).json({ error: 'Introuvable' });
    const r = await L.link(req.guildDb, parseInt(req.body?.assetId) || 0, type, targetId);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    if (r.changed) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'asset_link', ticketId: type === 'ticket' ? targetId : null, targetType: type, targetId, details: { asset: parseInt(req.body?.assetId) } });
    res.json({ assets: await L.ofTarget(req.guildDb, type, targetId) });
  } catch (err) { next(err); }
});
router.delete('/links/:type/:targetId/:assetId', async (req, res, next) => {
  try {
    if (!(await canWrite(req))) return res.status(403).json({ error: 'Permission « Répondre » requise' });
    const type = String(req.params.type), targetId = parseInt(req.params.targetId) || 0;
    if (!(await targetOk(req, type, targetId))) return res.status(404).json({ error: 'Introuvable' });
    const r = await L.unlink(req.guildDb, parseInt(req.params.assetId) || 0, type, targetId);
    if (r.changed) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'asset_unlink', ticketId: type === 'ticket' ? targetId : null, targetType: type, targetId, details: { asset: parseInt(req.params.assetId) } });
    res.json({ assets: await L.ofTarget(req.guildDb, type, targetId) });
  } catch (err) { next(err); }
});
// GET /api/assets/impact/:changeId — elements touched by a change and those that depend on them
router.get('/impact/:changeId', async (req, res, next) => {
  try { res.json(await L.impact(req.guildDb, parseInt(req.params.changeId) || 0, await visibilityFilter(req, 't.visibility_grade_id'))); } catch (err) { next(err); }
});
router.get('/export.csv', async (req, res, next) => {
  try {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="parc.csv"');
    res.send(`\ufeff${await L.exportCsv(req.guildDb)}`);
  } catch (err) { next(err); }
});
// CSV (utils/assetImport.js). POST /import { csv, mapping?, options?, fileName? } writes; …/preview says
// line by line what it would do, without writing (v19.4)
const Import = require('../../utils/assetImport');
const csvOf = req => (typeof req.body?.csv === 'string' ? req.body.csv.slice(0, 5 * 1024 * 1024) : '');
router.post('/import/preview', async (req, res, next) => {
  try {
    if (!(await canWrite(req))) return res.status(403).json({ error: 'Permission « Répondre » requise' });
    const r = await Import.run(req.guildDb, csvOf(req), dashboardActor(req), { dry: true, mapping: req.body?.mapping, options: req.body?.options });
    send(res, r, () => res.json(r));
  } catch (err) { next(err); }
});
router.get('/imports', async (req, res, next) => { try { res.json({ imports: await Import.list(req.guildDb) }); } catch (err) { next(err); } });
router.get('/imports/:id/undo', async (req, res, next) => { try { const r = await Import.undoPlan(req.guildDb, id(req)); send(res, r, () => res.json(r)); } catch (err) { next(err); } });
router.post('/imports/:id/undo', async (req, res, next) => {
  try {
    if (!(await canWrite(req))) return res.status(403).json({ error: 'Permission « Répondre » requise' });
    const r = await Import.undo(req.guildDb, id(req), dashboardActor(req));
    send(res, r, async () => { await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'asset_import_undo', details: { import: id(req), removed: r.removed } }); res.json(r); });
  } catch (err) { next(err); }
});
// v19.4: every licence, and the contracts of every organisation
router.get('/licences', async (req, res, next) => { try { res.json(await require('../../utils/assetLifecycle').everything(req.guildDb)); } catch (err) { next(err); } });
router.post('/import', async (req, res, next) => {
  try {
    if (!(await canWrite(req))) return res.status(403).json({ error: 'Permission « Répondre » requise' });
    const r = await Import.run(req.guildDb, csvOf(req), dashboardActor(req), { mapping: req.body?.mapping, options: req.body?.options, fileName: typeof req.body?.fileName === 'string' ? req.body.fileName : '' });
    if (r.error) return res.status(400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'asset_import', details: { created: r.created, updated: r.updated, errors: r.errors.length } });
    res.json(r);
  } catch (err) { next(err); }
});

// The filters of the list, the same for its labels
const Hands = require('../../utils/assetHands');
const one = v => (typeof v === 'string' ? v : null);
const filtersOf = q => ({ typeId: one(q.type), status: one(q.status), orgId: one(q.organization), contactId: one(q.contact), q: one(q.q) || '', expiring: q.expiring === '1', unseen: q.unseen === '1', importId: one(q.import), people: true, sort: one(q.sort) || 'name', dir: one(q.dir) });
router.get('/', async (req, res, next) => {
  try {
    const q = req.query;
    const r = await A.listAssets(req.guildDb, { ...filtersOf(q), limit: q.limit, offset: q.offset });
    // v15.3: who has each of them for now
    const loans = await Hands.loansOf(req.guildDb, r.assets.map(a => a.id));
    res.json({ ...r, assets: r.assets.map(a => ({ ...a, loan: loans[a.id] || null })) });
  } catch (err) { next(err); }
});
// GET /api/assets/labels?ids=1,2 (or the filters of the list) &lang= — labels to print, with the QR
// code of each element (utils/assetQr.js, v12.4)
router.get('/labels', async (req, res, next) => {
  try {
    const Q = require('../../utils/assetQr'), TEXTS = require('../../utils/locales/assetQr'), q = req.query;
    const lang = Object.keys(TEXTS).find(k => k === q.lang) || 'fr';
    let assets;
    if (typeof q.ids === 'string') {
      const ids = [...new Set(q.ids.split(',').map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, Q.MAX_LABELS);
      assets = (await Promise.all(ids.map(n => A.getAsset(req.guildDb, n)))).filter(Boolean);
    } else {
      assets = (await A.listAssets(req.guildDb, { ...filtersOf(q), limit: Q.MAX_LABELS })).assets;
    }
    if (!assets.length) return res.status(404).json({ error: 'Élément introuvable' });
    const html = await Q.sheet(req.guildDb, req.guildId, assets, { spaceName: req.guild?.guild_name || '', texts: TEXTS[lang], lang });
    if (!html) return res.status(409).json({ error: 'L\'adresse publique du tableau de bord n\'est pas réglée' });
    res.type('html').send(html);
  } catch (err) { next(err); }
});
const Life = require('../../utils/assetLife'); // v19.4
// ── Loans (utils/assetLoans.js, v14.2): read by the staff, written with the reply_ticket permission ──
const Loans = require('../../utils/assetLoans');
const writer = async (req, res, next) => ((await canWrite(req)) ? next() : res.status(403).json({ error: 'Permission « Répondre » requise' }));
// The ticket of a loan is shown only to those who may open it
const seen = async (req, loans) => {
  const ids = [...new Set(loans.map(l => l.ticketId).filter(Boolean))];
  if (!ids.length) return loans;
  const vis = await visibilityFilter(req, 't.visibility_grade_id');
  const ok = new Set((await req.guildDb(`SELECT t.id FROM tickets t WHERE t.id IN (?) AND ${vis.sql}`, [ids, ...vis.params])).map(t => t.id));
  return loans.map(l => (l.ticketId && !ok.has(l.ticketId) ? { ...l, ticketId: null } : l));
};
// v19.4: the ticket of a repair, too; an element read again whatever the action
const clear = async (req, a) => { const repairs = await seen(req, a.repairs || []); return { ...a, repairs, repair: repairs.find(r => !r.returnedOn) || null }; };
router.get('/loans', async (req, res, next) => { try { res.json({ loans: await seen(req, await Loans.list(req.guildDb, { view: String(req.query.view || 'active') })) }); } catch (err) { next(err); } });
router.get('/loans/available', async (req, res, next) => { try { res.json({ assets: await Loans.available(req.guildDb, { from: req.query.from, to: req.query.to }) }); } catch (err) { next(err); } });
router.get('/loans/people', writer, async (req, res, next) => { try { res.json({ people: await Loans.people(req.guildDb, req.query.q) }); } catch (err) { next(err); } });
const loanAct = run => async (req, res, next) => {
  try {
    const l = await Loans.get(req.guildDb, parseInt(req.params.loanId) || 0);
    if (!l) return res.status(404).json({ error: 'Prêt introuvable' });
    const r = await run(req, l.id);
    send(res, r, async () => res.json({ loans: await seen(req, await Loans.ofAsset(req.guildDb, l.asset_id)) }));
  } catch (err) { next(err); }
};
router.post('/loans/:loanId/out', writer, loanAct((req, l) => Loans.handOver(req.guildDb, l, dashboardActor(req))));
router.post('/loans/:loanId/return', writer, loanAct((req, l) => Loans.giveBack(req.guildDb, l, req.body || {}, dashboardActor(req))));
router.post('/loans/:loanId/extend', writer, loanAct((req, l) => Loans.extend(req.guildDb, l, req.body?.dueOn, dashboardActor(req))));
router.post('/loans/:loanId/cancel', writer, loanAct((req, l) => Loans.cancel(req.guildDb, l, dashboardActor(req))));
// ── What waits for someone (utils/assetAttention.js, v19.4) ──
const Todo = require('../../utils/assetAttention');
router.get('/attention', async (req, res, next) => { try { res.json(await Todo.overview(req.guildDb, { manage: await canTypes(req) })); } catch (err) { next(err); } });
router.get('/attention/aside', async (req, res, next) => { try { res.json({ items: await Todo.setAsideList(req.guildDb, { manage: await canTypes(req) }) }); } catch (err) { next(err); } });
router.get('/attention/:kind', async (req, res, next) => {
  try {
    if (!Todo.has(req.params.kind, await canTypes(req))) return res.status(404).json({ error: 'Sujet inconnu' });
    res.json(await Todo.page(req.guildDb, req.params.kind, { offset: Math.max(0, parseInt(req.query.offset) || 0) }));
  } catch (err) { next(err); }
});
router.post('/attention/:kind/:ref/aside', writer, async (req, res, next) => {
  try {
    const manage = await canTypes(req), days = req.body?.days ?? null;
    const r = await Todo.setAside(req.guildDb, req.params.kind, req.params.ref, { days }, dashboardActor(req), { manage });
    send(res, r, async () => { await journal(req, 'asset_set_aside', { kind: req.params.kind, name: r.name, days }); res.json({ ok: true }); });
  } catch (err) { next(err); }
});
router.delete('/attention/:kind/:ref/aside', writer, async (req, res, next) => {
  try { const r = await Todo.bringBack(req.guildDb, req.params.kind, req.params.ref); send(res, r, () => res.json({ ok: true })); } catch (err) { next(err); }
});
router.get('/:id/loans', async (req, res, next) => { try { res.json({ loans: await seen(req, await Loans.ofAsset(req.guildDb, id(req))) }); } catch (err) { next(err); } });
router.post('/:id/loans', writer, async (req, res, next) => {
  try {
    if (req.body?.ticketId && !(await targetOk(req, 'ticket', Number(req.body.ticketId) || 0))) return res.status(404).json({ error: 'Ticket introuvable' });
    const r = await Loans.create(req.guildDb, id(req), req.body || {}, dashboardActor(req));
    send(res, r, async () => res.json({ id: r.id, loans: await seen(req, await Loans.ofAsset(req.guildDb, id(req))) }));
  } catch (err) { next(err); }
});
router.get('/:id', async (req, res, next) => {
  try {
    const a = await A.getAsset(req.guildDb, id(req));
    if (!a) return res.status(404).json({ error: 'Élément introuvable' });
    res.json(await whole(req, a.id, a));
  } catch (err) { next(err); }
});
// v19.4: the rest of its history, and what leaving the inventory would do
router.get('/:id/history', async (req, res, next) => { try { res.json({ history: await A.historyOf(req.guildDb, id(req), { offset: Math.max(0, parseInt(req.query.offset) || 0) }) }); } catch (err) { next(err); } });
router.get('/:id/retire', async (req, res, next) => { try { const p = await Life.retirePreview(req.guildDb, id(req)); if (!p) return res.status(404).json({ error: 'Élément introuvable' }); res.json(p); } catch (err) { next(err); } });
// v15.3: its map — what it rests on and what rests on it
router.get('/:id/map', async (req, res, next) => {
  try {
    if (!(await req.guildDb('SELECT 1 FROM assets WHERE id = ?', [id(req)])).length) return res.status(404).json({ error: 'Élément introuvable' });
    res.json(await A.mapOf(req.guildDb, id(req)));
  } catch (err) { next(err); }
});
// Writes: the reply_ticket permission
router.use(async (req, res, next) => (req.method === 'GET' || await canWrite(req) ? next() : res.status(403).json({ error: 'Permission « Répondre » requise' })));
router.post('/', async (req, res, next) => {
  try {
    const r = await A.createAsset(req.guildDb, req.body || {}, dashboardActor(req));
    send(res, r, async () => res.json(await clear(req, await A.getAsset(req.guildDb, r.id))));
  } catch (err) { next(err); }
});
router.put('/:id', async (req, res, next) => {
  try {
    const r = await A.updateAsset(req.guildDb, id(req), req.body || {}, dashboardActor(req));
    send(res, r, async () => res.json(await clear(req, await A.getAsset(req.guildDb, id(req)))));
  } catch (err) { next(err); }
});
// v15.3: one value of its page. Of the fields of its type, only those given change
const whole = async (req, assetId, known = null) => clear(req, { ...(known || await A.getAsset(req.guildDb, assetId)), loan: (await Hands.loansOf(req.guildDb, [assetId]))[assetId] || null, linked: await L.ofAsset(req.guildDb, assetId, await visibilityFilter(req, 't.visibility_grade_id')) });
const journal = (req, action, details, targetId = null) => recordEvent(req.guildDb, { actor: dashboardActor(req), action, ...(targetId ? { targetType: 'asset', targetId } : {}), details });
router.patch('/:id', async (req, res, next) => {
  try {
    const r = await A.updateAsset(req.guildDb, id(req), req.body || {}, dashboardActor(req), { merge: true });
    send(res, r, async () => { if (r.changed) await journal(req, 'asset_update', { fields: Object.keys(req.body || {}).slice(0, 30) }, id(req)); res.json(await whole(req, id(req))); });
  } catch (err) { next(err); }
});
// v15.3: several elements at once, handing over and giving back (utils/assetHands.js)
router.post('/bulk', async (req, res, next) => {
  try {
    const r = await Hands.bulk(req.guildDb, req.body || {}, dashboardActor(req));
    send(res, r, async () => { if (r.done) await journal(req, 'asset_bulk', { action: req.body.action, done: r.done, errors: r.errors.length }); res.json(r); });
  } catch (err) { next(err); }
});
// v19.4: repairs and the way out (utils/assetLife.js)
const startRepair = async (db, assetId, body, actor, req) => {
  const ticketId = Number(body.ticketId) || null;
  if (ticketId && !(await targetOk(req, 'ticket', ticketId))) return { error: 'Ticket introuvable', status: 404 };
  const r = await Life.startRepair(db, assetId, body, actor);
  if (r.ok && ticketId) await L.link(db, assetId, 'ticket', ticketId);
  return r;
};
for (const [path, act, event] of [['hand-over', Hands.handOver, 'asset_hand_over'], ['take-back', Hands.takeBack, 'asset_take_back'], ['repair', startRepair, 'asset_repair'], ['repaired', Life.endRepair, 'asset_repaired'], ['retire', Life.retire, 'asset_retire']]) {
  router.post(`/:id/${path}`, async (req, res, next) => {
    try {
      const r = await act(req.guildDb, id(req), req.body || {}, dashboardActor(req), req);
      send(res, r, async () => { await journal(req, event, {}, id(req)); res.json(await whole(req, id(req))); });
    } catch (err) { next(err); }
  });
}
router.delete('/:id', async (req, res, next) => {
  try {
    const [a] = await req.guildDb('SELECT name FROM assets WHERE id = ?', [id(req)]);
    const r = await A.deleteAsset(req.guildDb, id(req));
    send(res, r, async () => { await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'asset_delete', targetType: 'asset', targetId: id(req), details: { name: a?.name } }); res.json({ ok: true }); });
  } catch (err) { next(err); }
});
// POST /api/assets/:id/relations { to, kind } · DELETE /api/assets/:id/relations/:to/:kind
// Licence seats (v8, utils/assetLifecycle.js): { kind: contact | staff | asset, ref }
router.post('/:id/assignments', async (req, res, next) => {
  try {
    const r = await require('../../utils/assetLifecycle').assign(req.guildDb, id(req), req.body || {}, dashboardActor(req));
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json({ ...(await clear(req, await A.getAsset(req.guildDb, id(req)))), over: r.over });
  } catch (err) { next(err); }
});
router.delete('/:id/assignments/:assignmentId', async (req, res, next) => {
  try {
    const r = await require('../../utils/assetLifecycle').unassign(req.guildDb, id(req), parseInt(req.params.assignmentId) || 0, dashboardActor(req));
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(await clear(req, await A.getAsset(req.guildDb, id(req))));
  } catch (err) { next(err); }
});
router.post('/:id/relations', async (req, res, next) => {
  try {
    const r = await A.relate(req.guildDb, id(req), req.body?.to, req.body?.kind, dashboardActor(req));
    send(res, r, async () => res.json(await clear(req, await A.getAsset(req.guildDb, id(req)))));
  } catch (err) { next(err); }
});
router.delete('/:id/relations/:to/:kind', async (req, res, next) => {
  try {
    await A.unrelate(req.guildDb, id(req), parseInt(req.params.to) || 0, String(req.params.kind), dashboardActor(req));
    res.json(await clear(req, await A.getAsset(req.guildDb, id(req))));
  } catch (err) { next(err); }
});

module.exports = router;
