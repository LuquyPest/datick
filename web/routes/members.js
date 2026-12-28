// Personal data of a member on this server (GDPR): summary, JSON export, erasure. Founders only.
// Erasure removes the member's tickets (and everything attached: messages, transcripts, ratings,
// tags, scheduled messages), their messages and participation in other people's tickets, their
// blacklist entry and their pending conversations; journal entries are kept but anonymised.
// Other people's tickets are never deleted.
// v5.7: also the requesters by e-mail and on the web (mail:… / web:… identities), found from their
// address; the export covers every identity of the contact card.
const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { recordEvent, dashboardActor } = require('../../utils/audit');
const { broadcast } = require('../../utils/sse');

const SNOWFLAKE_RE = /^\d{17,20}$/;
const { VALUE_RE: MEMBER_RE, kindOf } = require('../../utils/requesterKinds');

router.use((req, res, next) => {
  if (!req.userIsFondateur) return res.status(403).json({ error: 'Réservé au fondateur' });
  next();
});
router.param('userId', (req, res, next, id) => (MEMBER_RE.test(id) ? next() : res.status(400).json({ error: 'Identifiant invalide (ID Discord ou adresse e-mail)' })));

// The other identities of the same contact card (Discord, e-mail, web)
async function siblings(db, userId) {
  const rows = await db('SELECT ci2.value FROM contact_identities ci JOIN contact_identities ci2 ON ci2.contact_id = ci.contact_id WHERE ci.value = ? AND ci2.value <> ?', [userId, userId]).catch(() => []);
  return rows.map(r => r.value).filter(v => MEMBER_RE.test(v));
}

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

async function collect(db, userId) {
  const tickets = await db('SELECT * FROM tickets WHERE owner_id = ? ORDER BY id', [userId]);
  const ids = tickets.map(t => t.id);
  const inIds = ids.length ? ids : [0];
  const [notes, ratings, transcripts, participations, otherMessages, blacklist, journal] = await Promise.all([
    db('SELECT id, ticket_id, author_id, author_tag, content, source, created_at FROM ticket_notes WHERE ticket_id IN (?) ORDER BY id', [inIds]),
    db('SELECT r.ticket_id, r.rating, r.comment, r.rated_at, f.note AS followup_note FROM ticket_ratings r LEFT JOIN rating_followups f ON f.rating_id = r.id WHERE r.owner_id = ?', [userId]),
    db('SELECT id, ticket_id, created_at, message_count, txt FROM transcript_snapshots WHERE ticket_id IN (?) ORDER BY id', [inIds]),
    db('SELECT p.ticket_id, t.subject, p.added_at FROM ticket_participants p JOIN tickets t ON t.id = p.ticket_id WHERE p.user_id = ? AND t.owner_id <> ?', [userId, userId]),
    db("SELECT n.id, n.ticket_id, n.content, n.created_at FROM ticket_notes n JOIN tickets t ON t.id = n.ticket_id WHERE n.author_id = ? AND n.source = 'user' AND t.owner_id <> ?", [userId, userId]),
    db('SELECT reason, added_at, expires_at FROM blacklist WHERE user_id = ?', [userId]),
    db('SELECT action, source, ticket_id, details, created_at FROM audit_log WHERE actor_id = ? OR target_id = ? ORDER BY id', [userId, userId]),
  ]);
  const staffNotes = await db('SELECT author_tag, content, created_at FROM member_notes WHERE member_id = ? ORDER BY id', [userId]).catch(() => []);
  const [profileRow] = await db('SELECT labels FROM member_profiles WHERE member_id = ?', [userId]).catch(() => []);
  // Contact card of this identity (utils/contacts.js): name, address and notes kept by the staff
  const [contact] = await db('SELECT c.display_name, c.email, c.notes, c.created_at FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id WHERE ci.value = ?', [userId]).catch(() => []);
  const calls = await db('SELECT direction, status, phone, caller_name, seconds, ticket_id, started_at FROM calls WHERE owner_id = ? ORDER BY id', [userId]);
  const objects = await db('SELECT t.name AS type, o.name, o.fields, o.created_at FROM contact_identities ci JOIN custom_objects o ON o.contact_id = ci.contact_id JOIN object_types t ON t.id = o.type_id WHERE ci.value = ?', [userId]);
  const ecoAlerts = await db('SELECT * FROM eco_alerts WHERE user_id = ?', [userId]).catch(() => []);
  // v14.3: what was exchanged with their address about other people's tickets, when they were the third party
  const Side = require('../../utils/sideConversations'), third = await Side.addressOf(db, userId);
  const sideConversations = third ? await Side.forAddress(db, third) : [];
  const { openTranscript } = require('../../utils/transcriptCrypto');
  return { tickets, notes, ratings, transcripts: transcripts.map(t => ({ ...t, txt: openTranscript(t.txt) })), participations, otherMessages, blacklist, journal, calls, objects, staffNotes, labels: profileRow?.labels || null, contact: contact || null, ecoAlerts, sideConversations };
}

// GET /api/members/:userId — what the server holds about this member
router.get('/:userId', async (req, res) => {
  const d = await collect(req.guildDb, req.params.userId);
  res.json({
    userId: req.params.userId,
    tickets: d.tickets.length, openTickets: d.tickets.filter(t => t.status === 'open').length,
    messages: d.notes.length + d.otherMessages.length, transcripts: d.transcripts.length,
    ratings: d.ratings.length, participations: d.participations.length,
    blacklisted: d.blacklist.length > 0, journalEntries: d.journal.length,
    tag: d.tickets[0]?.owner_tag || null,
  });
});

// GET /api/members/:userId/export — full JSON export (download)
router.get('/:userId/export', async (req, res) => {
  const data = await collect(req.guildDb, req.params.userId);
  // The other identities of the contact card, with what the space holds about each
  const others = {};
  for (const id of await siblings(req.guildDb, req.params.userId)) others[id] = await collect(req.guildDb, id);
  data.otherIdentities = others;
  await recordEvent(req.guildDb, { actor: dashboardActor(req), action: 'member_data_export', targetType: 'user', targetId: req.params.userId });
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="donnees-${req.params.userId.replace(':', '-')}.json"`);
  res.send(JSON.stringify({ exportedAt: new Date().toISOString(), guildId: req.guildId, userId: req.params.userId, ...data }, null, 2));
});

// DELETE /api/members/:userId — erase the member's data on this server. Body: { confirm: userId }
router.delete('/:userId', async (req, res) => {
  try {
  const userId = req.params.userId;
  if (req.body?.confirm !== userId) return res.status(400).json({ error: 'Confirmation requise : renvoyer l\'ID du membre dans « confirm »' });
  const staff = await req.guildDb("SELECT role FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [userId]);
  if (staff.length) return res.status(400).json({ error: 'Ce compte fait partie du staff : retire-le d\'abord depuis la page Équipe' });

  const db = req.guildDb;
  const tickets = await db('SELECT id, channel_id, status FROM tickets WHERE owner_id = ?', [userId]);
  const client = req.app.locals.client;

  // Open tickets: their Discord channel goes too
  for (const t of tickets.filter(x => x.status === 'open' && x.channel_id)) {
    const ch = await client?.channels.fetch(t.channel_id).catch(() => null);
    await ch?.delete('Suppression des données du membre (RGPD)').catch(() => null);
  }
  const counts = { tickets: tickets.length };
  // Calls already made to the webhooks keep their body 30 days: those about these tickets go (v12)
  if (tickets.length) await db('DELETE FROM webhook_deliveries WHERE ticket_id IN (?)', [tickets.map(t => t.id)]).catch(() => null);
  // Their files: those of their tickets, and those of their messages on other people's tickets (v12)
  counts.files = await (await require('../../utils/fileStore').filesOf(db, req.guildId,
    "a.ticket_id IN (?) OR a.note_id IN (SELECT id FROM ticket_notes WHERE author_id = ? AND source = 'user')", [tickets.length ? tickets.map(t => t.id) : [0], userId])).erase();
  // Translations of messages (v12.4): theirs, wherever they wrote
  const wrote = await db("SELECT DISTINCT ticket_id FROM ticket_notes WHERE author_id = ? AND source = 'user'", [userId]);
  await require('../../utils/aiTranslate').forget(req.guildId, [...new Set([...tickets.map(t => t.id), ...wrote.map(n => n.ticket_id)])]);
  counts.ticketsDeleted = tickets.length ? (await db('DELETE FROM tickets WHERE owner_id = ?', [userId])).affectedRows : 0;
  counts.messagesElsewhere = (await db("DELETE FROM ticket_notes WHERE author_id = ? AND source = 'user'", [userId])).affectedRows;
  counts.participations = (await db('DELETE FROM ticket_participants WHERE user_id = ?', [userId])).affectedRows;
  await db('DELETE FROM ticket_ratings WHERE owner_id = ?', [userId]);
  counts.calls = (await db('DELETE FROM calls WHERE owner_id = ?', [userId])).affectedRows; // v13
  // A requester by e-mail or on the web: their address, wherever the space kept it (#76) — address
  // book, copies on other people's tickets, quarantined mails; their survey requests
  if (!SNOWFLAKE_RE.test(userId)) {
    const [ec] = await db('SELECT address FROM email_contacts WHERE owner_id = ?', [userId]).catch(() => []);
    const [cc] = await db('SELECT c.email FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id WHERE ci.value = ?', [userId]).catch(() => []);
    const address = String(ec?.address || cc?.email || '').toLowerCase();
    // Only an address that is really this identity's (its hash gives back the identifier)
    const owns = address && [require('../../utils/emailTickets').ownerIdFor(address), require('../../utils/webRequesters').webOwnerIdFor(address)].includes(userId);
    // v14.3: what was exchanged with them as a third party, on other people's tickets
    const Side = require('../../utils/sideConversations'), third = await Side.addressOf(db, userId);
    if (third) {
      counts.sideConversations = await Side.eraseAddress(db, req.guildId, third);
      await db('DELETE FROM email_outbox WHERE to_address = ?', [third]);
    }
    await db('DELETE FROM email_contacts WHERE owner_id = ?', [userId]).catch(() => null);
    await db('DELETE FROM messaging_contacts WHERE owner_id = ?', [userId]).catch(() => null); // number or account of a messaging app (v12.4)
    if (owns) {
      counts.copies = (await db('DELETE FROM ticket_cc WHERE address = ?', [address]).catch(() => ({ affectedRows: 0 }))).affectedRows;
      counts.quarantined = (await db('DELETE FROM email_quarantine WHERE from_address = ?', [address]).catch(() => ({ affectedRows: 0 }))).affectedRows;
      // Messages sent to them, waiting or in the delivery history (v12)
      counts.outbox = (await db('DELETE FROM email_outbox WHERE to_address = ?', [address]).catch(() => ({ affectedRows: 0 }))).affectedRows;
    }
  }
  await db('DELETE FROM eco_alerts WHERE user_id = ?', [userId]).catch(() => null);
  await db('DELETE FROM survey_requests WHERE owner_id = ?', [userId]).catch(() => null);
  await db('DELETE FROM blacklist WHERE user_id = ?', [userId]);
  // Staff notes and labels about the member (profile)
  counts.profileNotes = (await db('DELETE FROM member_notes WHERE member_id = ?', [userId]).catch(() => ({ affectedRows: 0 }))).affectedRows;
  await db('DELETE FROM member_profiles WHERE member_id = ?', [userId]).catch(() => null);
  // The identity leaves its contact card; a card left without identity goes with it
  const [ident] = await db('SELECT contact_id FROM contact_identities WHERE value = ?', [userId]).catch(() => []);
  if (ident) {
    await db('DELETE FROM contact_identities WHERE value = ?', [userId]);
    const [{ n }] = await db('SELECT COUNT(*) AS n FROM contact_identities WHERE contact_id = ?', [ident.contact_id]);
    if (!Number(n)) await db('DELETE FROM contacts WHERE id = ?', [ident.contact_id]);
    else await db('UPDATE contacts SET seed = NULL WHERE id = ? AND seed = ?', [ident.contact_id, userId]);
    counts.contactRemoved = !Number(n);
  }
  // Through the chain of the journal (v12): the erasure leaves a signed mark
  counts.journalAnonymised = await require('../../utils/auditChain').redact(db, {
    // SET runs left to right: actor_tag must be rewritten before actor_id changes
    set: "actor_tag = IF(actor_id = ?, '[membre supprimé]', actor_tag), actor_id = IF(actor_id = ?, 'supprime', actor_id), target_id = IF(target_id = ?, NULL, target_id), details = NULL",
    setParams: [userId, userId, userId],
    where: 'actor_id = ? OR target_id = ?', params: [userId, userId],
  });

  // Pending DM conversations and remembered language
  try {
    const r = require('../../utils/redis').getRedis();
    const keys = [...await r.keys(`pending:*:${userId}`), `locale:${userId}`];
    if (keys.length) await r.del(...keys);
    for (const k of keys.filter(k => k.startsWith('pending:'))) await r.zrem('pending:expiry', k.slice('pending:'.length));
  } catch { /* Redis unavailable: states expire on their own */ }

  // Traceability without keeping the identifier: only a hash
  const ref = crypto.createHash('sha256').update(`${req.guildId}:${userId}`).digest('hex').slice(0, 16);
  await recordEvent(db, { actor: dashboardActor(req), action: 'member_data_delete', targetType: 'member', targetId: ref, details: counts });
  for (const t of tickets) broadcast('ticket', { id: t.id, deleted: true }, req.guildId);
  res.json({ ok: true, ...counts });
  } catch (err) {
    console.error('member data delete:', err);
    res.status(500).json({ error: 'Erreur serveur' });
  }
});

module.exports = router;
