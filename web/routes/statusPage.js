// Status page of the space (utils/statusPage.js, v7): settings and components, for the founders and
// the manage_settings permission; the staff reads them. The public page: routes/statusPublic.js.
// v23.3: order, groups, planned maintenances (utils/statusMaintenance.js), what the subscribers receive
// (utils/statusNotices.js), the preview of the page and the history
const express = require('express');
const router = express.Router();
const S = require('../../utils/statusPage');
const M = require('../../utils/statusMaintenance');
const N = require('../../utils/statusNotices');
const L = require('../../utils/serviceLinks');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const canManage = req => req.userIsFondateur || req.userPermissions?.has('manage_settings');
router.use((req, res, next) => (req.method === 'GET' || canManage(req) ? next() : res.status(403).json({ error: 'Réservé aux fondateurs et à la permission « Paramètres »' })));
const langOf = req => (require('../../utils/i18n').LANGS.includes(req.body?.lang) ? req.body.lang : 'fr');

// The maintenances, with the change of each for those who read the changes, and what has moved in it
async function maintenances(req, who) {
  const list = await M.list(req.guildDb), ids = [...new Set(list.map(m => m.changeId).filter(Boolean))];
  const changes = new Map(ids.length && L.reads(who, 'change') ? (await req.guildDb('SELECT id, title, status, starts_at, ends_at FROM changes WHERE id IN (?)', [ids])).map(c => [c.id, c]) : []);
  const at = d => (d ? new Date(d).getTime() : null);
  return list.map(({ changeId, ...m }) => {
    const c = changes.get(changeId);
    return { ...m, change: c ? { id: c.id, title: c.title, status: c.status, startsAt: c.starts_at, endsAt: c.ends_at, moved: !!c.starts_at && (at(c.starts_at) !== at(m.startsAt) || (!!c.ends_at && at(c.ends_at) !== at(m.endsAt))) } : null };
  });
}

// What waits for someone on this page
const HOUR = 3600e3, DAY = 24 * HOUR;
async function attention(req, d) {
  const out = [], now = Date.now(), db = req.guildDb;
  if (d.subscribers.confirmed && !d.mailOn) out.push({ code: 'mail_off', count: d.subscribers.confirmed });
  const failed = d.sent.filter(n => n.failed && now - new Date(n.at).getTime() < DAY).reduce((n, x) => n + x.failed, 0);
  if (failed) out.push({ code: 'mail_failed', count: failed });
  for (const m of d.maintenances) {
    const start = new Date(m.startsAt).getTime(), end = new Date(m.endsAt).getTime(), it = { id: m.id, title: m.title };
    if (m.status === 'running' && end - now < HOUR / 2) out.push({ code: 'maintenance_ending', at: m.endsAt, ...it });
    if (m.status === 'draft' && start - now < DAY) out.push({ code: start < now ? 'draft_past' : 'draft_soon', at: m.startsAt, ...it });
    if (m.status === 'planned' && (m.change?.moved || ['cancelled', 'refused'].includes(m.change?.status))) out.push({ code: m.change.moved ? 'change_moved' : 'change_dropped', change: m.change, ...it });
  }
  if (!d.enabled && d.maintenances.some(m => ['planned', 'running'].includes(m.status))) out.push({ code: 'page_off' });
  // A published incident whose components still say that all is well
  for (const i of await db("SELECT id, title, component_ids FROM incidents WHERE public = 1 AND resolved_at IS NULL AND component_ids IS NOT NULL ORDER BY id")) {
    const own = d.components.filter(c => N.idsOf(i.component_ids).includes(c.id));
    if (own.length && own.every(c => c.status === 'operational')) out.push({ code: 'incident_silent', id: i.id, title: i.title });
  }
  // A state left by hand for a day, with no incident that says why
  const hand = d.components.filter(c => c.base !== 'operational' && !c.held.length);
  if (hand.length) {
    const since = new Map((await db('SELECT component_id, MAX(at) AS at FROM status_component_events WHERE component_id IN (?) GROUP BY component_id', [hand.map(c => c.id)])).map(e => [e.component_id, e.at]));
    for (const c of hand) if (since.has(c.id) && now - new Date(since.get(c.id)).getTime() > DAY) out.push({ code: 'state_left', id: c.id, title: c.name, status: c.base, at: since.get(c.id) });
  }
  return out;
}

const all = async req => {
  const db = req.guildDb, who = await L.reader(req);
  const [settings, components, subscribers, plans, sent, mail] = await Promise.all([S.settings(db), S.teamComponents(db), S.subscriberCount(db), maintenances(req, who), N.recent(db), require('../../utils/instanceMail').mailSettings().catch(() => null)]);
  const d = { ...settings, components, states: S.STATES, subscribers, url: `/statut/${req.guildId}`, maintenances: plans, sent, mailOn: !!mail?.enabled, remind: M.REMIND, changes: L.reads(who, 'change') };
  return { ...d, attention: await attention(req, d) };
};
const out = async (req, res, r) => (r?.error ? res.status(r.status || 400).json({ error: r.error }) : res.json({ ...(await all(req)), ...(r?.sent !== undefined ? { told: r.sent } : {}), ...(r?.id ? { id: r.id } : {}) }));
const id = req => parseInt(req.params.id) || 0;
const act = run => async (req, res, next) => { try { await out(req, res, await run(req)); } catch (err) { next(err); } };

router.get('/', async (req, res, next) => { try { res.json(await all(req)); } catch (err) { next(err); } });
router.put('/', act(async req => {
  const r = await S.saveSettings(req.guildDb, req.body || {});
  if (!r.error) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'status_page', details: { enabled: !!req.body?.enabled } });
  return r;
}));
router.get('/history', async (req, res, next) => { try { res.json(await S.history(req.guildDb, typeof req.query.before === 'string' ? req.query.before : null)); } catch (err) { next(err); } });
// The page as it would be: { title?, maintenance? (being written), lang } → { html }. Works while it is off.
router.post('/preview', async (req, res, next) => {
  try {
    const b = req.body || {}, lang = langOf(req);
    let maintenance;
    if (b.maintenance) {
      const p = await M.preview(req.guildDb, req.guildId, b.maintenance, lang);
      if (p.error) return res.status(p.status || 400).json({ error: p.error });
      maintenance = p.draft;
    }
    const [g] = await require('../../utils/globalDb').globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [req.guildId]);
    const view = await S.publicView(req.guildDb, { ...(typeof b.title === 'string' ? { title: b.title } : {}), maintenance });
    res.json({ html: require('../statusHtml').page({ id: req.guildId, name: g?.guild_name || '' }, view, lang) });
  } catch (err) { next(err); }
});

router.post('/components', act(req => S.saveComponent(req.guildDb, null, req.body || {})));
router.put('/components/order', act(req => S.orderComponents(req.guildDb, req.body?.ids)));
router.put('/components/:id', act(req => S.saveComponent(req.guildDb, id(req), req.body || {})));
router.delete('/components/:id', act(req => S.deleteComponent(req.guildDb, id(req))));
// { status, expected?, tell?, message? }
router.patch('/components/:id/status', act(req => S.setComponentStatus(req.guildDb, id(req), String(req.body?.status || ''), dashboardActor(req), { expected: req.body?.expected, tell: req.body?.tell === true, message: req.body?.message, guildId: req.guildId })));
// The e-mail a change of state would send, and to how many: nothing is written nor sent
router.post('/components/:id/preview', async (req, res, next) => {
  try {
    const db = req.guildDb, c = (await S.listComponents(db)).find(x => x.id === id(req)), status = String(req.body?.status || '');
    if (!c) return res.status(404).json({ error: 'Composant introuvable' });
    if (!S.STATES.includes(status)) return res.status(400).json({ error: 'État invalide' });
    const { enabled } = await S.settings(db), body = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 1500) : '';
    res.json({ online: enabled, subscribers: enabled ? await N.countFor(db, [c.id]) : 0, mail: N.render({ space: await S.spaceName(db, req.guildId), guildId: req.guildId }, 'component', { title: c.name, status, body }, langOf(req)) });
  } catch (err) { next(err); }
});

// Someone who cannot read the changes neither links one nor learns that it exists
const linkable = async (req, b) => !b.changeId || L.reads(await L.reader(req), 'change');
const planned = run => act(async req => { const b = req.body || {}; return await linkable(req, b) ? run(req, b) : { error: 'Changement introuvable', status: 404 }; });
router.post('/maintenances', planned((req, b) => M.save(req.guildDb, req.guildId, null, b, dashboardActor(req))));
router.post('/maintenances/preview', async (req, res, next) => {
  try {
    const b = req.body || {}, lang = langOf(req), p = await linkable(req, b) ? await M.preview(req.guildDb, req.guildId, b, lang) : { error: 'Changement introuvable', status: 404 };
    if (p.error) return res.status(p.status || 400).json({ error: p.error });
    const { draft, ...rest } = p;
    res.json({ ...rest, startsAt: draft.starts_at, endsAt: draft.ends_at });
  } catch (err) { next(err); }
});
router.put('/maintenances/:id', planned((req, b) => M.save(req.guildDb, req.guildId, id(req) || -1, b, dashboardActor(req))));
router.post('/maintenances/:id/finish', act(req => M.close(req.guildDb, req.guildId, id(req), req.body || {}, dashboardActor(req))));
router.post('/maintenances/:id/cancel', act(req => M.close(req.guildDb, req.guildId, id(req), { ...(req.body || {}), cancel: true }, dashboardActor(req))));
router.delete('/maintenances/:id', act(req => M.remove(req.guildDb, id(req), req.query.version, dashboardActor(req))));
router.post('/sent/retry', act(async req => { await N.retryFailed(req.guildDb, req.guildId); return {}; }));

module.exports = router;
