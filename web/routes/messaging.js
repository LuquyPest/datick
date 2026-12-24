// WhatsApp, Messenger, Instagram, Telegram and SMS (utils/messaging.js, v12.4 and v14.9)
//   hooks     POST /api/messaging/:channel/:token, public: called by the provider, before the CSRF guard
//             (GET too: Meta checks the address once)
//   files     GET /api/messaging-files/:secret, public: a file on its way to Messenger or Instagram, read
//             by Meta (utils/metaMessaging.js)
//   settings  /api/messaging-settings, founders
const express = require('express');
const crypto = require('crypto');
const M = require('../../utils/messaging');
const { allowBurst } = require('../../utils/rateLimit');
const { recordEvent, dashboardActor } = require('../../utils/audit');

const hooks = express.Router();
// Before reading anything: guessing addresses or flooding is capped per address
hooks.use('/:channel/:token', async (req, res, next) => {
  const ip = crypto.createHash('sha256').update(String(req.ip)).digest('hex').slice(0, 24);
  if (!(await allowBurst(`messagingip:${ip}`, 600, 60 * 1000))) return res.status(429).end();
  next();
});
hooks.get('/:channel/:token', async (req, res) => {
  const { channel, token } = req.params;
  const space = M.WINDOWED.includes(channel) ? await M.resolve(channel, token).catch(() => null) : null; // those of Meta
  const word = req.query['hub.verify_token'], challenge = req.query['hub.challenge'];
  if (!space || req.query['hub.mode'] !== 'subscribe' || typeof word !== 'string' || word !== M.checkWord(channel, token)) return res.status(404).end();
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.send(/^[\w-]{1,200}$/.test(String(challenge)) ? String(challenge) : '');
});
hooks.post('/:channel/:token', express.raw({ type: () => true, limit: '1mb' }), async (req, res) => {
  const { channel, token } = req.params;
  let space = null;
  try {
    space = await M.resolve(channel, token);
    if (!space) return res.status(404).json({ error: 'Adresse inconnue' });
    if (!(await allowBurst(`messaging:${space.guildId}`, 600, 60 * 1000))) return res.status(429).json({ error: 'Trop de messages' });
    await M.receive(req.app.locals.client, space, Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0), req.headers);
    // Twilio reads the answer as instructions: none
    if (channel === 'sms' && space.s.config.provider === 'twilio') return res.type('text/xml').send('<Response/>');
    res.json({ ok: true });
  } catch (err) {
    const status = err instanceof SyntaxError ? 400 : err.status || 500;
    // A bad signature is not told in the settings: anyone who has the address could write there
    if (space && status !== 401) await M.setError(space.db, channel, `Réception : ${status >= 500 && !err.status ? 'erreur serveur' : err.message}`);
    if (space) await require('../../utils/exchanges').write(space.db, { connector: channel, direction: 'in', what: 'message', result: status >= 500 ? 'failed' : 'refused', status, error: err.message });
    if (status >= 500) console.error('messagerie:', channel, err.message);
    res.status(status).json({ error: status >= 500 ? 'Erreur serveur' : status === 400 && err instanceof SyntaxError ? 'JSON invalide' : err.message });
  }
});

const files = express.Router();
files.get('/:secret', async (req, res) => {
  const ip = crypto.createHash('sha256').update(String(req.ip)).digest('hex').slice(0, 24);
  if (!(await allowBurst(`msgfileip:${ip}`, 300, 60 * 1000))) return res.status(429).end();
  const f = await require('../../utils/metaMessaging').fileAt(req.params.secret).catch(() => null);
  if (!f) return res.status(404).end();
  res.set({ 'Content-Type': f.type, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' });
  res.send(f.content);
});

const settings = express.Router();
const known = (req, res, next) => (M.CHANNELS.includes(req.params.channel) ? next() : res.status(404).json({ error: 'Canal inconnu' }));
settings.get('/', async (req, res, next) => { try { res.json(await M.views(req.guildDb)); } catch (err) { next(err); } });
settings.put('/:channel', known, async (req, res, next) => {
  try {
    const { channel } = req.params;
    const r = await M.save(req.guildDb, req.guildId, channel, req.body || {});
    if (r.error) return res.status(400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'messaging_settings', details: { channel, enabled: req.body?.enabled === true } });
    res.json(await M.views(req.guildDb));
  } catch (err) { next(err); }
});
settings.post('/:channel/new-address', known, async (req, res, next) => {
  try {
    const r = await M.regenerate(req.guildDb, req.guildId, req.params.channel);
    if (r.error) return res.status(400).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'messaging_settings', details: { channel: req.params.channel, newAddress: true } });
    res.json(await M.views(req.guildDb));
  } catch (err) { next(err); }
});

// « Vérifier » (v20.3): reads the account with the saved keys, sends nothing. Ten tries every 10 minutes
settings.post('/:channel/test', known, async (req, res, next) => {
  try {
    if (!(await allowBurst(`test:messaging:${req.guildId}`, 10, 10 * 60 * 1000))) return res.status(429).json({ error: 'Dix essais au plus toutes les 10 minutes' });
    const r = await M.check(req.guildDb, req.params.channel);
    res.status(r.error ? 400 : 200).json(r);
  } catch (err) { next(err); }
});

module.exports = { hooks, files, settings };
