// The messages to the whole team (v21.3), by private message on Discord. Each person has a row, taken
// before the message leaves (UPDATE … WHERE status = 'waiting'): two containers, two clicks or a restart
// never send it twice. Whoever was being written to when the bot stopped is « unsure »: said as such, and
// never written to again by itself.
//   newsletters            scheduled → sending → done · cancelled (before, or on the way: who is left gets nothing)
//   newsletter_recipients  waiting → sending → sent | failed (error) | unsure · skipped (cancelled on the way)
const { recordEvent } = require('./audit');

const MAX = 2000; // of a Discord message, heading included
const STALE = 10; // minutes: a row still « sending » after that was cut by a restart
const DISCORD_ID = /^\d{17,20}$/;
const textOf = n => `📢 **${n.subject || 'Message de la direction'}**\n\n${n.message}`;
const WHO = "role IN ('support', 'fondateur') AND vacation_mode = 0";

// { total, reachable, noDiscord: [names], away: [names] }: who would get a message sent now, and who would not
async function audience(db) {
  const rows = await db("SELECT user_id, username, vacation_mode FROM dashboard_users WHERE role IN ('support', 'fondateur') ORDER BY username");
  const on = rows.filter(r => !r.vacation_mode), names = l => l.map(r => r.username);
  const noDiscord = on.filter(r => !DISCORD_ID.test(r.user_id));
  return { total: on.length, reachable: on.length - noDiscord.length, noDiscord: names(noDiscord), away: names(rows.filter(r => r.vacation_mode)) };
}

const TOTALS = `COUNT(r.user_id) AS total, COALESCE(SUM(r.status = 'sent'), 0) AS sent, COALESCE(SUM(r.status = 'failed'), 0) AS failed,
  COALESCE(SUM(r.status = 'failed' AND r.error <> 'no-discord'), 0) AS retryable, COALESCE(SUM(r.status = 'unsure'), 0) AS unsure, COALESCE(SUM(r.status IN ('waiting', 'sending')), 0) AS remaining`;
const shape = n => ({ id: n.id, subject: n.subject, message: n.message, status: n.status, sendAt: n.send_at, by: n.created_by_tag, createdAt: n.created_at, startedAt: n.started_at, finishedAt: n.finished_at,
  cancelledAt: n.cancelled_at, cancelledBy: n.cancelled_by_tag, ...Object.fromEntries(['total', 'sent', 'failed', 'retryable', 'unsure', 'remaining'].map(k => [k, Number(n[k])])) });

const ORDERS = { subject: 'n.subject', status: 'n.status', by: 'n.created_by_tag', date: 'COALESCE(n.started_at, n.send_at, n.created_at)' };
async function list(db, { q = '', status = '', sort = '', limit = 50, offset = 0 } = {}) {
  const where = ['1=1'], params = [], term = String(q).trim().slice(0, 100);
  if (term) { const like = `%${term.replace(/[\\%_]/g, m => `\\${m}`)}%`; where.push('(n.subject LIKE ? OR n.message LIKE ? OR n.created_by_tag LIKE ?)'); params.push(like, like, like); }
  if (status === 'failed') where.push("EXISTS (SELECT 1 FROM newsletter_recipients f WHERE f.newsletter_id = n.id AND f.status = 'failed')");
  else if (status) { where.push('n.status = ?'); params.push(status); }
  const [col, way] = String(sort).split(':'), by = Object.hasOwn(ORDERS, col) ? ORDERS[col] : ORDERS.date, dir = Object.hasOwn(ORDERS, col) && way !== 'desc' ? 'ASC' : 'DESC';
  const w = where.join(' AND ');
  const [{ total }] = await db(`SELECT COUNT(*) AS total FROM newsletters n WHERE ${w}`, params);
  const rows = await db(`SELECT n.*, ${TOTALS} FROM newsletters n LEFT JOIN newsletter_recipients r ON r.newsletter_id = n.id WHERE ${w} GROUP BY n.id ORDER BY (${by} IS NULL), ${by} ${dir}, n.id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);
  return { total: Number(total), rows: rows.map(shape) };
}
async function get(db, id) {
  const [n] = await db(`SELECT n.*, ${TOTALS} FROM newsletters n LEFT JOIN newsletter_recipients r ON r.newsletter_id = n.id WHERE n.id = ? GROUP BY n.id`, [id]);
  if (!n) return null;
  const people = await db("SELECT user_id AS id, username AS name, status, error, attempts, done_at AS at FROM newsletter_recipients WHERE newsletter_id = ? ORDER BY FIELD(status, 'failed', 'unsure', 'sending', 'waiting', 'skipped', 'sent'), username", [id]);
  return { ...shape(n), people };
}

const create = async (db, { subject, message, sendAt = null, by }) => (await db("INSERT INTO newsletters (subject, message, status, send_at, created_by_id, created_by_tag) VALUES (?, ?, 'scheduled', ?, ?, ?)",
  [subject || null, message, sendAt, by.id, by.tag])).insertId;

// The list of people is written when it leaves, and before the message is said to be leaving: stopped in
// between, the next minute takes it up where it was. → true for the only caller that starts it
async function start(db, id, { due = false } = {}) {
  // Left by a start that did not take: only who is no longer to be written to. Never the whole list: two
  // starts at once, and the second would empty it just before the first one says the message is leaving.
  await db(`DELETE r FROM newsletter_recipients r JOIN newsletters n ON n.id = r.newsletter_id WHERE n.id = ? AND n.status = 'scheduled' AND NOT EXISTS (SELECT 1 FROM dashboard_users u WHERE u.user_id = r.user_id AND ${WHO.replace(/\b(role|vacation_mode)\b/g, 'u.$1')})`, [id]);
  await db(`INSERT IGNORE INTO newsletter_recipients (newsletter_id, user_id, username) SELECT n.id, u.user_id, u.username FROM newsletters n JOIN dashboard_users u ON ${WHO.replace(/\b(role|vacation_mode)\b/g, 'u.$1')} WHERE n.id = ? AND n.status = 'scheduled'`, [id]);
  const r = await db(`UPDATE newsletters SET status = 'sending', started_at = NOW() WHERE id = ? AND status = 'scheduled'${due ? ' AND send_at <= NOW()' : ''}`, [id]);
  return r.affectedRows === 1;
}

const whyNot = err => (err?.code === 50007 ? 'closed' : [10013, 'unknown'].includes(err?.code) ? 'unknown' : 'other');
async function sendOne(client, userId, content) {
  if (!DISCORD_ID.test(userId)) return 'no-discord';
  try {
    const user = await client.users.fetch(userId);
    if (!user) return 'unknown';
    await user.send(content);
    return null;
  } catch (err) { return whyNot(err); }
}

// Everyone still waiting, one after the other. Safe to run twice at once.
async function deliver(client, db, guildId, id) {
  const [n] = await db('SELECT * FROM newsletters WHERE id = ?', [id]);
  if (n?.status !== 'sending' || require('./demo').isolated(guildId)) return;
  const content = textOf(n);
  for (const { user_id } of await db("SELECT user_id FROM newsletter_recipients WHERE newsletter_id = ? AND status = 'waiting' ORDER BY username", [id])) {
    if (client.isReady?.() === false) return; // the bot is off: the job goes on once it is back
    // Taken only while the message is still leaving: a cancellation counts from the next person on
    const mine = await db(`UPDATE newsletter_recipients r JOIN newsletters n ON n.id = r.newsletter_id SET r.status = 'sending', r.claimed_at = NOW(), r.attempts = r.attempts + 1, r.error = NULL
      WHERE r.newsletter_id = ? AND r.user_id = ? AND r.status = 'waiting' AND n.status = 'sending'`, [id, user_id]);
    if (!mine.affectedRows) continue;
    const error = await sendOne(client, user_id, content);
    await db("UPDATE newsletter_recipients SET status = ?, error = ?, done_at = NOW() WHERE newsletter_id = ? AND user_id = ? AND status IN ('sending', 'unsure')", [error ? 'failed' : 'sent', error, id, user_id]);
  }
  await finish(db, id);
}
// Said once, by whoever finds nobody left
async function finish(db, id) {
  const r = await db("UPDATE newsletters n SET n.status = 'done', n.finished_at = NOW() WHERE n.id = ? AND n.status = 'sending' AND NOT EXISTS (SELECT 1 FROM newsletter_recipients r WHERE r.newsletter_id = n.id AND r.status IN ('waiting', 'sending'))", [id]);
  if (!r.affectedRows) return;
  const n = await get(db, id), [who] = await db('SELECT created_by_id AS id, created_by_tag AS tag FROM newsletters WHERE id = ?', [id]);
  await recordEvent(db, { actor: { ...who, source: 'dashboard' }, action: 'newsletter_send', targetType: 'newsletter', targetId: id, details: { subject: n.subject, sent: n.sent, failed: n.failed, excerpt: n.message.slice(0, 120) } });
}

// Before it leaves, or on the way: who has not been written to yet gets nothing. → true when it was stopped
async function cancel(db, id, by) {
  const r = await db("UPDATE newsletters SET status = 'cancelled', cancelled_at = NOW(), cancelled_by_tag = ? WHERE id = ? AND status IN ('scheduled', 'sending')", [by.tag, id]);
  if (!r.affectedRows) return false;
  await db("UPDATE newsletter_recipients SET status = 'skipped' WHERE newsletter_id = ? AND status = 'waiting'", [id]);
  return true;
}
// Only those it did not reach; an account without Discord cannot be. → how many, null when it is not finished
async function retry(db, id) {
  const [n] = await db('SELECT status FROM newsletters WHERE id = ?', [id]);
  if (n?.status !== 'done') return null;
  const r = await db("UPDATE newsletter_recipients SET status = 'waiting' WHERE newsletter_id = ? AND status = 'failed' AND error <> 'no-discord'", [id]);
  if (r.affectedRows) await db("UPDATE newsletters SET status = 'sending' WHERE id = ? AND status = 'done'", [id]);
  return r.affectedRows;
}

// Every minute (utils/jobQueue.js): what is due leaves, what a restart cut goes on
async function run(client) {
  for (const { guild_id } of await require('./guildScan').getActiveGuilds()) {
    if (require('./demo').isolated(guild_id)) continue;
    try {
      const db = require('./tenantDb').getTenantDb(guild_id);
      for (const { id } of await db("SELECT id FROM newsletters WHERE status = 'scheduled' AND send_at <= NOW() ORDER BY send_at")) await start(db, id, { due: true });
      await db("UPDATE newsletter_recipients SET status = 'unsure', done_at = NOW() WHERE status = 'sending' AND claimed_at < NOW() - INTERVAL ? MINUTE", [STALE]);
      // Failures put back in line, and stopped before the message was said to be leaving again
      await db("UPDATE newsletters n SET n.status = 'sending' WHERE n.status = 'done' AND EXISTS (SELECT 1 FROM newsletter_recipients r WHERE r.newsletter_id = n.id AND r.status = 'waiting')");
      for (const { id } of await db("SELECT id FROM newsletters WHERE status = 'sending' ORDER BY id")) await deliver(client, db, guild_id, id);
    } catch (err) { console.error(`newsletters ${guild_id}:`, err.message); }
  }
}

module.exports = { MAX, textOf, audience, list, get, create, start, deliver, sendOne, cancel, retry, run };
