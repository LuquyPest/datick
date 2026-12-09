const express = require('express');
const router = express.Router();
const { addClient, replay } = require('../../utils/sse');

router.get('/', (req, res) => {
  const remove = addClient(res, req.session?.user?.id, req.guildId);
  if (!remove) return res.status(429).json({ error: 'Trop de connexions temps réel ouvertes' });

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  res.write('event: connected\ndata: {}\n\n');
  // v12: what was missed since the last event seen (EventSource sends Last-Event-ID itself when it
  // reconnects; the dashboard passes ?lastEventId= when it opens a new stream)
  const last = Number(req.get('Last-Event-ID') ?? req.query.lastEventId);
  if (Number.isInteger(last) && last >= 0) replay(res, req.session?.user?.id, req.guildId, last).catch(() => null);

  const keepAlive = setInterval(() => {
    try { res.write(':ping\n\n'); } catch { clearInterval(keepAlive); }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    remove();
  });
});

module.exports = router;
