// What a space holds about a person, and its erasure (GDPR). Written for the page « Données d'une
// personne » (web/routes/members.js) and, since v23.5, for the requests of people about their data
// (utils/privacyRequests.js): the same gestures, whoever starts them. Rights are checked by the routes.
const crypto = require('crypto');
const { recordEvent } = require('./audit');
const { broadcast } = require('./sse');
const { VALUE_RE: MEMBER_RE } = require('./requesterKinds');

const SNOWFLAKE_RE = /^\d{17,20}$/;
const refOf = (guildId, userId) => crypto.createHash('sha256').update(`${guildId}:${userId}`).digest('hex').slice(0, 16);

// The other identities of the same contact card (Discord, e-mail, web)
async function siblings(db, userId) {
  const rows = await db('SELECT ci2.value FROM contact_identities ci JOIN contact_identities ci2 ON ci2.contact_id = ci.contact_id WHERE ci.value = ? AND ci2.value <> ?', [userId, userId]).catch(() => []);
  return rows.map(r => r.value).filter(v => MEMBER_RE.test(v));
}

// The e-mail address of this identity, only when it is really its own (its hash gives back the identifier)
async function addressOf(db, userId) {
  if (SNOWFLAKE_RE.test(userId)) return null;
  const [ec] = await db('SELECT address FROM email_contacts WHERE owner_id = ?', [userId]).catch(() => []);
  const [cc] = await db('SELECT c.email FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id WHERE ci.value = ?', [userId]).catch(() => []);
  const address = String(ec?.address || cc?.email || '').toLowerCase();
  return address && [require('./emailTickets').ownerIdFor(address), require('./webRequesters').webOwnerIdFor(address)].includes(userId) ? address : null;
}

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
  const Side = require('./sideConversations'), third = await Side.addressOf(db, userId);
  const sideConversations = third ? await Side.forAddress(db, third) : [];
  // v23.5: their subscription to the status page
  const address = await addressOf(db, userId);
  const [statusSubscription] = address ? await db('SELECT email, lang, component_ids, confirmed_at, created_at FROM status_subscribers WHERE email = ?', [address]) : [];
  const { openTranscript } = require('./transcriptCrypto');
  return { tickets, notes, ratings, transcripts: transcripts.map(t => ({ ...t, txt: openTranscript(t.txt) })), participations, otherMessages, blacklist, journal, calls, objects, staffNotes, labels: profileRow?.labels || null, contact: contact || null, ecoAlerts, sideConversations, statusSubscription: statusSubscription || null };
}

// The figures of what is held, without its content
async function summary(db, userId) {
  const d = await collect(db, userId);
  return {
    userId,
    tickets: d.tickets.length, openTickets: d.tickets.filter(t => t.status === 'open').length,
    messages: d.notes.length + d.otherMessages.length, transcripts: d.transcripts.length,
    ratings: d.ratings.length, participations: d.participations.length,
    blacklisted: d.blacklist.length > 0, journalEntries: d.journal.length,
    tag: d.tickets[0]?.owner_tag || null,
  };
}

// The whole export: this identity, and the others of the same contact card
async function exportOf(db, guildId, userId) {
  const data = await collect(db, userId);
  data.privacyRequests = await require('./privacyRequests').exportFor(db, userId); // v23.5
  const others = {};
  for (const id of await siblings(db, userId)) others[id] = { ...await collect(db, id), privacyRequests: await require('./privacyRequests').exportFor(db, id) };
  data.otherIdentities = others;
  return { exportedAt: new Date().toISOString(), guildId, userId, ...data };
}

const isStaff = async (db, userId) => (await db("SELECT role FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [userId])).length > 0;

// Erases one identity: its tickets and all they hold, its messages elsewhere, its files, its calls, its card.
// Other people's tickets are never deleted. → the counts
async function erase(db, guildId, userId, { client, actor }) {
  const tickets = await db('SELECT id, channel_id, status FROM tickets WHERE owner_id = ?', [userId]);

  // Open tickets: their Discord channel goes too
  for (const t of tickets.filter(x => x.status === 'open' && x.channel_id)) {
    const ch = await client?.channels.fetch(t.channel_id).catch(() => null);
    await ch?.delete('Suppression des données du membre (RGPD)').catch(() => null);
  }
  const counts = { tickets: tickets.length };
  // Calls already made to the webhooks keep their body 30 days: those about these tickets go (v12)
  if (tickets.length) await db('DELETE FROM webhook_deliveries WHERE ticket_id IN (?)', [tickets.map(t => t.id)]).catch(() => null);
  // Their files: those of their tickets, and those of their messages on other people's tickets (v12)
  counts.files = await (await require('./fileStore').filesOf(db, guildId,
    "a.ticket_id IN (?) OR a.note_id IN (SELECT id FROM ticket_notes WHERE author_id = ? AND source = 'user')", [tickets.length ? tickets.map(t => t.id) : [0], userId])).erase();
  // Translations of messages (v12.4): theirs, wherever they wrote
  const wrote = await db("SELECT DISTINCT ticket_id FROM ticket_notes WHERE author_id = ? AND source = 'user'", [userId]);
  await require('./aiTranslate').forget(guildId, [...new Set([...tickets.map(t => t.id), ...wrote.map(n => n.ticket_id)])]);
  counts.ticketsDeleted = tickets.length ? (await db('DELETE FROM tickets WHERE owner_id = ?', [userId])).affectedRows : 0;
  counts.messagesElsewhere = (await db("DELETE FROM ticket_notes WHERE author_id = ? AND source = 'user'", [userId])).affectedRows;
  counts.participations = (await db('DELETE FROM ticket_participants WHERE user_id = ?', [userId])).affectedRows;
  await db('DELETE FROM ticket_ratings WHERE owner_id = ?', [userId]);
  counts.calls = (await db('DELETE FROM calls WHERE owner_id = ?', [userId])).affectedRows; // v13
  // A requester by e-mail or on the web: their address, wherever the space kept it (#76) — address
  // book, copies on other people's tickets, quarantined mails; their survey requests
  if (!SNOWFLAKE_RE.test(userId)) {
    const address = await addressOf(db, userId);
    // v14.3: what was exchanged with them as a third party, on other people's tickets
    const Side = require('./sideConversations'), third = await Side.addressOf(db, userId);
    if (third) {
      counts.sideConversations = await Side.eraseAddress(db, guildId, third);
      await db('DELETE FROM email_outbox WHERE to_address = ?', [third]);
    }
    await db('DELETE FROM email_contacts WHERE owner_id = ?', [userId]).catch(() => null);
    await db('DELETE FROM messaging_contacts WHERE owner_id = ?', [userId]).catch(() => null); // number or account of a messaging app (v12.4)
    if (address) {
      counts.statusSubscription = (await db('DELETE FROM status_subscribers WHERE email = ?', [address])).affectedRows; // v23.5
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
  counts.journalAnonymised = await require('./auditChain').redact(db, {
    // SET runs left to right: actor_tag must be rewritten before actor_id changes
    set: "actor_tag = IF(actor_id = ?, '[membre supprimé]', actor_tag), actor_id = IF(actor_id = ?, 'supprime', actor_id), target_id = IF(target_id = ?, NULL, target_id), details = NULL",
    setParams: [userId, userId, userId],
    where: 'actor_id = ? OR target_id = ?', params: [userId, userId],
  });

  // Pending DM conversations and remembered language
  try {
    const r = require('./redis').getRedis();
    const keys = [...await r.keys(`pending:*:${userId}`), `locale:${userId}`];
    if (keys.length) await r.del(...keys);
    for (const k of keys.filter(k => k.startsWith('pending:'))) await r.zrem('pending:expiry', k.slice('pending:'.length));
  } catch { /* Redis unavailable: states expire on their own */ }

  // Traceability without keeping the identifier: only a hash
  const ref = refOf(guildId, userId);
  // The requests this person made about their data keep their dates and nothing of the person (v23.5)
  await require('./privacyRequests').forget(db, [userId], ref);
  await recordEvent(db, { actor, action: 'member_data_delete', targetType: 'member', targetId: ref, details: counts });
  for (const t of tickets) broadcast('ticket', { id: t.id, deleted: true }, guildId);
  return counts;
}

module.exports = { MEMBER_RE, refOf, siblings, collect, summary, exportOf, isStaff, erase };
