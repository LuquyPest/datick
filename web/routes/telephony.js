// Telephony (utils/telephony.js, v13)
//   hooks     POST /api/telephony/:token (any phone system, JSON) and /:token/:step (Twilio, signed),
//             public: before the CSRF guard
//   settings  /api/telephony-settings, founders
//   calls     /api/calls: the journal and the card of a call, for who sees the tickets
const express = require('express');
const crypto = require('crypto');
const T = require('../../utils/telephony');
const { allowBurst } = require('../../utils/rateLimit');
const { visibilityFilter } = require('../../utils/gradePermissions');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const STEPS = ['call', 'answered', 'after', 'end', 'recording', 'bye'];
const hooks = express.Router();
hooks.post(['/:token', '/:token/:step'], async (req, res, next) => {
  const ip = crypto.createHash('sha256').update(String(req.ip)).digest('hex').slice(0, 24);
  if (!(await allowBurst(`telephonyip:${ip}`, 600, 60 * 1000))) return res.status(429).end();
  next();
}, express.raw({ type: () => true, limit: '256kb' }), async (req, res) => {
  const { token, step } = req.params;
  let space = null;
  try {
    space = await T.resolve(token);
    const twilio = space?.s.config.provider === 'twilio';
    if (!space || (step ? !twilio || !STEPS.includes(step) : twilio)) return res.status(404).json({ error: 'Adresse inconnue' });
    if (!(await allowBurst(`telephony:${space.guildId}`, 600, 60 * 1000))) return res.status(429).json({ error: 'Trop d\'appels' });
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), client = req.app.locals.client;
    if (twilio) return res.type('text/xml').send(await T.twilioStep(client, space, step, req.originalUrl, raw, req.headers));
    await T.onEvent(client, space, T.readHttp(raw));
    res.json({ ok: true });
  } catch (err) {
    const status = err instanceof SyntaxError ? 400 : err.status || 500;
    if (space && status !== 401) await T.setError(space.db, `Réception : ${status >= 500 && !err.status ? 'erreur serveur' : err instanceof SyntaxError ? 'JSON invalide' : err.message}`);
    if (space) await require('../../utils/exchanges').write(space.db, { connector: 'phone', direction: 'in', what: 'call', result: status >= 500 ? 'failed' : 'refused', status, error: err instanceof SyntaxError ? 'JSON invalide' : err.message });
    if (status >= 500) console.error('téléphonie:', err.message);
    res.status(status).json({ error: status >= 500 ? 'Erreur serveur' : err instanceof SyntaxError ? 'JSON invalide' : err.message });
  }
});

const settings = express.Router();
const saved = renew => async (req, res, next) => {
  try {
    const r = await T.save(req.guildDb, req.guildId, renew ? {} : req.body || {}, { renew });
    if (r.error) return res.status(400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'telephony_settings', details: renew ? { newAddress: true } : { enabled: req.body?.enabled === true } });
    res.json(T.view(await T.load(req.guildDb)));
  } catch (err) { next(err); }
};
settings.get('/', async (req, res, next) => { try { res.json(T.view(await T.load(req.guildDb))); } catch (err) { next(err); } });
settings.put('/', saved(false));
settings.post('/new-address', saved(true));
settings.post('/test', async (req, res, next) => { // v20.3: nothing is written nor changed
  try {
    if (!(await allowBurst(`test:telephony:${req.guildId}`, 20, 10 * 60 * 1000))) return res.status(429).json({ error: 'Vingt essais au plus toutes les 10 minutes' });
    const r = await T.check(req.guildDb, req.body?.payload);
    res.status(r.error ? 400 : 200).json(r);
  } catch (err) { next(err); }
});

const calls = express.Router();
const has = (req, p) => req.userIsFondateur || req.userPermissions?.has(p);
calls.use((req, res, next) => (has(req, 'view_tickets') ? next() : res.status(403).json({ error: 'Permission insuffisante' })));
const vis = req => visibilityFilter(req, 't.visibility_grade_id');
// v21.3: { limit, offset, sort, direction, agent, days } for the list; the pages of 50 stay as they were.
// The file (CSV) is read by steps of 500: names and numbers together, for who exports the contacts
calls.get('/', async (req, res, next) => {
  const word = k => (typeof req.query[k] === 'string' ? req.query[k] : ''), int = (k, d) => { const n = parseInt(word(k), 10); return Number.isNaN(n) ? d : n; };
  const most = has(req, 'manage_settings') ? 500 : 50;
  try {
    res.json(await T.list(req.guildDb, await vis(req), { filter: word('filter'), q: word('q'), page: int('page', 1), limit: Math.min(most, Math.max(1, int('limit', 50))),
      offset: req.query.offset === undefined ? null : Math.max(0, int('offset', 0)), sort: word('sort'), direction: word('direction'), agent: word('agent'), days: int('days', 0) }));
  } catch (err) { next(err); }
});
calls.get('/agents', async (req, res, next) => { try { res.json(await T.agents(req.guildDb)); } catch (err) { next(err); } });
const one = async (req, res) => { const c = await T.get(req.guildDb, await vis(req), parseInt(req.params.id, 10) || 0); if (!c) res.status(404).json({ error: 'Appel introuvable' }); return c; };
calls.get('/:id', async (req, res, next) => { try { const c = await one(req, res); if (c) res.json(c); } catch (err) { next(err); } });
// { ticketId } links the call to a ticket the reader sees; else { subject, note } opens one
calls.post('/:id/ticket', async (req, res, next) => {
  try {
    const c = await one(req, res);
    if (!c) return;
    const link = parseInt(req.body?.ticketId, 10) || 0, actor = dashboardActor(req);
    if (!has(req, link ? 'reply_ticket' : 'create_ticket')) return res.status(403).json({ error: 'Permission insuffisante' });
    let ticketId = link;
    if (link) {
      const v = await vis(req);
      if (!(await req.guildDb(`SELECT 1 FROM tickets t WHERE t.id = ? AND ${v.sql}`, [link, ...v.params])).length) return res.status(404).json({ error: 'Ticket introuvable' });
      await req.guildDb('UPDATE calls SET ticket_id = ? WHERE id = ?', [link, c.id]);
    } else {
      const text = (k, max) => (typeof req.body?.[k] === 'string' ? req.body[k].trim().slice(0, max) : '');
      const [row] = await req.guildDb('SELECT * FROM calls WHERE id = ?', [c.id]);
      ticketId = await T.openTicket(req.app.locals.client, req.guildId, req.guildDb, row, { subject: text('subject', 100).replace(/\s+/g, ' ') || null, note: text('note', 2000), by: actor });
    }
    await recordEvent(req.guildDb, { actor, action: 'call_ticket', ticketId, details: { call: c.id, created: !link } });
    res.json({ ticketId });
  } catch (err) {
    if (err.code === 'TICKET_CAPACITY') return res.status(409).json({ error: 'Plus de place pour un salon de ticket sur le serveur (format « Salons uniquement »)' });
    next(err);
  }
});

module.exports = { hooks, settings, calls };
