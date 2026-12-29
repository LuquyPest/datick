// Personal data of a member on this server (GDPR): summary, JSON export, erasure. Founders only.
// Erasure removes the member's tickets (and everything attached: messages, transcripts, ratings,
// tags, scheduled messages), their messages and participation in other people's tickets, their
// blacklist entry and their pending conversations; journal entries are kept but anonymised.
// Other people's tickets are never deleted.
// v5.7: also the requesters by e-mail and on the web (mail:… / web:… identities), found from their
// address; the export covers every identity of the contact card.
const express = require('express');
const router = express.Router();
const { recordEvent, dashboardActor } = require('../../utils/audit');
const Data = require('../../utils/memberData');

const { VALUE_RE: MEMBER_RE, kindOf } = require('../../utils/requesterKinds');

router.use((req, res, next) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  next();
});
router.param('userId', (req, res, next, id) => (MEMBER_RE.test(id) ? next() : res.status(400).json({ error: 'Identifiant invalide (ID Discord ou adresse e-mail)' })));

// GET /api/members/resolve?email=… — the identities of a requester known by this address
router.get('/resolve', async (req, res, next) => {
  try {
    const email = String(req.query.email || '').trim().toLowerCase();
    const phone = email.replace(/[\s.-]/g, '').replace(/^00/, '+');
    if (/^\+\d{7,15}$/.test(phone)) { // someone who writes by WhatsApp, Telegram or SMS (v12.4)
      const ids = [];
      for (const { owner_id: id } of await req.guildDb('SELECT owner_id FROM messaging_contacts WHERE phone = ?', [phone])) {
        const [t] = await req.guildDb('SELECT COUNT(*) AS n FROM tickets WHERE owner_id = ?', [id]);
        ids.push({ id, kind: kindOf(id), tickets: Number(t.n) });
      }
      return res.json({ ids });
    }
    if (!require('../../utils/emailTickets').EMAIL_RE.test(email) || email.length > 254) return res.status(400).json({ error: 'Adresse e-mail invalide' });
    const db = req.guildDb;
    const cand = new Set([require('../../utils/emailTickets').ownerIdFor(email), require('../../utils/webRequesters').webOwnerIdFor(email)]);
    for (const c of await db('SELECT ci.value FROM contacts c JOIN contact_identities ci ON ci.contact_id = c.id WHERE c.email = ?', [email]).catch(() => [])) cand.add(c.value);
    const ids = [];
    for (const id of cand) {
      if (!MEMBER_RE.test(id)) continue;
      const [t] = await db('SELECT COUNT(*) AS n FROM tickets WHERE owner_id = ?', [id]);
      const [ci] = await db('SELECT 1 AS x FROM contact_identities WHERE value = ?', [id]).catch(() => []);
      const third = !Number(t.n) && !ci && id.startsWith('mail:') && await require('../../utils/sideConversations').addressOf(db, id); // v14.3
      if (Number(t.n) || ci || third) ids.push({ id, kind: kindOf(id), tickets: Number(t.n) });
    }
    res.json({ ids });
  } catch (err) { next(err); }
});

// GET /api/members/search?q=… — contacts by name (or address), with what each of their identities holds (v16.5)
router.get('/search', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    if (q.length < 2) return res.json({ people: [] });
    const db = req.guildDb, like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
    await require('../../utils/contacts').sync(db);
    const found = await db(`SELECT c.id, c.display_name AS name, c.email FROM contacts c
      WHERE EXISTS (SELECT 1 FROM contact_identities i WHERE i.contact_id = c.id) AND (c.display_name LIKE ? OR c.email LIKE ? OR c.id IN (SELECT contact_id FROM contact_identities WHERE label LIKE ?))
      ORDER BY c.display_name LIKE ? DESC, c.display_name, c.id LIMIT 10`, [like, like, like, like.slice(1)]);
    if (!found.length) return res.json({ people: [] });
    const ids = await db('SELECT i.contact_id, i.value AS id, (SELECT COUNT(*) FROM tickets t WHERE t.owner_id = i.value) AS tickets FROM contact_identities i WHERE i.contact_id IN (?) ORDER BY tickets DESC, i.value', [found.map(c => c.id)]);
    res.json({ people: found.map(c => ({ ...c, identities: ids.filter(i => i.contact_id === c.id).map(i => ({ id: i.id, kind: kindOf(i.id), tickets: Number(i.tickets) })) })) });
  } catch (err) { next(err); }
});

// GET /api/members/:userId — what the server holds about this member
router.get('/:userId', async (req, res) => res.json(await Data.summary(req.guildDb, req.params.userId)));

// GET /api/members/:userId/export — full JSON export (download)
router.get('/:userId/export', async (req, res) => {
  const data = await Data.exportOf(req.guildDb, req.guildId, req.params.userId);
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'member_data_export', targetType: 'user', targetId: req.params.userId });
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="donnees-${req.params.userId.replace(':', '-')}.json"`);
  res.send(JSON.stringify(data, null, 2));
});

// DELETE /api/members/:userId — erase the member's data on this server. Body: { confirm: userId }
router.delete('/:userId', async (req, res) => {
  try {
    const userId = req.params.userId;
    if (req.body?.confirm !== userId) return res.status(400).json({ error: 'Confirmation requise : renvoyer l\'ID du membre dans « confirm »' });
    if (await Data.isStaff(req.guildDb, userId)) return res.status(400).json({ error: 'Ce compte fait partie du staff : retire-le d\'abord depuis la page Équipe' });
    const counts = await Data.erase(req.guildDb, req.guildId, userId, { client: req.app.locals.client, actor: dashboardActor(req) });
    res.json({ ok: true, ...counts });
  } catch (err) {
    console.error('member data delete:', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
