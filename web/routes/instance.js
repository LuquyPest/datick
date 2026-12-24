// Instance section of the dashboard (/api/instance), reserved to the owner of the instance
// (utils/instance.js): servers of the instance, founders, health, errors, journal, blocked IPs,
// error alert and demonstration server. GET /info is public (name shown on the sign-in page).
const express = require('express');
const router = express.Router();
const mysql = require('mysql2/promise');
const { globalQuery } = require('../../utils/globalDb');
const { getTenantDb, getDbName } = require('../../utils/tenantDb');
const { logAudit } = require('../../utils/gradePermissions');
const requireOwner = require('../middleware/owner');
const { instanceAuditMiddleware } = require('../../utils/instanceAudit');
const { getSetting, setSetting } = require('../../utils/instanceSettings');
const { instanceName, instanceAvatar } = require('../../utils/instance');
const { config } = require('../../utils/config');

// GET /api/instance/info — public: what the sign-in page and the member space show
router.get('/info', async (req, res) => {
  const client = req.app.locals.client;
  const { demoEnabled } = require('../../utils/demo');
  res.json({
    name: instanceName(client),
    avatar: instanceAvatar(client),
    demo: await demoEnabled(),
    privacyUrl: config.privacyUrl || null,
    contactEmail: config.contactEmail || (/@/.test(config.vapid?.contact || '') ? config.vapid.contact.replace(/^mailto:/, '') : null),
    // v4: the sign-in providers turned on in Instance → Connexion (Discord only with its
    // application); the first installation
    ...await (async () => {
      const active = await require('../../utils/loginProviders').activeProviders().catch(() => []);
      const ldap = await require('../../utils/ldapDirectory').active().catch(() => null);
      const samlOn = await require('../../utils/saml').active().catch(() => false);
      const saml = samlOn ? { label: (await require('../../utils/saml').load()).name || 'SSO' } : null;
      // v10: « Continue with my organisation's address » when an organisation provider exists for the staff
      const orgSso = await require('../../utils/orgSso').anyFor('staff').catch(() => false);
      return { discordLogin: active.some(p => p.id === 'discord'), providers: active.filter(p => p.id !== 'discord'), ldap, saml, orgSso };
    })(),
    setupNeeded: await require('../../utils/installation').setupNeeded(client).catch(() => false),
  });
});

router.use(requireOwner);
// Every successful change made from the section is journaled (instance_audit_log)
router.use(instanceAuditMiddleware);

// ─── SIGN-IN PROVIDERS (v4) ──────────────────────────────────────────────────

// GET /api/instance/login-providers — Instance → Connexion (secrets never sent back)
router.get('/login-providers', async (req, res, next) => {
  try { res.json(await require('../../utils/loginProviders').publicSettings()); } catch (err) { next(err); }
});

// PUT /api/instance/login-providers { discord: { enabled }, google: { enabled, clientId, clientSecret }, … }
// Refused if the owner making the change would keep no way to sign in
router.put('/login-providers', async (req, res, next) => {
  const lp = require('../../utils/loginProviders');
  try {
    const r = await lp.prepare(req.body);
    if (r.error) return res.status(400).json({ error: r.error });
    const left = await lp.methodsLeft(req.owner.id, lp.usableWith(r.settings));
    if (!left.length) return res.status(400).json({ error: 'Tu n\'aurais plus aucun moyen de te connecter : définis d\'abord un mot de passe ou relie un autre fournisseur dans Profil → Sécurité' });
    await lp.save(r.settings);
    res.json(await lp.publicSettings());
  } catch (err) { next(err); }
});

// v21.5 (utils/loginChecks.js): where each way to sign in really stands, and a trial that signs nobody in
// GET /api/instance/login-state; POST /api/instance/login-providers/:key/test (what is typed, saved or not)
router.get('/login-state', async (req, res, next) => { try { res.json(await require('../../utils/loginChecks').states()); } catch (err) { next(err); } });
router.post('/login-providers/:key/test', async (req, res, next) => {
  try {
    if (!(await require('../../utils/rateLimit').allowBurst(`logintest:${req.owner.id}`, 10, 10 * 60 * 1000))) return res.status(429).json({ error: 'Dix essais au plus en dix minutes' });
    const r = await require('../../utils/loginChecks').test(req.params.key, req.body);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(r);
  } catch (err) { next(err); }
});

// GET / PUT /api/instance/saml — the SAML 2.0 identity provider (v7, utils/saml.js)
router.get('/saml', async (req, res, next) => { try { res.json(await require('../../utils/saml').publicSettings()); } catch (err) { next(err); } });
router.put('/saml', async (req, res, next) => {
  try {
    const saml = require('../../utils/saml');
    const r = saml.prepare(req.body || {}, await saml.load());
    if (r.error) return res.status(400).json({ error: r.error });
    await saml.save(r.value);
    res.json(await saml.publicSettings());
  } catch (err) { next(err); }
});

// GET / PUT /api/instance/ai — the AI provider (v12, utils/aiAssist.js; key never sent back); POST /api/instance/ai/test
router.get('/ai', async (req, res, next) => { try { res.json(await require('../../utils/aiAssist').settings()); } catch (err) { next(err); } });
router.put('/ai', async (req, res, next) => {
  try {
    const ai = require('../../utils/aiAssist');
    const r = await ai.saveSettings(req.body || {});
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(await ai.settings());
  } catch (err) { next(err); }
});
router.post('/ai/test', async (req, res, next) => {
  try {
    const r = await require('../../utils/aiAssist').test();
    if (r.error) return res.status(r.status).json({ error: r.error });
    res.json(r);
  } catch (err) { next(err); }
});

// GET / PUT /api/instance/ai/search — the service of the search by meaning (v12, utils/kbSemantic.js); tried before it is kept
router.get('/ai/search', async (req, res, next) => { try { res.json(await require('../../utils/kbSemantic').settings()); } catch (err) { next(err); } });
router.put('/ai/search', async (req, res, next) => {
  try {
    const S = require('../../utils/kbSemantic');
    const r = await S.saveSettings(req.body || {});
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(await S.settings());
  } catch (err) { next(err); }
});

// ── Extension catalogue (v14.6, utils/extensionCatalog.js) ──
router.get('/extensions', async (req, res, next) => { try { res.json({ items: await require('../../utils/extensionCatalog').list() }); } catch (err) { next(err); } });
// v21.5: which spaces use each one; and a manifest read and checked without being added
router.get('/extensions/usage', async (req, res, next) => { try { res.json(await require('../../utils/extensionCatalog').usage()); } catch (err) { next(err); } });
router.post('/extensions/preview', async (req, res, next) => {
  try {
    const r = await require('../../utils/extensionCatalog').preview(req.body || {});
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(r);
  } catch (err) { next(err); }
});
router.post('/extensions', async (req, res, next) => {
  try {
    const cat = require('../../utils/extensionCatalog'), r = await cat.add(req.body || {});
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json({ ...r, items: await cat.list() });
  } catch (err) { next(err); }
});
router.delete('/extensions/:id', async (req, res, next) => {
  try {
    const cat = require('../../utils/extensionCatalog'), r = await cat.remove(req.params.id);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json({ items: await cat.list() });
  } catch (err) { next(err); }
});

// GET / PUT /api/instance/sms — the SMS gateway (v7, utils/sms.js; secrets never sent back);
// POST /api/instance/sms/test { to } — sends a test SMS
router.get('/sms', async (req, res, next) => { try { res.json(await require('../../utils/sms').settings()); } catch (err) { next(err); } });
router.put('/sms', async (req, res, next) => {
  try {
    const sms = require('../../utils/sms');
    const r = await sms.saveSettings(req.body || {});
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(await sms.settings());
  } catch (err) { next(err); }
});
router.post('/sms/test', async (req, res, next) => {
  try {
    // No number given: the owner's own verified number (v8)
    let to = String(req.body?.to || '').replace(/[\s.-]/g, '');
    if (!to) { const me = await require('../../utils/sms').phoneOf(req.session.user.id); if (!me?.verified) return res.status(400).json({ error: 'Donne un numéro, ou vérifie le tien dans ton profil' }); to = me.phone; }
    const r = await require('../../utils/sms').send(null, to, 'Datick : SMS de test, la passerelle fonctionne.');
    if (r.error) return res.status(400).json({ error: r.error });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// SCIM provisioning (utils/scim.js, v9): on/off, group → space and role mappings, token shown once
router.get('/scim', async (req, res, next) => { try { res.json(await require('../../utils/scim').publicSettings()); } catch (err) { next(err); } });
router.put('/scim', async (req, res, next) => {
  try {
    const r = await require('../../utils/scim').save(req.body || {});
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r.value);
  } catch (err) { next(err); }
});
router.post('/scim/token', async (req, res, next) => {
  try { res.json({ token: await require('../../utils/scim').newToken(), ...(await require('../../utils/scim').publicSettings()) }); } catch (err) { next(err); }
});

// Identity providers of the organisations (utils/orgSso.js, v10): the list at once, with the
// organisations of the space to attach them to; secrets never sent back
router.get('/org-sso', async (req, res, next) => {
  try {
    const space = await require('../../utils/spaceMode').theSpace();
    const organizations = space ? await getTenantDb(space)('SELECT id, name FROM organizations ORDER BY name').catch(() => []) : [];
    const teams = space ? await getTenantDb(space)('SELECT id, name FROM teams ORDER BY name').catch(() => []) : []; // v11: groups → team
    res.json({ providers: await require('../../utils/orgSso').publicList(), organizations, teams });
  } catch (err) { next(err); }
});
router.put('/org-sso', async (req, res, next) => {
  try {
    const r = await require('../../utils/orgSso').save(req.body?.providers);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json({ providers: r.value });
  } catch (err) { next(err); }
});

// v11: « Tester » an organisation provider, a sign-in test (no session), its own SCIM token (shown once)
router.get('/org-sso/:id/diagnose', async (req, res, next) => {
  try { const p = await require('../../utils/orgSso').get(String(req.params.id)); if (!p) return res.status(404).json({ error: 'Fournisseur introuvable' }); res.json(await require('../../utils/orgSso').diagnose(p)); } catch (err) { next(err); }
});
router.post('/org-sso/:id/test-login', async (req, res, next) => {
  try {
    const O = require('../../utils/orgSso');
    const p = await O.get(String(req.params.id));
    if (!p || !p.enabled) return res.status(404).json({ error: 'Fournisseur introuvable ou désactivé' });
    const start = await O.testStart(p);
    if (p.type === 'oidc') req.session.orgSso = { id: p.id, ...start.pending, purpose: 'test' };
    req.session.save(() => res.json({ url: start.url }));
  } catch (err) { next(err); }
});
// v12: « Vérifier les domaines » (DNS TXT) of an organisation provider
router.post('/org-sso/:id/verify-domains', async (req, res, next) => {
  try {
    const r = await require('../../utils/orgSso').verifyDomains(String(req.params.id));
    if (!r) return res.status(404).json({ error: 'Fournisseur introuvable' });
    res.json(r);
  } catch (err) { next(err); }
});
router.post('/org-sso/:id/scim-token', async (req, res, next) => {
  try {
    const token = await require('../../utils/orgSso').newScimToken(String(req.params.id));
    if (!token) return res.status(404).json({ error: 'Fournisseur introuvable' });
    res.json({ token, url: `${String(config.webServerBaseUrl || '').replace(/\/$/, '')}/scim/v2` });
  } catch (err) { next(err); }
});

// Antivirus of the kept files (utils/antivirus.js, v9): its state and « Tester » (the EICAR file)
router.get('/antivirus', async (req, res, next) => { try { res.json(await require('../../utils/antivirus').status()); } catch (err) { next(err); } });
router.post('/antivirus/test', async (req, res, next) => {
  try {
    const r = await require('../../utils/antivirus').test();
    if (!r.ok) return res.status(400).json({ error: r.error });
    res.json(r);
  } catch (err) { next(err); }
});

// SAML « Tester » (v8): checks without signing in, and the address of a sign-in test (no session)
router.get('/saml/diagnose', async (req, res, next) => { try { res.json(await require('../../utils/saml').diagnose()); } catch (err) { next(err); } });
router.post('/saml/test-login', async (req, res, next) => {
  try {
    const url = await require('../../utils/saml').testLoginUrl();
    if (!url) return res.status(400).json({ error: 'SAML n\'est pas activé' });
    res.json({ url });
  } catch (err) { next(err); }
});

// GET / PUT /api/instance/ldap — the LDAP / Active Directory directory (password never sent back);
// POST /api/instance/ldap/test — the settings of the form, before they are saved
router.get('/ldap', async (req, res, next) => {
  try { res.json(await require('../../utils/ldapDirectory').publicSettings()); } catch (err) { next(err); }
});
router.put('/ldap', async (req, res, next) => {
  const dir = require('../../utils/ldapDirectory');
  try {
    const r = await dir.prepare(req.body);
    if (r.error) return res.status(400).json({ error: r.error });
    await dir.save(r.settings);
    res.json(await dir.publicSettings());
  } catch (err) { next(err); }
});
// POST /api/instance/ldap/sync — the scheduled sync, now (v6); GET → the last one
router.post('/ldap/sync', async (req, res, next) => {
  try {
    const r = await require('../../utils/ldapDirectory').syncNow({ force: true });
    if (r.skipped) return res.status(400).json({ error: 'Choisis d\'abord les espaces à synchroniser et enregistre l\'annuaire' });
    res.json(r);
  } catch (err) { next(err); }
});
router.get('/ldap/sync', async (req, res, next) => {
  try { res.json(await require('../../utils/ldapDirectory').syncState()); } catch (err) { next(err); }
});
router.post('/ldap/test', async (req, res, next) => {
  const dir = require('../../utils/ldapDirectory');
  try {
    const r = await dir.prepare({ ...req.body, enabled: false });
    if (r.error) return res.status(400).json({ error: r.error });
    if (!r.settings.url || !r.settings.baseDn || !r.settings.bindDn || !r.settings.bindPassword) return res.status(400).json({ error: 'Adresse, base, compte de service et son mot de passe requis' });
    res.json(await dir.test(r.settings));
  } catch (err) { next(err); }
});

// GET /api/instance/discord-health — every Discord server of the instance in one view (v6): its
// status, and the problems of « Santé du serveur » (utils/guildHealth.js) for the active ones
router.get('/discord-health', async (req, res, next) => {
  try {
    const client = req.app.locals.client;
    const { checkGuildHealth } = require('../../utils/guildHealth');
    const rows = await globalQuery('SELECT guild_id, guild_name, status, suspension_reason, discord FROM guilds ORDER BY guild_name');
    const out = [];
    for (const g of rows) {
      if (g.status !== 'active') { out.push({ guildId: g.guild_id, name: g.guild_name, status: g.status, reason: g.suspension_reason || null, problems: [] }); continue; }
      // A space without Discord has nothing to check here
      if (Number(g.discord) === 0) { out.push({ guildId: g.guild_id, name: g.guild_name, status: g.status, discord: false, problems: [] }); continue; }
      const db = getTenantDb(g.guild_id);
      const r = await checkGuildHealth(db, client, g.guild_id).catch(err => ({ problems: [{ id: 'error', text: `Vérification impossible : ${err.message}` }] }));
      out.push({ guildId: g.guild_id, name: g.guild_name, status: g.status, discord: true, botInGuild: r.botInGuild, problems: r.problems, panels: (r.panels || []).length });
    }
    res.json({ checkedAt: new Date().toISOString(), discordConnected: client?.ws?.status === 0, guilds: out });
  } catch (err) { next(err); }
});

// GET / PUT /api/instance/mail-oauth — the OAuth2 applications used by the spaces to connect their
// support mailbox (Gmail, Microsoft 365); secrets never sent back
router.get('/mail-oauth', async (req, res, next) => {
  try { res.json(await require('../../utils/mailOAuth').publicSettings()); } catch (err) { next(err); }
});
router.put('/mail-oauth', async (req, res, next) => {
  try {
    const r = await require('../../utils/mailOAuth').saveSettings(req.body);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r.settings);
  } catch (err) { next(err); }
});

// ─── GUILDS ──────────────────────────────────────────────────────────────────

// GET / PUT /api/instance/space-mode { mode: single|multi, guildId } (v10, utils/spaceMode.js)
router.get('/space-mode', async (req, res, next) => { try { res.json(await require('../../utils/spaceMode').status()); } catch (err) { next(err); } });
router.put('/space-mode', async (req, res, next) => {
  try {
    const r = await require('../../utils/spaceMode').setMode({ mode: req.body?.mode, guildId: req.body?.guildId || null }, req.owner);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r.value);
  } catch (err) { next(err); }
});

// POST /api/instance/guilds { name, templateId } — a space without a Discord server (v4); v6: with
// the configuration of another space (statuses, subjects, fields, grades, tags, forms, SLA, rules,
// catalogue, task and reply templates, knowledge base), never its people, tickets or Discord ids
router.post('/guilds', async (req, res) => {
  try {
    // One space (v10): no second space
    const m = await require('../../utils/spaceMode').current();
    if (m.mode === 'single' && m.guildId) return res.status(409).json({ error: 'L\'instance n\'a qu\'un espace : passe en mode « plusieurs espaces » pour en créer un autre' });
    const templateId = req.body?.templateId ? String(req.body.templateId) : null;
    if (templateId && !(/^\d{17,20}$/.test(templateId) && (await globalQuery("SELECT 1 FROM guilds WHERE guild_id = ? AND status = 'active'", [templateId])).length)) return res.status(400).json({ error: 'Espace modèle introuvable' });
    const r = await require('../../utils/spaces').createSpace({ name: req.body?.name, by: req.owner });
    if (r.error) return res.status(400).json({ error: r.error });
    if (templateId) {
      const T = require('../../utils/configTransfer');
      const db = getTenantDb(r.space.id);
      const data = await T.exportConfig(getTenantDb(templateId));
      const fakeReq = { guildDb: db, guildId: r.space.id, session: { user: { id: req.owner.id, username: req.owner.username } }, app: req.app, body: {}, userIsFondateur: true, ip: req.ip, get: () => '' };
      const { applyConfigUpdates } = require('./config');
      const report = await T.importConfig(db, data, { includeDiscordIds: false, actor: fakeReq.session.user, applyConfig: async cols => {
        const byColumn = Object.fromEntries(Object.entries(require('./config').FIELD_MAP || {}).map(([api, col]) => [col, api]));
        const updates = {};
        for (const [col, v] of Object.entries(cols)) if (byColumn[col] && !['require2fa', 'ticketMode', 'threadParentChannelId'].includes(byColumn[col])) updates[byColumn[col]] = v;
        if (!Object.keys(updates).length) return { ok: true, count: 0 };
        const u = await applyConfigUpdates(fakeReq, updates, { source: 'import' });
        return u.error ? u : { ok: true, count: Object.keys(updates).length };
      } });
      // A space without Discord keeps its tickets in the database
      await db("UPDATE guild_config SET ticket_mode = 'database' WHERE id = 1");
      return res.json({ ...r.space, template: { id: templateId, report } });
    }
    res.json(r.space);
  } catch (err) {
    console.error('space create error:', err.message);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/instance/guilds/:guildId/discord/link { discordGuildId } — invite link of the bot for
// that server; the space becomes that server's space when the bot arrives (utils/spaces.js)
router.post('/guilds/:guildId/discord/link', async (req, res) => {
  try { res.json(await require('../../utils/spaces').requestLink(req.params.guildId, String(req.body?.discordGuildId || '').trim())); }
  catch (err) { res.status(err.status || 500).json({ error: err.status ? err.message : 'Erreur serveur' }); }
});

// POST /api/instance/guilds/:guildId/discord/unlink { confirm } — confirm: the name of the space
router.post('/guilds/:guildId/discord/unlink', async (req, res) => {
  try {
    const [g] = await globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [req.params.guildId]);
    if (!g) return res.status(404).json({ error: 'Espace introuvable' });
    if (String(req.body?.confirm || '').trim() !== g.guild_name) return res.status(400).json({ error: 'Recopie le nom de l\'espace pour confirmer' });
    res.json(await require('../../utils/spaces').unlinkDiscord(req.app.locals.client, req.params.guildId));
  } catch (err) { res.status(err.status || 500).json({ error: err.status ? err.message : 'Erreur serveur' }); }
});

// GET /api/instance/spaces, /spaces/:guildId — the spaces with what waits in each, and the page of one (v21.5,
// utils/instanceSpaces.js): numbers, dates and settings; the tickets of a space stay in the space
router.get('/spaces', async (req, res, next) => { try { res.json(await require('../../utils/instanceSpaces').list(req.app.locals.client)); } catch (err) { next(err); } });
router.get('/spaces/:guildId', async (req, res, next) => {
  try {
    const s = await require('../../utils/instanceSpaces').one(req.app.locals.client, req.params.guildId);
    if (!s) return res.status(404).json({ error: 'Espace introuvable' });
    res.json(s);
  } catch (err) { next(err); }
});

// GET /api/instance/guilds
router.get('/guilds', async (req, res) => {
  try {
    res.json(await globalQuery('SELECT * FROM guilds ORDER BY created_at DESC'));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// GET /api/instance/guilds/:guildId
router.get('/guilds/:guildId', async (req, res) => {
  try {
    const [guild] = await globalQuery('SELECT * FROM guilds WHERE guild_id = ?', [req.params.guildId]);
    if (!guild) return res.status(404).json({ error: 'Serveur introuvable' });

    let stats = null;
    if (guild.status === 'active') {
      try {
        const db = getTenantDb(guild.guild_id);
        const [[tickets], [openTickets], [users]] = await Promise.all([
          db('SELECT COUNT(*) as c FROM tickets'),
          db('SELECT COUNT(*) as c FROM tickets WHERE status = "open"'),
          db('SELECT COUNT(*) as c FROM dashboard_users WHERE role != "nouveau"')
        ]);
        stats = { tickets: tickets.c, openTickets: openTickets.c, staffMembers: users.c };
      } catch { /* DB not ready */ }
    }

    res.json({ ...guild, stats });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// PATCH /api/instance/guilds/:guildId/suspend
router.patch('/guilds/:guildId/suspend', async (req, res) => {
  try {
    const [guild] = await globalQuery('SELECT guild_id FROM guilds WHERE guild_id = ?', [req.params.guildId]);
    if (!guild) return res.status(404).json({ error: 'Serveur introuvable' });
    await globalQuery('UPDATE guilds SET status = "suspended", suspension_reason = "admin" WHERE guild_id = ?', [guild.guild_id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// PATCH /api/instance/guilds/:guildId/reactivate
router.patch('/guilds/:guildId/reactivate', async (req, res) => {
  try {
    const [guild] = await globalQuery('SELECT guild_id, status FROM guilds WHERE guild_id = ?', [req.params.guildId]);
    if (!guild) return res.status(404).json({ error: 'Serveur introuvable' });
    await globalQuery('UPDATE guilds SET status = "active", suspension_reason = NULL WHERE guild_id = ?', [guild.guild_id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// DELETE /api/instance/guilds/:guildId
router.delete('/guilds/:guildId', async (req, res) => {
  try {
    const [guild] = await globalQuery('SELECT * FROM guilds WHERE guild_id = ?', [req.params.guildId]);
    if (!guild) return res.status(404).json({ error: 'Serveur introuvable' });

    // The bot leaves the Discord server first — otherwise it stays there and the server is
    // registered again at the next restart (events/ready.js)
    const discordGuild = await req.app.locals.client?.guilds.fetch(guild.guild_id).catch(() => null);
    let leftDiscord = false;
    if (discordGuild) {
      leftDiscord = await discordGuild.leave().then(() => true).catch(err => {
        console.error('guild leave error:', err.message);
        return false;
      });
    }

    // v13: a test space goes with its settings and its copy; a real one takes its test space with it
    const testSpace = require('../../utils/testSpace');
    if (guild.test_of) { await testSpace.drop(guild.guild_id); return res.json({ ok: true, leftDiscord: false, wasInDiscord: false }); }
    const itsTest = await testSpace.of(guild.guild_id);
    if (itsTest) await testSpace.drop(itsTest.guild_id);

    const dbName = getDbName(guild.guild_id);
    const cfg = require('../../utils/config').config.database;
    const conn = await mysql.createConnection({ host: cfg.host, port: cfg.port, user: cfg.user, password: cfg.password });
    try {
      await conn.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
    } finally {
      await conn.end();
    }

    await globalQuery('DELETE FROM guilds WHERE guild_id = ?', [guild.guild_id]);
    await require('../../utils/auditChain').dropAnchor(guild.guild_id).catch(() => null);
    // v12: its files go with it
    try { require('../../utils/fileStore').removeSpace(guild.guild_id); } catch (err) { console.error('space files:', err.message); }
    res.json({ ok: true, leftDiscord, wasInDiscord: !!discordGuild });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// PATCH /api/instance/guilds/:guildId/maintenance — toggle maintenance mode
// POST /api/instance/guilds/:guildId/restore (multipart: file, passphrase) — restores a space
// backup (utils/spaceBackup.js, v8) into this space: every table replaced, in one transaction
const restoreUpload = require('multer')({ storage: require('multer').memoryStorage(), limits: { fileSize: 500 * 1024 * 1024, files: 1, fields: 3 } }).single('file');
router.post('/guilds/:guildId/restore', (req, res, next) => restoreUpload(req, res, err => (err ? res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop gros (500 Mo au plus)' : 'Envoi invalide' }) : next())), async (req, res) => {
  try {
    if (!/^\d{17,20}$/.test(req.params.guildId)) return res.status(404).json({ error: 'Espace introuvable' });
    if (!req.file?.buffer) return res.status(400).json({ error: 'Fichier de sauvegarde requis' });
    if (!(await require('../../utils/rateLimit').allowBurst(`spacerestore:${req.session.user.id}`, 5, 60 * 60 * 1000))) return res.status(429).json({ error: 'Cinq restaurations au plus par heure' });
    const r = await require('../../utils/spaceBackup').restoreSpace(req.params.guildId, req.file.buffer, String(req.body?.passphrase || ''), { id: req.session.user.id, tag: req.session.user.username, username: req.session.user.username });
    res.json(r);
  } catch (err) {
    if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error('restauration espace:', err.message);
    res.status(500).json({ error: err.message || 'Erreur serveur' });
  }
});

router.patch('/guilds/:guildId/maintenance', async (req, res) => {
  const { enabled } = req.body;
  if (typeof enabled !== 'boolean') return res.status(400).json({ error: '`enabled` boolean requis' });
  try {
    const [guild] = await globalQuery('SELECT guild_id FROM guilds WHERE guild_id = ?', [req.params.guildId]);
    if (!guild) return res.status(404).json({ error: 'Serveur introuvable' });
    await globalQuery('UPDATE guilds SET maintenance_mode = ? WHERE guild_id = ?', [enabled ? 1 : 0, guild.guild_id]);
    res.json({ ok: true, maintenance_mode: enabled ? 1 : 0 });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ─── FOUNDERS (per-tenant) ──────────────────────────────────────────────────

const SNOWFLAKE_RE = /^\d{17,20}$/;

// GET /api/instance/guilds/:guildId/founders — fondateurs du dashboard de ce serveur
router.get('/guilds/:guildId/founders', async (req, res) => {
  try {
    const [guild] = await globalQuery('SELECT guild_id, status, owner_discord_id, inviter_discord_id FROM guilds WHERE guild_id = ?', [req.params.guildId]);
    if (!guild) return res.status(404).json({ error: 'Serveur introuvable' });

    const rows = await getTenantDb(guild.guild_id)(
      `SELECT user_id, username, avatar, first_login, last_login FROM dashboard_users
       WHERE role = 'fondateur' ORDER BY first_login ASC`
    );
    res.json(rows.map(r => ({
      ...r,
      isOwner:   r.user_id === guild.owner_discord_id,
      isInviter: r.user_id === guild.inviter_discord_id,
    })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/instance/guilds/:guildId/founders — { discordId } : nomme un fondateur
router.post('/guilds/:guildId/founders', async (req, res) => {
  const discordId = typeof req.body.discordId === 'string' ? req.body.discordId.trim() : '';
  if (!SNOWFLAKE_RE.test(discordId)) return res.status(400).json({ error: 'ID Discord invalide (17 à 20 chiffres)' });

  try {
    const [guild] = await globalQuery('SELECT guild_id, guild_name, status FROM guilds WHERE guild_id = ?', [req.params.guildId]);
    if (!guild) return res.status(404).json({ error: 'Serveur introuvable' });

    const client = req.app.locals.client;
    const user = await client?.users.fetch(discordId).catch(() => null);
    if (!user) return res.status(404).json({ error: 'Utilisateur Discord introuvable' });
    if (user.bot) return res.status(400).json({ error: 'Impossible de nommer un bot fondateur' });

    const discordGuild = await client.guilds.fetch(guild.guild_id).catch(() => null);
    const isMember = !!(discordGuild && await discordGuild.members.fetch(discordId).catch(() => null));

    const db = getTenantDb(guild.guild_id);
    await db(
      `INSERT INTO dashboard_users (user_id, username, avatar, role) VALUES (?, ?, ?, 'fondateur')
       ON DUPLICATE KEY UPDATE role = 'fondateur', username = VALUES(username), avatar = VALUES(avatar)`,
      [user.id, user.username, user.avatar || null]
    );
    await logAudit(req.owner.id, req.owner.username, 'founder_add', 'user', user.id, { username: user.username }, db);

    const baseUrl = require('../../utils/config').config.webServerBaseUrl || '';
    await user.send(
      `👑 Tu as été nommé **fondateur** du dashboard de **${guild.guild_name}**.` +
      (baseUrl ? `\nConnecte-toi avec Discord sur ${baseUrl} et sélectionne le serveur.` : '')
    ).catch(() => null);

    res.json({ ok: true, user_id: user.id, username: user.username, isMember });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// DELETE /api/instance/guilds/:guildId/founders/:userId — retire le rôle fondateur
router.delete('/guilds/:guildId/founders/:userId', async (req, res) => {
  const userId = String(req.params.userId);
  if (!SNOWFLAKE_RE.test(userId)) return res.status(400).json({ error: 'ID Discord invalide' });
  try {
    const [guild] = await globalQuery('SELECT guild_id, status FROM guilds WHERE guild_id = ?', [req.params.guildId]);
    if (!guild) return res.status(404).json({ error: 'Serveur introuvable' });

    const db = getTenantDb(guild.guild_id);
    const [row] = await db("SELECT username FROM dashboard_users WHERE user_id = ? AND role = 'fondateur'", [userId]);
    if (!row) return res.status(404).json({ error: 'Cette personne n\'est pas fondateur de ce serveur' });
    const [{ n }] = await db("SELECT COUNT(*) AS n FROM dashboard_users WHERE role = 'fondateur'");
    if (n <= 1) return res.status(400).json({ error: 'Impossible de retirer le dernier fondateur — ajoute d\'abord un autre fondateur' });

    // Back to "nouveau"; if they hold a Discord staff role, the role sync gives them a support account again
    await db('UPDATE dashboard_users SET role = "nouveau", discord_has_role = 0 WHERE user_id = ?', [userId]);
    await logAudit(req.owner.id, req.owner.username, 'founder_remove', 'user', userId, { username: row.username }, db);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ─── BLOCAGES (adresses IP limitées par les limites de requêtes) ─────────────

const { listBlocked, unblock } = require('../rateLimiters');

// GET /api/instance/blocked — IP blocked by the request limits
router.get('/blocked', async (req, res) => {
  try {
    res.json({ ips: await listBlocked() });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// POST /api/instance/blocked/ips/unblock — { limiter, key }
router.post('/blocked/ips/unblock', async (req, res) => {
  const { limiter, key } = req.body;
  if (typeof limiter !== 'string' || typeof key !== 'string' || key.length > 100) {
    return res.status(400).json({ error: 'Paramètres invalides' });
  }
  try {
    if (!(await unblock(limiter, key))) return res.status(404).json({ error: 'Blocage introuvable ou déjà expiré' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// ─── GLOBAL STATS ────────────────────────────────────────────────────────────

// GET /api/instance/stats — overview of every server of the instance
// GET /api/instance/attention — what waits for the owner, worst first (v20.4, utils/instanceAttention.js)
router.get('/attention', async (req, res, next) => { try { res.json(await require('../../utils/instanceAttention').attention()); } catch (err) { next(err); } });

router.get('/stats', async (req, res) => {
  try {
    const guilds = await globalQuery(
      `SELECT guild_id, guild_name, guild_icon, status, maintenance_mode, member_count
       FROM guilds ORDER BY guild_name`
    );

    const DAYS = 30;
    const daily = new Map();
    for (let i = DAYS - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      daily.set(d, { day: d, opened: 0, closed: 0 });
    }
    const totals = { tickets: 0, openTickets: 0, opened30d: 0, closed30d: 0, staff: 0 };
    const perGuild = [];

    for (const g of guilds) {
      const row = { ...g, maintenance_mode: !!g.maintenance_mode, tickets: null, openTickets: null, opened30d: null, staff: null, avgRating: null };
      try {
        const db = getTenantDb(g.guild_id);
        const [[counts], opened, closed, [rating]] = await Promise.all([
          db(`SELECT COUNT(*) AS total, SUM(status = 'open') AS open,
                     SUM(created_at >= DATE_SUB(NOW(), INTERVAL ${DAYS} DAY)) AS opened30d,
                     (SELECT COUNT(*) FROM dashboard_users WHERE role IN ('support', 'fondateur')) AS staff
              FROM tickets`),
          db(`SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS d, COUNT(*) AS n FROM tickets
              WHERE created_at >= DATE_SUB(CURDATE(), INTERVAL ${DAYS - 1} DAY) GROUP BY d`),
          db(`SELECT DATE_FORMAT(closed_at, '%Y-%m-%d') AS d, COUNT(*) AS n FROM tickets
              WHERE closed_at >= DATE_SUB(CURDATE(), INTERVAL ${DAYS - 1} DAY) GROUP BY d`),
          db('SELECT AVG(rating) AS avg FROM ticket_ratings'),
        ]);
        Object.assign(row, {
          tickets: Number(counts.total) || 0, openTickets: Number(counts.open) || 0,
          opened30d: Number(counts.opened30d) || 0, staff: Number(counts.staff) || 0,
          avgRating: rating?.avg != null ? Math.round(rating.avg * 10) / 10 : null,
        });
        for (const r of opened) if (daily.has(r.d)) daily.get(r.d).opened += Number(r.n);
        for (const r of closed) if (daily.has(r.d)) { daily.get(r.d).closed += Number(r.n); totals.closed30d += Number(r.n); }
        totals.tickets += row.tickets; totals.openTickets += row.openTickets;
        totals.opened30d += row.opened30d; totals.staff += row.staff;
      } catch { /* tenant DB not ready */ }
      perGuild.push(row);
    }

    const count = st => guilds.filter(g => g.status === st).length;
    const [errors24h] = await globalQuery('SELECT COUNT(*) AS c FROM error_logs WHERE created_at >= DATE_SUB(NOW(), INTERVAL 1 DAY)');

    res.json({
      guilds: { total: guilds.length, active: count('active'), suspended: count('suspended') },
      errors24h: errors24h.c,
      totals,
      daily: [...daily.values()],
      perGuild,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// Filters shared by the error list and its deletion: guild, context, text, period (hours).
function errorFilters(q) {
  const where = [];
  const params = [];
  if (typeof q.guild_id === 'string' && q.guild_id) {
    if (q.guild_id === 'none') where.push('e.guild_id IS NULL');
    else { where.push('e.guild_id = ?'); params.push(q.guild_id); }
  }
  if (typeof q.context === 'string' && q.context) { where.push('e.context = ?'); params.push(q.context.slice(0, 100)); }
  if (typeof q.q === 'string' && q.q.trim()) {
    where.push('(e.message LIKE ? OR e.context LIKE ?)');
    const like = `%${q.q.trim().slice(0, 100).replace(/[%_\\]/g, '\\$&')}%`;
    params.push(like, like);
  }
  const hours = parseInt(q.hours);
  if (hours > 0) { where.push('e.created_at >= DATE_SUB(NOW(), INTERVAL ? HOUR)'); params.push(Math.min(hours, 24 * 365)); }
  return { sql: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
}

// GET /api/instance/error-logs — centralized error journal (bot, dashboard, jobs)
router.get('/error-logs', async (req, res) => {
  const limit  = Math.min(Math.max(parseInt(req.query.limit) || 50, 1), 500);
  const offset = Math.max(parseInt(req.query.offset) || 0, 0);
  const f = errorFilters(req.query);
  try {
    const [rows, [{ total }], contexts, hourly] = await Promise.all([
      globalQuery(
        `SELECT e.id, e.guild_id, g.guild_name, e.context, e.message, e.stack, e.created_at
         FROM error_logs e LEFT JOIN guilds g ON g.guild_id = e.guild_id ${f.sql}
         ORDER BY e.id DESC LIMIT ? OFFSET ?`, [...f.params, limit, offset]),
      globalQuery(`SELECT COUNT(*) AS total FROM error_logs e ${f.sql}`, f.params),
      // Most frequent sources over the last 7 days (filter shortcuts)
      globalQuery(`SELECT context, COUNT(*) AS n, MAX(created_at) AS last FROM error_logs
                   WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) GROUP BY context ORDER BY n DESC LIMIT 12`),
      // Hours ago (0 = last hour): independent of the database and browser time zones
      globalQuery(`SELECT TIMESTAMPDIFF(HOUR, created_at, NOW()) AS ago, COUNT(*) AS n FROM error_logs
                   WHERE created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR) GROUP BY ago`),
    ]);
    res.json({ rows: rows.map(require('../../utils/errorGroups').cleanRow), total: Number(total), contexts, hourly });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// The same error once (v21.5, utils/errorGroups.js)
// GET /api/instance/error-groups?state=waiting|open|back|handled|all, with the filters of the list
router.get('/error-groups', async (req, res, next) => {
  try {
    const G = require('../../utils/errorGroups'), limit = Math.min(Math.max(parseInt(req.query.limit) || 50, 1), 200), offset = Math.max(parseInt(req.query.offset) || 0, 0);
    const [r, contexts, hourly] = await Promise.all([
      G.list(errorFilters(req.query), { state: G.STATES.includes(req.query.state) ? req.query.state : 'waiting', limit, offset }),
      globalQuery('SELECT context, COUNT(*) AS n, MAX(created_at) AS last FROM error_logs WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) GROUP BY context ORDER BY n DESC LIMIT 12'),
      globalQuery('SELECT TIMESTAMPDIFF(HOUR, created_at, NOW()) AS ago, COUNT(*) AS n FROM error_logs WHERE created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR) GROUP BY ago'),
    ]);
    res.json({ ...r, contexts, hourly });
  } catch (err) { next(err); }
});
router.get('/error-groups/:id', async (req, res, next) => {
  try {
    const g = await require('../../utils/errorGroups').one(req.params.id);
    if (!g) return res.status(404).json({ error: 'Cette erreur n\'est plus dans le journal' });
    res.json(g);
  } catch (err) { next(err); }
});
// POST { handled, note, lastId } — dealt with, or open again; lastId: the last entry that was on the screen
router.post('/error-groups/:id/handled', async (req, res, next) => {
  try {
    if (typeof req.body?.handled !== 'boolean') return res.status(400).json({ error: '`handled` boolean requis' });
    const g = await require('../../utils/errorGroups').handle(req.params.id, req.body, req.owner);
    if (!g) return res.status(404).json({ error: 'Cette erreur n\'est plus dans le journal' });
    res.json(g);
  } catch (err) { next(err); }
});

// DELETE /api/instance/error-logs/:id — dismiss one entry
router.delete('/error-logs/:id', async (req, res) => {
  const id = parseInt(req.params.id);
  if (!id) return res.status(400).json({ error: 'ID invalide' });
  await globalQuery('DELETE FROM error_logs WHERE id = ?', [id]);
  res.json({ ok: true });
});

// DELETE /api/instance/error-logs — clear every entry matching the current filters
router.delete('/error-logs', async (req, res) => {
  const f = errorFilters(req.query), G = require('../../utils/errorGroups');
  // v21.5: « state » keeps to the errors dealt with, or to the others: what the list shows is what goes
  if (G.STATES.includes(req.query.state) && req.query.state !== 'all') {
    const ids = await G.idsIn(f, req.query.state);
    if (!ids.length) return res.json({ ok: true, deleted: 0 });
    f.sql += `${f.sql ? ' AND' : 'WHERE'} e.fingerprint IN (?)`; f.params.push(ids);
  }
  const r = await globalQuery(`DELETE e FROM error_logs e ${f.sql}`, f.params);
  res.json({ ok: true, deleted: r.affectedRows || 0 });
});

// ── Demonstration server ──
router.get('/demo', async (req, res) => {
  res.json({ enabled: await require('../../utils/demo').demoEnabled() });
});
router.put('/demo', async (req, res) => {
  if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ error: 'enabled doit être un booléen' });
  await setSetting('demo', { enabled: req.body.enabled });
  res.json({ enabled: req.body.enabled });
});
router.post('/demo/reset', async (req, res) => {
  res.json(await require('../../utils/demo').seedDemo());
});

// ─── BACKUPS ─────────────────────────────────────────────────────────────────

// GET /api/instance/backup-key — key of the encrypted backups (BACKUP_KEY); every display is logged
router.get('/backup-key', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const key = config.backupKey || null;
  if (key) {
    globalQuery('INSERT INTO instance_audit_log (actor_id, actor_name, action, ip) VALUES (?, ?, ?, ?)',
      [req.owner.id, req.owner.username, 'backup_key_view', (req.ip || '').slice(0, 64)]).catch(() => null);
  }
  res.json({ configured: !!key, key });
});

// ─── SCHEDULED BACKUP OF THE WHOLE INSTANCE (v11, utils/instanceBackup.js) ───
const SBK = () => require('../../utils/scheduledBackup');
const ownerActor = req => ({ id: req.session.user.id, tag: req.session.user.username, username: req.session.user.username });
router.get('/backup', async (req, res, next) => { try { res.json(await SBK().settings(SBK().instanceScope())); } catch (err) { next(err); } });
router.put('/backup', async (req, res, next) => {
  try {
    const r = await SBK().save(SBK().instanceScope(), req.body || {}, ownerActor(req));
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r.value);
  } catch (err) { next(err); }
});
router.post('/backup/test', async (req, res, next) => {
  try {
    if (!(await require('../../utils/rateLimit').allowBurst('instancebackuptest', 10, 10 * 60 * 1000))) return res.status(429).json({ error: 'Trop d\'essais, réessaie dans quelques minutes' });
    const r = await SBK().testDestination(SBK().instanceScope());
    if (!r.ok) return res.status(400).json({ error: r.error });
    res.json({ ok: true });
  } catch (err) { next(err); }
});
router.post('/backup/run', async (req, res, next) => {
  try {
    if (!(await require('../../utils/rateLimit').allowBurst('instancebackuprun', 5, 60 * 60 * 1000))) return res.status(429).json({ error: 'Cinq envois au plus par heure' });
    const r = await SBK().runBackup(SBK().instanceScope(req.app.locals.client), 'manual', ownerActor(req));
    if (!r.ok) return res.status(400).json({ error: r.error });
    res.json(r);
  } catch (err) { next(err); }
});

// ─── AUDIT JOURNAL TO A SIEM (v11, utils/siem.js) ─────────────────────────────
router.get('/siem', async (req, res, next) => { try { res.json(await require('../../utils/siem').settings()); } catch (err) { next(err); } });
router.put('/siem', async (req, res, next) => {
  try {
    const r = await require('../../utils/siem').save(req.body || {}, ownerActor(req));
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r.value);
  } catch (err) { next(err); }
});
router.post('/siem/test', async (req, res, next) => {
  try {
    if (!(await require('../../utils/rateLimit').allowBurst('siemtest', 10, 10 * 60 * 1000))) return res.status(429).json({ error: 'Trop d\'essais, réessaie dans quelques minutes' });
    const r = await require('../../utils/siem').test();
    if (!r.ok) return res.status(400).json({ error: r.error });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// v20.4: the last archive sent, fetched, decrypted and read to its end; nothing is restored
router.post('/backup/check', async (req, res, next) => {
  try {
    if (!(await require('../../utils/rateLimit').allowBurst('instancebackupcheck', 5, 60 * 60 * 1000))) return res.status(429).json({ error: 'Cinq vérifications au plus par heure' });
    res.json(await require('../../utils/backupCheck').check(SBK().instanceScope(req.app.locals.client), ownerActor(req)));
  } catch (err) { if (err.status) return res.status(err.status).json({ error: err.message }); next(err); }
});

// GET /api/instance/backup/remote?from=instance|<space id> — the archives at that schedule's destination
const scopeFrom = from => (from === 'instance' ? SBK().instanceScope() : /^\d{17,20}$/.test(String(from || '')) ? SBK().spaceScope(String(from)) : null);
router.get('/backup/remote', async (req, res) => {
  const scope = scopeFrom(req.query.from);
  if (!scope) return res.status(400).json({ error: 'Destination inconnue' });
  try {
    const r = await SBK().remoteList(scope);
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json(r);
  } catch (err) { res.status(502).json({ error: String(err.message || err).slice(0, 300) }); }
});

// POST /api/instance/guilds/:guildId/restore-remote { from, name, space?, passphrase?, confirm } — restores
// this space from an archive at a destination: a space archive, or one space of an instance archive
router.post('/guilds/:guildId/restore-remote', async (req, res) => {
  const { from, name, space, passphrase, confirm } = req.body || {};
  if (!/^\d{17,20}$/.test(req.params.guildId)) return res.status(404).json({ error: 'Espace introuvable' });
  if (String(confirm || '') !== req.params.guildId) return res.status(400).json({ error: 'Confirme en recopiant l\'identifiant de l\'espace' });
  const scope = scopeFrom(from);
  if (!scope) return res.status(400).json({ error: 'Destination inconnue' });
  try {
    if (!(await require('../../utils/rateLimit').allowBurst(`spacerestore:${req.session.user.id}`, 5, 60 * 60 * 1000))) return res.status(429).json({ error: 'Cinq restaurations au plus par heure' });
    const got = await SBK().remoteFetch(scope, String(name || ''), { passphrase: typeof passphrase === 'string' && passphrase ? passphrase : null });
    const IB = require('../../utils/instanceBackup'), SPB = require('../../utils/spaceBackup');
    const kind = IB.kindOf(got.buffer);
    let r;
    if (kind === 'instance') {
      const whole = await IB.inspect(got.buffer, got.passphrase);
      r = await SPB.restoreChecked(req.params.guildId, await IB.spaceOf(whole, /^\d{17,20}$/.test(String(space || '')) ? String(space) : req.params.guildId), ownerActor(req));
    } else if (kind === 'space') r = await SPB.restoreSpace(req.params.guildId, got.buffer, got.passphrase, ownerActor(req));
    else return res.status(400).json({ error: 'Ce fichier n\'est pas une sauvegarde Datick' });
    res.json({ ...r, archive: String(name) });
  } catch (err) {
    if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
    res.status(500).json({ error: String(err.message || 'Erreur serveur').slice(0, 300) });
  }
});

// ─── RESTORING ONE SERVER (utils/backupRestore.js, docker/backup.sh) ─────────

// GET /api/instance/restore — archives, restore in progress, last result, copies from before a restore
router.get('/restore', async (req, res, next) => {
  try { res.json(await require('../../utils/backupRestore').restoreState()); } catch (err) { next(err); }
});

// POST /api/instance/restore { archive, guildId, confirm } — confirm: the server ID, typed again
router.post('/restore', async (req, res) => {
  const { archive, guildId, confirm } = req.body || {};
  if (String(confirm || '') !== String(guildId || '')) return res.status(400).json({ error: 'Confirme en recopiant l\'identifiant du serveur' });
  try { res.json(await require('../../utils/backupRestore').requestRestore(req.owner, { archive, guildId })); }
  catch (err) { res.status(err.status || 500).json({ error: err.status ? err.message : 'Erreur serveur' }); }
});

// POST /api/instance/restore/:guildId/rollback — puts back the tables from before the restore
router.post('/restore/:guildId/rollback', async (req, res) => {
  try { res.json(await require('../../utils/backupRestore').rollback(req.params.guildId)); }
  catch (err) { res.status(err.status || 500).json({ error: err.status ? err.message : 'Erreur serveur' }); }
});

// DELETE /api/instance/restore/:guildId/previous — deletes the copy from before the restore
router.delete('/restore/:guildId/previous', async (req, res) => {
  try { await require('../../utils/backupRestore').dropPrevious(req.params.guildId); res.json({ ok: true }); }
  catch (err) { res.status(err.status || 500).json({ error: err.status ? err.message : 'Erreur serveur' }); }
});

// ─── HEALTH ──────────────────────────────────────────────────────────────────

const timed = async fn => { const t = Date.now(); try { await fn(); return { ok: true, ms: Date.now() - t }; } catch (err) { return { ok: false, ms: Date.now() - t, error: err.message }; } };

// GET /api/instance/health — Discord, database, Redis, scheduled jobs, process, schema versions
router.get('/health', async (req, res) => {
  const client = req.app.locals.client;
  const { getRedis } = require('../../utils/redis');
  const [database, redis] = await Promise.all([timed(() => globalQuery('SELECT 1')), timed(() => getRedis().ping())]);
  let jobs = null;
  try { jobs = await require('../../utils/jobQueue').jobsStatus(); } catch (err) { jobs = { error: err.message }; }
  const { schemaVersion, LATEST_VERSION } = require('../../utils/tenantMigrations');
  const guilds = await globalQuery("SELECT guild_id, guild_name FROM guilds WHERE status IN ('active', 'suspended')");
  const schemas = [];
  for (const g of guilds) schemas.push({ guildId: g.guild_id, name: g.guild_name, version: await schemaVersion(getTenantDb(g.guild_id)).catch(() => null) });
  const mem = process.memoryUsage();
  const WS_STATUS = ['prêt', 'connexion', 'reconnexion', 'inactif', 'presque prêt', 'déconnecté', 'en attente des serveurs', 'identification', 'reprise'];
  res.json({
    now: Date.now(),
    discord: client ? { ok: client.ws?.status === 0, status: WS_STATUS[client.ws?.status] ?? String(client.ws?.status), pingMs: client.ws?.ping ?? null, guilds: client.guilds?.cache?.size ?? 0, user: client.user?.tag || null } : { ok: false, status: 'client absent' },
    database: { ...database, pools: require('../../utils/globalDb').poolStats() }, redis, jobs,
    process: { uptimeS: Math.round(process.uptime()), node: process.version, rssMb: Math.round(mem.rss / 1048576), heapMb: Math.round(mem.heapUsed / 1048576), pid: process.pid },
    schemas: { latest: LATEST_VERSION, guilds: schemas },
    backups: require('../../utils/backupStatus').backupStatus(),
  });
});

// ─── STORAGE (utils/fileStore.js, v12) ───────────────────────────────────────
// GET /storage: files of each space, limits, last cleaning. PUT /storage { defaultMb } (0: no limit),
// PUT /storage/:guildId { quotaMb } (null: the default). POST /storage/clean: what nothing points to
router.get('/storage', async (req, res, next) => { try { res.json(await require('../../utils/fileStore').overview()); } catch (err) { next(err); } });
router.put('/storage', async (req, res, next) => {
  try {
    const FS = require('../../utils/fileStore');
    const r = FS.cleanLimit(req.body?.defaultMb);
    if (r.error) return res.status(400).json({ error: r.error });
    await FS.setDefault(r.value);
    res.json(await FS.overview());
  } catch (err) { next(err); }
});
router.put('/storage/:guildId', async (req, res, next) => {
  try {
    const FS = require('../../utils/fileStore');
    const r = FS.cleanLimit(req.body?.quotaMb, { nullable: true });
    if (r.error) return res.status(400).json({ error: r.error });
    const [g] = await globalQuery('SELECT guild_id FROM guilds WHERE guild_id = ?', [req.params.guildId]);
    if (!g) return res.status(404).json({ error: 'Espace introuvable' });
    await globalQuery('UPDATE guilds SET storage_quota_mb = ? WHERE guild_id = ?', [r.value, g.guild_id]);
    res.json(await FS.overview());
  } catch (err) { next(err); }
});
router.post('/storage/clean', async (req, res, next) => {
  try {
    const FS = require('../../utils/fileStore');
    const report = await FS.sweepAll();
    res.json({ report, ...(await FS.overview()) });
  } catch (err) { next(err); }
});

// ─── VERSION AND UPDATE (utils/updates.js) ───────────────────────────────────

// GET /api/instance/update — running version, latest release, updater service, last update
router.get('/update', async (req, res, next) => {
  try { res.json(await require('../../utils/updates').updateState()); } catch (err) { next(err); }
});

// POST /api/instance/update/check — checks GitHub right away
router.post('/update/check', async (req, res) => {
  const updates = require('../../utils/updates');
  try { await updates.checkLatest(); res.json(await updates.updateState()); }
  catch (err) { res.status(502).json({ error: `Vérification impossible : ${err.message}` }); }
});

// POST /api/instance/update { skipBackup? } — asks the updater service to pull the image and restart
// the bot, after a backup of the instance when one is set (v11)
router.post('/update', async (req, res) => {
  try { res.json(await require('../../utils/updates').requestUpdate(req.owner, { skipBackup: req.body?.skipBackup === true })); }
  catch (err) { res.status(err.status || 500).json({ error: err.status ? err.message : 'Erreur serveur' }); }
});

// ─── E-MAIL OF THE INSTANCE (utils/instanceMail.js) ─────────────────────────

// GET /api/instance/email — SMTP settings (the password is never sent back)
router.get('/email', async (req, res, next) => {
  try { res.json(await require('../../utils/instanceMail').mailSettings()); } catch (err) { next(err); }
});

// PUT /api/instance/email { enabled, host, port, user, password, from, fromName }
router.put('/email', async (req, res, next) => {
  try {
    const { value, error } = await require('../../utils/instanceMail').saveMailSettings(req.body || {});
    if (error) return res.status(400).json({ error });
    res.json(value);
  } catch (err) { next(err); }
});

// POST /api/instance/email/test { to, lang } — sends the test e-mail (5 per 10 minutes)
router.post('/email/test', async (req, res) => {
  if (!(await require('../../utils/rateLimit').allowBurst('instmail:test', 5, 10 * 60 * 1000))) return res.status(429).json({ error: 'Trop d\'essais, patiente quelques minutes' });
  try {
    res.json(await require('../../utils/instanceMail').sendInstanceMail({ to: String(req.body?.to || '').trim(), template: 'test', lang: req.body?.lang === 'en' ? 'en' : 'fr' }));
  } catch (err) {
    res.status(err.status || 502).json({ error: err.status ? err.message : `Envoi impossible : ${String(err.message).slice(0, 200)}` });
  }
});

// ─── PROMETHEUS (utils/metrics.js) ───────────────────────────────────────────

// GET /api/instance/metrics — on or off, and since when (the token itself is never shown again)
router.get('/metrics', async (req, res) => {
  const s = await require('../../utils/metrics').metricsSettings();
  res.json({ enabled: !!s.enabled, createdAt: s.createdAt || null, url: config.webServerBaseUrl ? `${config.webServerBaseUrl}/metrics` : '/metrics' });
});

// PUT /api/instance/metrics { enabled } — on: a new token, returned once (the previous one stops working)
router.put('/metrics', async (req, res) => {
  if (typeof req.body?.enabled !== 'boolean') return res.status(400).json({ error: 'enabled doit être un booléen' });
  res.set('Cache-Control', 'no-store');
  res.json(await require('../../utils/metrics').setMetrics(req.body.enabled));
});

// ─── INSTANCE JOURNAL ──────────────────────────────────────────────────────────────

// GET /api/instance/audit?actor=&action=&guild_id=&page= — journal of the instance section
router.get('/audit', async (req, res) => {
  const where = [], params = [];
  const q = k => (typeof req.query[k] === 'string' && req.query[k] ? req.query[k].slice(0, 100) : null);
  if (q('actor')) { where.push('a.actor_name = ?'); params.push(q('actor')); }
  if (q('action')) { where.push('a.action = ?'); params.push(q('action')); }
  if (q('guild_id')) { where.push('a.guild_id = ?'); params.push(q('guild_id')); }
  const sql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const page = Math.max(1, parseInt(req.query.page) || 1);
  const [rows, [{ total }], actors] = await Promise.all([
    globalQuery(`SELECT a.*, g.guild_name FROM instance_audit_log a LEFT JOIN guilds g ON g.guild_id = a.guild_id ${sql} ORDER BY a.id DESC LIMIT 50 OFFSET ?`, [...params, (page - 1) * 50]),
    globalQuery(`SELECT COUNT(*) AS total FROM instance_audit_log a ${sql}`, params),
    globalQuery('SELECT DISTINCT actor_name FROM instance_audit_log ORDER BY actor_name'),
  ]);
  res.json({ rows, total: Number(total), page, pages: Math.max(1, Math.ceil(total / 50)), actors: actors.map(a => a.actor_name) });
});

// ─── ERROR ALERT ─────────────────────────────────────────────────────────────

function cleanErrorAlert(body) {
  const { enabled, threshold, windowMinutes, discordUserIds, webhookUrl, discordDownMinutes = 5 } = body || {};
  if (typeof enabled !== 'boolean') return { error: 'enabled doit être un booléen' };
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > 10000) return { error: 'Seuil invalide (1 à 10 000)' };
  if (!Number.isInteger(windowMinutes) || windowMinutes < 1 || windowMinutes > 1440) return { error: 'Fenêtre invalide (1 à 1 440 minutes)' };
  if (!Array.isArray(discordUserIds) || discordUserIds.length > 10 || !discordUserIds.every(id => /^\d{17,20}$/.test(id)))
    return { error: 'IDs Discord invalides (10 au plus)' };
  if (webhookUrl !== null && (typeof webhookUrl !== 'string' || webhookUrl.length > 500 || !/^https:\/\/.{3,}/.test(webhookUrl)))
    return { error: 'URL de webhook invalide (https uniquement)' };
  if (!Number.isInteger(discordDownMinutes) || discordDownMinutes < 0 || discordDownMinutes > 1440) return { error: 'Délai de déconnexion invalide (0 à 1 440 minutes)' };
  return { value: { enabled, threshold, windowMinutes, discordUserIds: [...new Set(discordUserIds)], webhookUrl, discordDownMinutes } };
}

// GET /api/instance/settings/error-alert
router.get('/settings/error-alert', async (req, res) => {
  const { DEFAULTS, KEY } = require('../../utils/errorAlert');
  res.json(await getSetting(KEY, DEFAULTS));
});

// PUT /api/instance/settings/error-alert
router.put('/settings/error-alert', async (req, res) => {
  const { value, error } = cleanErrorAlert(req.body);
  if (error) return res.status(400).json({ error });
  await setSetting(require('../../utils/errorAlert').KEY, value);
  res.json(value);
});

// POST /api/instance/settings/error-alert/test — sends a test alert with the saved settings
router.post('/settings/error-alert/test', async (req, res) => {
  const alert = require('../../utils/errorAlert');
  const settings = await getSetting(alert.KEY, alert.DEFAULTS);
  if (!(await alert.recipients(req.app.locals.client, settings)).length && !settings.webhookUrl) return res.status(400).json({ error: 'Aucun destinataire configuré' });
  const results = await alert.sendAlert(req.app.locals.client, settings, await alert.errorSummary(settings.windowMinutes), true);
  res.json({ ok: true, dm: results.dm, webhook: results.webhook });
});

module.exports = router;
