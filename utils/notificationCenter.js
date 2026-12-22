// Notification centre (v12, ROADMAP 3.4, conception/v12.md §3.24).
// Every personal notification of the dashboard goes through utils/sse.js sendToUser: the ones
// listed in PERSISTED are kept here (staff_notifications), read or unread, 90 days. The dashboard
// loads them at start, marks them read, groups them by ticket and shows the history.
// Do not disturb: until a time, or daily quiet hours in the person's time zone. While it is on,
// nothing interrupts (no toast, no browser push, no Discord DM, no SMS); everything still lands in
// the centre, and e-mails stay as set in the profile.
// Digest: once a day or once a week (Monday), at the chosen hour, an e-mail with what is still
// unread since the previous digest.
const logger = require('./logger');
const { parseJsonField } = require('./jsonField');

const PERSISTED = new Set(['mention', 'approval', 'reminder', 'low_rating', 'followed', 'assigned']);
const RETENTION_DAYS = 90;
const MAX_PER_USER = 2000;
const PAGE = 30;
const DIGESTS = ['off', 'daily', 'weekly'];
const DIGEST_MAX = 50;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DEFAULTS = { dndUntil: null, quietStart: null, quietEnd: null, timezone: 'Europe/Paris', digest: 'off', digestHour: 8, lang: 'fr' };

const validTz = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } };
const toDate = v => (v ? new Date(v) : null);

// Local wall clock of a time zone: { hhmm: 'HH:MM', hour, weekday (1 = Monday … 7) }
function localClock(now, tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
    .formatToParts(now).map(p => [p.type, p.value]));
  const hour = Number(parts.hour) % 24;
  return { hhmm: `${String(hour).padStart(2, '0')}:${parts.minute}`, hour, weekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday) + 1 };
}

// ── Settings ──
const shapeSettings = r => (r ? {
  dndUntil: r.dnd_until ? toDate(r.dnd_until).toISOString() : null,
  quietStart: r.quiet_start || null, quietEnd: r.quiet_end || null,
  timezone: r.timezone || DEFAULTS.timezone, digest: DIGESTS.includes(r.digest) ? r.digest : 'off',
  digestHour: Number(r.digest_hour) || 0, lang: r.lang || 'fr',
} : { ...DEFAULTS });

async function settingsOf(db, userId) {
  const [row] = await db('SELECT * FROM staff_notification_settings WHERE user_id = ?', [String(userId)]).catch(() => []);
  return shapeSettings(row);
}

function cleanSettings(input, now = new Date()) {
  const b = input && typeof input === 'object' ? input : {};
  let dndUntil = null;
  if (b.dndUntil) {
    const d = new Date(b.dndUntil);
    if (Number.isNaN(d.getTime())) return { error: 'Date de fin invalide' };
    if (d.getTime() - now.getTime() > 30 * 86400 * 1000) return { error: 'Ne pas déranger dure 30 jours au plus' };
    dndUntil = d > now ? d : null;
  }
  const quietStart = b.quietStart || null, quietEnd = b.quietEnd || null;
  if (!!quietStart !== !!quietEnd) return { error: 'Indique le début et la fin des heures calmes' };
  if (quietStart && (!HHMM.test(quietStart) || !HHMM.test(quietEnd))) return { error: 'Heure invalide (HH:MM)' };
  if (quietStart && quietStart === quietEnd) return { error: 'Le début et la fin des heures calmes sont identiques' };
  const timezone = b.timezone ? String(b.timezone).slice(0, 64) : DEFAULTS.timezone;
  if (!validTz(timezone)) return { error: 'Fuseau horaire inconnu' };
  const digest = b.digest || 'off';
  if (!DIGESTS.includes(digest)) return { error: 'Fréquence du résumé inconnue' };
  const digestHour = b.digestHour === undefined ? DEFAULTS.digestHour : Number(b.digestHour);
  if (!Number.isInteger(digestHour) || digestHour < 0 || digestHour > 23) return { error: 'Heure du résumé invalide' };
  const { LANGS } = require('./i18n');
  const lang = LANGS.includes(b.lang) ? b.lang : 'fr';
  return { value: { dndUntil, quietStart, quietEnd, timezone, digest, digestHour, lang } };
}

async function saveSettings(db, userId, input) {
  const r = cleanSettings(input);
  if (r.error) return r;
  const v = r.value;
  await db(`INSERT INTO staff_notification_settings (user_id, dnd_until, quiet_start, quiet_end, timezone, digest, digest_hour, lang) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE dnd_until = VALUES(dnd_until), quiet_start = VALUES(quiet_start), quiet_end = VALUES(quiet_end), timezone = VALUES(timezone),
      digest = VALUES(digest), digest_hour = VALUES(digest_hour), lang = VALUES(lang)`,
  [String(userId), v.dndUntil, v.quietStart, v.quietEnd, v.timezone, v.digest, v.digestHour, v.lang]);
  return { value: await settingsOf(db, userId) };
}

// Is this person not to be disturbed now? (settings as given by settingsOf)
function quietNow(s, now = new Date()) {
  if (!s) return false;
  if (s.dndUntil && new Date(s.dndUntil) > now) return true;
  if (s.quietStart && s.quietEnd) {
    const { hhmm } = localClock(now, validTz(s.timezone) ? s.timezone : DEFAULTS.timezone);
    return s.quietStart < s.quietEnd ? (hhmm >= s.quietStart && hhmm < s.quietEnd) : (hhmm >= s.quietStart || hhmm < s.quietEnd);
  }
  return false;
}
async function isQuiet(db, userId, now = new Date()) {
  return quietNow(await settingsOf(db, userId), now);
}

// ── Notifications ──
// Keeps one; returns { id, quiet, at } (null when it cannot be kept: the live event still goes)
async function store(guildId, userId, event, data) {
  if (!guildId || !userId || !PERSISTED.has(event)) return null;
  try {
    const db = require('./tenantDb').getTenantDb(guildId);
    const quiet = await isQuiet(db, userId);
    const ticketId = Number.isInteger(Number(data?.ticketId)) && data?.ticketId ? Number(data.ticketId) : null;
    const { insertId } = await db('INSERT INTO staff_notifications (user_id, event, kind, ticket_id, data, quiet) VALUES (?, ?, ?, ?, ?, ?)',
      [String(userId), event, data?.kind ? String(data.kind).slice(0, 32) : null, ticketId, JSON.stringify(data || {}), quiet ? 1 : 0]);
    return { id: Number(insertId), quiet, at: new Date().toISOString() };
  } catch (err) {
    logger.error('Centre de notifications', { guildId, event, err: err.message });
    return null;
  }
}

// A ticket the person can no longer see: its number only
async function shapeRows(db, userId, rows) {
  const { canUserSeeTicket } = require('./gradePermissions');
  const seen = new Map();
  const out = [];
  for (const r of rows) {
    let hidden = false;
    if (r.ticket_id) {
      if (!seen.has(r.ticket_id)) {
        const [t] = await db('SELECT id, visibility_grade_id FROM tickets WHERE id = ?', [r.ticket_id]).catch(() => []);
        seen.set(r.ticket_id, t ? await canUserSeeTicket(db, userId, t).catch(() => false) : false);
      }
      hidden = !seen.get(r.ticket_id);
    }
    out.push({
      id: Number(r.id), event: r.event, kind: r.kind || null, ticketId: r.ticket_id || null,
      data: hidden ? { ticketId: r.ticket_id } : parseJsonField(r.data, {}), hidden, quiet: !!Number(r.quiet),
      at: toDate(r.created_at).toISOString(), read: !!r.read_at,
    });
  }
  return out;
}

// opts: { before (id), unread, event, limit } → { items, unread, more }
async function list(db, userId, opts = {}) {
  const limit = Math.min(Math.max(Number(opts.limit) || PAGE, 1), 100);
  const where = ['user_id = ?'], params = [String(userId)];
  if (Number(opts.before) > 0) { where.push('id < ?'); params.push(Number(opts.before)); }
  if (opts.unread) where.push('read_at IS NULL');
  if (opts.event && PERSISTED.has(opts.event)) { where.push('event = ?'); params.push(opts.event); }
  const rows = await db(`SELECT * FROM staff_notifications WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ${limit + 1}`, params);
  return { items: await shapeRows(db, userId, rows.slice(0, limit)), unread: await unreadCount(db, userId), more: rows.length > limit };
}

async function unreadCount(db, userId) {
  const [r] = await db('SELECT COUNT(*) AS n FROM staff_notifications WHERE user_id = ? AND read_at IS NULL', [String(userId)]);
  return Number(r?.n) || 0;
}

// what: { ids: [] } | { ticketId } | { all: true }; read false → unread again (ids only)
async function markRead(db, userId, what, read = true) {
  const where = ['user_id = ?'], params = [String(userId)];
  if (Array.isArray(what?.ids)) {
    const ids = what.ids.map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 200);
    if (!ids.length) return 0;
    where.push(`id IN (${ids.map(() => '?').join(',')})`); params.push(...ids);
  } else if (Number(what?.ticketId) > 0) { where.push('ticket_id = ?'); params.push(Number(what.ticketId)); }
  else if (what?.all !== true) return 0;
  if (read) where.push('read_at IS NULL');
  const res = await db(`UPDATE staff_notifications SET read_at = ${read ? 'NOW()' : 'NULL'} WHERE ${where.join(' AND ')}`, params);
  return Number(res.affectedRows) || 0;
}

async function remove(db, userId, id) {
  const res = await db('DELETE FROM staff_notifications WHERE id = ? AND user_id = ?', [Number(id), String(userId)]);
  return Number(res.affectedRows) || 0;
}
async function clearRead(db, userId) {
  const res = await db('DELETE FROM staff_notifications WHERE user_id = ? AND read_at IS NOT NULL', [String(userId)]);
  return Number(res.affectedRows) || 0;
}

// ── Digest ──
// One line per notification, in the person's language (utils/i18n.js)
function lineOf(n) {
  const { t } = require('./i18n');
  const d = n.data || {};
  if (n.hidden) return t('notifcenter.line.hidden', { id: n.ticketId });
  switch (n.event) {
    case 'mention': return t(`notifcenter.line.mention.${d.grade ? 'grade' : d.team ? 'team' : 'direct'}`, { by: d.by || '', id: d.ticketId, name: d.grade || d.team || '' });
    case 'approval': return d.decision ? t(`notifcenter.line.approval.${d.decision === 'approved' ? 'approved' : 'refused'}`, { by: d.by || '', id: d.ticketId }) : t('notifcenter.line.approval.asked', { by: d.by || '', id: d.ticketId });
    case 'reminder': return t('notifcenter.line.reminder', { id: d.ticketId, note: d.note || d.subject || '' });
    case 'low_rating': return t('notifcenter.line.lowRating', { id: d.ticketId, rating: d.rating, by: d.ownerTag || '' });
    case 'assigned': return t('notifcenter.line.assigned', { by: d.by || '', id: d.ticketId });
    default: return [d.title, d.body].filter(Boolean).join(' — ');
  }
}

// Is a digest due for these settings now? (its hour, Monday for the weekly one, not sent yet)
function digestDue(s, lastAt, now = new Date()) {
  if (!s || s.digest === 'off') return false;
  const { hour, weekday } = localClock(now, validTz(s.timezone) ? s.timezone : DEFAULTS.timezone);
  if (hour !== s.digestHour) return false;
  if (s.digest === 'weekly' && weekday !== 1) return false;
  return !lastAt || now - lastAt > (s.digest === 'weekly' ? 6 : 0.8) * 86400 * 1000;
}

async function sendDigests(db, guildId, now = new Date()) {
  if (require('./demo').isolated(guildId)) return 0;
  const rows = await db("SELECT * FROM staff_notification_settings WHERE digest <> 'off'").catch(() => []);
  let sent = 0;
  for (const row of rows) {
    const s = shapeSettings(row);
    const lastAt = toDate(row.digest_last_at);
    if (!digestDue(s, lastAt, now)) continue;
    await db('UPDATE staff_notification_settings SET digest_last_at = ? WHERE user_id = ?', [now, row.user_id]);
    const since = new Date(Math.max(lastAt ? lastAt.getTime() : 0, now.getTime() - (s.digest === 'weekly' ? 7 : 1) * 86400 * 1000));
    const fresh = await db(`SELECT * FROM staff_notifications WHERE user_id = ? AND read_at IS NULL AND created_at > ? ORDER BY id DESC LIMIT ${DIGEST_MAX + 1}`,
      [row.user_id, since]);
    if (!fresh.length) continue;
    const [acc] = await require('./globalDb').globalQuery('SELECT email FROM accounts WHERE id = ? AND email_verified = 1', [row.user_id]).catch(() => []);
    if (!acc?.email) continue;
    const items = await shapeRows(db, row.user_id, fresh.slice(0, DIGEST_MAX));
    const { config } = require('./config');
    const base = String(config.webServerBaseUrl || '').replace(/\/$/, '');
    const [g] = await require('./globalDb').globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [guildId]).catch(() => []);
    const { withLang, t } = require('./i18n');
    const body = withLang(s.lang, () => items.map(n => `• ${lineOf(n)}${n.ticketId && base ? `\n  ${base}/tickets/${n.ticketId}` : ''}`).join('\n')
      + (fresh.length > DIGEST_MAX ? `\n${t('notifcenter.digest.more')}` : ''));
    await require('./instanceMail').sendInstanceMail({
      to: acc.email, template: 'staffDigest', lang: s.lang,
      vars: { space: g?.guild_name || 'Support', count: String(Math.min(fresh.length, DIGEST_MAX)) + (fresh.length > DIGEST_MAX ? '+' : ''), body, link: base ? `${base}/notifications` : '' },
    }).then(() => { sent++; }).catch(err => logger.warn('Résumé des notifications', { guildId, err: err.message }));
  }
  return sent;
}

async function purge(db, now = new Date()) {
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * 86400 * 1000);
  let n = Number((await db('DELETE FROM staff_notifications WHERE created_at < ?', [cutoff])).affectedRows) || 0;
  // Never more than MAX_PER_USER per person: the oldest go
  for (const r of await db('SELECT user_id FROM staff_notifications GROUP BY user_id HAVING COUNT(*) > ?', [MAX_PER_USER])) {
    const [edge] = await db(`SELECT id FROM staff_notifications WHERE user_id = ? ORDER BY id DESC LIMIT 1 OFFSET ${MAX_PER_USER - 1}`, [r.user_id]);
    if (edge) n += Number((await db('DELETE FROM staff_notifications WHERE user_id = ? AND id < ?', [r.user_id, edge.id])).affectedRows) || 0;
  }
  return n;
}

// Jobs (utils/jobQueue.js): the digests every 10 minutes, the purge once a night
async function eachSpace(fn) {
  const { getActiveGuilds } = require('./guildScan');
  const { getTenantDb } = require('./tenantDb');
  for (const { guild_id } of await getActiveGuilds().catch(() => [])) {
    await fn(getTenantDb(guild_id), guild_id).catch(err => logger.error('Centre de notifications', { guildId: guild_id, err: err.message }));
  }
}
const runDigests = (now = new Date()) => eachSpace((db, guildId) => sendDigests(db, guildId, now));
const runPurge = (now = new Date()) => eachSpace(db => purge(db, now));

module.exports = { PERSISTED, RETENTION_DAYS, MAX_PER_USER, DIGESTS, localClock, settingsOf, cleanSettings, saveSettings, quietNow, isQuiet, store, list, unreadCount, markRead, remove, clearRead, lineOf, digestDue, sendDigests, purge, runDigests, runPurge };
