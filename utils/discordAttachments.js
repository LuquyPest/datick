// Discord attachment links are signed and expire (?ex=<hex unix time>). Messages keep the
// original link; when shown, it goes through /api/attachment which asks Discord for a fresh
// signed link if needed (POST /attachments/refresh-urls) and caches it in Redis until expiry.
const crypto = require('crypto');
const { getRedis } = require('./redis');

const HOSTS = new Set(['cdn.discordapp.com', 'media.discordapp.net']);

function parseAttachment(raw) {
  let u;
  try { u = new URL(String(raw)); } catch { return null; }
  if (u.protocol !== 'https:' || !HOSTS.has(u.hostname) || !/^\/(ephemeral-)?attachments\/\d+\/\d+\/[^/]+$/.test(u.pathname)) return null;
  return u;
}

// Still valid for at least a minute
function isFresh(u) {
  const ex = parseInt(u.searchParams.get('ex') || '', 16);
  return Number.isFinite(ex) && ex * 1000 > Date.now() + 60 * 1000;
}

const cacheKey = u => `att:${crypto.createHash('sha1').update(u.origin + u.pathname).digest('hex')}`;

// A working link for this attachment, or null when Discord does not know it any more
async function freshAttachmentUrl(client, raw) {
  const u = parseAttachment(raw);
  if (!u) return null;
  if (isFresh(u)) return u.toString();
  const redis = getRedis();
  const cached = await redis.get(cacheKey(u)).catch(() => null);
  if (cached && isFresh(new URL(cached))) return cached;
  if (!client?.rest) return null;
  const res = await client.rest.post('/attachments/refresh-urls', { body: { attachment_urls: [u.toString()] } }).catch(() => null);
  const fresh = res?.refreshed_urls?.[0]?.refreshed;
  const fu = fresh && parseAttachment(fresh);
  if (!fu) return null;
  const ttl = Math.max(60, Math.floor(parseInt(fu.searchParams.get('ex') || '0', 16) - Date.now() / 1000) - 60);
  await redis.set(cacheKey(u), fu.toString(), 'EX', ttl).catch(() => null);
  return fu.toString();
}

// v12.3: a fresh link is only asked for an attachment the person can read — a link that expired must not
// come back to life for someone who once had it and lost access. Found through the full-text index
// (the attachment's number is a word of the message). session: { user, currentGuildId, member }
async function canReadAttachment(session, raw) {
  const u = parseAttachment(raw);
  if (!u) return false;
  const who = session.user?.id || session.member?.id;
  if (!who) return false;
  const [, , , attId] = u.pathname.split('/');
  const redis = getRedis();
  const key = `attok:${crypto.createHash('sha1').update(`${who}:${session.currentGuildId || ''}:${u.pathname}`).digest('hex')}`;
  if (await redis.get(key).catch(() => null)) return true;
  const { getTenantDb } = require('./tenantDb');
  const like = `%${attId}%`;
  const holds = rows => rows.filter(r => String(r.content).includes(u.pathname));
  const notesOf = db => db('SELECT ticket_id, content FROM ticket_notes WHERE MATCH(content) AGAINST (? IN BOOLEAN MODE) LIMIT 50', [`+${attId}`]).catch(() => []);
  const ok = async () => {
    if (session.user && session.currentGuildId) {
      const db = getTenantDb(session.currentGuildId);
      const { canUserSeeTicket } = require('./gradePermissions');
      for (const id of new Set(holds(await notesOf(db)).map(r => r.ticket_id))) {
        const [t] = await db('SELECT id, visibility_grade_id FROM tickets WHERE id = ?', [id]);
        if (t && await canUserSeeTicket(db, who, t)) return true;
      }
      // Notes about a person (Contacts) and articles, for the staff of the space
      const [staff] = await db("SELECT 1 FROM dashboard_users WHERE user_id = ? AND role IN ('support', 'fondateur')", [who]).catch(() => []);
      if (staff && holds(await db('SELECT content FROM member_notes WHERE content LIKE ? LIMIT 20', [like]).catch(() => [])).length) return true;
      if (staff && holds(await db('SELECT answer AS content FROM faq_entries WHERE answer LIKE ? LIMIT 20', [like]).catch(() => [])).length) return true;
    }
    // Member space: their tickets, on every space, never the internal notes; and the articles
    const guilds = await require('./globalDb').globalQuery("SELECT guild_id FROM guilds WHERE status = 'active'");
    for (const { guild_id: g } of guilds) {
      const db = getTenantDb(g);
      const [mine] = await db(`SELECT n.id FROM ticket_notes n JOIN tickets t ON t.id = n.ticket_id
        WHERE MATCH(n.content) AGAINST (? IN BOOLEAN MODE) AND n.source IN ('user', 'reply', 'scheduled', 'discord') AND n.content LIKE ?
          AND (t.owner_id = ? OR EXISTS (SELECT 1 FROM ticket_participants p WHERE p.ticket_id = t.id AND p.user_id = ?)) LIMIT 1`, [`+${attId}`, `%${u.pathname.replace(/[%_\\]/g, '\\$&')}%`, who, who]).catch(() => []);
      if (mine) return true;
      if (holds(await db('SELECT answer AS content FROM faq_entries WHERE active = 1 AND answer LIKE ? LIMIT 20', [like]).catch(() => [])).length) return true;
    }
    return false;
  };
  if (!(await ok())) return false;
  await redis.set(key, '1', 'EX', 3600).catch(() => null);
  return true;
}

module.exports = { parseAttachment, freshAttachmentUrl, isFresh, canReadAttachment };
