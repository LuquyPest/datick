const express = require('express');
const router = express.Router();
const { globalQuery }   = require('../../utils/globalDb');
const { flag, devicesBefore } = require('../../utils/signins');

// GET /api/login-logs — own login history (or all logs for fondateur)
// v21.3: each row says what is unusual about it (utils/signins.js), from the same rows
router.get('/', async (req, res) => {
  const userId = req.session.user.id;
  const isFondateur = req.userIsFondateur;
  const limit = Math.min(parseInt(req.query.limit) || 50, 200);

  try {
    // login_logs is global: a fondateur only sees the members of their own guild
    const members = isFondateur
      ? (await req.guildDb('SELECT user_id FROM dashboard_users')).map(r => r.user_id)
      : [];
    const rows = isFondateur
      ? await globalQuery(
          `SELECT * FROM login_logs WHERE user_id IN (?) ORDER BY created_at DESC, id DESC LIMIT ?`,
          [members.length ? members : ['0'], limit]
        )
      : await globalQuery(
          `SELECT * FROM login_logs WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?`,
          [userId, limit]
        );
    const ids = [...new Set(rows.map(r => r.user_id))], oldest = rows.length ? rows[rows.length - 1].created_at : null;
    res.json(flag(rows, oldest ? await devicesBefore(ids, oldest) : {}));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
