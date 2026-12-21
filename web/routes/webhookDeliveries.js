// Deliveries of the space's outgoing webhooks and of its extensions' (v12, utils/webhookDeliveries.js):
// list with their outcome, « Send again » (same delivery id and body), « Cancel » a waiting one,
// « Test » the space's webhook. Founders only (web/server.js).
const express = require('express');
const router = express.Router();
const D = require('../../utils/webhookDeliveries');
const { recordEvent, dashboardActor } = require('../../utils/audit');

router.get('/', async (req, res, next) => {
  try { res.json(await D.list(req.guildDb, { status: String(req.query.status || ''), target: String(req.query.target || '') })); } catch (err) { next(err); }
});

router.post('/test', async (req, res, next) => {
  try {
    const status = await D.deliver(req.guildDb, 'space', 'ping', { test: true });
    if (status === null) return res.status(400).json({ error: 'Webhooks sortants désactivés ou sans adresse' });
    res.json({ ok: status === 'delivered', status, ...(await D.list(req.guildDb)) });
  } catch (err) { next(err); }
});

router.post('/:id/retry', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id) || 0;
    const r = await D.retryNow(req.guildDb, id);
    if (r.error) return res.status(r.status).json({ error: r.error });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'webhook_delivery_retry', details: { id, status: r.status } });
    res.json({ ok: true, status: r.status, ...(await D.list(req.guildDb)) });
  } catch (err) { next(err); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id) || 0;
    if (!(await D.cancel(req.guildDb, id))) return res.status(404).json({ error: 'Livraison introuvable ou déjà terminée' });
    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'webhook_delivery_cancel', details: { id } });
    res.json({ ok: true, ...(await D.list(req.guildDb)) });
  } catch (err) { next(err); }
});

module.exports = router;
