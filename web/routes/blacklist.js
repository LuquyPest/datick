// People who can no longer open a ticket (founders only). v16.5: whatever they write from — a Discord
// account, an e-mail address, a messaging app — and every way of writing of a contact at once.
const express = require('express');
const router = express.Router();
const { recordEvent, dashboardActor } = require('../../utils/audit');
const { VALUE_RE, kindOf } = require('../../utils/requesterKinds');

const VALID_DURATIONS = { '1d': 1, '7d': 7, '30d': 30, 'permanent': null };
const MAX_IDS = 20;

router.get('/', async (req, res) => {
  try {
    const db = req.guildDb;
    await db('DELETE FROM blacklist WHERE expires_at IS NOT NULL AND expires_at <= NOW()');
    const list = await db('SELECT * FROM blacklist ORDER BY added_at DESC');
    const ids = list.map(u => u.user_id);
    const tickets = ids.length ? await db("SELECT owner_id, COUNT(*) AS n, SUM(status = 'open') AS open, MAX(created_at) AS last_at FROM tickets WHERE owner_id IN (?) AND deleted_at IS NULL GROUP BY owner_id", [ids]) : [];
    const of = new Map(tickets.map(t => [t.owner_id, t]));
    res.json(list.map(u => ({ ...u, kind: kindOf(u.user_id), tickets: Number(of.get(u.user_id)?.n || 0), open: Number(of.get(u.user_id)?.open || 0), last_ticket_at: of.get(u.user_id)?.last_at || null })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

// { userId | userIds | email, userTag, reason, duration } — « email »: an address nobody wrote from yet
router.post('/', async (req, res) => {
  try {
    const { userId, userIds, email, reason, duration } = req.body || {};
    let { userTag } = req.body || {}, ids;
    if (email !== undefined) {
      const { EMAIL_RE, ownerIdFor } = require('../../utils/emailTickets'), address = String(email).trim().toLowerCase();
      if (!EMAIL_RE.test(address) || address.length > 254) return res.status(400).json({ error: 'Adresse e-mail invalide' });
      // By e-mail and in the member space: the same person has one identity for each
      ids = [ownerIdFor(address), require('../../utils/webRequesters').webOwnerIdFor(address)];
      userTag = userTag || address.slice(0, 100);
    } else ids = [...new Set((Array.isArray(userIds) ? userIds : [userId]).filter(Boolean))];
    if (!ids.length || !userTag) return res.status(400).json({ error: 'userId et userTag requis' });
    if (ids.length > MAX_IDS || !ids.every(id => typeof id === 'string' && VALUE_RE.test(id))) return res.status(400).json({ error: 'userId invalide' });
    if (typeof userTag !== 'string' || userTag.length > 100) return res.status(400).json({ error: 'userTag invalide' });
    if (reason !== undefined && reason !== null && (typeof reason !== 'string' || reason.length > 500)) {
      return res.status(400).json({ error: 'La raison ne peut pas dépasser 500 caractères' });
    }

    let expiresAt = null;
    if (duration === 'keep') { // a block being changed keeps its end
      const now = await req.guildDb('SELECT expires_at FROM blacklist WHERE user_id IN (?) ORDER BY expires_at IS NULL DESC, expires_at DESC LIMIT 1', [ids]);
      expiresAt = now[0]?.expires_at || null;
    } else if (duration && duration !== 'permanent') {
      const days = Object.hasOwn(VALID_DURATIONS, duration) ? VALID_DURATIONS[duration] : null;
      if (!days) return res.status(400).json({ error: 'Durée invalide (1d, 7d, 30d, permanent)' });
      expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + days);
    }

    for (const id of ids) {
      await req.guildDb(
        `INSERT INTO blacklist (user_id, user_tag, reason, added_by_id, added_by_tag, expires_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE reason = VALUES(reason), added_by_id = VALUES(added_by_id),
           added_by_tag = VALUES(added_by_tag), added_at = NOW(), expires_at = VALUES(expires_at)`,
        [id, userTag, reason || null, req.session.user.id, req.session.user.username, expiresAt]
      );
      await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'blacklist_add', targetType: 'user', targetId: id,
        details: { user: userTag, reason: reason || null, duration: duration || 'permanent' } });
    }

    res.json({ ok: true, blocked: ids.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

router.delete('/:userId', async (req, res) => {
  if (!VALUE_RE.test(req.params.userId)) {
    return res.status(400).json({ error: 'userId invalide' });
  }
  try {
    const [row] = await req.guildDb('SELECT user_tag FROM blacklist WHERE user_id = ?', [req.params.userId]);
    await req.guildDb('DELETE FROM blacklist WHERE user_id = ?', [req.params.userId]);
    if (row) await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'blacklist_remove', targetType: 'user', targetId: req.params.userId, details: { user: row.user_tag } });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
