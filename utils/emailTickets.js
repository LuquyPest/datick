// Tickets by e-mail (Paramètres → Intégrations → Tickets par e-mail), per server: a support mailbox
// read over IMAP every minute, replies sent over SMTP. Someone who writes to the address gets a
// ticket like a member who writes to the bot: same channel (or thread, or none), same dashboard,
// same automations. Their identity is « mail:<hash> » (email_contacts keeps the address), and
// every message the bot would send them by DM (welcome, staff replies, closing…) goes out by
// e-mail instead — utils/i18n.js sendToMember hands them over to sendToEmailOwner().
//
// Threading: the subject carries « [#<ticket>-<token>] », the token being an HMAC of the server
// and ticket: an answer lands in its ticket only with the right token and from the address that
// opened it (a forged sender cannot write into someone else's ticket without the token).
// Safety: the IMAP and SMTP hosts must resolve to public addresses (EMAIL_ALLOW_PRIVATE_HOSTS=true
// for a mail server on the local network), standard ports only; automatic replies, bounces and
// mailing lists are ignored; 10 messages per hour per sender and 60 new tickets per hour per server.
// Attachments: kept or refused per the server's settings (utils/emailAttachments.js).
// Several addresses (v4.1): other addresses delivered to the same mailbox (aliases, redirections),
// each routed to a subject and/or a tag (a team, through the roles linked to tags); the replies of
// a ticket can leave from the address it came in on (email_addresses, email_threads.via_address_id).
const crypto = require('crypto');
const { config } = require('./config');
const { getTenantDb } = require('./tenantDb');
const { seal, open } = require('./secretBox');

const OWNER_RE = /^mail:[0-9a-f]{24}$/;
const isEmailOwner = id => OWNER_RE.test(String(id || ''));
// A requester Discord does not know: by e-mail (mail:…), from the web portal (web:…), by a messaging app
const { isExternal: isExternalOwner } = require('./requesterKinds');
const ownerIdFor = address => `mail:${crypto.createHash('sha256').update(String(address).trim().toLowerCase()).digest('hex').slice(0, 24)}`;
const EMAIL_RE = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,253}\.[a-z]{2,}$/i;
const IMAP_PORTS = [993, 143];
const SMTP_PORTS = [465, 587, 25, 2525];
const MAX_PER_RUN = 25;
const MAX_BYTES = 10 * 1024 * 1024;
const NEW_PER_HOUR = 60; // new tickets by e-mail per server and per hour (spam with made-up senders)

// Discord never sees these IDs: discord.js answers « unknown user » without a request
const { UserManager } = require('discord.js');
if (!UserManager.prototype.fetch.__emailAware) {
  const original = UserManager.prototype.fetch;
  UserManager.prototype.fetch = function fetch(id, ...rest) {
    if (isExternalOwner(id)) return Promise.reject(Object.assign(new Error('Unknown User'), { code: 10013, status: 404 }));
    return original.call(this, id, ...rest);
  };
  UserManager.prototype.fetch.__emailAware = true;
}

// ── Settings ──
const SECRET_COLUMNS = ['imap_password', 'smtp_password', 'oauth_refresh', 'oauth_access'];
// Sealed too, read only where needed (utils/inboundEmail.js): never part of the settings object
const HIDDEN_COLUMNS = ['inbound_token', 'inbound_secret'];
async function emailSettings(db, { withSecrets = false } = {}) {
  const [row] = await db('SELECT * FROM email_settings WHERE id = 1').catch(() => []);
  if (!row) return { enabled: false, imap_port: 993, smtp_port: 587 };
  const out = { ...row, enabled: !!Number(row.enabled) };
  for (const c of SECRET_COLUMNS) {
    out[`${c}_set`] = !!row[c];
    if (withSecrets) { try { out[c] = row[c] ? open(row[c]) : null; } catch { out[c] = null; } } else delete out[c];
  }
  // OAuth2 (utils/mailOAuth.js): the access token is renewed and saved through the space's database
  if (withSecrets) Object.defineProperty(out, '_db', { value: db, enumerable: false });
  for (const c of HIDDEN_COLUMNS) { out[`${c}_set`] = !!row[c]; if (!withSecrets) delete out[c]; }
  return out;
}

// input: { enabled, address, displayName, imapHost, imapPort, imapUser, imapPassword, smtpHost,
// smtpPort, smtpUser, smtpPassword } — a password left empty keeps the saved one
// opts.webhook: e-mails arrive by webhook (utils/inboundEmail.js): no IMAP account to ask for
function cleanSettings(input = {}, { webhook = false } = {}) {
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const host = v => { const h = str(v, 255).toLowerCase(); return /^[a-z0-9.-]+$/.test(h) && h.includes('.') ? h : null; };
  const out = {
    enabled: input.enabled === true,
    address: str(input.address, 254).toLowerCase(),
    display_name: str(input.displayName, 100) || null,
    imap_host: host(input.imapHost), imap_port: Number(input.imapPort) || 993, imap_user: str(input.imapUser, 254) || null,
    smtp_host: host(input.smtpHost), smtp_port: Number(input.smtpPort) || 587, smtp_user: str(input.smtpUser, 254) || null,
    ...(input.signature !== undefined ? { signature: require('./emailFormat').cleanSignature(input.signature) || null } : {}),
    ...(input.branded !== undefined ? { branded: input.branded === false ? 0 : 1 } : {}),
    // v12: days after closing during which an answer in the thread reopens the ticket (0: a new ticket)
    ...(input.reopenDays !== undefined ? { reopen_days: Math.max(0, Math.min(90, parseInt(input.reopenDays) || 0)) } : {}),
  };
  if (out.address && !EMAIL_RE.test(out.address)) return { error: 'Adresse e-mail invalide' };
  if (!IMAP_PORTS.includes(out.imap_port)) return { error: `Port IMAP accepté : ${IMAP_PORTS.join(' ou ')}` };
  if (!SMTP_PORTS.includes(out.smtp_port)) return { error: `Port SMTP accepté : ${SMTP_PORTS.join(', ')}` };
  if (input.imapHost && !out.imap_host) return { error: 'Serveur IMAP invalide' };
  if (input.smtpHost && !out.smtp_host) return { error: 'Serveur SMTP invalide' };
  if (out.enabled && (!out.address || (!webhook && (!out.imap_host || !out.imap_user)) || !out.smtp_host || !out.smtp_user)) {
    return { error: webhook ? 'Pour activer, renseigne l\'adresse et le serveur SMTP (les réponses partent par lui)' : 'Pour activer, renseigne l\'adresse, les serveurs IMAP et SMTP et leurs identifiants' };
  }
  for (const [k, c] of [['imapPassword', 'imap_password'], ['smtpPassword', 'smtp_password']]) {
    if (typeof input[k] === 'string' && input[k]) out[c] = seal(input[k].slice(0, 500));
  }
  return { value: out };
}

async function saveEmailSettings(db, input) {
  // A mailbox connected by OAuth2: its servers and account are the provider's (set at connection),
  // the form only changes the rest (on/off, address shown, name, attachments)
  const [cur] = await db('SELECT auth_mode, oauth_account, oauth_refresh, inbound_mode FROM email_settings WHERE id = 1').catch(() => []);
  const webhook = cur?.inbound_mode === 'webhook';
  const mailOAuth = require('./mailOAuth');
  const oauth = mailOAuth.isOAuth(cur?.auth_mode) ? mailOAuth.PROVIDERS[cur.auth_mode] : null;
  if (oauth) {
    input = { ...input, imapHost: oauth.imap.host, imapPort: oauth.imap.port, imapUser: cur.oauth_account, smtpHost: oauth.smtp.host, smtpPort: oauth.smtp.port, smtpUser: cur.oauth_account };
    delete input.imapPassword; delete input.smtpPassword;
  }
  const { value, error } = cleanSettings(input, { webhook });
  if (error) return { error };
  const att = require('./emailAttachments').cleanAttachInput(input.attachments);
  if (att.error) return { error: att.error };
  Object.assign(value, att.value || {});
  const filters = require('./mailFilter').cleanFilterInput(input);
  if (filters.error) return { error: filters.error };
  Object.assign(value, filters.value);
  const cols = Object.keys(value);
  await db(`INSERT INTO email_settings (id, ${cols.join(', ')}) VALUES (1, ${cols.map(() => '?').join(', ')})
            ON DUPLICATE KEY UPDATE ${cols.map(c => `${c} = VALUES(${c})`).join(', ')}`, cols.map(c => value[c]));
  const saved = await emailSettings(db);
  if (oauth && saved.enabled && !saved.oauth_refresh_set) {
    await db('UPDATE email_settings SET enabled = 0 WHERE id = 1');
    return { error: `Connecte d'abord la boîte avec ${oauth.label}` };
  }
  if (!oauth && saved.enabled && ((!webhook && !saved.imap_password_set) || (saved.smtp_user && !saved.smtp_password_set))) {
    await db('UPDATE email_settings SET enabled = 0 WHERE id = 1');
    return { error: webhook ? 'Renseigne le mot de passe SMTP avant d\'activer' : 'Renseigne les mots de passe IMAP et SMTP avant d\'activer' };
  }
  return { value: saved };
}

// ── Connections (public hosts only, pinned address, TLS checked against the host name) ──
async function pinnedHost(host) {
  if (process.env.EMAIL_ALLOW_PRIVATE_HOSTS === 'true') return host;
  const ip = await require('./webhookEmitter').resolveAndPin(host);
  if (!ip) throw Object.assign(new Error(`${host} : adresse privée ou introuvable`), { expose: true });
  return ip;
}

async function smtpTransport(s) {
  const nodemailer = require('nodemailer');
  return nodemailer.createTransport({
    disableFileAccess: true, disableUrlAccess: true, // a message only holds what the code gives it
    host: await pinnedHost(s.smtp_host), port: s.smtp_port, secure: s.smtp_port === 465,
    requireTLS: s.smtp_port === 587, tls: { servername: s.smtp_host },
    // OAuth2 (Gmail, Microsoft 365): XOAUTH2 with a fresh access token. No account: a relay that
    // accepts the server without signing in (local network, port 25)
    auth: require('./mailOAuth').isOAuth(s.auth_mode) ? { type: 'OAuth2', user: s.oauth_account, accessToken: await require('./mailOAuth').accessToken(s) }
      : s.smtp_user ? { user: s.smtp_user, pass: s.smtp_password } : undefined,
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
  });
}

async function imapClient(s) {
  const { ImapFlow } = require('imapflow');
  return new ImapFlow({
    host: await pinnedHost(s.imap_host), port: s.imap_port, secure: s.imap_port === 993,
    servername: s.imap_host, tls: { servername: s.imap_host },
    auth: require('./mailOAuth').isOAuth(s.auth_mode) ? { user: s.oauth_account, accessToken: await require('./mailOAuth').accessToken(s) } : { user: s.imap_user, pass: s.imap_password },
    logger: false, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 60000,
  });
}

// Checks both connections with the saved settings
async function testEmailSettings(db) {
  const s = await emailSettings(db, { withSecrets: true });
  const result = { imap: null, smtp: null };
  try { const c = await imapClient(s); await c.connect(); await c.logout(); result.imap = { ok: true }; }
  catch (err) { result.imap = { ok: false, error: String(err.responseText || err.message).slice(0, 200) }; }
  try { const t = await smtpTransport(s); await t.verify(); t.close(); result.smtp = { ok: true }; }
  catch (err) { result.smtp = { ok: false, error: String(err.message).slice(0, 200) }; }
  const bad = [result.imap, result.smtp].find(r => !r.ok);
  await logged(db, { direction: 'out', what: 'test', result: bad ? 'failed' : 'ok', error: bad?.error });
  return result;
}

// ── Threading ──
const tokenFor = (guildId, ticketId) => crypto.createHmac('sha256', config.dashboard?.sessionSecret || 'ticketbot').update(`email:${guildId}:${ticketId}`).digest('hex').slice(0, 8);
const subjectTag = (guildId, ticketId) => `[#${ticketId}-${tokenFor(guildId, ticketId)}]`;
const domainOf = address => String(address || '').split('@')[1] || 'localhost';

// Ticket an incoming message belongs to: [#id-token] in the subject, or our Message-ID in the thread
function threadTicketId(guildId, mail) {
  const hay = [mail.subject, mail.inReplyTo, ...(Array.isArray(mail.references) ? mail.references : [mail.references])].filter(Boolean).join(' ');
  for (const m of hay.matchAll(/(?:\[#|<ticket-)(\d{1,9})[-.]([0-9a-f]{8})/g)) {
    const id = Number(m[1]);
    const expected = tokenFor(guildId, id);
    if (m[2].length === expected.length && crypto.timingSafeEqual(Buffer.from(m[2]), Buffer.from(expected))) return id;
  }
  return null;
}

// ── Additional addresses (v4.1) ──
const ROUTE_ACTOR = { id: 'system', tag: 'Adresse e-mail', source: 'system' };
async function listAddresses(db) {
  return (await db('SELECT id, address, display_name, subject, tag_id, reply_from FROM email_addresses ORDER BY address').catch(() => []))
    .map(r => ({ ...r, reply_from: Number(r.reply_from) === 1 }));
}
// Every address the message was delivered to: To, Cc, and the headers the mailbox adds
function recipientsOf(mail) {
  const out = new Set();
  for (const field of [mail.to, mail.cc]) {
    for (const group of Array.isArray(field) ? field : [field]) for (const v of group?.value || []) if (v?.address) out.add(String(v.address).trim().toLowerCase());
  }
  for (const h of ['delivered-to', 'x-original-to', 'envelope-to']) {
    const raw = mail.headers?.get?.(h);
    for (const v of Array.isArray(raw) ? raw : [raw]) {
      const text = typeof v === 'string' ? v : v?.text || v?.value?.[0]?.address || '';
      for (const m of String(text).matchAll(/[^\s<>,;"]+@[^\s<>,;"]+/g)) out.add(m[0].toLowerCase());
    }
  }
  return out;
}
async function routeOf(db, mail) {
  const rec = recipientsOf(mail);
  if (!rec.size) return null;
  return (await listAddresses(db)).find(a => rec.has(a.address)) || null;
}

// ── Contacts ──
async function contactOf(db, ownerId) {
  const [c] = await db('SELECT address, name FROM email_contacts WHERE owner_id = ?', [ownerId]).catch(() => []);
  return c || null;
}
async function upsertContact(db, address, name) {
  const ownerId = ownerIdFor(address);
  await db('INSERT INTO email_contacts (owner_id, address, name) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE name = COALESCE(VALUES(name), name)',
    [ownerId, address.toLowerCase().slice(0, 254), name ? String(name).slice(0, 100) : null]);
  return ownerId;
}
// A user-like object for the ticket code; what is « sent » to it by DM goes out as an e-mail
const userFor = (ownerId, address, name, guildId = null) => ({
  id: ownerId, username: (name || address).slice(0, 100), tag: address.slice(0, 100), bot: false,
  send: async payload => (guildId ? sendToEmailOwner(guildId, ownerId, () => payload) : null),
});

// ── Outgoing: a Discord message built for a member, sent as an e-mail ──
const stripMarkdown = s => String(s || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/__(.+?)__/g, '$1').replace(/<t:(\d+)(?::\w)?>/g, (m, t) => new Date(Number(t) * 1000).toLocaleString('fr-FR'));
// What the bot would send by DM, as an e-mail: plain text and HTML (utils/emailFormat.js).
// opts.signatures: markdown blocks added after the message (person, then space); opts.brand: the
// template's name, logo, colour and footer (without it, a bare HTML body as before)
function renderPayload(payload, opts = {}) {
  const fmt = require('./emailFormat');
  const p = typeof payload === 'string' ? { content: payload } : payload || {};
  const blocks = []; // [text, html]
  if (p.content) blocks.push([fmt.markdownToText(p.content), fmt.markdownToHtml(p.content)]);
  for (const e of p.embeds || []) {
    const d = typeof e?.toJSON === 'function' ? e.toJSON() : e?.data || e || {};
    const t = [], h = [];
    if (d.title) { t.push(fmt.markdownToText(d.title)); h.push(`<p style="margin:0 0 10px;font-weight:600">${fmt.markdownToHtml(d.title).replace(/^<p[^>]*>|<\/p>$/g, '')}</p>`); }
    if (d.description) { t.push(fmt.markdownToText(d.description)); h.push(fmt.markdownToHtml(d.description)); }
    for (const f of d.fields || []) { t.push(`${fmt.markdownToText(f.name)} : ${fmt.markdownToText(f.value)}`); h.push(`<p style="margin:0 0 10px"><strong>${fmt.escapeHtml(stripMarkdown(f.name))}</strong><br>${fmt.markdownToHtml(f.value).replace(/^<p[^>]*>|<\/p>$/g, '')}</p>`); }
    if (d.footer?.text) { t.push(`— ${fmt.markdownToText(d.footer.text)}`); h.push(`<p style="margin:0;color:#7a8194;font-size:12px">${fmt.escapeHtml(stripMarkdown(d.footer.text))}</p>`); }
    if (t.length) blocks.push([t.join('\n\n'), h.join('')]);
  }
  const sigs = (opts.signatures || []).map(fmt.cleanSignature).filter(Boolean);
  const textBody = blocks.map(b => b[0]).join('\n\n────────\n\n').trim();
  const text = sigs.length && textBody ? `${textBody}\n\n-- \n${sigs.map(fmt.markdownToText).join('\n\n')}` : textBody;
  const sep = '<hr style="border:0;border-top:1px solid #eceef3;margin:16px 0">';
  const inner = blocks.map(b => b[1]).join(sep) + (sigs.length && textBody ? `<div style="margin-top:18px;padding-top:12px;border-top:1px solid #eceef3;color:#5d6478;font-size:13px">${sigs.map(fmt.markdownToHtml).join('')}</div>` : '');
  const html = opts.brand ? fmt.wrapHtml(inner, opts.brand) : `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.5;color:#1f2330">${inner}</div>`;
  const attachments = (p.files || []).filter(f => f?.attachment && Buffer.isBuffer(f.attachment)).map(f => ({ filename: f.name || 'fichier', content: f.attachment }));
  return { text, html, attachments };
}

// The ticket a message to this requester belongs to: the one named (if they own it or take part
// in it), else their latest open one, else their latest one
async function requesterTicket(db, ownerId, ticketId) {
  if (Number.isInteger(Number(ticketId)) && Number(ticketId) > 0) {
    const [t] = await db('SELECT id, subject, owner_id, visibility_grade_id FROM tickets WHERE id = ? AND (owner_id = ? OR id IN (SELECT ticket_id FROM ticket_participants WHERE user_id = ?))', [Number(ticketId), ownerId, ownerId]);
    if (t) return t;
  }
  const [t] = await db("SELECT id, subject, owner_id, visibility_grade_id FROM tickets WHERE owner_id = ? ORDER BY status = 'open' DESC, id DESC LIMIT 1", [ownerId]);
  return t || null;
}

// Sends what the bot would have sent by DM; returns a message-like object (or null)
// The look of an e-mail of this space: signatures (the person's unless anonymous, then the
// space's) and the template with its name, logo and colour
async function emailLook(db, guildId, s, sender, { footer = null } = {}) {
  const signatures = [];
  if (sender?.id && !sender.anonymous) {
    const [u] = await db('SELECT email_signature FROM dashboard_users WHERE user_id = ?', [String(sender.id)]).catch(() => []);
    if (u?.email_signature) signatures.push(u.email_signature);
  }
  if (sender && s.signature) signatures.push(s.signature);
  if (s.branded === 0 || s.branded === false) return { signatures };
  const [cfg] = await db('SELECT portal_color, portal_logo FROM guild_config WHERE id = 1').catch(() => []);
  const { globalQuery } = require('./globalDb');
  const [g] = await globalQuery('SELECT guild_name FROM guilds WHERE guild_id = ?', [guildId]).catch(() => []);
  const brand = { name: s.display_name || g?.guild_name || 'Support', logo: cfg?.portal_logo, color: cfg?.portal_color, footer: footer || require('./i18n').t('email.replyFooter') };
  // v7: the space's e-mail template (logo, colour, header, footer)
  const tpl = await require('./emailTemplate').getTemplate(db).catch(() => null);
  return { signatures, brand: tpl ? require('./emailTemplate').apply(brand, tpl) : brand };
}

async function sendToEmailOwner(guildId, ownerId, build, ticketId = null, opts = {}) {
  const db = getTenantDb(guildId);
  const s = await emailSettings(db, { withSecrets: true });
  if (!s.enabled) return null;
  const contact = await contactOf(db, ownerId);
  if (!contact) return null;
  const payload = await build(userFor(ownerId, contact.address, contact.name));
  const ticket = await requesterTicket(db, ownerId, ticketId);
  const { text, html, attachments } = renderPayload(payload, await emailLook(db, guildId, s, opts.sender));
  if (!text && !attachments.length) return null;
  const [thread] = ticket ? await db('SELECT last_message_id, via_address_id FROM email_threads WHERE ticket_id = ?', [ticket.id]) : [];
  // Came in on another address that may send: the replies leave from it
  const [via] = thread?.via_address_id ? await db('SELECT address, display_name FROM email_addresses WHERE id = ? AND reply_from = 1', [thread.via_address_id]).catch(() => []) : [];
  const fromAddress = via?.address || s.address;
  const fromName = (via && via.display_name) || s.display_name;
  const messageId = `<ticket-${ticket?.id || 0}.${ticket ? tokenFor(guildId, ticket.id) : 'x'}.${Date.now()}.${crypto.randomBytes(4).toString('hex')}@${domainOf(fromAddress)}>`;
  try {
    const msg = {
      from: fromName ? { name: fromName, address: fromAddress } : fromAddress,
      to: contact.name ? { name: contact.name, address: contact.address } : contact.address,
      subject: ticket ? `${subjectTag(guildId, ticket.id)} ${ticket.subject || 'Support'}` : 'Support',
      // The people in copy of the ticket (utils/ticketCc.js), on what goes to its requester only
      ...(ticket && ticket.owner_id === ownerId ? await require('./ticketCc').copyHeaders(db, ticket) : {}),
      text, html, attachments, messageId,
      ...(thread?.last_message_id ? { inReplyTo: thread.last_message_id, references: [thread.last_message_id] } : {}),
      // X-Loop: our mark, to recognise our own message if a robot sends it back (utils/mailFilter.js)
      headers: { 'Auto-Submitted': 'auto-replied', 'X-Loop': fromAddress },
    };
    // v12: through the outbox — sent at once, or kept and sent again later (utils/emailOutbox.js)
    const r = await require('./emailOutbox').send(db, msg, { ticketId: ticket?.id || null, transportOf: () => smtpTransport(s) });
    if (r.failed) {
      await db('UPDATE email_settings SET last_error = ? WHERE id = 1', [`Envoi : ${r.error}`.slice(0, 300)]).catch(() => null);
      return null;
    }
    if (r.queued) await db('UPDATE email_settings SET last_error = ? WHERE id = 1', [`Envoi (nouvel essai prévu) : ${r.error}`.slice(0, 300)]).catch(() => null);
    // Queued too: the next message of the thread refers to this one, whose Message-ID will not change
    if (ticket) await db('INSERT INTO email_threads (ticket_id, last_message_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE last_message_id = VALUES(last_message_id)', [ticket.id, messageId]);
    return { id: messageId, channelId: null, email: true, ...(r.queued ? { queued: true } : {}), attachments: { first: () => null } };
  } catch (err) {
    await db('UPDATE email_settings SET last_error = ? WHERE id = 1', [`Envoi : ${err.message}`.slice(0, 300)]).catch(() => null);
    return null;
  }
}

// ── Incoming ──
const AUTO = mail => {
  const h = name => String(mail.headers?.get?.(name) || '').toLowerCase();
  const from = String(mail.from?.value?.[0]?.address || '').toLowerCase();
  return (h('auto-submitted') && h('auto-submitted') !== 'no')
    || ['bulk', 'junk', 'list', 'auto_reply'].includes(h('precedence'))
    || !!mail.headers?.get?.('list-id') || !!mail.headers?.get?.('x-autoreply') || !!mail.headers?.get?.('x-autorespond')
    || /^(mailer-daemon|postmaster|no-?reply|do-?not-?reply)@/.test(from);
};

// Keeps what the person wrote: quoted history (« > », « Le … a écrit : », « On … wrote: ») removed
function newText(mail) {
  let text = String(mail.text || '').replace(/\r\n/g, '\n');
  if (!text && mail.html) text = String(mail.html).replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const lines = text.split('\n');
  const out = [];
  for (const line of lines) {
    if (/^\s*>/.test(line)) break;
    if (/^(le|on|am|el|il|em)\s.{4,200}(a écrit|wrote|schrieb|escribió|ha scritto|escreveu)\s*:\s*$/i.test(line.trim())) break;
    if (/^-{2,}\s*(original message|message d'origine|ursprüngliche nachricht)/i.test(line.trim())) break;
    out.push(line);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, 8000);
}

// One parsed message (mailparser) for a server, in the language the bot uses with that person.
// Returns what happened, for the tests and logs.
// opts.release: a message let out of the quarantine by a founder (the filters are not run again)
async function processEmail(client, guildId, mail, s, opts = {}) {
  const address = String(mail.from?.value?.[0]?.address || '').trim().toLowerCase();
  // v12: each message is handled once — a webhook the provider sends again, or a message read
  // twice, is recognised by its Message-ID (else its sender, date, subject and text). A message let
  // out of the quarantine was seen already: it goes through. The fingerprint is freed when the
  // handling fails, so that the provider's next try is not lost.
  const db = getTenantDb(guildId);
  const fp = opts.release ? null : fingerprint(mail);
  if (fp && !(await db('INSERT IGNORE INTO email_inbound_seen (fingerprint) VALUES (?)', [fp])).affectedRows) return { skipped: 'doublon' };
  try {
    const res = await require('./i18n').inMemberLang(ownerIdFor(address), guildId, client, () => processEmailInLang(client, guildId, mail, s, opts));
    if (fp && res?.ticketId) await db('UPDATE email_inbound_seen SET ticket_id = ? WHERE fingerprint = ?', [res.ticketId, fp]).catch(() => null);
    if (res?.ticketId) await logged(db, { ticketId: res.ticketId });
    return res;
  } catch (err) {
    await logged(db, { result: 'failed', error: err.message });
    if (fp) await db('DELETE FROM email_inbound_seen WHERE fingerprint = ?', [fp]).catch(() => null);
    throw err;
  }
}

// v20.3: what came in, in the journal of the exchanges (utils/exchanges.js); what goes out is in the outbox
const logged = (db, entry) => require('./exchanges').write(db, { connector: 'email', direction: 'in', what: 'message', ...entry });

// What makes an incoming message the same message, whatever the way it came in
function fingerprint(mail) {
  const id = String(mail.messageId || '').trim().toLowerCase();
  const basis = id ? `id:${id}` : `fields:${String(mail.from?.value?.[0]?.address || '').toLowerCase()}|${mail.date ? new Date(mail.date).toISOString() : ''}|${mail.subject || ''}|${String(mail.text || mail.html || '').slice(0, 2000)}`;
  return crypto.createHash('sha256').update(basis).digest('hex');
}

async function processEmailInLang(client, guildId, mail, s, opts = {}) {
  const db = getTenantDb(guildId);
  const fromVal = mail.from?.value?.[0];
  const address = String(fromVal?.address || '').trim().toLowerCase();
  // v12.3: a mail server saying that one of our replies did not arrive (its sender may be empty)
  const bounce = await require('./emailBounces').handle(client, db, guildId, mail);
  if (bounce) return bounce;
  if (!EMAIL_RE.test(address) || address === String(s.address).toLowerCase()) return { skipped: 'expéditeur' };
  if (AUTO(mail)) return { skipped: 'automatique' };
  const addresses = await listAddresses(db);
  if (addresses.some(a => a.address === address)) return { skipped: 'expéditeur' }; // one of our own addresses
  // Import rules, spam seen by the mail servers, loops (utils/mailFilter.js)
  if (!opts.release) {
    const filter = require('./mailFilter');
    const d = await filter.decide(db, guildId, mail, s, address);
    if (d.action === 'drop') return { skipped: d.reason };
    if (d.action === 'quarantine') return { quarantined: await filter.quarantine(db, mail, address, d.reason, d.score ?? null), reason: d.reason };
  }
  const ownerId = ownerIdFor(address);
  const { createManager } = require('./ticketManager');
  const tm = createManager(db, client, guildId);
  if (await tm.isBlacklisted(ownerId)) return { skipped: 'bloqué' };
  if (!(await require('./rateLimit').allowBurst(`mailin:${guildId}:${ownerId}`, 10, 3600 * 1000))) return { skipped: 'trop de messages' };

  // v14.3: the answer of a third party the staff wrote to (right token, that address): in its own thread
  const side = await require('./sideConversations').receive({ db, guildId, mail, settings: s, address });
  if (side) return side;

  // Attachments, and the images pasted in the message (those of a signature left out, v12.3): kept or refused per the server's settings
  const attach = require('./emailAttachments');
  const decisions = await attach.decide(db, await attach.pickFiles(db, mail), s, guildId);
  const body = [newText(mail), ...decisions.map(d => d.line)].filter(Boolean).join('\n') || '*[aucun texte]*';
  // Once the message is in its ticket: the kept files are written, linked to that note
  const keepFiles = async ticket => {
    if (!decisions.some(d => d.keep)) return;
    const [note] = await db("SELECT MAX(id) AS id FROM ticket_notes WHERE ticket_id = ? AND author_id = ? AND source = 'user'", [ticket.id, ownerId]);
    const rows = await attach.store(db, guildId, ticket.id, note?.id || null, decisions);
    if (attach.attachSettings(s).postDiscord) await attach.postToChannel(await tm.channelOf(ticket), rows);
  };
  await upsertContact(db, address, fromVal?.name || null);
  const user = userFor(ownerId, address, fromVal?.name || null, guildId);

  // The answer to a ticket: right token, same sender, ticket still open
  const threadId = threadTicketId(guildId, mail);
  if (threadId) {
    const [t] = await db("SELECT * FROM tickets WHERE id = ? AND owner_id = ? AND status = 'open'", [threadId, ownerId]);
    if (t) {
      await tm.relayToTicket(t, user, body, []);
      await keepFiles(t).catch(err => console.error('email: pièces jointes', guildId, err.message));
      if (mail.messageId) await db('INSERT INTO email_threads (ticket_id, last_message_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE last_message_id = VALUES(last_message_id)', [t.id, String(mail.messageId).slice(0, 255)]);
      await require('./ticketCc').addFromMail(db, t, mail, address).catch(() => null); // people the requester put in copy later
      return { ticketId: t.id, created: false };
    }
    // Someone in copy of that ticket answering in its thread: their message goes into it
    const [tc] = await db("SELECT * FROM tickets WHERE id = ? AND status = 'open'", [threadId]);
    if (tc && await require('./ticketCc').isCc(db, tc.id, address)) {
      await tm.relayToTicket(tc, user, body, []);
      await keepFiles(tc).catch(err => console.error('email: pièces jointes', guildId, err.message));
      if (mail.messageId) await db('INSERT INTO email_threads (ticket_id, last_message_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE last_message_id = VALUES(last_message_id)', [tc.id, String(mail.messageId).slice(0, 255)]);
      return { ticketId: tc.id, created: false, cc: true };
    }
    // v12: the requester answers in the thread of their ticket closed less than reopen_days ago
    // (right token, same address): it is reopened rather than a new ticket opened
    const days = Number(s.reopen_days) || 0;
    if (days > 0) {
      const [closed] = await db("SELECT * FROM tickets WHERE id = ? AND owner_id = ? AND status = 'closed' AND anonymized_at IS NULL AND closed_at >= NOW() - INTERVAL ? DAY", [threadId, ownerId, days]);
      if (closed) {
        await tm.reopenTicket(closed, { ...user, reason: 'email_reply' });
        const [fresh] = await db('SELECT * FROM tickets WHERE id = ?', [closed.id]);
        await tm.relayToTicket(fresh, user, body, []);
        await keepFiles(fresh).catch(err => console.error('email: pièces jointes', guildId, err.message));
        if (mail.messageId) await db('INSERT INTO email_threads (ticket_id, last_message_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE last_message_id = VALUES(last_message_id)', [closed.id, String(mail.messageId).slice(0, 255)]);
        return { ticketId: closed.id, created: false, reopened: true };
      }
    }
  }
  // No reference to one of their open tickets: a new e-mail is a new request, as in any helpdesk.
  // (It used to join the sender's open ticket — or one they only take part in, whose owner then
  // read it.) Answers stay in their thread through the token or In-Reply-To above.
  const [cfg] = await db('SELECT max_tickets_per_day FROM guild_config WHERE id = 1');
  if (cfg?.max_tickets_per_day && await tm.getDailyTicketCount(ownerId) >= cfg.max_tickets_per_day) return { skipped: 'limite quotidienne' };
  // Senders can be made up at will: new tickets by e-mail are capped per server as well
  if (!(await require('./rateLimit').allowBurst(`mailnew:${guildId}`, NEW_PER_HOUR, 3600 * 1000))) return { skipped: 'trop de nouveaux tickets par e-mail' };
  const mailSubject = String(mail.subject || '').replace(/^\s*((re|fwd?|tr|aw|wg)\s*:\s*)+/i, '').trim().slice(0, 100) || null;
  // Delivered to one of the additional addresses: its subject replaces the subject line (kept in the message)
  const route = addresses.length ? await routeOf(db, mail) : null;
  const subject = route?.subject || mailSubject;
  const firstBody = route?.subject && mailSubject ? `**Objet :** ${mailSubject}\n\n${body}` : body;
  const res = await tm.createTicket(user, firstBody, [], subject, { forceNew: true, distinct: true, address: route?.address || s.oauth_account || s.address || null });
  if (!res?.ticket) return { skipped: 'ticket impossible' };
  if (res.created && route) {
    await db('INSERT INTO email_threads (ticket_id, via_address_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE via_address_id = VALUES(via_address_id)', [res.ticket.id, route.id]);
    if (route.tag_id && (await db('INSERT IGNORE INTO ticket_tag_assignments (ticket_id, tag_id) SELECT ?, id FROM ticket_tags WHERE id = ?', [res.ticket.id, route.tag_id])).affectedRows) {
      const { recordEvent } = require('./audit');
      await recordEvent(db, { actor: ROUTE_ACTOR, action: 'ticket_tag_add', ticketId: res.ticket.id, targetType: 'tag', targetId: route.tag_id, details: { address: route.address } }).catch(() => null);
      await require('./channelVisibility').syncAfterTagChange(db, client, guildId, res.ticket.id, route.tag_id).catch(() => null);
      // The tag may send the ticket to a team (routing at opening ran before the tag)
      const [fresh] = await db('SELECT * FROM tickets WHERE id = ?', [res.ticket.id]);
      if (fresh && !fresh.team_id) await require('./teams').routeTicket({ db, tm, ticket: fresh }).catch(() => null);
    }
  }
  await keepFiles(res.ticket).catch(err => console.error('email: pièces jointes', guildId, err.message));
  if (mail.messageId) await db('INSERT INTO email_threads (ticket_id, last_message_id) VALUES (?, ?) ON DUPLICATE KEY UPDATE last_message_id = VALUES(last_message_id)', [res.ticket.id, String(mail.messageId).slice(0, 255)]);
  if (res.created) {
    // Before the acknowledgement, so that the people in copy get it too
    const [fresh] = await db('SELECT * FROM tickets WHERE id = ?', [res.ticket.id]);
    if (fresh) await require('./ticketCc').addFromMail(db, fresh, mail, address).catch(err => console.error('email: copies', guildId, err.message));
  }
  if (res.created) await tm.sendWelcomeDm(user, true, subject, res.ticket.id).catch(() => null);
  return { ticketId: res.ticket.id, created: !!res.created, ...(route ? { via: route.address } : {}) };
}

// Reads the unread messages of a server's mailbox (BullMQ job « email-fetch », every minute)
async function fetchMailbox(client, guildId) {
  const db = getTenantDb(guildId);
  const s = await emailSettings(db, { withSecrets: true });
  if (!s.enabled) return { skipped: 'désactivé' };
  if (s.inbound_mode === 'webhook') return { skipped: 'webhook' };
  const { getRedis } = require('./redis');
  if (!(await getRedis().set(`lock:email:${guildId}`, '1', 'EX', 300, 'NX'))) return { skipped: 'déjà en cours' };
  const { simpleParser } = require('mailparser');
  let imap = null, handled = 0;
  try {
    imap = await imapClient(s);
    await imap.connect();
    const lock = await imap.getMailboxLock('INBOX');
    try {
      const uids = (await imap.search({ seen: false }, { uid: true })) || [];
      for (const uid of uids.slice(0, MAX_PER_RUN)) {
        const msg = await imap.fetchOne(String(uid), { source: true, size: true }, { uid: true });
        // Marked as read first: a message that breaks the parser is never read again and again
        await imap.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
        if (!msg?.source || msg.size > MAX_BYTES) continue;
        const mail = await simpleParser(msg.source);
        mail._raw = msg.source; // kept if the message goes to the quarantine
        try {
          await processEmail(client, guildId, mail, s);
          handled++;
        } catch (err) {
          // v12: not lost — unread again for the next run (5 tries a day at most); the fingerprint
          // (email_inbound_seen) was freed, and a part already done is not done twice
          console.error('email: message', guildId, err.message);
          const tries = await getRedis().incr(`emailretry:${guildId}:${uid}`).catch(() => 99);
          await getRedis().expire(`emailretry:${guildId}:${uid}`, 86400).catch(() => null);
          if (tries <= 5) await imap.messageFlagsRemove(String(uid), ['\\Seen'], { uid: true }).catch(() => null);
        }
      }
    } finally { lock.release(); }
    await db('UPDATE email_settings SET last_fetch_at = NOW(), last_error = NULL WHERE id = 1');
    return { handled };
  } catch (err) {
    await db('UPDATE email_settings SET last_fetch_at = NOW(), last_error = ? WHERE id = 1', [`Réception : ${err.responseText || err.message}`.slice(0, 300)]).catch(() => null);
    await logged(db, { what: 'read', result: 'failed', error: err.responseText || `${err.message} ${err.code || ''}` });
    return { error: err.message };
  } finally {
    await imap?.logout().catch(() => null);
    await getRedis().del(`lock:email:${guildId}`).catch(() => null);
  }
}

async function runEmailFetch(client) {
  const { globalQuery } = require('./globalDb');
  const guilds = await globalQuery("SELECT guild_id FROM guilds WHERE status = 'active'");
  let handled = 0;
  for (const { guild_id: guildId } of guilds) {
    // The quarantine keeps 30 days (checked once an hour per space)
    if (await require('./redis').getRedis().set(`lock:eqpurge:${guildId}`, '1', 'EX', 3600, 'NX').catch(() => null)) {
      await require('./mailFilter').purgeQuarantine(getTenantDb(guildId));
      // Fingerprints of the messages received (v12): 30 days are enough to recognise a message sent again
      await getTenantDb(guildId)('DELETE FROM email_inbound_seen WHERE created_at < NOW() - INTERVAL 30 DAY').catch(() => null);
    }
    // A box whose e-mails arrive by webhook is not read over IMAP
    const [on] = await getTenantDb(guildId)("SELECT enabled FROM email_settings WHERE id = 1 AND enabled = 1 AND inbound_mode = 'imap'").catch(() => []);
    if (!on) continue;
    const r = await fetchMailbox(client, guildId);
    handled += r.handled || 0;
  }
  return { handled };
}

module.exports = {
  listAddresses, recipientsOf, routeOf,
  isEmailOwner, isExternalOwner, ownerIdFor, userFor, requesterTicket, emailLook, emailSettings, saveEmailSettings, testEmailSettings, sendToEmailOwner, processEmail,
  fetchMailbox, runEmailFetch, upsertContact, threadTicketId, subjectTag, tokenFor, renderPayload, newText, contactOf,
  smtpTransport, imapClient, EMAIL_RE, SMTP_PORTS, fingerprint,
};
