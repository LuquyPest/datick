// Satisfaction survey (utils/surveys.js).
// Public, by its link /enquete#<space>.<token> (the token stays in the fragment, sent in the body):
//   POST /api/survey/link   { token }                              → what the page shows
//   POST /api/survey/answer { token, rating, comment, answers, attempt } → saved once
// Staff: GET /api/surveys/stats, GET / PUT /api/surveys/settings (founders, manage_settings)
// v22.2: GET /overview (figures: everyone, as the reports; what waits: « voir les tickets »), GET /versions,
//   POST /trial (to oneself), GET /responses, /responses/:id, PATCH /responses/:id/followup (« répondre »)
const express = require('express');
const S = require('../../utils/surveys');
const { visibilityFilter } = require('../../utils/gradePermissions');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const { gone } = require('../../utils/closedLinks');
const { clientBrand } = require('../../utils/clientBrand');
const pub = express.Router();
pub.post('/link', async (req, res) => {
  try {
    const trial = await S.findTrial(req.body?.token);
    if (trial) return res.json({ trial: true, space: trial.space || 'Support', ticketId: null, subject: null, questions: trial.questions, brand: await clientBrand(require('../../utils/tenantDb').getTenantDb(trial.guildId), trial.space) });
    const f = await S.findByToken(req.body?.token);
    if (!f) return gone(res, await S.whyGone(req.body?.token));
    // The subject and the questions it was sent with, never the conversation
    res.json({ space: f.space || 'Support', ticketId: f.ticket.id, subject: f.ticket.subject || null, questions: await S.questionsOf(f.db, f.request),
      expiresAt: f.request.expires_at, brand: await clientBrand(f.db, f.space, [f.ticket.owner_id]) });
  } catch (err) { console.error('enquête: lien', err.message); res.status(500).json({ error: 'Erreur serveur' }); }
});
pub.post('/answer', async (req, res) => {
  try {
    // A trial: nothing is written anywhere
    if (await S.findTrial(req.body?.token)) return Number.isInteger(req.body?.rating) && req.body.rating >= 1 && req.body.rating <= 5 ? res.json({ ok: true, trial: true }) : res.status(400).json({ error: 'Choisis une note de 1 à 5' });
    const f = await S.findByToken(req.body?.token);
    const again = async () => { const closed = await S.whyGone(req.body?.token, req.body?.attempt); return closed?.again ? res.json({ ok: true, again: true }) : gone(res, closed); };
    if (!f) return again();
    const r = await S.submit({ ...f, client: req.app.locals.client }, req.body || {});
    if (r.status === 410) return again();
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json({ ok: true });
  } catch (err) { console.error('enquête: réponse', err.message); res.status(500).json({ error: 'Erreur serveur' }); }
});

const staff = express.Router();
const spaceName = async id => (await require('../../utils/globalDb').globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [id]).catch(() => []))[0]?.guild_name || 'Support';
const canManage = req => req.userIsFondateur || req.userPermissions?.has('manage_settings');
// message: the words the survey arrives with, for the preview (they can be changed: Réglages → Textes)
staff.get('/settings', async (req, res, next) => {
  try {
    const { t, inMemberLang } = require('../../utils/i18n'), url = `${String(require('../../utils/config').config.webServerBaseUrl || '').replace(/\/$/, '')}/enquete#…`;
    const message = await inMemberLang(null, req.guildId, req.app.locals.client, () => ({ ask: t('rating.ask').replace(/\*\*/g, ''), link: t('survey.link', { url }) }));
    res.json({ ...await S.settings(req.guildDb), message: { ...message, space: await spaceName(req.guildId), brand: await clientBrand(req.guildDb, await spaceName(req.guildId)) } });
  } catch (err) { next(err); }
});
staff.put('/settings', async (req, res, next) => {
  try {
    if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
    const actor = dashboardActor(req), r = await S.saveSettings(req.guildDb, req.body || {}, { actor: { id: actor.id, tag: actor.tag }, expected: req.body?.expected });
    if (r.error) return res.status(r.status || 400).json({ error: r.error, ...(r.conflict ? { conflict: r.conflict } : {}) });
    if (r.changed) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'survey_settings', details: { mode: req.body?.mode, delay: req.body?.delayMinutes, version: r.version } });
    res.json(await S.settings(req.guildDb));
  } catch (err) { next(err); }
});
staff.get('/stats', async (req, res, next) => {
  try {
    const days = Math.min(Math.max(parseInt(req.query.days) || 30, 1), 365);
    res.json(await S.stats(req.guildDb, { days, ...require('./analytics').freePeriod(req.query), vis: await visibilityFilter(req, 't.visibility_grade_id') }));
  } catch (err) { next(err); }
});

// ── v22.2: the page « Satisfaction » (utils/satisfaction.js) ──
const Sat = require('../../utils/satisfaction');
const can = (req, perm) => req.userIsFondateur || !!req.userPermissions?.has(perm);
const fullAccess = req => can(req, 'view_audit'); // whole figures and exports of the team, as in the reports
const visOf = req => visibilityFilter(req, 't.visibility_grade_id');
const spanOf = q => require('./analytics').freePeriod(q) || (/^\d{1,3}$/.test(String(q.days || '')) ? { from: new Date(Date.now() - Math.min(Math.max(Number(q.days), 1), 365) * 864e5), to: new Date(Date.now() + 1000) } : null);
const reading = (req, res, next) => (can(req, 'view_tickets') ? next() : res.status(403).json({ error: 'Permission insuffisante' }));
const wrap = fn => (req, res, next) => fn(req, res).catch(next);

staff.get('/overview', wrap(async (req, res) => {
  const period = spanOf(req.query) || spanOf({ days: '30' });
  res.json(await Sat.overview(req.guildDb, { period, vis: await visOf(req), me: req.session.user.id, canRead: can(req, 'view_tickets') }));
}));
staff.get('/versions', wrap(async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  res.json({ current: (await S.settings(req.guildDb)).version, versions: await S.versions(req.guildDb) });
}));
staff.post('/trial', wrap(async (req, res) => {
  if (!canManage(req)) return res.status(403).json({ error: 'Permission insuffisante' });
  if (!(await require('../../utils/rateLimit').allowBurst(`survey-trial:${req.guildId}:${req.session.user.id}`, 10, 10 * 60 * 1000))) return res.status(429).json({ error: 'Dix essais au plus toutes les 10 minutes' });
  const r = await S.startTrial({ db: req.guildDb, client: req.app.locals.client, guildId: req.guildId, userId: req.session.user.id, input: req.body || {} });
  if (r.error) return res.status(400).json({ error: r.error });
  res.json(r);
}));
staff.get('/responses', reading, wrap(async (req, res) => {
  const int = (v, d) => { const n = parseInt(v, 10); return Number.isNaN(n) ? d : n; };
  res.json(await Sat.list(req.guildDb, req.query, { vis: await visOf(req), period: spanOf(req.query), me: req.session.user.id, onlyLow: req.query.basses === '1',
    limit: Math.min(fullAccess(req) ? 500 : 50, Math.max(1, int(req.query.limit, 50))), offset: Math.max(0, int(req.query.offset, 0)) }));
}));
staff.get('/responses/:id', reading, wrap(async (req, res) => {
  const r = await Sat.one(req.guildDb, parseInt(req.params.id, 10) || 0, { vis: await visOf(req) });
  if (!r) return res.status(404).json({ error: 'Introuvable' });
  res.json(r);
}));
staff.patch('/responses/:id/followup', reading, wrap(async (req, res) => {
  if (!can(req, 'reply_ticket')) return res.status(403).json({ error: 'Permission insuffisante' });
  const r = await Sat.follow(req.guildDb, parseInt(req.params.id, 10) || 0, req.body || {}, { guildId: req.guildId, actor: dashboardActor(req), vis: await visOf(req) });
  if (r.error) return res.status(r.status).json({ error: r.error, ...(r.conflict ? { conflict: r.conflict } : {}) });
  res.json(r.value);
}));

module.exports = { pub, staff };
