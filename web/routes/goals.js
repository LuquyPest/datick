const express = require('express');
const router = express.Router();

// Tickets handled in the month (any staff reply or note) shown against this target
const MONTHLY_TARGET = 50;
const MAX_TARGET = 5000;

const enabled = async db => !!Number((await db('SELECT monthly_goals_enabled FROM guild_config LIMIT 1'))[0]?.monthly_goals_enabled);

async function goalOf(req) {
  const userId = req.session.user.id, now = new Date();
  if (!(await enabled(req.guildDb))) return { enabled: false };
  const [[achieved], [me]] = await Promise.all([
    req.guildDb(
      `SELECT COUNT(DISTINCT ticket_id) as cnt FROM ticket_notes
       WHERE author_id = ? AND source NOT IN ('user','scheduled')
       AND created_at >= DATE_FORMAT(NOW(), '%Y-%m-01')`,
      [userId]
    ),
    req.guildDb('SELECT monthly_target FROM dashboard_users WHERE user_id = ?', [userId]),
  ]);
  // own (v21): the target this person set for themselves; nobody else reads it
  const own = Number(me?.monthly_target) || null;
  return {
    enabled: true, year: now.getFullYear(), month: now.getMonth() + 1,
    target: own || MONTHLY_TARGET, own, defaultTarget: MONTHLY_TARGET, achieved: Number(achieved?.cnt ?? 0),
    // days left in the month, today included
    daysLeft: new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1,
  };
}

// GET /api/goals — current user's goal for this month
router.get('/', async (req, res, next) => {
  try { res.json(await goalOf(req)); } catch (err) { next(err); }
});

// PUT /api/goals { target } — my own target (v21); null: the common one again
router.put('/', async (req, res, next) => {
  try {
    if (req.session.user?.demo) return res.status(403).json({ error: 'Indisponible dans la démonstration', demo: true });
    if (!(await enabled(req.guildDb))) return res.status(400).json({ error: 'Les objectifs mensuels ne sont pas activés' });
    const target = req.body?.target;
    if (target !== null && !(Number.isInteger(target) && target >= 1 && target <= MAX_TARGET)) return res.status(400).json({ error: `Objectif : un nombre de 1 à ${MAX_TARGET}` });
    await req.guildDb('UPDATE dashboard_users SET monthly_target = ?, last_login = last_login WHERE user_id = ?', [target, req.session.user.id]);
    res.json(await goalOf(req));
  } catch (err) { next(err); }
});

module.exports = router;
