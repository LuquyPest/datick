// API keys and service accounts of the space (founders only: mounted with withGuild(['fondateur'])).
// The logic lives in utils/apiKeys.js (v12, ROADMAP 4.4).
const express = require('express');
const router = express.Router();
const { recordEvent, dashboardActor } = require('../../utils/audit');
const K = require('../../utils/apiKeys');

const fail = (res, e) => {
  if (e.status) return res.status(e.status).json({ error: e.message });
  console.error(e);
  res.status(500).json({ error: 'Erreur serveur' });
};
const founder = (req, res, next) => (req.userIsFondateur ? next() : res.status(403).json({ error: 'Accès refusé' }));

async function enabled(req) {
  const [cfg] = await req.guildDb('SELECT api_keys_enabled, api_key_max_days FROM guild_config WHERE id = 1');
  return { on: !!cfg?.api_keys_enabled, maxDays: Number(cfg?.api_key_max_days) || 0 };
}

// GET /api/api-keys — keys (never a secret), service accounts, settings
router.get('/', async (req, res) => {
  try {
    const st = await enabled(req);
    if (!st.on) return res.json({ enabled: false, keys: [], serviceAccounts: [], maxDays: st.maxDays });
    res.json({ enabled: true, keys: await K.list(req.guildDb), serviceAccounts: await K.listAccounts(req.guildDb), maxDays: st.maxDays, maxGraceHours: K.MAX_GRACE_HOURS, permissions: K.VALID_PERMS });
  } catch (e) { fail(res, e); }
});

// PUT /api/api-keys/settings { maxDays } — longest lifetime of a new key (0 = no limit)
router.put('/settings', founder, async (req, res) => {
  try {
    const d = Number(req.body?.maxDays);
    if (!Number.isInteger(d) || d < 0 || d > 3650) return res.status(400).json({ error: 'Durée maximale invalide (0 à 3650 jours)' });
    await req.guildDb('UPDATE guild_config SET api_key_max_days = ? WHERE id = 1', [d]);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'api_key_settings', details: { maxDays: d } });
    res.json({ ok: true, maxDays: d });
  } catch (e) { fail(res, e); }
});

// POST /api/api-keys { name, permissions, expiresAt | expiresInDays, serviceAccountId } — the key is shown once
router.post('/', founder, async (req, res) => {
  try {
    const k = await K.create(req.guildDb, req.guildId, req.body || {}, req.session.user.id);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'api_key_create', targetType: 'api_key', targetId: String(k.id),
      details: { name: k.name, prefix: k.prefix, permissions: k.permissions, serviceAccount: k.serviceAccount?.name || null, expiresAt: k.expiresAt } });
    res.json({ ok: true, ...k });
  } catch (e) { fail(res, e); }
});

// GET /api/api-keys/:id — one key (v16.5): who made it, what listens through it, what happened to it
router.get('/:id', async (req, res) => {
  try {
    const st = await enabled(req), k = st.on && (await K.list(req.guildDb)).find(x => String(x.id) === req.params.id);
    if (!k) return res.status(404).json({ error: 'Clé introuvable' });
    const who = new Map((await req.guildDb('SELECT user_id, username FROM dashboard_users WHERE user_id IN (?)', [[k.created_by, k.revoked_by || k.created_by]])).map(u => [u.user_id, u.username]));
    // Before v16.5 the creation was written under the prefix, which a rotation replaces
    const activity = await require('../../utils/recordActivity').recordActivity(req.guildDb, [['api_key', k.id], ['api_key', k.key_prefix, ['api_key_create']]]);
    res.json({ ...k, created_by_name: who.get(k.created_by) || null, revoked_by_name: who.get(k.revoked_by) || null, maxGraceHours: K.MAX_GRACE_HOURS,
      hooks: (await require('../../utils/apiHooks').list(req.guildDb, k.id)).map(h => h.event), activity });
  } catch (e) { fail(res, e); }
});

// PATCH /api/api-keys/:id { name, permissions }
router.patch('/:id', founder, async (req, res) => {
  try {
    const { name, renamed, added, removed } = await K.update(req.guildDb, req.params.id, req.body || {});
    if (renamed || added.length || removed.length) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'api_key_update', targetType: 'api_key', targetId: req.params.id, details: { name, before: renamed || undefined, added, removed } });
    res.json({ ok: true });
  } catch (e) { fail(res, e); }
});

// PUT /api/api-keys/:id/ips { allowedIps } — addresses the key may be used from ([] = anywhere)
router.put('/:id/ips', founder, async (req, res) => {
  try {
    const k = await K.setIps(req.guildDb, req.params.id, req.body?.allowedIps);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'api_key_ips', targetType: 'api_key', targetId: req.params.id, details: { name: k.name, ips: k.allowedIps } });
    res.json({ ok: true, allowedIps: k.allowedIps });
  } catch (e) { fail(res, e); }
});

// POST /api/api-keys/:id/rotate { graceHours } — new secret, shown once; the previous one works graceHours more
router.post('/:id/rotate', founder, async (req, res) => {
  try {
    const grace = req.body?.graceHours === undefined ? 24 : req.body.graceHours;
    const k = await K.rotate(req.guildDb, req.guildId, req.params.id, grace);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'api_key_rotate', targetType: 'api_key', targetId: req.params.id, details: { name: k.name, graceHours: Number(grace) } });
    res.json({ ok: true, ...k });
  } catch (e) { fail(res, e); }
});

// DELETE /api/api-keys/:id/previous — the previous secret stops now
router.delete('/:id/previous', founder, async (req, res) => {
  try {
    await K.endGrace(req.guildDb, req.params.id);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'api_key_rotate_end', targetType: 'api_key', targetId: req.params.id });
    res.json({ ok: true });
  } catch (e) { fail(res, e); }
});

// DELETE /api/api-keys/:id — revoke (the key stays listed, inactive)
router.delete('/:id', founder, async (req, res) => {
  try {
    const key = await K.revoke(req.guildDb, req.params.id, req.session.user.id);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'api_key_revoke', targetType: 'api_key', targetId: req.params.id, details: { name: key.name } });
    res.json({ ok: true });
  } catch (e) { fail(res, e); }
});

// ── Service accounts ──
router.post('/service-accounts', founder, async (req, res) => {
  try {
    const a = await K.createAccount(req.guildDb, req.body || {}, req.session.user.id);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'service_account_create', targetType: 'service_account', targetId: String(a.id), details: { name: a.name, permissions: a.permissions } });
    res.json({ ok: true, ...a });
  } catch (e) { fail(res, e); }
});

router.patch('/service-accounts/:id', founder, async (req, res) => {
  try {
    const r = await K.updateAccount(req.guildDb, req.params.id, req.body || {});
    const action = req.body?.active === false ? 'service_account_disable' : req.body?.active === true ? 'service_account_enable' : 'service_account_update';
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action, targetType: 'service_account', targetId: req.params.id, details: { fields: r.changed } });
    res.json(r);
  } catch (e) { fail(res, e); }
});

router.delete('/service-accounts/:id', founder, async (req, res) => {
  try {
    const a = await K.deleteAccount(req.guildDb, req.params.id, req.session.user.id);
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'service_account_delete', targetType: 'service_account', targetId: req.params.id, details: { name: a.name } });
    res.json({ ok: true });
  } catch (e) { fail(res, e); }
});

module.exports = router;
