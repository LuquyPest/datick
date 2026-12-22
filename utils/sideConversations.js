// Side conversations of a ticket (v14.3): the staff writes by e-mail to somebody outside the ticket — a
// supplier, a carrier, another department — in a thread of its own. The requester never sees it: nothing
// of it is written in ticket_notes, its files are for the staff only, and its e-mails carry their own mark
// ([~id-token] in the subject, <side-id.token…> in the Message-ID), never the ticket's.
//
// An answer is taken only with the right token AND from the address written to; anything else follows the
// usual way of an incoming e-mail (utils/emailTickets.js). Like copies, never on a confidential ticket.
// Tables: side_conversations, side_messages; files: email_attachments.side_message_id.
const crypto = require('crypto');
const { config } = require('./config');
const { recordEvent } = require('./audit');
const { broadcast, sendToUser } = require('./sse');
const { canUserSeeTicket } = require('./gradePermissions');

const MAX_PER_TICKET = 20;
const MESSAGE_MAX = 8000;
const SUBJECT_MAX = 150;
const FILES_MAX = 10;
const FILES_BYTES = 15 * 1024 * 1024;
const PER_HOUR = 100; // messages of one space
const CONFIDENTIAL = -1;
const EMAIL_RE = /^[^\s@<>"',;]{1,64}@[^\s@<>"',;]{1,253}\.[^\s@<>"',;]{1,63}$/;
const norm = a => String(a || '').trim().toLowerCase();
const line = (v, max) => String(v ?? '').replace(/[\s<>"]+/g, ' ').trim().slice(0, max);
const fail = (error, status = 400) => ({ error, status });
const tagOf = a => String(a?.username || a?.tag || a?.id || '').slice(0, 100);

// ── The mark of a thread ──
const tokenFor = (guildId, id) => crypto.createHmac('sha256', config.dashboard?.sessionSecret || 'ticketbot').update(`side:${guildId}:${id}`).digest('hex').slice(0, 12);
const subjectTag = (guildId, id) => `[~${id}-${tokenFor(guildId, id)}]`;
function threadId(guildId, mail) {
  const hay = [mail.subject, mail.inReplyTo, ...(Array.isArray(mail.references) ? mail.references : [mail.references])].filter(Boolean).join(' ');
  for (const m of hay.matchAll(/(?:\[~|<side-)(\d{1,9})[-.]([0-9a-f]{12})/g)) {
    if (crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(tokenFor(guildId, Number(m[1]))))) return Number(m[1]);
  }
  return null;
}

// ── Reading ──
async function settings(db) {
  const email = require('./emailTickets');
  const s = await email.emailSettings(db, { withSecrets: true });
  return s?.enabled ? s : null;
}
// Why a ticket has no side conversation: 'confidential', 'email' (no mailbox), or null
async function blockedBy(db, ticket) {
  if (ticket.visibility_grade_id === CONFIDENTIAL) return 'confidential';
  return await settings(db) ? null : 'email';
}

async function list(db, ticket, { userId = null, viewer = { founder: true } } = {}) {
  const convs = await db('SELECT id, subject, address, name, status, unread, created_by_tag, created_at, last_at FROM side_conversations WHERE ticket_id = ? ORDER BY last_at DESC, id DESC', [ticket.id]);
  const ids = convs.map(c => c.id);
  const [messages, files, hidden] = ids.length ? await Promise.all([
    // What became of an e-mail: its row in the outbox, kept 30 days (none left: it went)
    db(`SELECT m.id, m.side_id, m.direction, m.author_tag, m.content, m.sent_files, m.created_at,
        (SELECT o.status FROM email_outbox o WHERE o.ticket_id = c.ticket_id AND o.message_id = m.message_id ORDER BY o.id DESC LIMIT 1) AS delivery,
        (SELECT o.last_error FROM email_outbox o WHERE o.ticket_id = c.ticket_id AND o.message_id = m.message_id ORDER BY o.id DESC LIMIT 1) AS delivery_error
      FROM side_messages m JOIN side_conversations c ON c.id = m.side_id WHERE m.side_id IN (?) ORDER BY m.id`, [ids]),
    db(`SELECT a.id, a.side_message_id, a.filename, a.content_type, a.size, a.access, a.access_grade_ids FROM email_attachments a
      JOIN side_messages m ON m.id = a.side_message_id WHERE m.side_id IN (?) ORDER BY a.id`, [ids]),
    db(`SELECT s.id, s.side_message_id, s.type, s.value_enc IS NOT NULL AS readable FROM ticket_secrets s
      JOIN side_messages m ON m.id = s.side_message_id WHERE m.side_id IN (?) ORDER BY s.id`, [ids]),
  ]) : [[], [], []];
  const { canSeeFile } = require('./fieldAccess');
  const { parseJsonField } = require('./jsonField');
  const shape = m => ({
    id: m.id, direction: m.direction, author: m.author_tag, content: m.content, createdAt: m.created_at,
    delivery: m.direction === 'out' ? (['failed', 'bounced', 'pending', 'cancelled'].includes(m.delivery) ? m.delivery : 'sent') : null,
    deliveryError: m.direction === 'out' && ['failed', 'bounced', 'pending'].includes(m.delivery) ? m.delivery_error : null,
    sentFiles: parseJsonField(m.sent_files, []) || [],
    files: files.filter(f => f.side_message_id === m.id && canSeeFile(f, viewer)).map(f => ({ id: f.id, filename: f.filename, type: f.content_type, size: Number(f.size) })),
    hidden: hidden.filter(h => h.side_message_id === m.id).map(h => ({ id: h.id, type: h.type, readable: !!Number(h.readable) })),
  });
  // The addresses this person already wrote to, to choose from
  const known = userId ? await db('SELECT address, MAX(name) AS name FROM side_conversations WHERE created_by = ? GROUP BY address ORDER BY MAX(id) DESC LIMIT 30', [String(userId)]) : [];
  return {
    blocked: await blockedBy(db, ticket),
    conversations: convs.map(c => ({
      id: c.id, subject: c.subject, address: c.address, name: c.name, status: c.status, unread: Number(c.unread),
      by: c.created_by_tag, createdAt: c.created_at, lastAt: c.last_at, messages: messages.filter(m => m.side_id === c.id).map(shape),
    })),
    known,
  };
}
// For the tab of the ticket: how many, and how many answers nobody read
async function counts(db, ticketId) {
  const [r] = await db('SELECT COUNT(*) AS total, COALESCE(SUM(unread), 0) AS unread FROM side_conversations WHERE ticket_id = ?', [ticketId]);
  return { total: Number(r.total), unread: Number(r.unread) };
}
async function find(db, ticketId, id) {
  const [c] = await db('SELECT * FROM side_conversations WHERE id = ? AND ticket_id = ?', [Number(id) || 0, ticketId]);
  return c || null;
}

// ── Writing ──
function cleanMessage(v) {
  const text = typeof v === 'string' ? v.replace(/\r\n/g, '\n').trim() : '';
  if (!text) return fail('Écris un message');
  return text.length > MESSAGE_MAX ? fail(`Message trop long (${MESSAGE_MAX} caractères au plus)`) : { value: text };
}
// Who can be written to: not the requester nor their copies (they would read the thread), nor the support itself
async function cleanAddress(db, ticket, v) {
  const address = norm(v);
  if (!EMAIL_RE.test(address) || address.length > 254) return fail('Adresse e-mail invalide');
  const cc = require('./ticketCc');
  const [owner] = await db('SELECT address FROM email_contacts WHERE owner_id = ?', [ticket.owner_id]);
  const [card] = await db('SELECT c.email FROM contact_identities i JOIN contacts c ON c.id = i.contact_id WHERE i.value = ?', [ticket.owner_id]);
  const { ownerIdFor } = require('./emailTickets'), { webOwnerIdFor } = require('./webRequesters');
  if ([norm(owner?.address), norm(card?.email)].includes(address) || [ownerIdFor(address), webOwnerIdFor(address)].includes(ticket.owner_id)) return fail('C\'est l\'adresse du demandeur : réponds-lui dans la conversation');
  if (await cc.isCc(db, ticket.id, address)) return fail('Cette personne est en copie du ticket : elle lit déjà la conversation');
  if ((await cc.ourAddresses(db)).has(address)) return fail('C\'est une adresse du support');
  return { value: address };
}
// Files of the ticket to send along: only those the person may open → { value: [{ filename, content }] }
async function pickFiles(db, guildId, ticket, ids, viewer) {
  if (ids === undefined || ids === null) return { value: [] };
  if (!Array.isArray(ids) || ids.length > FILES_MAX) return fail(`${FILES_MAX} fichiers au plus par message`);
  const { canSeeFile } = require('./fieldAccess');
  const out = [];
  let bytes = 0;
  for (const id of new Set(ids.map(Number))) {
    const f = Number.isInteger(id) && id > 0 ? await require('./emailAttachments').fileFor(db, guildId, ticket.id, id) : null;
    if (!f || !canSeeFile(f.row, viewer)) return fail('Fichier introuvable', 404);
    bytes += Number(f.row.size) || 0;
    if (bytes > FILES_BYTES) return fail('Fichiers trop volumineux : 15 Mo au plus par message');
    out.push({ filename: f.row.filename, content: await require('fs').promises.readFile(f.file) });
  }
  return { value: out };
}
const mayWrite = async (db, guildId, ticket) => {
  if (ticket.status !== 'open') return fail('Ticket fermé');
  const why = await blockedBy(db, ticket);
  if (why === 'confidential') return fail('Un ticket confidentiel n\'a pas de conversation avec un tiers');
  if (why) return fail('Règle d\'abord la boîte e-mail de l\'espace (Paramètres → Intégrations)');
  if (!(await require('./rateLimit').allowBurst(`side:${guildId}`, PER_HOUR, 3600 * 1000))) return fail('Trop de messages envoyés à des tiers : réessaie dans une heure', 429);
  return null;
};

// The message is written first, then sent: a refused e-mail stays in the thread, marked as such
async function deliver({ db, client, guildId, conv, content, files, actor }) {
  const email = require('./emailTickets');
  const s = await settings(db);
  const messageId = `<side-${conv.id}.${tokenFor(guildId, conv.id)}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}@${String(s.address).split('@')[1] || 'localhost'}>`;
  const { insertId } = await db("INSERT INTO side_messages (side_id, direction, author_id, author_tag, content, message_id, sent_files) VALUES (?, 'out', ?, ?, ?, ?, ?)",
    [conv.id, String(actor.id), tagOf(actor), content, messageId, files.length ? JSON.stringify(files.map(f => f.filename)) : null]);
  const { text, html } = await require('./i18n').inMemberLang(email.ownerIdFor(conv.address), guildId, client, async () => email.renderPayload(content,
    await email.emailLook(db, guildId, s, { id: actor.id }, { footer: require('./i18n').t('side.footer') })));
  const msg = {
    from: s.display_name ? { name: s.display_name, address: s.address } : s.address,
    to: conv.name ? { name: conv.name, address: conv.address } : conv.address,
    subject: `${subjectTag(guildId, conv.id)} ${conv.subject}`,
    text, html, attachments: files, messageId,
    ...(conv.last_message_id ? { inReplyTo: conv.last_message_id, references: [conv.last_message_id] } : {}),
    headers: { 'X-Loop': s.address }, // our own mark (utils/mailFilter.js)
  };
  const r = await require('./emailOutbox').send(db, msg, { ticketId: conv.ticket_id, transportOf: () => email.smtpTransport(s) });
  if (r.failed || r.queued) await db('UPDATE email_settings SET last_error = ? WHERE id = 1', [`Envoi${r.queued ? ' (nouvel essai prévu)' : ''} : ${r.error}`.slice(0, 300)]);
  await db("UPDATE side_conversations SET last_message_id = ?, last_at = NOW(), status = 'open', unread = 0 WHERE id = ?", [messageId, conv.id]);
  broadcast('side', { ticketId: conv.ticket_id, sideId: conv.id }, guildId);
  return { ok: true, id: conv.id, messageId: Number(insertId), delivery: r.failed ? 'failed' : r.queued ? 'pending' : 'sent' };
}

// input: { address, name, subject, message, fileIds }
async function start({ db, client, guildId, ticket, input = {}, actor, viewer }) {
  const no = await mayWrite(db, guildId, ticket);
  if (no) return no;
  const address = await cleanAddress(db, ticket, input.address), message = cleanMessage(input.message), files = await pickFiles(db, guildId, ticket, input.fileIds, viewer);
  const bad = [address, message, files].find(x => x.error);
  if (bad) return bad;
  const subject = line(input.subject, SUBJECT_MAX);
  if (!subject) return fail('Donne un objet à l\'e-mail');
  const [n] = await db('SELECT COUNT(*) AS n FROM side_conversations WHERE ticket_id = ?', [ticket.id]);
  if (Number(n.n) >= MAX_PER_TICKET) return fail(`${MAX_PER_TICKET} conversations avec un tiers au plus par ticket`);
  const conv = { ticket_id: ticket.id, address: address.value, name: line(input.name, 100) || null, subject, last_message_id: null };
  conv.id = Number((await db('INSERT INTO side_conversations (ticket_id, subject, address, name, created_by, created_by_tag) VALUES (?, ?, ?, ?, ?, ?)',
    [ticket.id, subject, conv.address, conv.name, String(actor.id), tagOf(actor)])).insertId);
  const r = await deliver({ db, client, guildId, conv, content: message.value, files: files.value, actor });
  await recordEvent(db, { actor, action: 'side_conversation', ticketId: ticket.id, targetType: 'side', targetId: conv.id, details: { step: 'start', address: conv.address, subject } });
  return r;
}

async function reply({ db, client, guildId, ticket, conv, input = {}, actor, viewer }) {
  const no = await mayWrite(db, guildId, ticket);
  if (no) return no;
  // The requester may have been given this address since: their copies would then read the thread
  const address = await cleanAddress(db, ticket, conv.address), message = cleanMessage(input.message), files = await pickFiles(db, guildId, ticket, input.fileIds, viewer);
  const bad = [address, message, files].find(x => x.error);
  if (bad) return bad;
  const r = await deliver({ db, client, guildId, conv, content: message.value, files: files.value, actor });
  await recordEvent(db, { actor, action: 'side_conversation', ticketId: ticket.id, targetType: 'side', targetId: conv.id, details: { step: 'reply', address: conv.address } });
  return r;
}

async function setStatus({ db, guildId, conv, status, actor }) {
  if (!['open', 'closed'].includes(status)) return fail('État inconnu');
  const r = await db('UPDATE side_conversations SET status = ?, unread = 0 WHERE id = ? AND status <> ?', [status, conv.id, status]);
  if (r.affectedRows) {
    await recordEvent(db, { actor, action: 'side_conversation', ticketId: conv.ticket_id, targetType: 'side', targetId: conv.id, details: { step: status === 'closed' ? 'close' : 'reopen', address: conv.address } });
    broadcast('side', { ticketId: conv.ticket_id, sideId: conv.id }, guildId);
  }
  return { ok: true };
}
async function markRead({ db, guildId, conv }) {
  const r = await db('UPDATE side_conversations SET unread = 0 WHERE id = ? AND unread > 0', [conv.id]);
  if (r.affectedRows) broadcast('side', { ticketId: conv.ticket_id, sideId: conv.id }, guildId);
  return { ok: true };
}

// ── An incoming e-mail ──
// → null when it is not an answer to one of these threads. Taken even when the ticket is closed since: the
// people in charge are told, and the thread opens again.
async function receive({ db, guildId, mail, settings: s, address }) {
  const id = threadId(guildId, mail);
  if (!id) return null;
  const [conv] = await db('SELECT c.* FROM side_conversations c JOIN tickets t ON t.id = c.ticket_id WHERE c.id = ? AND c.address = ? AND t.deleted_at IS NULL', [id, address]);
  if (!conv) return null;
  const attach = require('./emailAttachments'), secrets = require('./ticketSecrets');
  const decisions = await attach.decide(db, await attach.pickFiles(db, mail), s, guildId);
  const refused = decisions.filter(d => !d.keep).map(d => d.line);
  let messageId;
  try {
    const [safe] = await secrets.hideOnArrival(db, [require('./emailTickets').newText(mail), ...refused].filter(Boolean).join('\n') || '*[aucun texte]*');
    const author = line(mail.from?.value?.[0]?.name, 100) || conv.name || address;
    messageId = Number((await db("INSERT INTO side_messages (side_id, direction, author_id, author_tag, content, message_id) VALUES (?, 'in', NULL, ?, ?, ?)",
      [conv.id, author.slice(0, 100), safe.text, String(mail.messageId || '').slice(0, 255) || null])).insertId);
    await secrets.keep(db, { ticketId: conv.ticket_id, sideMessageId: messageId, sealed: safe.sealed });
  } catch (err) { await attach.cancel(guildId, decisions); throw err; }
  // Files for the staff only: neither the requester nor a guest sees them
  await attach.store(db, guildId, conv.ticket_id, null, decisions, { sideMessageId: messageId }).catch(err => console.error('tiers: pièces jointes', guildId, err.message));
  await db("UPDATE side_conversations SET unread = unread + 1, last_at = NOW(), status = 'open', last_message_id = COALESCE(?, last_message_id) WHERE id = ?", [String(mail.messageId || '').slice(0, 255) || null, conv.id]);
  await recordEvent(db, { actor: { id: 'side', tag: address.slice(0, 100), source: 'system' }, action: 'side_conversation', ticketId: conv.ticket_id, targetType: 'side', targetId: conv.id, details: { step: 'answer', address } });
  broadcast('side', { ticketId: conv.ticket_id, sideId: conv.id, answer: true }, guildId);
  await tell(db, guildId, conv);
  return { ticketId: conv.ticket_id, created: false, side: conv.id };
}
// The people of the ticket, and who started the thread
async function tell(db, guildId, conv) {
  const [ticket] = await db('SELECT * FROM tickets WHERE id = ?', [conv.ticket_id]);
  const ids = new Set([conv.created_by, ...(await db('SELECT user_id FROM ticket_assignees WHERE ticket_id = ?', [conv.ticket_id])).map(a => a.user_id)].filter(Boolean).map(String));
  for (const uid of ids) {
    if (!(await canUserSeeTicket(db, uid, ticket).catch(() => false))) continue;
    sendToUser(guildId, uid, 'followed', { ticketId: ticket.id, kind: 'side', title: 'Réponse d\'un tiers', body: `#${ticket.id} · ${conv.name || conv.address}` });
  }
}

// ── Personal data ──
// Everything exchanged with this address, for the export and the erasure of a person
const forAddress = (db, address) => db(`SELECT c.ticket_id, c.subject, c.name, m.direction, m.author_tag, m.content, m.created_at FROM side_conversations c
  JOIN side_messages m ON m.side_id = c.id WHERE c.address = ? ORDER BY m.id`, [address]);
// The address behind an identity by e-mail or on the web (a hash of it), when it was written to here
async function addressOf(db, ownerId) {
  if (!/^(mail|web):/.test(String(ownerId))) return null;
  const { ownerIdFor } = require('./emailTickets'), { webOwnerIdFor } = require('./webRequesters');
  return (await db('SELECT DISTINCT address FROM side_conversations')).map(r => r.address).find(a => [ownerIdFor(a), webOwnerIdFor(a)].includes(ownerId)) || null;
}
async function eraseAddress(db, guildId, address) {
  await (await require('./fileStore').filesOf(db, guildId, 'a.side_message_id IN (SELECT m.id FROM side_messages m JOIN side_conversations c ON c.id = m.side_id WHERE c.address = ?)', [address])).erase();
  await db('DELETE s FROM ticket_secrets s JOIN side_messages m ON m.id = s.side_message_id JOIN side_conversations c ON c.id = m.side_id WHERE c.address = ?', [address]);
  return (await db('DELETE FROM side_conversations WHERE address = ?', [address])).affectedRows;
}

module.exports = { MAX_PER_TICKET, MESSAGE_MAX, tokenFor, subjectTag, threadId, list, counts, find, start, reply, setStatus, markRead, receive, forAddress, addressOf, eraseAddress };
