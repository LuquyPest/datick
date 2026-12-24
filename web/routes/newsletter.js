// Messages to the team (utils/newsletters.js), founders only
//   GET  /                { q, status, sort, limit, offset } → { rows, total }, GET /audience, GET /:id
//   POST /send            { subject?, message, background? } now · /schedule { …, sendAt } later · /try to oneself
//   PUT  /:id             before it leaves · POST /:id/cancel · POST /:id/retry the failures alone
const express = require('express');
const router = express.Router();
const { recordEvent, dashboardActor } = require('../../utils/audit');
const { getRedis } = require('../../utils/redis');
const { allowBurst } = require('../../utils/rateLimit');
const N = require('../../utils/newsletters');

const NEWSLETTER_COOLDOWN_MS = 60 * 1000; // 1 minute minimum entre deux envois
const lastKey = guildId => `newsletter:last:${guildId}`; // in Redis: one delay for all the containers

router.use((req, res, next) => (req.userIsFondateur ? next() : res.status(403).json({ error: 'Accès refusé' })));

const wrap = fn => async (req, res) => { try { await fn(req, res); } catch (err) { console.error(err); if (!res.headersSent) res.status(500).json({ error: 'Erreur serveur' }); } };
const idOf = req => parseInt(req.params.id, 10) || 0;
const by = req => { const a = dashboardActor(req); return { id: a.id, tag: a.tag }; };
// → { subject, message }, or null once the refusal is answered
function written(req, res) {
  const { message, subject } = req.body || {};
  const no = error => { res.status(400).json({ error }); return null; };
  if (!message || typeof message !== 'string' || message.trim().length < 5 || message.length > 2000) return no('Message requis (5-2000 caractères)');
  if (subject && (typeof subject !== 'string' || subject.length > 100)) return no('Sujet trop long (100 caractères au plus)');
  const out = { subject: subject?.replace(/\s+/g, ' ').trim() || null, message: message.trim() };
  // Discord refuses a longer message: it would fail for everyone
  if (N.textOf(out).length > N.MAX) return no('Message trop long pour Discord : 2000 caractères au plus, titre compris');
  return out;
}
const clientOf = (req, res) => { const c = req.app.get('botClient'); if (c && c.isReady?.() !== false) return c; res.status(503).json({ error: 'Bot Discord non disponible' }); return null; };
const when = v => { const d = new Date(typeof v === 'string' ? v : NaN); return isNaN(d) || d <= new Date() || d > new Date(Date.now() + 366 * 86400e3) ? null : d; };
// One sending a minute, whatever the way: two requests together send once
async function tooSoon(req, res) {
  if (await getRedis().set(lastKey(req.guildId), '1', 'PX', NEWSLETTER_COOLDOWN_MS, 'NX').catch(() => 'OK') === 'OK') return false;
  const left = await getRedis().pttl(lastKey(req.guildId)).catch(() => 0);
  res.status(429).json({ error: `Attends encore ${Math.max(1, Math.ceil(left / 1000))}s avant le prochain envoi` });
  return true;
}
const later = (req, client, id) => N.deliver(client, req.guildDb, req.guildId, id).catch(err => console.error('newsletter:', err.message));

router.get('/', wrap(async (req, res) => {
  const word = k => (typeof req.query[k] === 'string' ? req.query[k] : '');
  res.json(await N.list(req.guildDb, { q: word('q'), status: word('status'), sort: word('sort'), limit: Math.min(500, Math.max(1, parseInt(word('limit'), 10) || 50)), offset: Math.max(0, parseInt(word('offset'), 10) || 0) }));
}));
router.get('/audience', wrap(async (req, res) => { res.json(await N.audience(req.guildDb)); }));
router.get('/:id', wrap(async (req, res) => { const n = await N.get(req.guildDb, idOf(req)); if (n) res.json(n); else res.status(404).json({ error: 'Message introuvable' }); }));

// « background »: answered at once, the page then follows it; without it, the answer comes at the end, as before
router.post('/send', wrap(async (req, res) => {
  const text = written(req, res);
  if (!text) return;
  const client = clientOf(req, res);
  if (!client || await tooSoon(req, res)) return;
  const id = await N.create(req.guildDb, { ...text, by: by(req) });
  await N.start(req.guildDb, id);
  if (req.body.background === true) { const { total } = await N.get(req.guildDb, id); res.json({ ok: true, id, total }); later(req, client, id); return; }
  await N.deliver(client, req.guildDb, req.guildId, id);
  const { sent, failed, total } = await N.get(req.guildDb, id);
  res.json({ ok: true, id, sent, failed, total });
}));

// To the person who asks, and nobody else: nothing is kept
router.post('/try', wrap(async (req, res) => {
  const text = written(req, res);
  if (!text) return;
  const client = clientOf(req, res);
  if (!client) return;
  if (!(await allowBurst(`newsletter-try:${req.guildId}:${req.session.user.id}`, 10, 10 * 60 * 1000))) return res.status(429).json({ error: 'Dix essais au plus toutes les 10 minutes' });
  const error = await N.sendOne(client, String(req.session.user.id), N.textOf(text));
  if (error) return res.status(409).json({ error: { 'no-discord': 'Ton compte n\'a pas Discord : l\'essai ne peut pas t\'arriver', closed: 'Discord refuse : tes messages privés sont fermés' }[error] || 'Discord n\'a pas remis l\'essai', reason: error });
  res.json({ ok: true });
}));

router.post('/schedule', wrap(async (req, res) => {
  const text = written(req, res);
  if (!text) return;
  const sendAt = when(req.body.sendAt);
  if (!sendAt) return res.status(400).json({ error: 'Choisis une date à venir, dans l\'année' });
  const id = await N.create(req.guildDb, { ...text, sendAt, by: by(req) });
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'newsletter_schedule', targetType: 'newsletter', targetId: id, details: { subject: text.subject, send_at: sendAt.toISOString(), excerpt: text.message.slice(0, 120) } });
  res.json({ ok: true, id });
}));
router.put('/:id', wrap(async (req, res) => {
  const text = written(req, res);
  if (!text) return;
  const sendAt = when(req.body.sendAt);
  if (!sendAt) return res.status(400).json({ error: 'Choisis une date à venir, dans l\'année' });
  const r = await req.guildDb("UPDATE newsletters SET subject = ?, message = ?, send_at = ? WHERE id = ? AND status = 'scheduled'", [text.subject, text.message, sendAt, idOf(req)]);
  if (!r.affectedRows) return res.status(409).json({ error: 'Ce message n\'attend plus : il est parti ou annulé' });
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'newsletter_schedule', targetType: 'newsletter', targetId: idOf(req), details: { subject: text.subject, send_at: sendAt.toISOString(), excerpt: text.message.slice(0, 120) } });
  res.json({ ok: true, id: idOf(req) });
}));
router.post('/:id/cancel', wrap(async (req, res) => {
  if (!(await N.cancel(req.guildDb, idOf(req), by(req)))) return res.status(409).json({ error: 'Ce message n\'attend plus : il est parti ou annulé' });
  const n = await N.get(req.guildDb, idOf(req));
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'newsletter_cancel', targetType: 'newsletter', targetId: n.id, details: { subject: n.subject, sent: n.sent, failed: n.failed } });
  res.json(n);
}));
router.post('/:id/retry', wrap(async (req, res) => {
  const client = clientOf(req, res);
  if (!client) return;
  const n = await N.get(req.guildDb, idOf(req));
  if (!n) return res.status(404).json({ error: 'Message introuvable' });
  if (n.status !== 'done') return res.status(409).json({ error: 'Attends la fin de l\'envoi' });
  if (!n.retryable) return res.status(409).json({ error: 'Aucun échec à reprendre' });
  if (await tooSoon(req, res)) return;
  const count = await N.retry(req.guildDb, n.id);
  if (!count) return res.status(409).json({ error: 'Aucun échec à reprendre' });
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'newsletter_retry', targetType: 'newsletter', targetId: n.id, details: { subject: n.subject, count } });
  res.json({ ok: true, count });
  later(req, client, n.id);
}));

module.exports = router;
