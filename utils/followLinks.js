// Following a request without signing in (v14.9): the e-mails of a ticket opened by a form « open to
// all » carry a link to that ticket alone, /suivi/<space>/<ticket>#<secret>. The secret is told by the
// server's own key and the ticket's version, never kept in clear nor written in a log (it is in the
// fragment). It opens the conversation, its files and the answer box, nothing else of the member space.
//   given   only by e-mail to the address of the requester, never on the page: it proves the mailbox
//   ends    30 days after the ticket is closed, when the team replaces it, when the form stops offering
//           it, or when the organisation of the address requires its own sign-in
const crypto = require('crypto');
const { getTenantDb } = require('./tenantDb');

const KEPT_DAYS = 30;
const key = (guildId, ticketId) => `${guildId}/${ticketId}`;
function secretOf(guildId, t) {
  const k = require('./config').config.dashboard?.sessionSecret;
  return k ? crypto.createHmac('sha256', k).update(`follow:${guildId}:${t.id}:${t.owner_id}:${t.follow_version}`).digest('base64url') : null;
}
const same = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const ssoRequired = async address => !!(await require('./orgSso').requiredFor(address, 'members'));

// The address to put in an e-mail to the requester, or null (the ticket has none)
async function urlFor(db, guildId, ticketId, ownerId, address) {
  const [t] = await db('SELECT id, owner_id, follow_version FROM tickets WHERE id = ? AND owner_id = ? AND follow_version > 0 AND deleted_at IS NULL', [ticketId, ownerId]).catch(() => []);
  const secret = t && secretOf(guildId, t), portal = secret && require('./memberPortal').portalUrl();
  return portal && !(await ssoRequired(address)) ? `${new URL('/suivi', portal)}/${guildId}/${t.id}#${secret}` : null;
}

// The ticket still followed this way → { version, member } or null
async function active(guildId, ticketId) {
  if (!/^\d{17,20}$/.test(String(guildId)) || !(Number(ticketId) > 0)) return null;
  const [g] = await require('./globalDb').globalQuery("SELECT guild_id FROM guilds WHERE guild_id = ? AND status = 'active'", [guildId]);
  if (!g) return null;
  const db = getTenantDb(g.guild_id);
  const [t] = await db(`SELECT t.id, t.owner_id, t.follow_version, e.address FROM tickets t
    JOIN catalog_services s ON s.id = t.catalog_service_id AND s.follow_link = 1 AND s.address_open = 1
    JOIN email_contacts e ON e.owner_id = t.owner_id
    WHERE t.id = ? AND t.follow_version > 0 AND t.deleted_at IS NULL AND t.anonymized_at IS NULL AND (t.closed_at IS NULL OR t.status = 'open' OR t.closed_at > NOW() - INTERVAL ? DAY)`, [Number(ticketId), KEPT_DAYS]);
  if (!t || !require('./webRequesters').isWebOwner(t.owner_id) || await ssoRequired(t.address)) return null;
  return { ticket: t, member: { id: t.owner_id, username: t.address, avatar: null, email: t.address, follow: true } };
}
// The secret of the link, checked → what the session keeps, or null
async function open(guildId, ticketId, secret) {
  const a = await active(guildId, ticketId);
  const want = a && secretOf(guildId, a.ticket);
  return want && same(want, secret) ? { key: key(guildId, a.ticket.id), version: a.ticket.follow_version } : null;
}
// The look of the page (v22.5): the one of the requester, as in the member space
async function brandOf(guildId, ticketId) {
  const db = getTenantDb(guildId), [g] = await require('./globalDb').globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [guildId]);
  const [t] = await db('SELECT owner_id FROM tickets WHERE id = ?', [ticketId]);
  return require('./clientBrand').clientBrand(db, g?.guild_name, [t?.owner_id]);
}
// The requester behind a session opened by a link, for this ticket only
async function memberOf(session, guildId, ticketId) {
  const version = session?.follow?.[key(guildId, Number(ticketId))];
  if (!version) return null;
  const a = await active(guildId, ticketId);
  return a && Number(a.ticket.follow_version) === Number(version) ? a.member : null;
}

// While the form opens its ticket: the confirmation leaves before the ticket is known to be followed
const mark = ownerId => require('./redis').getRedis().set(`followopen:${ownerId}`, '1', 'EX', 60).catch(() => null);
const unmark = ownerId => require('./redis').getRedis().del(`followopen:${ownerId}`).catch(() => null);
const start = (db, ids) => (ids.length ? db('UPDATE tickets SET follow_version = 1 WHERE id IN (?) AND follow_version IS NULL', [ids]) : null);
async function startIfMarked(db, ownerId, ticketId) {
  if (ticketId && await require('./redis').getRedis().get(`followopen:${ownerId}`).catch(() => null)) await db('UPDATE tickets SET follow_version = 1 WHERE id = ? AND owner_id = ? AND follow_version IS NULL AND created_at > NOW() - INTERVAL 2 MINUTE', [ticketId, ownerId]);
}
// The link sent before stops at once; a new one leaves by e-mail → { ok } or { error }
async function replace(db, guildId, ticketId) {
  const a = await active(guildId, ticketId);
  if (!a) return { error: 'Ce ticket n\'a pas de lien de suivi' };
  await db('UPDATE tickets SET follow_version = follow_version + 1 WHERE id = ?', [a.ticket.id]);
  const { t, inMemberLang } = require('./i18n');
  const sent = await inMemberLang(a.member.id, guildId, null, () => require('./webRequesters').sendToWebOwner(guildId, a.member.id, () => ({ content: t('portal.newFollowLink') }), a.ticket.id));
  return sent ? { ok: true } : { error: 'L\'ancien lien est coupé, mais l\'e-mail avec le nouveau n\'est pas parti' };
}

module.exports = { KEPT_DAYS, urlFor, active, open, brandOf, memberOf, mark, unmark, start, startIfMarked, replace };
