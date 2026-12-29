// Live chat in the web widget (v7, conception/v7.md §3.7). When the space turned it on and someone
// of the staff is « available », the widget offers to chat: the visitor gives a name, an address and
// a first message, a ticket opens (from « web:<address> », like a widget ticket) and a chat session
// is returned — a random token the widget keeps. The visitor's messages reach the ticket like the
// member space's; the staff answers from the ticket view as usual and the widget picks the answers
// up every few seconds. While the visitor is there (seen less than 45 s ago) the answers are not
// also e-mailed; once they leave, everything goes on by e-mail as for any web ticket. The ticket
// keeps the whole conversation (its transcript).
//
// v23.2 (conception/v23-chat.md): the conversation is found again after a reload and from page to page
// until « Terminer » or the time chosen by the space (sessionOf ends a session not seen for that long).
// The chat is offered within the hours of a calendar, when one is chosen. What the visitor displayed is
// kept (read_note_id): an answer held back because they seemed to be there, and never displayed, leaves
// by e-mail once they are gone (runCatchUp), once only.
const crypto = require('crypto');

const ONLINE_MS = 45000;
const sha = s => crypto.createHash('sha256').update(String(s)).digest('hex');
const TOKEN_RE = /^[A-Za-z0-9_-]{30,60}$/;

async function enabled(db) {
  const [c] = await db('SELECT widget_chat FROM guild_config WHERE id = 1').catch(() => []);
  return Number(c?.widget_chat) === 1;
}
// Offered on the site: the widget in service, with the chat
async function inUse(db) {
  const [c] = await db('SELECT widget_enabled AS w, widget_chat AS c FROM guild_config WHERE id = 1').catch(() => []);
  return Number(c?.w) === 1 && Number(c?.c) === 1;
}
// The people who can answer now: « available » and not on holiday
async function peopleAvailable(db) {
  const [r] = await db("SELECT COUNT(*) AS n FROM dashboard_users WHERE role IN ('support', 'fondateur') AND availability = 'available' AND COALESCE(vacation_mode, 0) = 0").catch(() => [{ n: 0 }]);
  return Number(r?.n) || 0;
}
// Where the chat stands: { on, open, why: 'off' | 'hours' | 'nobody' | null, next (its next opening), people }
async function offer(db, now = Date.now()) {
  if (!(await enabled(db))) return { on: false, open: false, why: 'off', next: null, people: 0 };
  const people = await peopleAvailable(db);
  const [c] = await db('SELECT widget_chat_calendar_id AS id FROM guild_config WHERE id = 1').catch(() => []);
  const C = require('./calendars'), cal = await C.calendarOf(db, c?.id);
  if (cal && !C.isOpen(C.asCal(cal), now)) {
    const at = C.nextOpening(C.asCal(cal), now);
    return { on: true, open: false, why: 'hours', next: at ? new Date(at).toISOString() : null, timezone: cal.timezone, people };
  }
  return { on: true, open: people > 0, why: people > 0 ? null : 'nobody', next: null, people };
}
const available = async db => (await offer(db)).open;

// How long a conversation left without « Terminer » can be found again, in hours
const KEEP_HOURS = [1, 8, 24, 72], KEEP_DEFAULT = 24, MAX_DAYS = 7;
async function keepHours(db) {
  const [c] = await db('SELECT widget_chat_keep_hours AS h FROM guild_config WHERE id = 1').catch(() => []);
  return KEEP_HOURS.includes(Number(c?.h)) ? Number(c.h) : KEEP_DEFAULT;
}

async function startSession(db, ticketId, ownerId) {
  const token = crypto.randomBytes(30).toString('base64url');
  await db('INSERT INTO chat_sessions (token_hash, ticket_id, owner_id, last_seen_at) VALUES (?, ?, ?, NOW(3))', [sha(token), ticketId, ownerId]);
  return token;
}
// The session of a token (and its ticket), seen now. Left for too long: ended, like « Terminer »
async function sessionOf(db, token) {
  if (!TOKEN_RE.test(String(token || ''))) return null;
  const [s] = await db('SELECT s.*, t.status, t.owner_id AS ticket_owner, t.owner_tag FROM chat_sessions s JOIN tickets t ON t.id = s.ticket_id WHERE s.token_hash = ? AND t.deleted_at IS NULL', [sha(token)]);
  if (!s || s.ended_at) return null;
  if (Date.now() - new Date(s.last_seen_at).getTime() > await keepHours(db) * 3600e3 || Date.now() - new Date(s.created_at).getTime() > MAX_DAYS * 864e5) {
    await db('UPDATE chat_sessions SET ended_at = last_seen_at WHERE id = ? AND ended_at IS NULL', [s.id]);
    return null;
  }
  await db('UPDATE chat_sessions SET last_seen_at = NOW(3) WHERE id = ?', [s.id]);
  return s;
}
// true when this call is the one that ended it
async function endSession(db, id) { return Number((await db('UPDATE chat_sessions SET ended_at = NOW() WHERE id = ? AND ended_at IS NULL', [id])).affectedRows) > 0; }

// What the visitor displayed: a note of their ticket, never going back. true when it moved
async function markRead(db, session, noteId) {
  const id = Math.floor(Number(noteId));
  if (!(id > Number(session.read_note_id || 0))) return false;
  const [n] = await db("SELECT MAX(id) AS id FROM ticket_notes WHERE ticket_id = ? AND id <= ? AND source IN ('reply', 'scheduled')", [session.ticket_id, id]);
  if (!n?.id) return false;
  return Number((await db('UPDATE chat_sessions SET read_note_id = ? WHERE id = ? AND read_note_id < ?', [n.id, session.id, n.id])).affectedRows) > 0;
}

// « Someone is writing »: only a reply being written, a few seconds, without saying who
const typingKey = (guildId, ticketId) => `chattyping:${guildId}:${ticketId}`;
async function staffTyping(guildId, ticketId, on) {
  const redis = require('./redis').getRedis();
  await (on ? redis.set(typingKey(guildId, ticketId), '1', 'PX', 7000) : redis.del(typingKey(guildId, ticketId))).catch(() => null);
}
const isStaffTyping = async (guildId, ticketId) => !!(await require('./redis').getRedis().get(typingKey(guildId, ticketId)).catch(() => null));

// The conversation after a note id: the visitor's messages and the staff's answers (never notes)
async function messages(db, ticketId, after = 0) {
  const rows = await db(`SELECT id, source, author_tag, content, created_at FROM ticket_notes WHERE ticket_id = ? AND id > ? AND deleted_at IS NULL AND source IN ('user', 'reply', 'scheduled')
    ORDER BY id LIMIT 100`, [ticketId, Math.max(0, Number(after) || 0)]);
  return rows.map(r => ({ id: r.id, from: r.source === 'user' ? 'visitor' : 'staff', author: r.source === 'user' ? null : String(r.author_tag || '').replace(/ \(anonyme\)$/, '').replace(/^.* \(anonyme\)$/, 'Support'), text: r.content, at: r.created_at }));
}

// Is the visitor of this ticket in the chat right now? (utils/webRequesters.js skips the e-mail)
async function visitorOnline(db, ticketId) {
  if (!ticketId) return false;
  const [s] = await db('SELECT last_seen_at FROM chat_sessions WHERE ticket_id = ? AND ended_at IS NULL ORDER BY id DESC LIMIT 1', [ticketId]).catch(() => []);
  return !!s && Date.now() - new Date(s.last_seen_at).getTime() < ONLINE_MS;
}
// For the ticket view: a chat ticket, whether the visitor is there, and what they displayed
async function stateOf(db, ticketId) {
  const [s] = await db('SELECT last_seen_at, ended_at, read_note_id FROM chat_sessions WHERE ticket_id = ? ORDER BY id DESC LIMIT 1', [ticketId]).catch(() => []);
  if (!s) return null;
  const [n] = await db("SELECT MAX(id) AS id FROM ticket_notes WHERE ticket_id = ? AND source IN ('reply', 'scheduled') AND deleted_at IS NULL", [ticketId]).catch(() => []);
  return { online: !s.ended_at && Date.now() - new Date(s.last_seen_at).getTime() < ONLINE_MS, ended: !!s.ended_at, read: n?.id ? Number(s.read_note_id) >= Number(n.id) : null };
}

// ── The team's page « Chats du site » (web/routes/liveChats.js) ──
const LIVE = 's.ended_at IS NULL AND t.status = \'open\'';
// vis: utils/gradePermissions.js visibilityFilter on « t ». One line per ticket, its last session
async function listChats(db, vis, { days = 7 } = {}) {
  const keep = await keepHours(db);
  const rows = await db(`SELECT s.id, s.ticket_id, s.created_at, s.last_seen_at, s.ended_at, s.read_note_id, t.subject, t.owner_tag, t.status, t.priority, t.visibility_grade_id,
      (SELECT MIN(n.created_at) FROM ticket_notes n WHERE n.ticket_id = t.id AND n.source IN ('reply', 'scheduled') AND n.created_at >= s.created_at) AS answered_at,
      (SELECT MAX(n.id) FROM ticket_notes n WHERE n.ticket_id = t.id AND n.source IN ('reply', 'scheduled') AND n.deleted_at IS NULL) AS last_reply_id
    FROM chat_sessions s JOIN tickets t ON t.id = s.ticket_id
    WHERE s.id = (SELECT MAX(x.id) FROM chat_sessions x WHERE x.ticket_id = s.ticket_id) AND s.last_seen_at >= NOW() - INTERVAL ? DAY AND ${vis.sql}
    ORDER BY s.id DESC LIMIT 200`, [days, ...vis.params]);
  if (!rows.length) return [];
  const ids = rows.map(r => r.ticket_id);
  const notes = await db(`SELECT ticket_id, id, source, content, created_at FROM ticket_notes WHERE id IN (SELECT MAX(id) FROM ticket_notes WHERE ticket_id IN (?) AND deleted_at IS NULL AND source IN ('user', 'reply', 'scheduled') GROUP BY ticket_id)`, [ids]);
  // Since when they wait: their first message after the last answer
  const waits = await db(`SELECT n.ticket_id, MIN(n.created_at) AS at FROM ticket_notes n WHERE n.ticket_id IN (?) AND n.source = 'user' AND n.deleted_at IS NULL
      AND n.id > COALESCE((SELECT MAX(r.id) FROM ticket_notes r WHERE r.ticket_id = n.ticket_id AND r.source IN ('reply', 'scheduled') AND r.deleted_at IS NULL), 0) GROUP BY n.ticket_id`, [ids]);
  const who = await db('SELECT a.ticket_id, a.user_id AS id, COALESCE(u.username, a.user_id) AS name FROM ticket_assignees a LEFT JOIN dashboard_users u ON u.user_id = a.user_id WHERE a.ticket_id IN (?) ORDER BY a.assigned_at', [ids]);
  const { CONFIDENTIAL } = require('./gradePermissions'), now = Date.now();
  return rows.map(r => {
    const n = notes.find(x => x.ticket_id === r.ticket_id), seen = new Date(r.last_seen_at).getTime(), hidden = r.visibility_grade_id === CONFIDENTIAL;
    const ended = !!r.ended_at || r.status !== 'open' || now - seen > keep * 3600e3, online = !ended && now - seen < ONLINE_MS;
    const waiting = !ended && waits.find(x => x.ticket_id === r.ticket_id)?.at || null;
    return { ticketId: r.ticket_id, subject: r.subject, name: r.owner_tag, startedAt: r.created_at, lastSeenAt: r.last_seen_at, online, ended, waitingSince: waiting,
      state: ended ? 'ended' : !online ? 'gone' : waiting ? 'waiting' : 'talking',
      firstAnswerSeconds: r.answered_at ? Math.max(0, Math.round((new Date(r.answered_at) - new Date(r.created_at)) / 1000)) : null,
      read: r.last_reply_id ? Number(r.read_note_id) >= Number(r.last_reply_id) : null,
      last: n ? { from: n.source === 'user' ? 'visitor' : 'staff', text: hidden ? null : String(n.content || '').replace(/\s+/g, ' ').trim().slice(0, 160), at: n.created_at } : null,
      assignees: who.filter(x => x.ticket_id === r.ticket_id).map(({ id, name }) => ({ id, name })) };
  });
}
// How many visitors are there and wait for an answer, for the menu
async function waitingCount(db, vis) {
  const [r] = await db(`SELECT COUNT(DISTINCT t.id) AS n FROM chat_sessions s JOIN tickets t ON t.id = s.ticket_id WHERE ${LIVE} AND s.last_seen_at >= NOW(3) - INTERVAL ${ONLINE_MS / 1000} SECOND AND ${vis.sql}
    AND (SELECT n.source FROM ticket_notes n WHERE n.ticket_id = t.id AND n.deleted_at IS NULL AND n.source IN ('user', 'reply', 'scheduled') ORDER BY n.id DESC LIMIT 1) = 'user'`, vis.params);
  return Number(r?.n) || 0;
}
// Told to the pages open on this ticket, and to the team's page (sent only to who may see the ticket)
const tell = (guildId, ticketId, what) => require('./sse').broadcast('chat', { ticketId: Number(ticketId), what }, guildId);

// ── The answers the visitor never displayed ──
// Held back while they were there (utils/webRequesters.js marks them « chat-… » in reply_refs), not
// displayed since, the visitor gone: one e-mail with them all. mailed_note_id is moved first, in one
// statement: two servers at the same moment send it once; the e-mail refused, it is given back and tried again
// later and later (anybody may type a wrong address on the site: the mail server is not asked every minute)
const RETRY_MIN = [2, 5, 15, 60, 180, 360, 720, 1440];
const HELD = `(n.reply_refs LIKE '%"messageId":"chat-%' OR (n.source = 'scheduled' AND n.created_at <= s.last_seen_at + INTERVAL ${ONLINE_MS / 1000} SECOND))`;
async function catchUp(db, guildId, client, now = new Date()) {
  const gone = new Date(now.getTime() - ONLINE_MS), old = new Date(now.getTime() - 2 * 864e5);
  const sessions = await db(`SELECT s.id, s.ticket_id, s.owner_id, s.read_note_id, s.mailed_note_id FROM chat_sessions s JOIN tickets t ON t.id = s.ticket_id
    WHERE t.deleted_at IS NULL AND s.last_seen_at >= ? AND (s.last_seen_at < ? OR s.ended_at IS NOT NULL)
      AND EXISTS (SELECT 1 FROM ticket_notes n WHERE n.ticket_id = s.ticket_id AND n.id > GREATEST(s.read_note_id, s.mailed_note_id) AND n.created_at >= s.created_at AND n.deleted_at IS NULL AND n.source IN ('reply', 'scheduled') AND ${HELD}) LIMIT 100`, [old, gone]);
  let sent = 0;
  for (const s of sessions) {
    const notes = await db(`SELECT n.id, n.content FROM ticket_notes n JOIN chat_sessions s ON s.id = ? WHERE n.ticket_id = s.ticket_id AND n.id > ? AND n.created_at >= s.created_at AND n.deleted_at IS NULL AND n.source IN ('reply', 'scheduled') AND ${HELD} ORDER BY n.id LIMIT 50`,
      [s.id, Math.max(Number(s.read_note_id), Number(s.mailed_note_id))]);
    if (!notes.length) continue;
    const last = notes[notes.length - 1].id, redis = require('./redis').getRedis(), key = `chatmail:${guildId}:${s.id}:${last}`;
    const [tries, next] = String(await redis.get(key).catch(() => null) || '0:0').split(':').map(Number);
    if (now.getTime() < next) continue;
    if (!Number((await db('UPDATE chat_sessions SET mailed_note_id = ? WHERE id = ? AND mailed_note_id = ? AND read_note_id = ?', [last, s.id, s.mailed_note_id, s.read_note_id])).affectedRows)) continue;
    const { sendToMember, t } = require('./i18n');
    const r = await sendToMember(client, s.owner_id, guildId, () => ({ content: `${t('widget.chatMissed')}\n\n${notes.map(n => n.content).join('\n\n')}` }), { ticketId: s.ticket_id }).catch(() => null);
    if (r?.email) { sent++; continue; }
    await redis.set(key, `${tries + 1}:${now.getTime() + RETRY_MIN[Math.min(tries, RETRY_MIN.length - 1)] * 60000}`, 'EX', 3 * 86400).catch(() => null);
    await db('UPDATE chat_sessions SET mailed_note_id = ? WHERE id = ? AND mailed_note_id = ?', [s.mailed_note_id, s.id, last]);
  }
  return sent;
}
async function runCatchUp(client) {
  const { getTenantDb } = require('./tenantDb');
  for (const { guild_id } of await require('./guildScan').getActiveGuilds().catch(() => [])) {
    await catchUp(getTenantDb(guild_id), guild_id, client).catch(err => require('./logger').error('Chat du site', { guildId: guild_id, err: err.message }));
  }
}

module.exports = { ONLINE_MS, KEEP_HOURS, KEEP_DEFAULT, enabled, inUse, available, offer, peopleAvailable, keepHours, startSession, sessionOf, endSession, markRead, staffTyping, isStaffTyping, messages, visitorOnline, stateOf, listChats, waitingCount, tell, catchUp, runCatchUp };
