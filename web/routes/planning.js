// Planning (utils/planning.js): my planning, a colleague's or a team's (founders: anyone; the
// others: themselves and the teams they belong to), through the visibility of whoever reads it.
// The iCal link of one's own planning is created and removed here; the feed itself is
// web/routes/ical.js (public, by its secret).
const express = require('express');
const router = express.Router();
const planning = require('../../utils/planning');
const { visibilityFilter } = require('../../utils/gradePermissions');
const { recordEvent, dashboardActor } = require('../../utils/audit');

router.get('/', async (req, res, next) => {
  try {
    const me = String(req.session.user.id);
    const from = new Date(req.query.from || Date.now());
    const to = new Date(req.query.to || from.getTime() + 7 * 864e5);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || to <= from || to - from > planning.MAX_DAYS * 864e5) return res.status(400).json({ error: `Période invalide (${planning.MAX_DAYS} jours au plus)` });
    const myTeams = await require('../../utils/teams').teamIdsOf(req.guildDb, me);
    const SP = require('../../utils/sharedPlanning');
    const vis = await visibilityFilter(req, 't.visibility_grade_id');
    // v22.3: the lines of the view by person
    const named = async ids => (ids.length ? await req.guildDb('SELECT user_id AS id, username AS name FROM dashboard_users WHERE user_id IN (?) ORDER BY username', [ids]) : []);
    // v8: a shared planning, or everyone with a skill or a language, with the coverage of each day
    if (req.query.shared) {
      const id = parseInt(req.query.shared) || 0;
      if (!req.userIsFondateur && !(await SP.isMember(req.guildDb, id, me))) return res.status(403).json({ error: 'Planning commun réservé à ses membres' });
      const people = await SP.peopleOf(req.guildDb, id);
      const ev = await planning.events(req.guildDb, { userIds: people, from, to, vis });
      return res.json({ from, to, people: await named(people), ...ev, tasks: [], deadlines: [], changes: [], slots: await SP.slots(req.guildDb, { planningId: id, from, to }), coverage: await SP.coverage(req.guildDb, people, from, to) });
    }
    if (req.query.skill || req.query.lang) {
      const people = await SP.holders(req.guildDb, { skillId: parseInt(req.query.skill) || 0, lang: /^[a-z]{2}$/.test(String(req.query.lang || '')) ? String(req.query.lang) : null });
      // Their tasks and deadlines for the founders; for the others, who is there and their slots
      const ev = await planning.events(req.guildDb, { userIds: people, from, to, vis });
      const full = req.userIsFondateur ? ev : { ...ev, tasks: [], deadlines: [], changes: [] };
      return res.json({ from, to, people: await named(people), ...full, slots: await SP.slots(req.guildDb, { userIds: people, from, to }), coverage: await SP.coverage(req.guildDb, people, from, to) });
    }
    let userIds = [me], teamId = null;
    if (req.query.team) {
      teamId = parseInt(req.query.team) || 0;
      if (!req.userIsFondateur && !myTeams.includes(teamId)) return res.status(403).json({ error: 'Planning réservé aux membres de l\'équipe' });
      userIds = (await req.guildDb('SELECT user_id FROM team_members WHERE team_id = ?', [teamId])).map(r => String(r.user_id));
    } else if (req.query.user && String(req.query.user) !== me) {
      const other = String(req.query.user);
      const shared = myTeams.length && (await req.guildDb('SELECT 1 FROM team_members WHERE user_id = ? AND team_id IN (?)', [other, myTeams])).length;
      if (!req.userIsFondateur && !shared) return res.status(403).json({ error: 'Planning d\'un collègue : réservé à son équipe' });
      userIds = [other];
    }
    const ev = await planning.events(req.guildDb, { userIds, teamId, from, to, vis });
    res.json({ from, to, people: await named(userIds), ...ev, slots: await SP.slots(req.guildDb, { userIds, from, to }), ...(teamId ? { coverage: await SP.coverage(req.guildDb, userIds, from, to) } : {}) });
  } catch (err) { next(err); }
});

// ── Shared plannings (v8): founders create them and choose their members; members fill the slots ──
const SPm = () => require('../../utils/sharedPlanning');
const Care = () => require('../../utils/planningCare');
const Weeks = () => require('../../utils/planningWeeks');
const { validTz } = require('../../utils/calendars');
const founders = (req, res, next) => (req.userIsFondateur ? next() : res.status(403).json({ error: 'Réservé aux fondateurs' }));
const visible = req => SPm().list(req.guildDb, { userId: req.session.user.id, all: req.userIsFondateur });
const zone = v => (typeof v === 'string' && validTz(v) ? v : 'Europe/Paris');
const num = v => parseInt(v) || 0;
const NEXT = [7, 14, 30]; // days « À régler » looks ahead
// « changes » is for the people concerned, not for the answer
async function out(req, res, r) {
  if (r?.error) return res.status(r.status || 400).json({ error: r.error, ...(r.conflict ? { conflict: r.conflict } : {}) });
  const { changes, ...body } = r;
  res.json(body);
  if (changes?.length) await require('../../utils/slotNotify').notifySlots(req.guildDb, req.guildId, changes, dashboardActor(req));
}
// One writing at a time in a planning: two people never both pass the check of the value they expected
async function writing(req, res, id, fn) {
  const release = await require('../../utils/ticketEditGuard').lockTicket(req.guildId, `planning-${id}`);
  if (!release) return res.status(409).json({ error: 'Quelqu\'un modifie ce planning en ce moment : réessaie dans un instant', conflict: { busy: true } });
  let r;
  try { r = await fn(); } finally { await release(); }
  await out(req, res, r);
}
const route = fn => async (req, res, next) => { try { await fn(req, res); } catch (err) { if (res.headersSent) console.error('planning', err.message); else next(err); } };

router.get('/shared', route(async (req, res) => { res.json({ plannings: await visible(req) }); }));
router.post('/shared', founders, route(async (req, res) => {
  const r = await SPm().save(req.guildDb, null, req.body || {}, dashboardActor(req));
  if (r.ok) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'shared_planning', targetType: 'shared_planning', targetId: r.id, details: { name: req.body?.name } });
  await out(req, res, r);
}));
router.put('/shared/:id', founders, route((req, res) => writing(req, res, num(req.params.id), async () => {
  const r = await SPm().save(req.guildDb, num(req.params.id), req.body || {}, dashboardActor(req));
  if (r.ok) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'shared_planning_update', targetType: 'shared_planning', targetId: r.id, details: { name: req.body?.name } });
  return r;
})));
router.delete('/shared/:id', founders, route((req, res) => writing(req, res, num(req.params.id), async () => {
  const r = await SPm().remove(req.guildDb, num(req.params.id));
  if (r.ok) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'shared_planning_delete', targetType: 'shared_planning', targetId: num(req.params.id), details: { name: r.name } });
  return r;
})));
const slotAccess = async (req, res, next) => {
  try {
    if (req.userIsFondateur || await SPm().isMember(req.guildDb, num(req.params.id), req.session.user.id)) return next();
    res.status(403).json({ error: 'Planning commun réservé à ses membres' });
  } catch (err) { next(err); }
};

// v22.3: what does not hold in the days to come, in the plannings I see (utils/planningCare.js)
router.get('/attention', route(async (req, res) => {
  const plannings = await visible(req), only = num(req.query.planning) || null;
  if (only && !plannings.some(p => p.id === only)) return res.status(403).json({ error: 'Planning commun réservé à ses membres' });
  const days = NEXT.includes(Number(req.query.days)) ? Number(req.query.days) : 14, from = new Date(), to = new Date(from.getTime() + days * 864e5);
  if (!plannings.length) return res.json({ days, plannings: 0, total: 0, counts: {}, byPlanning: {}, items: [] });
  res.json({ days, plannings: plannings.length, ...(await Care().attention(req.guildDb, plannings, { from, to, tz: zone(req.query.tz), only })) });
}));
// The record of a planning: its people, what comes, what repeats
router.get('/shared/:id', slotAccess, route(async (req, res) => {
  const id = num(req.params.id), planning = (await visible(req)).find(p => p.id === id);
  if (!planning) return res.status(404).json({ error: 'Planning introuvable' });
  const db = req.guildDb, from = new Date(), to = new Date(from.getTime() + 30 * 864e5), cal = await Care().coverOf(db, planning);
  const [people, upcoming, repeated, weeks, calendars] = await Promise.all([SPm().staffOf(db, id), SPm().slots(db, { planningId: id, from, to }), SPm().repeated(db, id), Weeks().list(db, id),
    req.userIsFondateur ? db('SELECT id, name FROM calendars ORDER BY name').catch(() => []) : []]);
  const teams = planning.teamIds.length ? await db('SELECT id, name FROM teams WHERE id IN (?) ORDER BY name', [planning.teamIds]) : [];
  res.json({ planning, people, teams, upcoming: upcoming.slice(0, 200), repeated, weeks, calendars, covers: cal ? { id: cal.id, name: cal.name } : null, canManage: !!req.userIsFondateur });
}));
router.get('/shared/:id/history', slotAccess, route(async (req, res) => { res.json(await SPm().history(req.guildDb, num(req.params.id), { before: num(req.query.before) })); }));
// Who is free for a slot being written
router.get('/shared/:id/people', slotAccess, route(async (req, res) => {
  const { startsAt: a, endsAt: b } = req.query, startsAt = new Date(a), endsAt = new Date(b), all = await visible(req), planning = all.find(p => p.id === num(req.params.id));
  if (!planning) return res.status(404).json({ error: 'Planning introuvable' });
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt || endsAt - startsAt > 7 * 864e5) return res.status(400).json({ error: 'Début et fin du créneau requis, la fin après le début' });
  res.json({ people: await Care().people(req.guildDb, all, planning, { startsAt, endsAt, skillId: num(req.query.skillId) || null, key: String(req.query.key || ''), tz: zone(req.query.tz) }) });
}));

router.post('/shared/:id/slots', slotAccess, route((req, res) => writing(req, res, num(req.params.id), async () => {
  const id = num(req.params.id), b = req.body || {};
  // « empty »: written to fill hours without any slot, unless someone just did
  if (b.empty === true && !(await Care().stillEmpty(req.guildDb, id, new Date(b.startsAt), new Date(b.endsAt)).catch(() => true))) return { error: 'Quelqu\'un vient de couvrir ces heures', status: 409, conflict: { field: 'empty' } };
  return SPm().saveSlot(req.guildDb, id, null, b, dashboardActor(req));
})));
// Body: the fields to change, « occurrence » and « scope » (one, next, all) for a repeated slot, « version »
const change = route((req, res) => writing(req, res, num(req.params.id), () => SPm().saveSlot(req.guildDb, num(req.params.id), num(req.params.slotId) || -1, req.body || {}, dashboardActor(req))));
router.put('/shared/:id/slots/:slotId', slotAccess, change);
router.patch('/shared/:id/slots/:slotId', slotAccess, change);
router.delete('/shared/:id/slots/:slotId', slotAccess, route((req, res) => writing(req, res, num(req.params.id), () => SPm().deleteSlot(req.guildDb, num(req.params.id), num(req.params.slotId),
  { occurrence: req.query.occurrence, scope: req.query.scope, version: req.query.version }, dashboardActor(req)))));
router.delete('/shared/:id/slots/:slotId/occurrences/:k', slotAccess, route((req, res) => writing(req, res, num(req.params.id), () => SPm().restoreOccurrence(req.guildDb, num(req.params.id), num(req.params.slotId), num(req.params.k), dashboardActor(req)))));

// Typical weeks (utils/planningWeeks.js): written and applied by those who fill the slots
const planningOf = async req => { const all = await visible(req); return [all.find(p => p.id === num(req.params.id)), all]; };
router.post('/shared/:id/weeks', slotAccess, route((req, res) => writing(req, res, num(req.params.id), () => Weeks().save(req.guildDb, num(req.params.id), null, req.body || {}, dashboardActor(req)))));
router.put('/shared/:id/weeks/:weekId', slotAccess, route((req, res) => writing(req, res, num(req.params.id), () => Weeks().save(req.guildDb, num(req.params.id), num(req.params.weekId) || -1, req.body || {}, dashboardActor(req)))));
router.delete('/shared/:id/weeks/:weekId', slotAccess, route((req, res) => writing(req, res, num(req.params.id), () => Weeks().remove(req.guildDb, num(req.params.id), num(req.params.weekId), dashboardActor(req)))));
router.post('/shared/:id/weeks/:weekId/preview', slotAccess, route(async (req, res) => {
  const [planning, all] = await planningOf(req);
  if (!planning) return res.status(404).json({ error: 'Planning introuvable' });
  const r = await Weeks().preview(req.guildDb, planning, all, num(req.params.weekId), req.body || {});
  await out(req, res, r.error ? r : r.value);
}));
router.post('/shared/:id/weeks/:weekId/apply', slotAccess, route((req, res) => writing(req, res, num(req.params.id), async () => {
  const [planning, all] = await planningOf(req);
  return planning ? Weeks().apply(req.guildDb, planning, all, num(req.params.weekId), req.body || {}, dashboardActor(req)) : { error: 'Planning introuvable', status: 404 };
})));
router.post('/shared/:id/batches/:batch/undo', slotAccess, route((req, res) => writing(req, res, num(req.params.id), () => Weeks().undo(req.guildDb, num(req.params.id), req.params.batch, dashboardActor(req)))));

// POST /api/planning/ical — a new secret link (the previous one stops working); DELETE removes it
router.post('/ical', async (req, res, next) => {
  try {
    const token = await planning.newIcalToken(req.guildDb, req.guildId, req.session.user.id);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ical_link', details: { created: true } });
    const base = String(require('../../utils/config').config.webServerBaseUrl || '').replace(/\/$/, '');
    res.json({ url: `${base}/api/ical/${token}.ics` });
  } catch (err) { next(err); }
});
router.delete('/ical', async (req, res, next) => {
  try {
    await planning.revokeIcal(req.guildDb, req.session.user.id);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'ical_link', details: { created: false } });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;
