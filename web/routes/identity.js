// Identity confirmed again before the sensitive settings (utils/identityCheck.js, v16)
//   GET  /api/identity                                       → { methods, confirmed }
//   POST /api/identity { password } | { code } | { challengeId, response } (passkey)
const express = require('express');
const router = express.Router();
const identity = require('../../utils/identityCheck');
const { globalQuery } = require('../../utils/globalDb');

router.use((req, res, next) => (req.session.user ? next() : res.status(401).json({ error: 'Non authentifié' })));

router.get('/', async (req, res, next) => {
  try {
    const methods = await identity.methodsOf(req.session.user.id);
    res.json({ methods, confirmed: !methods.length || identity.isFresh(req.session) });
  } catch (err) { next(err); }
});

router.post('/', async (req, res) => {
  const { user } = req.session;
  try {
    if (!(await require('../../utils/rateLimit').allowBurst(`identity:${user.id}`, 20, 15 * 60 * 1000))) return res.status(429).json({ error: 'Trop de tentatives : réessaie dans un quart d\'heure' });
    const r = await identity.confirm(req, req.body);
    await journal(req, r.ok ? 'identity_confirm' : 'identity_refused');
    if (r.error) return res.status(r.status || 400).json({ error: r.error });
    res.json({ ok: true });
  } catch (err) {
    if (!err.expose) console.error('identity:', err.message);
    res.status(err.status || 500).json({ error: err.expose ? err.message : 'Erreur serveur' });
  }
});

// In the journal of the space the person is in, else in the instance's. No middleware checked that
// space for this route: a session can still name one the person has left, which is not written to
async function journal(req, action) {
  const { user, currentGuildId } = req.session;
  const db = currentGuildId ? require('../../utils/tenantDb').getTenantDb(currentGuildId) : null;
  const [member] = db ? await db('SELECT 1 FROM dashboard_users WHERE user_id = ?', [user.id]).catch(() => []) : [];
  if (member) {
    const { recordEvent, dashboardActor } = require('../../utils/audit');
    return recordEvent(db, { actor: dashboardActor(req), action }).catch(() => null);
  }
  return globalQuery('INSERT INTO instance_audit_log (actor_id, actor_name, action) VALUES (?, ?, ?)', [user.id, String(user.username || '').slice(0, 100), action]).catch(() => null);
}

module.exports = router;
