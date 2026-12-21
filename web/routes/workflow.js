// Workflow of the space (utils/workflow.js, v12): read and changed by the founders and the
// manage_settings permission; each change in the journal.
const express = require('express');
const router = express.Router();
const WF = require('../../utils/workflow');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const canManage = req => req.userIsFondateur || req.userPermissions?.has('manage_settings');
router.use((req, res, next) => (canManage(req) ? next() : res.status(403).json({ error: 'Permission « Paramètres » requise' })));

const view = async req => {
  const s = await WF.settings(req.guildDb);
  const stages = await require('../../utils/stages').listStages(req.guildDb);
  const fields = await req.guildDb('SELECT id, label FROM ticket_fields WHERE active = 1 ORDER BY position, id');
  return {
    ...s,
    stages: stages.map(st => ({ key: st.key, label: st.label, builtin: st.builtin })),
    fields,
    permissions: require('../../utils/gradePermissions').PERMISSIONS,
    unreachable: s.enabled ? WF.unreachable(stages, s.transitions) : [],
  };
};

router.get('/', async (req, res, next) => { try { res.json(await view(req)); } catch (err) { next(err); } });
router.put('/', async (req, res, next) => {
  try {
    const r = await WF.save(req.guildDb, req.body || {});
    if (r.error) return res.status(400).json({ error: r.error });
    const v = await view(req);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'workflow_update', details: { enabled: v.enabled, transitions: v.transitions.length } });
    res.json(v);
  } catch (err) { next(err); }
});

module.exports = router;
