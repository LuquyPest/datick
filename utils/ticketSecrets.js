// Secrets of a ticket (v12, ROADMAP 4.10), table ticket_secrets. Values are encrypted with the key of the
// instance (utils/secretBox.js) and never written anywhere else. Three kinds:
//   masked  — a secret found in a message (utils/secretScan.js) and taken out of it: the staff who may
//             answer reads it here, each reading is in the journal;
//   share   — a value the staff gives through a link that opens once: erased when it is opened;
//   request — a link through which the requester gives a value, once; then read like a masked one.
// The link is /secret#sec_<space>_<64 hex>: the token stays in the fragment (never in a server log), only
// its hash is stored, and opening takes a click, so the preview of a chat or a mail filter opens nothing.
const crypto = require('crypto');
const scan = require('./secretScan');
const { seal, open } = require('./secretBox');
const { recordEvent } = require('./audit');
const { broadcast } = require('./sse');
const closed = require('./closedLinks');

const MODES = ['off', 'warn', 'mask'];
const HOURS = [1, 24, 72, 168];
const VALUE_MAX = 4000;
const LABEL_MAX = 100;
const LIVE_MAX = 50; // links waiting on one ticket
const KEEP_DAYS = 30; // masked or received values: erased that long after the ticket is closed
const TOKEN_RE = /^sec_(\d{17,20})_([a-f0-9]{64})$/;
const LIVE = 'used_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()';

const hash = token => crypto.createHash('sha256').update(token).digest('hex');
const fail = (error, status = 400) => ({ error, status });
const tagOf = actor => String(actor?.tag || actor?.username || actor?.id || '').slice(0, 100);
const changed = (guildId, ticketId) => { if (guildId) broadcast('secret', { ticketId }, guildId); };

async function mode(db) {
  const [c] = await db('SELECT secret_mode FROM guild_config WHERE id = 1').catch(() => []);
  return MODES.includes(c?.secret_mode) ? c.secret_mode : 'warn';
}

function linkUrl(token) {
  const { config } = require('./config');
  let base = '';
  try { base = new URL('/', config.dashboard?.discordCallbackUrl || config.webServerBaseUrl).origin; } catch { /* relative link */ }
  return `${base}/secret#${token}`;
}

// ── Masking ──

// Encrypted first: a value that cannot be kept is never taken out of the message
function hide(text) {
  const { text: masked, secrets } = scan.mask(text);
  if (!secrets.length) return { text, sealed: [] };
  try { return { text: masked, sealed: secrets.map(s => ({ type: s.type, value: seal(s.value) })) }; }
  catch (err) { console.error('secrets: masquage impossible', err.message); return { text, sealed: [] }; }
}

// A message that arrives, or the subject of a ticket: masked when the space asks for it
async function hideOnArrival(db, ...texts) {
  const on = texts.some(t => typeof t === 'string' && scan.detect(t).length) && await mode(db) === 'mask';
  return texts.map(t => (on && typeof t === 'string' ? hide(t) : { text: t, sealed: [] }));
}

async function keep(db, { ticketId, noteId = null, sideMessageId = null, sealed, author = null }) {
  for (const s of sealed || []) {
    await db("INSERT INTO ticket_secrets (ticket_id, note_id, side_message_id, kind, type, value_enc, created_by, created_by_tag) VALUES (?, ?, ?, 'masked', ?, ?, ?, ?)",
      [ticketId, noteId, sideMessageId, s.type, s.value, author ? String(author.id).slice(0, 32) : null, author ? tagOf(author) : null]);
  }
  if (sealed?.length) await recordEvent(db, { actor: null, action: 'secret_mask', ticketId, details: { count: sealed.length, types: [...new Set(sealed.map(s => s.type))] } });
}

// Among these, the values the note does not hold yet
async function notKept(db, noteId, sealed) {
  const rows = await db("SELECT value_enc FROM ticket_secrets WHERE note_id = ? AND kind = 'masked' AND value_enc IS NOT NULL", [noteId]);
  const held = new Set(rows.map(r => open(r.value_enc)));
  return sealed.filter(s => !held.has(open(s.value)));
}

// What a note shows about its masked secrets
const shapeHidden = r => ({ id: r.id, note_id: r.note_id, type: r.type, readable: !!Number(r.readable) });
async function hiddenOf(db, ticketId, noteId = null) {
  const rows = await db(`SELECT id, note_id, type, value_enc IS NOT NULL AS readable FROM ticket_secrets WHERE ticket_id = ? AND kind = 'masked'${noteId ? ' AND note_id = ?' : ''} ORDER BY id`,
    noteId ? [ticketId, noteId] : [ticketId]).catch(() => []);
  return rows.map(shapeHidden);
}

// A message already there, at the request of the staff: taken out of the message, of its previous
// versions, of the journal and of the copies the bot posted. What people wrote themselves on Discord, and
// the e-mails already sent, stay where they are: `elsewhere` says so.
async function maskNote({ db, client, guildId, ticket, note, actor }) {
  const found = scan.mask(note.content);
  const { parseJsonField } = require('./jsonField');
  const history = parseJsonField(note.edit_history, []) || [];
  const old = history.map(h => scan.mask(String(h?.content ?? '')));
  const values = [...new Set([...found.secrets, ...old.flatMap(o => o.secrets)].map(s => s.value))];
  if (!values.length) return fail('Aucun secret reconnu dans ce message');
  const sealed = found.secrets.map(s => ({ type: s.type, value: seal(s.value) }));
  // Only if the message did not change meanwhile: two clicks keep one copy of the value
  const r = await db('UPDATE ticket_notes SET content = ?, edit_history = ? WHERE id = ? AND content = ?',
    [found.text, history.length ? JSON.stringify(history.map((h, i) => ({ ...h, content: old[i].text }))) : note.edit_history == null ? null : JSON.stringify(history), note.id, note.content]);
  if (!r.affectedRows) return fail('Ce message vient d\'être modifié : recharge la page', 409);
  await keep(db, { ticketId: ticket.id, noteId: note.id, sealed, author: actor });
  await forgetInJournal(db, ticket.id, values);
  const copies = await require('./replyEdits').maskCopies({ client, ticket, note, values }).catch(() => ({ done: 0, left: 1 }));
  await recordEvent(db, { actor, action: 'secret_mask_manual', ticketId: ticket.id, details: { note: note.id, types: scan.typesOf(note.content) } });
  const [n] = await db('SELECT id, author_id, author_tag, content, source, created_at, edited_at, edit_history, deleted_at, pinned_at, pinned_by_tag FROM ticket_notes WHERE id = ?', [note.id]);
  const hidden = await hiddenOf(db, ticket.id, note.id);
  broadcast('note_update', { ticketId: ticket.id, note: { ...n, edit_history: parseJsonField(n.edit_history, null), hidden } }, guildId);
  return { ok: true, masked: values.length, copies, elsewhere: copies.left > 0 };
}

// Excerpts of the journal written before recordEvent left the secrets out
async function forgetInJournal(db, ticketId, values) {
  for (const v of values) {
    const like = `%${JSON.stringify(v).slice(1, -1).replace(/[\\%_]/g, '\\$&')}%`;
    await require('./auditChain').redact(db, { set: 'details = NULL', where: 'ticket_id = ? AND details LIKE ?', params: [ticketId, like] }).catch(err => console.error('secrets: journal', err.message));
  }
}

// ── Links ──

async function createLink({ db, guildId, ticket, kind, value = null, label = '', hours = 24, type = null, actor }) {
  const name = typeof label === 'string' ? label.replace(/\s+/g, ' ').trim() : '';
  if (name.length > LABEL_MAX) return fail(`Nom du secret trop long (${LABEL_MAX} caractères au plus)`);
  if (name && scan.detect(name).length) return fail('Le nom du secret contient un secret : écris-le dans la valeur');
  if (kind === 'request' && !name) return fail('Dis ce que tu demandes (par exemple : mot de passe du routeur)');
  if (kind === 'share' && (typeof value !== 'string' || !value.trim())) return fail('Écris le secret à partager');
  if (kind === 'share' && value.length > VALUE_MAX) return fail(`Secret trop long (${VALUE_MAX} caractères au plus)`);
  const h = Number(hours);
  if (!HOURS.includes(h)) return fail('Durée du lien inconnue');
  const [{ n }] = await db(`SELECT COUNT(*) AS n FROM ticket_secrets WHERE ticket_id = ? AND kind <> 'masked' AND ${LIVE}`, [ticket.id]);
  if (Number(n) >= LIVE_MAX) return fail(`${LIVE_MAX} liens en attente au plus sur un ticket`);
  const token = `sec_${guildId}_${crypto.randomBytes(32).toString('hex')}`;
  const r = await db(`INSERT INTO ticket_secrets (ticket_id, kind, type, label, value_enc, token_hash, expires_at, created_by, created_by_tag)
    VALUES (?, ?, ?, ?, ?, ?, DATE_ADD(NOW(), INTERVAL ? HOUR), ?, ?)`,
  [ticket.id, kind, type, name || null, kind === 'share' ? seal(value) : null, hash(token), h, String(actor.id).slice(0, 32), tagOf(actor)]);
  await recordEvent(db, { actor, action: kind === 'share' ? 'secret_share' : 'secret_request', ticketId: ticket.id, targetType: 'secret', targetId: r.insertId, details: { ...(name ? { label: name } : {}), hours: h } });
  changed(guildId, ticket.id);
  return { id: Number(r.insertId), url: linkUrl(token), token };
}

// Token → { db, guildId, space, row, ticket } while the link still works, else null. A suspended space, a
// ticket in the trash or anonymised close their links.
async function findByToken(token) {
  const m = TOKEN_RE.exec(String(token || ''));
  if (!m) return null;
  const { globalQuery } = require('./globalDb');
  const [g] = await globalQuery("SELECT guild_id, guild_name FROM guilds WHERE guild_id = ? AND status = 'active'", [m[1]]);
  if (!g) return null;
  const db = require('./tenantDb').getTenantDb(g.guild_id);
  const [row] = await db(`SELECT * FROM ticket_secrets WHERE token_hash = ? AND ${LIVE}`, [hash(token)]);
  if (!row) return null;
  const [ticket] = await db('SELECT * FROM tickets WHERE id = ? AND deleted_at IS NULL AND anonymized_at IS NULL', [row.ticket_id]);
  return ticket ? { db, guildId: g.guild_id, space: g.guild_name, row, ticket } : null;
}

// v22.5: why a link no longer works, for whoever holds it → { reason, again } or null. The row keeps its
// fingerprint: only the attempt that gave a value is written beside (utils/closedLinks.js)
async function whyGone(token, attempt) {
  const m = TOKEN_RE.exec(String(token || ''));
  if (!m || !(await require('./guildScan').getActiveGuilds()).some(g => g.guild_id === m[1])) return null;
  const db = require('./tenantDb').getTenantDb(m[1]);
  const [r] = await db('SELECT used_at, revoked_at, expires_at <= NOW() AS expired FROM ticket_secrets WHERE token_hash = ?', [hash(token)]).catch(() => []);
  if (!r) return null;
  if (r.used_at) return { reason: 'used', again: !!(await closed.why(db, hash(token), 'secret', attempt))?.again };
  return r.revoked_at ? { reason: 'revoked', again: false } : Number(r.expired) ? { reason: 'expired', again: false } : null;
}

// The value leaves the base when it is opened. The network may cut before it is read: for two minutes the
// page that opened it, and only that page (its attempt), may ask for it again. Encrypted, in Redis.
const AGAIN_S = 120, againKey = (token, attempt) => `secretagain:${hash(token)}:${closed.mark(attempt)}`;
const readAgain = async (token, attempt) => {
  const kept = closed.mark(attempt) && await require('./redis').getRedis().get(againKey(token, attempt)).catch(() => null);
  return kept ? open(kept) : null;
};

const byLink = { id: 'link', tag: 'Lien à usage unique', source: 'portal' };

// Opens a share: the row is claimed and emptied in one statement, so two people opening at the same
// moment cannot both read it
async function openShare(found, ip = null, { token = null, attempt = null } = {}) {
  const { db, guildId, row } = found;
  if (row.kind !== 'share' || !row.value_enc) return null;
  const value = open(row.value_enc);
  const r = await db(`UPDATE ticket_secrets SET used_at = NOW(), value_enc = NULL WHERE id = ? AND ${LIVE}`, [row.id]);
  if (!r.affectedRows) return null;
  if (token && closed.mark(attempt)) await require('./redis').getRedis().set(againKey(token, attempt), row.value_enc, 'EX', AGAIN_S).catch(() => null);
  await recordEvent(db, { actor: byLink, action: 'secret_open', ticketId: row.ticket_id, targetType: 'secret', targetId: row.id, details: { ...(row.label ? { label: row.label } : {}), ip } });
  changed(guildId, row.ticket_id);
  return { value };
}

// The requester gives what was asked. The ticket gets a message of theirs saying so (never the value):
// the colleagues are told, the deadlines and the rules go on as after any answer.
async function give(found, value, { client = null, ip = null, attempt = null } = {}) {
  const { db, guildId, row, ticket } = found;
  if (row.kind !== 'request') return null;
  const r = await db(`UPDATE ticket_secrets SET used_at = NOW(), value_enc = ? WHERE id = ? AND ${LIVE}`, [seal(value), row.id]);
  if (!r.affectedRows) return null;
  await closed.keep(db, row.token_hash, 'secret', 'used', attempt);
  await recordEvent(db, { actor: byLink, action: 'secret_given', ticketId: ticket.id, targetType: 'secret', targetId: row.id, details: { label: row.label, ip } });
  if (ticket.status === 'open') {
    const tm = require('./ticketManager').createManager(db, client, guildId);
    const owner = { id: ticket.owner_id, tag: ticket.owner_tag, username: ticket.owner_tag };
    await tm.relayToTicket(ticket, owner, `🔒 ${row.label}`, []).catch(err => console.error('secrets: message du ticket', ticket.id, err.message));
  }
  changed(guildId, ticket.id);
  return { ok: true };
}

// ── Staff side ──

const stateOf = r => (r.revoked_at ? 'revoked' : r.kind === 'masked' ? (Number(r.readable) ? 'kept' : 'erased')
  : r.used_at ? (r.kind === 'share' ? 'opened' : Number(r.readable) ? 'received' : 'erased') : Number(r.expired) ? 'expired' : 'waiting');

async function list(db, ticketId) {
  const rows = await db(`SELECT id, note_id, kind, type, label, value_enc IS NOT NULL AS readable, created_by_tag, created_at, expires_at, expires_at <= NOW() AS expired, used_at, revoked_at
    FROM ticket_secrets WHERE ticket_id = ? ORDER BY id DESC LIMIT 200`, [ticketId]);
  return rows.map(r => ({
    id: r.id, noteId: r.note_id, kind: r.kind, type: r.type, label: r.label, state: stateOf(r),
    // What was shared is never read again by the staff, not even by its author
    readable: r.kind !== 'share' && !!Number(r.readable) && !r.revoked_at,
    by: r.created_by_tag, createdAt: r.created_at, expiresAt: r.expires_at, usedAt: r.used_at,
  }));
}

async function reveal(db, { ticket, id, actor }) {
  const [r] = await db("SELECT * FROM ticket_secrets WHERE id = ? AND ticket_id = ? AND kind <> 'share'", [id, ticket.id]);
  if (!r?.value_enc || r.revoked_at) return fail('Ce secret n\'est plus lisible', 404);
  const value = open(r.value_enc);
  await recordEvent(db, { actor, action: 'secret_read', ticketId: ticket.id, targetType: 'secret', targetId: r.id, details: r.label ? { label: r.label } : { type: r.type } });
  return { value };
}

// Erases the value and closes the link
async function erase(db, { guildId, ticket, id, actor }) {
  const r = await db("UPDATE ticket_secrets SET value_enc = NULL, revoked_at = IF(kind = 'masked' OR used_at IS NOT NULL, revoked_at, NOW()) WHERE id = ? AND ticket_id = ? AND revoked_at IS NULL AND (value_enc IS NOT NULL OR (kind <> 'masked' AND used_at IS NULL))", [id, ticket.id]);
  if (!r.affectedRows) return fail('Ce secret est déjà effacé', 404);
  await recordEvent(db, { actor, action: 'secret_erase', ticketId: ticket.id, targetType: 'secret', targetId: id });
  changed(guildId, ticket.id);
  return { ok: true };
}

// ── Before the staff sends a message ──

// body.secrets: 'link' (a reply: each secret becomes a link that opens once), 'mask' (a note: taken out
// and kept aside) or 'send' (as it is). Without it, 409 with what was recognised, nothing is sent.
// → { content, sealed } or null when the answer was sent.
async function guardOutgoing(req, res, ticket, content, { internal = false } = {}) {
  const r = await checkOutgoing({ db: req.guildDb, guildId: req.guildId, ticket, content, choice: req.body?.secrets, internal, actor: require('./audit').dashboardActor(req) });
  if (!r.error) return r;
  res.status(r.status).json({ error: r.error, ...(r.secret ? { secret: r.secret } : {}) });
  return null;
}
// The same without a request (v23, utils/ticketActions.js) → { content, sealed } or { status, error, secret? }
async function checkOutgoing({ db, guildId, ticket, content, choice, internal = false, actor }) {
  const types = scan.typesOf(content);
  if (!types.length || choice === 'send' || await mode(db) === 'off') return { content, sealed: [] };
  if (choice === 'mask' && internal) { const h = hide(content); return { content: h.text, sealed: h.sealed }; }
  if (choice === 'link' && !internal) {
    const found = scan.mask(content).secrets;
    // Counted before any link is made
    const length = content.length - found.reduce((n, s) => n + s.value.length, 0) + found.length * (linkUrl('').length + 90);
    if (length > 2000) return fail('Contenu trop long (max 2000)');
    const links = new Map();
    for (const s of found) {
      if (links.has(s.value)) continue;
      const made = await createLink({ db, guildId, ticket, kind: 'share', value: s.value, type: s.type, hours: HOURS.at(-1), actor });
      if (made.error) return made;
      links.set(s.value, made.url);
    }
    return { content: scan.replaceSecrets(content, v => links.get(v)), sealed: [] };
  }
  return { status: 409, error: 'Ce message semble contenir un secret : recharge la page pour choisir quoi en faire', secret: { types } };
}

// ── Nightly ──

// Links nobody opened, and what was kept aside for tickets closed long ago
async function purge(db) {
  const links = await db("UPDATE ticket_secrets SET value_enc = NULL WHERE kind = 'share' AND value_enc IS NOT NULL AND expires_at <= NOW()");
  const kept = await db("UPDATE ticket_secrets s JOIN tickets t ON t.id = s.ticket_id SET s.value_enc = NULL WHERE s.kind <> 'share' AND s.value_enc IS NOT NULL AND t.status = 'closed' AND t.closed_at < DATE_SUB(NOW(), INTERVAL ? DAY)", [KEEP_DAYS]);
  return (links.affectedRows || 0) + (kept.affectedRows || 0);
}

module.exports = { MODES, HOURS, VALUE_MAX, LABEL_MAX, KEEP_DAYS, mode, hide, hideOnArrival, keep, notKept, hiddenOf, maskNote, createLink, findByToken, whyGone, readAgain, openShare, give, list, reveal, erase, guardOutgoing, checkOutgoing, purge };
