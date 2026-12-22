const express = require('express');
const router = express.Router();
const { recordEvent, dashboardActor } = require('../../utils/audit');
const { getRedis } = require('../../utils/redis');

const NEWSLETTER_COOLDOWN_MS = 60 * 1000; // 1 minute minimum entre deux envois
const lastKey = guildId => `newsletter:last:${guildId}`; // in Redis: one delay for all the containers

// POST /api/newsletter/send — DM broadcast to all active staff
// Requires fondateur + botClient attached to req
router.post('/send', async (req, res) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Accès refusé' });

  const left = await getRedis().pttl(lastKey(req.guildId)).catch(() => 0);
  if (left > 0) {
    const wait = Math.ceil(left / 1000);
    return res.status(429).json({ error: `Attends encore ${wait}s avant le prochain envoi` });
  }

  const { message, subject } = req.body;
  if (!message || typeof message !== 'string' || message.length < 5 || message.length > 2000)
    return res.status(400).json({ error: 'Message requis (5-2000 caractères)' });

  const client = req.app.get('botClient');
  if (!client) return res.status(503).json({ error: 'Bot Discord non disponible' });

  try {
    const staff = await req.guildDb(
      `SELECT user_id, username FROM dashboard_users WHERE role IN ('support','fondateur') AND vacation_mode = 0`
    );

    const content = subject
      ? `📢 **${subject}**\n\n${message}`
      : `📢 **Message de la direction**\n\n${message}`;

    // Taken before the sending, which can be long: two requests together send once
    if (await getRedis().set(lastKey(req.guildId), '1', 'PX', NEWSLETTER_COOLDOWN_MS, 'NX').catch(() => 'OK') !== 'OK') {
      return res.status(429).json({ error: `Attends encore ${Math.ceil(NEWSLETTER_COOLDOWN_MS / 1000)}s avant le prochain envoi` });
    }

    let sent = 0;
    let failed = 0;

    for (const member of staff) {
      try {
        const user = await client.users.fetch(member.user_id);
        await user.send(content);
        sent++;
      } catch {
        failed++;
      }
    }

    await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'newsletter_send', details: { subject: subject || null, sent, failed, excerpt: message.slice(0, 120) } });
    res.json({ ok: true, sent, failed, total: staff.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
