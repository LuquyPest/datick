// Workflow of the space (utils/workflow.js, v12): read and changed by the founders and the
// manage_settings permission; each publication in the journal and in the versions.
// 2.2: draft kept on the server, versions (reloaded into the draft), simulation on a real ticket.
const express = require('express');
const router = express.Router();
const WF = require('../../utils/workflow');
const { recordEvent, dashboardActor } = require('../../utils/audit');
const { visibilityFilter } = require('../../utils/gradePermissions');

const canManage = req => req.userIsFondateur || req.userPermissions?.has('manage_settings');
router.use((req, res, next) => (canManage(req) ? next() : res.status(403).json({ error: 'Permission « Paramètres » requise' })));

const view = async req => {
  const db = req.guildDb;
  const s = await WF.settings(db);
  const stages = await require('../../utils/stages').listStages(db);
  const fields = await db('SELECT id, label FROM ticket_fields WHERE active = 1 ORDER BY position, id');
  const grades = await db('SELECT id, name FROM grades ORDER BY position, id');
  const draft = await WF.getDraft(db);
  return {
    ...s,
    stages, // v18.4: with their colour, their time limit… (the same as GET /api/stages)
    fields,
    permissions: require('../../utils/gradePermissions').PERMISSIONS,
    unreachable: s.enabled ? WF.unreachable(stages, s.transitions) : [],
    scopes: await WF.scopeChoices(db),
    grades: grades.map(g => ({ id: g.id, name: g.name })),
    draft: draft ? { ...draft, unreachable: draft.enabled ? WF.unreachable(stages, draft.transitions) : [] } : null,
  };
};

router.get('/', async (req, res, next) => { try { res.json(await view(req)); } catch (err) { next(err); } });

// Publish (the transitions in force)
router.put('/', async (req, res, next) => {
  try {
    const r = await WF.save(req.guildDb, req.body || {}, dashboardActor(req));
    if (r.error) return res.status(400).json({ error: r.error });
    const v = await view(req);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'workflow_update', details: { enabled: v.enabled, transitions: v.transitions.length } });
    res.json(v);
  } catch (err) { next(err); }
});

// Draft: written, not applied
router.put('/draft', async (req, res, next) => {
  try {
    const r = await WF.saveDraft(req.guildDb, req.body || {}, dashboardActor(req));
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(await view(req));
  } catch (err) { next(err); }
});
router.delete('/draft', async (req, res, next) => {
  try { await WF.clearDraft(req.guildDb); res.json(await view(req)); } catch (err) { next(err); }
});

// Versions: one per publication; a version is reloaded into the draft (published after a look)
router.get('/versions', async (req, res, next) => { try { res.json(await WF.listVersions(req.guildDb)); } catch (err) { next(err); } });
router.get('/versions/:id', async (req, res, next) => {
  try {
    const v = await WF.getVersion(req.guildDb, req.params.id);
    if (!v) return res.status(404).json({ error: 'Version introuvable' });
    res.json(v);
  } catch (err) { next(err); }
});
router.post('/versions/:id/restore', async (req, res, next) => {
  try {
    const v = await WF.getVersion(req.guildDb, req.params.id);
    if (!v) return res.status(404).json({ error: 'Version introuvable' });
    // The statuses, fields or teams it names may be gone since: checked like any draft
    const r = await WF.saveDraft(req.guildDb, { enabled: v.enabled, transitions: v.transitions }, dashboardActor(req), v.id);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(await view(req));
  } catch (err) { next(err); }
});

// Simulation of transitions (the draft, usually) on a ticket the person sees,
// as themselves (me), a grade (grade:<id>) or the API (api)
router.post('/simulate', async (req, res, next) => {
  try {
    const db = req.guildDb;
    const id = parseInt(req.body?.ticketId, 10) || 0;
    const f = await visibilityFilter(req, 'visibility_grade_id');
    const [ticket] = await db(`SELECT * FROM tickets WHERE id = ? AND ${f.sql}`, [id, ...f.params]);
    if (!ticket) return res.status(404).json({ error: 'Ticket introuvable' });
    const as = String(req.body?.as || 'me');
    let can;
    if (as === 'api') can = null;
    else if (as === 'me') can = p => req.userIsFondateur || req.userPermissions?.has(p);
    else if (/^grade:\d+$/.test(as)) {
      const gid = Number(as.slice(6));
      const [g] = await db('SELECT id FROM grades WHERE id = ?', [gid]);
      if (!g) return res.status(400).json({ error: 'Grade introuvable' });
      const perms = new Set((await db('SELECT permission FROM grade_permissions WHERE grade_id = ?', [gid])).map(r => r.permission));
      can = p => perms.has(p);
    } else return res.status(400).json({ error: 'Simulation : « me », « api » ou « grade:<id> » attendu' });
    const r = await WF.simulate(db, req.body || {}, ticket, can);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json({ ticket: { id: ticket.id, subject: ticket.subject, stage: ticket.stage || 'open' }, ...r });
  } catch (err) { next(err); }
});

module.exports = router;
