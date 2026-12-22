// Opening a ticket without signing in: the web widget (v4.1, web/routes/widget.js) and the forms with a
// public address (v14, web/routes/publicForm.js). The visitor gives an e-mail address, which makes them
// a web requester (utils/webRequesters.js). Same protections for both, counted together: a signed
// opening time, the refused members, limits per IP, per address and per space, the daily limit.
const crypto = require('crypto');
const { t, withLang, rememberLocale } = require('./i18n');
const { allowBurst } = require('./rateLimit');

// What the visitor says about themself → { email, name } or { status, error, code }
function checkVisitor(guildId, b, lang) {
  const L = k => withLang(lang, () => t(k));
  const code = require('./webWidget').stampProblem(guildId, b.t);
  if (code) return { status: 400, code, error: L(code === 'tooFast' ? 'widget.tooFast' : 'widget.expired') };
  const { EMAIL_RE } = require('./emailTickets');
  const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email) || email.length > 254) return { status: 400, error: L('portal.badEmail') };
  return { email, name: typeof b.name === 'string' ? b.name.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 100) : '' };
}

// The limits, then the ticket, like a DM → { ticketId, ownerId, user, tm } or { status, error }.
// subject '' = none (null would ask for one); chat: the visitor reads the answers on the page
async function openForAddress({ guildId, db, client, ip, lang, email, name = '', message, subject = '', files = [], chat = false }) {
  const L = (k, v) => withLang(lang, () => t(k, v));
  const web = require('./webRequesters');
  const ownerId = web.webOwnerIdFor(email);
  if (await require('./guildScan').isBlacklistedIn(db, ownerId)) return { status: 403, error: L('portal.blocked') };
  // The space's limit is shared with the member space sign-ins by e-mail
  const ipKey = crypto.createHash('sha256').update(String(ip)).digest('hex').slice(0, 24);
  if (!(await allowBurst(`widgetip:${guildId}:${ipKey}`, 5, 3600 * 1000))
    || !(await allowBurst(`widgetaddr:${ownerId}`, 3, 3600 * 1000))
    || !(await allowBurst(`webnew:${guildId}`, 60, 3600 * 1000))) return { status: 429, error: L('widget.tooMany') };
  const [cfg] = await db('SELECT max_tickets_per_day FROM guild_config WHERE id = 1');
  const maxPerDay = cfg?.max_tickets_per_day ?? 3;
  const tm = require('./ticketManager').createManager(db, client, guildId);
  if (await tm.getDailyTicketCount(ownerId) >= maxPerDay) return { status: 429, error: L('portal.dailyLimit', { max: maxPerDay }) };

  await web.rememberAddress(db, ownerId, email);
  await rememberLocale(ownerId, lang);
  const user = web.webUserFor(ownerId, email, guildId, name);
  const startedAt = new Date(Date.now() - 1000);
  if (chat) await require('./redis').getRedis().set(`chatopen:${ownerId}`, '1', 'EX', 60).catch(() => null); // no « ticket created » e-mail for a chat
  await withLang(lang, () => require('../events/messageCreate').openTicketInGuild(user, message, [], guildId, client, subject,
    { skipFaq: true, fieldsDone: true, intakeDone: true }));
  const [ticket] = await db('SELECT id FROM tickets WHERE owner_id = ? AND created_at >= ? ORDER BY id DESC LIMIT 1', [ownerId, startedAt]);
  if (!ticket) return { status: 409, error: L('portal.openFailed') };
  if (files.length) {
    const [full] = await db('SELECT * FROM tickets WHERE id = ?', [ticket.id]);
    await withLang(lang, () => require('./requesterFiles').addFiles({ db, guildId, tm, ticket: full, user, files })).catch(e => console.error('web opening files:', e.message));
  }
  return { ticketId: ticket.id, ownerId, user, tm };
}

module.exports = { checkVisitor, openForAddress };
