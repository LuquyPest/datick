// Business rules (utils/ruleEngine.js): read and write for the founders and the manage_rules
// permission; restricting tickets to a grade also needs manage_grades. Each change in the journal.
const express = require('express');
const router = express.Router();
const engine = require('../../utils/ruleEngine');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const canManage = req => req.userIsFondateur || req.userPermissions?.has('manage_rules');
const canGrade = req => req.userIsFondateur || req.userPermissions?.has('manage_grades');
router.use((req, res, next) => (canManage(req) ? next() : res.status(403).json({ error: 'Réservé aux fondateurs et à la permission manage_rules' })));

// v12: each rule with its runs (all tickets) and, for an incoming webhook, its address
const list = async req => {
  const all = await engine.listRules(req.guildDb);
  const stats = await engine.runStats(req.guildDb), running = await require('../../utils/ruleFlows').runningByRule(req.guildDb);
  // Absolute with webServerBaseUrl, otherwise from the root (the dashboard adds its own address)
  const base = `${String(require('../../utils/config').config.webServerBaseUrl || '').replace(/\/$/, '')}/api/rule-hooks/${req.guildId}`;
  return {
    rules: all.filter(r => r.origin !== 'subject').map(({ hookSecret, ...r }) => ({ ...r, stats: stats.get(r.id) || { runs: 0, tickets: 0, lastRunAt: null }, running: running.get(r.id) || 0, hookUrl: hookSecret && r.triggers.includes('webhook') ? `${base}/${r.id}/${hookSecret}` : null })),
    simple: all.filter(r => r.origin === 'subject').length,
  };
};
// A rule that already restricts to a grade can only be changed by someone who could have written it
const touchesGrade = r => require('../../utils/ruleFlows').flat([...(r?.actions || []), ...(r?.elseActions || [])]).some(a => a.type === 'grade');

router.get('/', async (req, res, next) => {
  try { res.json(await list(req)); } catch (err) { next(err); }
});
router.post('/', async (req, res, next) => {
  try {
    const r = await engine.saveRule(req.guildDb, null, req.body || {}, { canGrade: canGrade(req), actor: dashboardActor(req) });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'rule_save', targetType: 'rule', targetId: r.id, details: { name: r.value.name } });
    res.json({ id: r.id, ...(await list(req)) });
  } catch (err) { next(err); }
});
router.post('/test', async (req, res, next) => {
  try {
    const ticketId = parseInt(req.body?.ticketId) || 0;
    // The ticket must be one the person can see
    const { visibilityFilter } = require('../../utils/gradePermissions');
    const vis = await visibilityFilter(req);
    const [t] = await req.guildDb(`SELECT id FROM tickets WHERE id = ? AND ${vis.sql}`, [ticketId, ...vis.params]);
    if (!t) return res.status(404).json({ error: 'Ticket introuvable' });
    const r = await engine.testRule(req.guildDb, req.guildId, req.body?.rule || {}, t.id, { message: typeof req.body?.message === 'string' ? req.body.message.slice(0, 4000) : '' });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(r);
  } catch (err) { next(err); }
});
// v12 (ROADMAP 2.5): the rule on the most recent tickets the person can see (200 at most)
router.post('/simulate', async (req, res, next) => {
  try {
    const { visibilityFilter } = require('../../utils/gradePermissions');
    const vis = await visibilityFilter(req);
    const limit = Math.min(Math.max(parseInt(req.body?.limit) || 50, 1), 200);
    const status = ['open', 'closed'].includes(req.body?.status) ? req.body.status : null;
    const ids = (await req.guildDb(`SELECT id FROM tickets WHERE deleted_at IS NULL ${status ? 'AND status = ?' : ''} AND ${vis.sql} ORDER BY id DESC LIMIT ${limit}`, [...(status ? [status] : []), ...vis.params])).map(r => r.id);
    const r = await engine.simulateRule(req.guildDb, req.guildId, req.body?.rule || {}, ids);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(r);
  } catch (err) { next(err); }
});
router.put('/order', async (req, res, next) => {
  try { await engine.reorderRules(req.guildDb, req.body?.ids); res.json(await list(req)); } catch (err) { next(err); }
});
router.put('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id) || 0;
    const old = (await engine.listRules(req.guildDb)).find(r => r.id === id && r.origin !== 'subject');
    if (!old) return res.status(404).json({ error: 'Règle introuvable' });
    if (touchesGrade(old) && !canGrade(req)) return res.status(403).json({ error: 'Cette règle restreint à un grade : permission manage_grades requise' });
    const r = await engine.saveRule(req.guildDb, id, req.body || {}, { canGrade: canGrade(req), actor: dashboardActor(req) });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'rule_save', targetType: 'rule', targetId: id, details: { name: r.value.name } });
    res.json(await list(req));
  } catch (err) { next(err); }
});
// v16: on or off without sending the rule back. On: checked again (what it names may be gone)
router.patch('/:id', async (req, res, next) => {
  try {
    const rule = await ruleOf(req, res);
    if (!rule) return;
    if (typeof req.body?.active !== 'boolean') return res.status(400).json({ error: 'État de la règle requis' });
    if (touchesGrade(rule) && !canGrade(req)) return res.status(403).json({ error: 'Cette règle restreint à un grade : permission manage_grades requise' });
    if (rule.active !== req.body.active) {
      if (!req.body.active) await engine.deactivate(req.guildDb, rule.id);
      else {
        const r = await engine.saveRule(req.guildDb, rule.id, { ...rule, active: true }, { canGrade: canGrade(req), actor: dashboardActor(req), keepDraft: true });
        if (r.error) return res.status(r.status || 400).json({ error: r.error });
      }
      await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'rule_active', targetType: 'rule', targetId: rule.id, details: { name: rule.name, active: req.body.active } });
    }
    res.json(await list(req));
  } catch (err) { next(err); }
});
// v16: the draft beside the published rule; publishing it is PUT /:id
router.put('/:id/draft', async (req, res, next) => {
  try {
    const rule = await ruleOf(req, res);
    if (!rule) return;
    if (touchesGrade(rule) && !canGrade(req)) return res.status(403).json({ error: 'Cette règle restreint à un grade : permission manage_grades requise' });
    const r = await engine.saveDraft(req.guildDb, rule.id, req.body || {}, { canGrade: canGrade(req) });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'rule_draft', targetType: 'rule', targetId: rule.id, details: { name: rule.name } });
    res.json(await list(req));
  } catch (err) { next(err); }
});
router.delete('/:id/draft', async (req, res, next) => {
  try {
    const rule = await ruleOf(req, res);
    if (!rule) return;
    if (touchesGrade(rule.draft) && !canGrade(req)) return res.status(403).json({ error: 'Cette règle restreint à un grade : permission manage_grades requise' });
    await engine.dropDraft(req.guildDb, rule.id);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'rule_draft_drop', targetType: 'rule', targetId: rule.id, details: { name: rule.name } });
    res.json(await list(req));
  } catch (err) { next(err); }
});
// v12: versions of a rule (one per save, the last 20), and going back to one of them
const ruleOf = async (req, res) => {
  const id = parseInt(req.params.id) || 0;
  const rule = (await engine.listRules(req.guildDb)).find(r => r.id === id && r.origin !== 'subject');
  if (!rule) { res.status(404).json({ error: 'Règle introuvable' }); return null; }
  return rule;
};
router.get('/:id/versions', async (req, res, next) => {
  try {
    const rule = await ruleOf(req, res);
    if (!rule) return;
    res.json({ versions: await engine.listVersions(req.guildDb, rule.id) });
  } catch (err) { next(err); }
});
router.post('/:id/versions/:versionId/restore', async (req, res, next) => {
  try {
    const rule = await ruleOf(req, res);
    if (!rule) return;
    const data = await engine.getVersion(req.guildDb, rule.id, parseInt(req.params.versionId) || 0);
    if (!data) return res.status(404).json({ error: 'Version introuvable' });
    if ((touchesGrade(rule) || touchesGrade(data)) && !canGrade(req)) return res.status(403).json({ error: 'Cette règle restreint à un grade : permission manage_grades requise' });
    // Saved again through the checks of today (a tag, a team… removed since makes it fail)
    const r = await engine.saveRule(req.guildDb, rule.id, { ...data, active: data.active !== false }, { canGrade: canGrade(req), actor: dashboardActor(req) });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'rule_restore', targetType: 'rule', targetId: rule.id, details: { name: r.value.name, version: parseInt(req.params.versionId) } });
    res.json(await list(req));
  } catch (err) { next(err); }
});
// v12: a new secret for the incoming webhook (the old address stops working)
router.post('/:id/hook-secret', async (req, res, next) => {
  try {
    const rule = await ruleOf(req, res);
    if (!rule) return;
    const r = await engine.regenerateSecret(req.guildDb, rule.id);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'rule_hook_secret', targetType: 'rule', targetId: rule.id, details: { name: rule.name } });
    res.json(await list(req));
  } catch (err) { next(err); }
});
router.delete('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id) || 0;
    const old = (await engine.listRules(req.guildDb)).find(r => r.id === id && r.origin !== 'subject');
    if (!old) return res.status(404).json({ error: 'Règle introuvable' });
    if (touchesGrade(old) && !canGrade(req)) return res.status(403).json({ error: 'Cette règle restreint à un grade : permission manage_grades requise' });
    await engine.deleteRule(req.guildDb, id);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'rule_delete', targetType: 'rule', targetId: id, details: { name: old.name } });
    res.json(await list(req));
  } catch (err) { next(err); }
});

// v12 (ROADMAP 2.5): POST /api/rule-hooks/:guildId/:ruleId/:secret { ticket, message? } — an outside
// tool runs one rule on one ticket. Before the CSRF guard; the secret is in the address.
const hooks = express.Router();
hooks.post('/:guildId/:ruleId/:secret', express.json({ limit: '64kb', type: '*/*' }), async (req, res) => {
  try {
    if (!/^\d{17,20}$/.test(req.params.guildId)) return res.status(404).end();
    const { allowBurst } = require('../../utils/rateLimit');
    if (!(await allowBurst(`rulehook:${req.params.guildId}`, 120, 60 * 1000))) return res.status(429).end();
    const [g] = await require('../../utils/globalDb').globalQuery("SELECT guild_id FROM guilds WHERE guild_id = ? AND status = 'active'", [req.params.guildId]).catch(() => []);
    if (!g) return res.status(404).end();
    const r = await engine.receiveHook({ db: require('../../utils/tenantDb').getTenantDb(g.guild_id), client: req.app.locals.client, guildId: g.guild_id, ruleId: parseInt(req.params.ruleId) || 0, secret: req.params.secret, payload: req.body || {} });
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(r);
  } catch (err) { console.error('rule hook:', err.message); res.status(500).end(); }
});

module.exports = router;
module.exports.hooks = hooks;
