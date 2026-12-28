// Notifications (utils/notifications.js): the rules and the requester texts for the founders
// (Paramètres → Notifications); each staff member's own preferences (Profil → Notifications).
const express = require('express');
const router = express.Router();
const N = require('../../utils/notifications');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const founders = (req, res, next) => (req.userIsFondateur ? next() : res.status(403).json({ error: 'Réservé aux fondateurs' }));

// ── Own preferences (any staff member) ──
router.get('/prefs', async (req, res, next) => {
  try {
    res.json({ prefs: await N.prefsOf(req.guildDb, req.session.user.id), rules: await N.reachingRules(req.guildDb), events: N.EVENTS, channels: N.CHANNELS });
  } catch (err) { next(err); }
});
router.put('/prefs', async (req, res, next) => {
  try {
    const r = await N.savePrefs(req.guildDb, req.session.user.id, req.body?.prefs);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json({ prefs: await N.prefsOf(req.guildDb, req.session.user.id) });
  } catch (err) { next(err); }
});

// v21.2 (utils/delivery.js): by which way each event really reaches me, and why not; a trial sent to
// me alone. ?quiet=1 or 0: as during, or outside, my quiet hours
const D = require('../../utils/delivery');
router.get('/delivery', async (req, res, next) => {
  try {
    const { quiet } = req.query;
    res.json(await D.explain(req.guildDb, req.guildId, req.session.user.id, { quiet: quiet === '1' ? true : quiet === '0' ? false : undefined }));
  } catch (err) { next(err); }
});
router.post('/try', async (req, res, next) => {
  try {
    const { event, ways, lang } = req.body || {};
    if (!D.EVENTS().includes(event)) return res.status(400).json({ error: 'Événement inconnu' });
    if (!(await require('../../utils/rateLimit').allowBurst(`notiftry:${req.session.user.id}`, 10, 10 * 60 * 1000))) return res.status(429).json({ error: 'Trop d\'essais, réessaie dans quelques minutes' });
    const r = await D.tryOne(req.guildDb, req.guildId, req.session.user.id, { event, ways, lang });
    if (r.error) return res.status(400).json({ error: r.error });
    res.json(r);
  } catch (err) { next(err); }
});

// ── Notification centre (v12, ROADMAP 3.4, utils/notificationCenter.js): own notifications only ──
const NC = require('../../utils/notificationCenter');
const me = req => String(req.session.user.id);
// The other open tabs of this person follow (not kept: utils/sse.js keeps only PERSISTED events)
const sync = (req, data) => require('../../utils/sse').sendToUser(req.guildId, me(req), 'notif_sync', data);

router.get('/center', async (req, res, next) => {
  try {
    res.json(await NC.list(req.guildDb, me(req), { before: req.query.before, unread: req.query.unread === '1', event: req.query.event, limit: req.query.limit }));
  } catch (err) { next(err); }
});
router.post('/center/read', async (req, res, next) => {
  try {
    const b = req.body || {};
    const what = Array.isArray(b.ids) ? { ids: b.ids } : b.ticketId ? { ticketId: b.ticketId } : b.all === true ? { all: true } : null;
    if (!what) return res.status(400).json({ error: 'Indique les notifications' });
    const read = b.read !== false;
    if (!read && !what.ids) return res.status(400).json({ error: 'Seules des notifications choisies redeviennent non lues' });
    const changed = await NC.markRead(req.guildDb, me(req), what, read);
    const unread = await NC.unreadCount(req.guildDb, me(req));
    sync(req, { ...what, read, unread });
    res.json({ changed, unread });
  } catch (err) { next(err); }
});
router.delete('/center/:id', async (req, res, next) => {
  try {
    if (!(await NC.remove(req.guildDb, me(req), req.params.id))) return res.status(404).json({ error: 'Notification introuvable' });
    const unread = await NC.unreadCount(req.guildDb, me(req));
    sync(req, { removed: [Number(req.params.id)], unread });
    res.json({ ok: true, unread });
  } catch (err) { next(err); }
});
// Clears what is read (the unread ones stay)
router.delete('/center', async (req, res, next) => {
  try {
    const removed = await NC.clearRead(req.guildDb, me(req));
    sync(req, { clearedRead: true, unread: await NC.unreadCount(req.guildDb, me(req)) });
    res.json({ removed });
  } catch (err) { next(err); }
});
router.get('/center/settings', async (req, res, next) => {
  try {
    const settings = await NC.settingsOf(req.guildDb, me(req));
    res.json({ settings, quiet: NC.quietNow(settings) });
  } catch (err) { next(err); }
});
router.put('/center/settings', async (req, res, next) => {
  try {
    const r = await NC.saveSettings(req.guildDb, me(req), req.body);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json({ settings: r.value, quiet: NC.quietNow(r.value) });
  } catch (err) { next(err); }
});

// ── Rules of the space ──
router.get('/', founders, async (req, res, next) => {
  try { res.json({ rules: await N.listRules(req.guildDb), events: N.EVENTS, recipients: N.RECIPIENTS, channels: N.CHANNELS }); } catch (err) { next(err); }
});
router.put('/rules', founders, async (req, res, next) => {
  try {
    // v22.0: expected, the list the page showed. Changed since: 409 with the list as it is now
    const G = require('../../utils/configGuard'), H = require('../../utils/configHistory'), plain = l => (Array.isArray(l) ? l : []).map(({ id, ...x }) => x);
    const r = await G.alone(req.guildId, async () => {
      const now = await N.listRules(req.guildDb);
      if (req.body?.expected !== undefined) {
        if (!G.same(plain(now), plain(req.body.expected))) {
          const [ev] = await req.guildDb("SELECT actor_tag, created_at FROM audit_log WHERE action = 'notifications_update' ORDER BY id DESC LIMIT 1").catch(() => []);
          return { status: 409, error: 'Les notifications ont changé entre-temps', conflict: { current: now, by: ev?.actor_tag || null, at: ev?.created_at || null } };
        }
      }
      const done = await N.saveRules(req.guildDb, req.body?.rules);
      // In the history of the settings, where the list can be put back (web/routes/config.js)
      if (!done.error) await H.recordHistory(req.guildDb, req.session.user, H.diffConfig({ notificationRules: plain(now) }, { notificationRules: plain(await N.listRules(req.guildDb)) }));
      return done;
    });
    if (r.error) return res.status(r.status || 400).json({ error: r.error, ...(r.conflict ? { conflict: r.conflict } : {}) });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'notifications_update', details: { rules: (req.body.rules || []).length } });
    res.json({ rules: await N.listRules(req.guildDb) });
  } catch (err) { next(err); }
});

// ── Requester texts ──
router.get('/templates', founders, async (req, res, next) => {
  try { res.json({ templates: await N.listTemplates(req.guildDb) }); } catch (err) { next(err); }
});
router.put('/templates', founders, async (req, res, next) => {
  try {
    const r = await N.saveTemplates(req.guildDb, req.guildId, req.body?.texts);
    if (r.error) return res.status(400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'notification_templates_update', details: { keys: [...new Set((req.body.texts || []).map(x => x.key))].slice(0, 20) } });
    res.json({ templates: await N.listTemplates(req.guildDb) });
  } catch (err) { next(err); }
});
router.post('/templates/preview', founders, (req, res) => {
  res.json({ text: N.preview(typeof req.body?.text === 'string' ? req.body.text.slice(0, 1500) : '') });
});

module.exports = router;
