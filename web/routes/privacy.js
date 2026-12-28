// Réglages → Données personnelles (v23.5, conception/v23-donnees-personnelles.md). Founders only.
//   GET  /api/privacy/requests                 → { requests, counts, settings, founders }
//   GET  /api/privacy/requests/start?ticket=|person=  → what a new request starts from
//   POST /api/privacy/requests                 { kind, receivedOn, subjectId?, subjectName?, ticketId?, message?, assigneeId?, origin }
//   GET | PATCH /api/privacy/requests/:id      (version: changed since, 409)
//   POST /api/privacy/requests/:id/identity    { how, verified?, version } · /extend { months, reason, version }
//   POST /api/privacy/requests/:id/close       { state, answer, channel, answeredOn, proof, version } · /reopen { version }
//   GET  /api/privacy/requests/:id/preview     → what an export holds and an erasure removes, per identity
//   POST /api/privacy/requests/:id/export      → JSON, as in « Données d'une personne »
//   POST /api/privacy/requests/:id/erase       { confirm, ids, expected, version }
//   GET | PUT /api/privacy/settings            { memberRequests, alertDays, keepMonths, expected? }
//   GET  /api/privacy/keeping                  → every duration: those of the space, those of the instance
//   GET  /api/privacy/keeping/preview          ?files=days | ?requests=months → what would go, nothing is changed
//   PUT  /api/privacy/files                    { days, expected? }
const express = require('express');
const router = express.Router();
const P = require('../../utils/privacyRequests');
const G = require('../../utils/configGuard');
const { recordEvent, dashboardActor } = require('../../utils/audit');

router.use((req, res, next) => (req.userIsFondateur ? next() : res.status(403).json({ error: 'Réservé aux fondateurs' })));
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.param('id', (req, res, next, id) => (/^[1-9]\d{0,9}$/.test(id) ? next() : res.status(404).json({ error: 'Demande introuvable' })));

const refuse = (res, r) => res.status(r.status || 400).json({ error: r.error, ...(r.conflict ? { conflict: r.conflict } : {}) });
const handle = fn => async (req, res, next) => { try { await fn(req, res); } catch (err) { next(err); } };
const send = async (req, res, id = req.params.id) => {
  const d = await P.detail(req.guildDb, id);
  return d ? res.json(d) : res.status(404).json({ error: 'Demande introuvable' });
};
// A change, then the request as it is now
const act = fn => handle(async (req, res) => {
  const r = await fn(req.guildDb, req.params.id, req.body || {}, dashboardActor(req), req);
  return r.error ? refuse(res, r) : send(req, res);
});

router.get('/requests', handle(async (req, res) => {
  res.json({ ...await P.list(req.guildDb), settings: await P.settings(req.guildDb), founders: await P.founders(req.guildDb) });
}));
router.get('/requests/start', handle(async (req, res) => {
  const r = await P.start(req.guildDb, { ticket: req.query.ticket, person: req.query.person });
  return r.error ? refuse(res, r) : res.json(r);
}));
router.post('/requests', handle(async (req, res) => {
  const input = { ...(req.body || {}) };
  if (input.origin === 'portal') input.origin = 'manual'; // only the person makes one from their space
  const r = await P.create(req.guildDb, req.guildId, input, dashboardActor(req));
  return r.error ? refuse(res, r) : res.status(201).json(r);
}));
router.get('/requests/:id', handle((req, res) => send(req, res)));
router.patch('/requests/:id', act((db, id, body, by, req) => P.update(db, req.guildId, id, body, by)));
router.post('/requests/:id/identity', act(P.setIdentity));
router.post('/requests/:id/extend', act(P.extend));
router.post('/requests/:id/close', act(P.close));
router.post('/requests/:id/reopen', act(P.reopen));
router.get('/requests/:id/preview', handle(async (req, res) => {
  const r = await P.preview(req.guildDb, req.params.id);
  return r.error ? refuse(res, r) : res.json(r);
}));
router.post('/requests/:id/export', handle(async (req, res) => {
  const r = await P.exportData(req.guildDb, req.guildId, req.params.id, dashboardActor(req));
  if (r.error) return refuse(res, r);
  res.set({ 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="donnees-${r.userId.replace(':', '-')}.json"` }).send(JSON.stringify(r.data, null, 2));
}));
router.post('/requests/:id/erase', handle(async (req, res) => {
  // One erasure at a time on a request: two clicks do not run it twice
  const redis = require('../../utils/redis').getRedis(), lock = `privacy:erase:${req.guildId}:${req.params.id}`;
  if (!(await redis.set(lock, '1', 'PX', 600000, 'NX').catch(() => 'OK'))) return res.status(409).json({ error: 'Déjà en cours' });
  try {
    const r = await P.eraseData(req.guildDb, req.guildId, req.params.id, req.body, { client: req.app.locals.client, actor: dashboardActor(req) });
    return r.error ? refuse(res, r) : res.json(r);
  } finally { await redis.del(lock).catch(() => null); }
}));

router.get('/settings', handle(async (req, res) => res.json(await P.settings(req.guildDb))));
router.put('/settings', handle(async (req, res) => {
  const { expected, ...input } = req.body || {};
  const r = await G.alone(req.guildId, async () => {
    const now = await P.settings(req.guildDb);
    if (expected !== undefined && Object.keys(P.DEFAULTS).some(k => input[k] !== undefined && !G.same(now[k], expected?.[k]))) return { status: 409, error: 'Ces réglages ont changé entre-temps', conflict: { current: now } };
    return P.saveSettings(req.guildDb, input);
  });
  if (r.error) return refuse(res, r);
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'privacy_settings', details: r.settings });
  res.json(r.settings);
}));

// ── How long everything is kept ──
const filesOf = async db => {
  const A = require('../../utils/emailAttachments');
  const [row] = await db('SELECT * FROM email_settings WHERE id = 1');
  const s = A.attachSettings(row);
  return { days: s.retentionDays, usage: await A.usage(db) };
};
const filesDue = async (db, days) => {
  const [r] = days ? await db(`SELECT COUNT(*) AS files, COALESCE(SUM(a.size), 0) AS bytes FROM email_attachments a JOIN tickets t ON t.id = a.ticket_id WHERE t.status = 'closed' AND t.closed_at < DATE_SUB(NOW(), INTERVAL ? DAY)`, [days]) : [{ files: 0, bytes: 0 }];
  return { files: Number(r.files), bytes: Number(r.bytes) };
};
const whole = (v, max) => (/^\d{1,5}$/.test(String(v ?? '')) && Number(v) <= max ? Number(v) : null);
// Set by the owner of the instance (config.json, or its environment), then those that are the same everywhere
const INSTANCE = ['transcriptDays', 'auditLogDays', 'loginLogsDays', 'errorLogsDays', 'sessionsDays', 'instanceAuditDays'];
const FIXED = [['calls', 365], ['deliveries', 30], ['closedLinks', 90], ['ruleRuns', 365]];
router.get('/keeping', handle(async (req, res) => {
  const db = req.guildDb, s = await P.settings(db), own = require('../../utils/retention').retentionSettings();
  res.json({ files: await filesOf(db), requests: { months: s.keepMonths, due: await P.dueToClear(db, s.keepMonths) },
    instance: INSTANCE.map(id => ({ id, days: Number(own[id]) || 0 })), fixed: FIXED.map(([id, days]) => ({ id, days })) });
}));
router.get('/keeping/preview', handle(async (req, res) => {
  if (req.query.files !== undefined) {
    const days = whole(req.query.files, 3650);
    return days === null ? res.status(400).json({ error: 'Pièces jointes : de 0 (toujours) à 3650 jours' }) : res.json(await filesDue(req.guildDb, days));
  }
  const months = whole(req.query.requests, 240);
  return months === null ? res.status(400).json({ error: 'Conservation des demandes : de 0 (toujours) à 240 mois' }) : res.json({ requests: await P.dueToClear(req.guildDb, months) });
}));
router.put('/files', handle(async (req, res) => {
  const days = whole(req.body?.days, 3650);
  if (days === null) return res.status(400).json({ error: 'Pièces jointes : de 0 (toujours) à 3650 jours' });
  const r = await G.alone(req.guildId, async () => {
    const now = (await filesOf(req.guildDb)).days;
    if (req.body.expected !== undefined && Number(req.body.expected) !== now) return { status: 409, error: 'La conservation des pièces jointes a été changée entre-temps', conflict: { current: now } };
    await req.guildDb('INSERT INTO email_settings (id, attach_retention_days) VALUES (1, ?) ON DUPLICATE KEY UPDATE attach_retention_days = VALUES(attach_retention_days)', [days]);
    return { ok: true };
  });
  if (r.error) return refuse(res, r);
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'privacy_settings', details: { fileDays: days } });
  res.json(await filesOf(req.guildDb));
}));

module.exports = router;
