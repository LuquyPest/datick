// Tickets by WhatsApp, Telegram and SMS (v12.4). A message sent to the space's number or bot opens a
// ticket, or goes on the person's open one; what the bot would send them by DM goes back through the
// same channel. Each space connects its own accounts (Réglages → Messageries):
//   WhatsApp  the Cloud API of Meta        Telegram  a bot of @BotFather
//   SMS       Twilio, or any gateway able to POST { from, text, id }
//   Messenger, Instagram   a page of Facebook (v14.9, utils/metaMessaging.js)
// Messages arrive on POST /api/messaging/<channel>/<space>.<secret> (web/routes/messaging.js). On top
// of the secret of the address, the signature of the provider is required where there is one.
// The person is « wa: », « tg: », « sms: », « fb: » or « ig: » + a hash (utils/requesterKinds.js); how to reach them is
// kept in messaging_contacts. The secrets are sealed and never sent back.
const crypto = require('crypto');
const { getTenantDb } = require('./tenantDb');
const { seal, open } = require('./secretBox');
const { config } = require('./config');
const { parseJsonField } = require('./jsonField');

const CHANNELS = ['whatsapp', 'messenger', 'instagram', 'telegram', 'sms'];
const PAGES = ['messenger', 'instagram'];
const LABELS = { whatsapp: 'WhatsApp', messenger: 'Messenger', instagram: 'Instagram', telegram: 'Telegram', sms: 'SMS' };
const PREFIX = { whatsapp: 'wa', messenger: 'fb', instagram: 'ig', telegram: 'tg', sms: 'sms' };
const OWNER_RE = /^(wa|fb|ig|tg|sms):[0-9a-f]{24}$/;
const TOKEN_RE = /^(\d{17,20})\.([A-Za-z0-9_-]{40,60})$/;
const PHONE_RE = /^\+[1-9]\d{6,14}$/;
const SECRETS = { whatsapp: ['accessToken', 'appSecret'], messenger: ['pageToken', 'appSecret'], instagram: ['pageToken', 'appSecret'], telegram: ['botToken'], sms: ['authToken', 'token'] };
const MAX_TEXT = { whatsapp: 4096, messenger: 1900, instagram: 1000, telegram: 4096, sms: 1600 };
const MAX_BYTES = { instagram: 1000 }; // Instagram counts bytes: an accent is two of them
const MAX_FILE = 20 * 1024 * 1024;
const WINDOWED = ['whatsapp', ...PAGES];
const WINDOW_MS = 24 * 3600 * 1000; // those of Meta: free answers up to 24 h after the person's last message
const NEW_PER_HOUR = 60;            // new tickets per channel, per space and per hour
const SMS_PER_DAY = 1000;           // each SMS is paid for

const meta = () => require('./metaMessaging');
const waBase = () => (process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v26.0').replace(/\/$/, '');
const tgBase = () => (process.env.TELEGRAM_API_URL || 'https://api.telegram.org').replace(/\/$/, '');
const twBase = () => (process.env.TWILIO_API_URL || 'https://api.twilio.com').replace(/\/$/, '');
const base = () => (config.webServerBaseUrl || '').replace(/\/$/, '');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const same = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const hmac = (algo, key, data, out) => crypto.createHmac(algo, key).update(data).digest(out);

const channelOf = ownerId => Object.keys(PREFIX).find(c => String(ownerId || '').startsWith(`${PREFIX[c]}:`)) || null;
const isMessagingOwner = id => OWNER_RE.test(String(id || ''));
const ownerIdFor = (channel, remoteId) => `${PREFIX[channel]}:${crypto.createHash('sha256').update(String(remoteId)).digest('hex').slice(0, 24)}`;
const urlOf = (channel, token) => `${base()}/api/messaging/${channel}/${token}`;
// Given to Meta (verify token) and to Telegram (secret_token): told by the address, never the address itself
const checkWord = (channel, token) => crypto.createHash('sha256').update(`${channel}:${token}`).digest('hex').slice(0, 40);
const digits = v => (/^\d{6,15}$/.test(String(v || '')) ? `+${v}` : null);

// ── Settings of the space: one row per channel ──
async function load(db, channel) {
  const [row] = await db('SELECT * FROM messaging_channels WHERE channel = ?', [channel]).catch(() => []);
  let secrets = {}, token = null;
  try { secrets = row?.secrets ? JSON.parse(open(row.secrets)) : {}; token = row?.token ? open(row.token) : null; } catch { /* key changed: to be entered again */ }
  return { channel, enabled: !!Number(row?.enabled), config: { ack: true, reopenHours: 24, ...(parseJsonField(row?.config, {}) || {}) }, secrets, token, lastInboundAt: row?.last_inbound_at || null, lastError: row?.last_error || null };
}
const view = s => ({
  enabled: s.enabled, ...s.config, url: s.token ? urlOf(s.channel, s.token) : null, lastInboundAt: s.lastInboundAt, lastError: s.lastError,
  ...(WINDOWED.includes(s.channel) && s.token ? { verifyToken: checkWord(s.channel, s.token) } : {}),
  ...Object.fromEntries(SECRETS[s.channel].map(k => [`${k}Set`, !!s.secrets[k]])),
});
const views = async db => Object.fromEntries(await Promise.all(CHANNELS.map(async c => [c, view(await load(db, c))])));
const newToken = guildId => `${guildId}.${crypto.randomBytes(32).toString('base64url')}`;
const setError = (db, channel, text) => db('UPDATE messaging_channels SET last_error = ? WHERE channel = ?', [text ? String(text).slice(0, 300) : null, channel]).catch(() => null);

// Secrets left empty keep the saved ones. → { ok } or { error }
async function save(db, guildId, channel, input = {}) {
  const cur = await load(db, channel);
  const str = (k, max = 300) => (typeof input[k] === 'string' ? input[k].trim().slice(0, max) : '');
  const secrets = Object.fromEntries(SECRETS[channel].map(k => [k, str(k, 1000) || cur.secrets[k] || null]));
  const hours = input.reopenHours === undefined ? cur.config.reopenHours : Number(input.reopenHours);
  if (!Number.isInteger(hours) || hours < 0 || hours > 720) return { error: 'Réouverture : de 0 à 720 heures' };
  const cfg = { ack: input.ack === undefined ? cur.config.ack : input.ack === true, reopenHours: hours };
  const enabled = input.enabled === true;
  if (channel === 'whatsapp') {
    cfg.phoneNumberId = str('phoneNumberId', 32);
    if (cfg.phoneNumberId && !/^\d{5,32}$/.test(cfg.phoneNumberId)) return { error: 'WhatsApp : l\'identifiant du numéro ne contient que des chiffres (ce n\'est pas le numéro de téléphone)' };
    cfg.businessId = str('businessId', 32);
    if (cfg.businessId && !/^\d{5,32}$/.test(cfg.businessId)) return { error: 'WhatsApp : l\'identifiant du compte WhatsApp Business ne contient que des chiffres' };
    if (enabled && (!cfg.phoneNumberId || !secrets.accessToken || !secrets.appSecret)) return { error: 'WhatsApp : identifiant du numéro, jeton d\'accès et clé secrète de l\'application requis' };
  } else if (PAGES.includes(channel)) {
    const r = meta().clean(channel, enabled, secrets, str);
    if (r.error) return r;
    Object.assign(cfg, r.cfg);
  } else if (channel === 'telegram') {
    cfg.username = cur.config.username || null;
    if (secrets.botToken && !/^\d{5,20}:[A-Za-z0-9_-]{30,100}$/.test(secrets.botToken)) return { error: 'Telegram : jeton invalide (celui donné par @BotFather, 123456:ABC…)' };
    if (enabled && !secrets.botToken) return { error: 'Telegram : jeton du bot requis' };
  } else {
    cfg.provider = ['twilio', 'http'].includes(input.provider) ? input.provider : 'twilio';
    // The secret of one provider never follows to the other
    if (cur.config.provider && cur.config.provider !== cfg.provider) for (const k of SECRETS.sms) secrets[k] = str(k, 1000) || null;
    if (cfg.provider === 'twilio') {
      Object.assign(cfg, { accountSid: str('accountSid', 64), from: str('from', 32).replace(/[\s.-]/g, '') });
      if (enabled && (!/^AC[0-9a-f]{32}$/i.test(cfg.accountSid) || !PHONE_RE.test(cfg.from) || !secrets.authToken)) return { error: 'Twilio : Account SID (AC…), jeton et numéro au format international (+33…) requis' };
    } else {
      cfg.url = str('url', 500);
      let u = null;
      try { u = new URL(cfg.url); } catch { /* invalid */ }
      if (enabled && u?.protocol !== 'https:') return { error: 'Passerelle HTTP : une adresse https://' };
    }
  }
  const token = cur.token || newToken(guildId);
  if (channel === 'telegram') {
    const r = await registerTelegram({ enabled, secrets, token }, cur, cfg);
    if (r.error) return r;
  }
  if (PAGES.includes(channel) && enabled) {
    const r = await meta().subscribe(channel, secrets, cfg);
    if (r.error) return r;
  }
  await db(`INSERT INTO messaging_channels (channel, enabled, config, secrets, token) VALUES (?, ?, ?, ?, ?)
    ON DUPLICATE KEY UPDATE enabled = VALUES(enabled), config = VALUES(config), secrets = VALUES(secrets), token = VALUES(token), last_error = NULL`,
  [channel, enabled ? 1 : 0, JSON.stringify(cfg), seal(JSON.stringify(secrets)), seal(token)]);
  return { ok: true };
}
// A new address: the one given to the provider stops working at once (in case it leaked)
async function regenerate(db, guildId, channel) {
  const s = await load(db, channel);
  if (!s.token) return { error: 'Canal pas encore enregistré' };
  const token = newToken(guildId);
  if (channel === 'telegram') {
    const r = await registerTelegram({ ...s, token }, s, s.config);
    if (r.error) return r;
  }
  await db('UPDATE messaging_channels SET token = ? WHERE channel = ?', [seal(token), channel]);
  return { ok: true };
}

// ── HTTP calls to the providers ──
async function call(url, { headers = {}, body, method } = {}) {
  const r = await fetch(url, { method: method || (body === undefined ? 'GET' : 'POST'), redirect: 'error', signal: AbortSignal.timeout(15000), headers, body });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { ok: r.ok, status: r.status, json };
}
const jsonBody = o => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
const formBody = fields => { const f = new FormData(); for (const [k, v, name] of fields) { if (name) f.append(k, v, name); else f.append(k, v); } return f; };
// The answer of Telegram never comes back with the address called: it holds the token of the bot
async function telegram(token, method, payload, form = null) {
  try {
    const r = await call(`${tgBase()}/bot${token}/${method}`, form ? { body: form } : jsonBody(payload || {}));
    return r.json?.ok ? { ok: true, result: r.json.result } : { error: r.json?.description || `réponse ${r.status}`, status: r.status };
  } catch { return { error: 'injoignable', status: 0 }; }
}
// The bot is told where to send its messages: nothing to paste anywhere
async function registerTelegram(next, cur, cfg) {
  if (!next.enabled) {
    if (cur.enabled && cur.secrets.botToken) await telegram(cur.secrets.botToken, 'deleteWebhook');
    return { ok: true };
  }
  const me = await telegram(next.secrets.botToken, 'getMe');
  if (me.error) return { error: `Telegram : ${me.error}` };
  const r = await telegram(next.secrets.botToken, 'setWebhook', { url: urlOf('telegram', next.token), secret_token: checkWord('telegram', next.token), allowed_updates: ['message'] });
  if (r.error) return { error: `Telegram : ${r.error}` };
  if (cur.enabled && cur.secrets.botToken && cur.secrets.botToken !== next.secrets.botToken) await telegram(cur.secrets.botToken, 'deleteWebhook');
  cfg.username = me.result?.username || null;
  return { ok: true };
}

// A file of the provider: size capped while reading, https and the provider's own hosts only
async function download(url, headers, hosts, own) {
  const u = new URL(url);
  const local = new URL(own);
  if (u.host !== local.host && (u.protocol !== 'https:' || !hosts.some(h => u.hostname === h || u.hostname.endsWith(`.${h}`)))) throw fail('Fichier : adresse refusée');
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw fail(`Fichier : réponse ${r.status}`);
  const chunks = [];
  let size = 0;
  for await (const c of r.body) { size += c.length; if (size > MAX_FILE) throw fail('Fichier trop volumineux'); chunks.push(c); }
  return { buffer: Buffer.concat(chunks), mimetype: String(r.headers.get('content-type') || '').split(';')[0] };
}
const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'video/mp4': 'mp4', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr', 'application/pdf': 'pdf', 'text/plain': 'txt' };
const named = (name, kind, mime) => String(name || `${kind}.${EXT[mime] || 'bin'}`).replace(/[\\/\r\n]+/g, '_').slice(0, 100);

// ── What each provider sends → { id, remoteId, phone, name, lang, text, files: [() → { buffer, mimetype, originalname }] } ──
function readWhatsapp(s, raw, headers) {
  if (!same(headers['x-hub-signature-256'], `sha256=${hmac('sha256', s.secrets.appSecret || '', raw, 'hex')}`) || !s.secrets.appSecret) throw fail('Signature Meta invalide', 401);
  const body = JSON.parse(raw.toString('utf8'));
  const messages = [], failures = [];
  for (const change of (body.entry || []).flatMap(e => e?.changes || [])) {
    const v = change?.value;
    if (change?.field !== 'messages' || !v || String(v.metadata?.phone_number_id) !== s.config.phoneNumberId) continue;
    for (const st of v.statuses || []) if (st?.status === 'failed') failures.push({ id: st.id, reason: [st.errors?.[0]?.title, st.errors?.[0]?.error_data?.details].filter(Boolean).join(' : ') });
    for (const m of v.messages || []) {
      // Since 2026 the number may be missing: the identity is the ID given to this business
      const remoteId = m?.from_user_id || m?.from;
      if (!remoteId || !m.id || ['reaction', 'system'].includes(m.type)) continue;
      const card = (v.contacts || []).find(c => (c.user_id && c.user_id === m.from_user_id) || (c.wa_id && c.wa_id === m.from)) || {};
      const media = ['image', 'video', 'audio', 'document', 'sticker'].includes(m.type) ? m[m.type] : null;
      const place = m.location && `📍 ${[m.location.name, m.location.address].filter(Boolean).join(', ')} https://www.openstreetmap.org/?mlat=${Number(m.location.latitude)}&mlon=${Number(m.location.longitude)}`;
      const people = Array.isArray(m.contacts) && m.contacts.map(c => `👤 ${[c?.name?.formatted_name, ...(c?.phones || []).map(p => p?.phone)].filter(Boolean).join(' · ')}`).join('\n');
      messages.push({
        id: m.id, remoteId, phone: digits(m.from), name: card.profile?.name || card.profile?.username || null,
        text: m.text?.body || media?.caption || m.button?.text || m.interactive?.button_reply?.title || m.interactive?.list_reply?.title || place || people || '',
        files: media?.id ? [async () => {
          const auth = { Authorization: `Bearer ${s.secrets.accessToken}` };
          const info = await call(`${waBase()}/${encodeURIComponent(media.id)}?phone_number_id=${s.config.phoneNumberId}`, { headers: auth });
          if (!info.ok || !info.json?.url) throw fail(`Fichier : réponse ${info.status}`);
          const f = await download(info.json.url, auth, ['fbsbx.com', 'facebook.com', 'whatsapp.net', 'fbcdn.net'], waBase());
          const mime = String(info.json.mime_type || f.mimetype).split(';')[0];
          return { buffer: f.buffer, mimetype: mime, originalname: named(media.filename, m.type, mime) };
        }] : [],
      });
    }
  }
  return { messages, failures };
}

function readTelegram(s, raw, headers) {
  if (!same(headers['x-telegram-bot-api-secret-token'], checkWord('telegram', s.token))) throw fail('Signature Telegram invalide', 401);
  const m = JSON.parse(raw.toString('utf8'))?.message;
  // One person writing to the bot: groups, channels and other bots are left out
  if (!m?.chat?.id || m.chat.type !== 'private' || m.from?.is_bot) return { messages: [], failures: [] };
  const photo = Array.isArray(m.photo) && m.photo.length ? m.photo[m.photo.length - 1] : null;
  const media = [['document', m.document], ['photo', photo], ['video', m.video], ['audio', m.audio], ['voice', m.voice], ['video', m.video_note]].find(([, x]) => x?.file_id);
  const start = /^\/start(\s|$)/.test(m.text || '');
  return { failures: [], messages: [{
    id: `${m.chat.id}:${m.message_id}`, remoteId: String(m.chat.id), phone: digits(String(m.contact?.user_id === m.from?.id ? m.contact?.phone_number || '' : '').replace(/^\+/, '')), start,
    name: [m.from?.first_name, m.from?.last_name].filter(Boolean).join(' ') || m.from?.username || null, lang: m.from?.language_code,
    text: m.text || m.caption || m.sticker?.emoji || (m.location ? `📍 https://www.openstreetmap.org/?mlat=${Number(m.location.latitude)}&mlon=${Number(m.location.longitude)}` : '')
      || (m.contact ? `👤 ${[m.contact.first_name, m.contact.last_name, m.contact.phone_number].filter(Boolean).join(' ')}` : ''),
    files: media ? [async () => {
      const [kind, f] = media;
      const info = await telegram(s.secrets.botToken, 'getFile', { file_id: f.file_id });
      if (info.error || !info.result?.file_path) throw fail(`Fichier : ${info.error || 'introuvable'}`);
      const got = await download(`${tgBase()}/file/bot${s.secrets.botToken}/${info.result.file_path.split('/').map(encodeURIComponent).join('/')}`, {}, ['telegram.org'], tgBase());
      const mime = f.mime_type || (kind === 'photo' ? 'image/jpeg' : got.mimetype);
      return { buffer: got.buffer, mimetype: mime, originalname: named(f.file_name, kind, mime) };
    }] : [],
  }] };
}

function readSms(s, raw, headers) {
  if (s.config.provider === 'twilio') {
    const p = Object.fromEntries(new URLSearchParams(raw.toString('utf8')));
    const signed = urlOf('sms', s.token) + Object.keys(p).sort().map(k => k + p[k]).join('');
    if (!s.secrets.authToken || !same(headers['x-twilio-signature'], hmac('sha1', s.secrets.authToken, signed, 'base64'))) throw fail('Signature Twilio invalide', 401);
    if (!PHONE_RE.test(p.From || '') || !p.MessageSid) return { messages: [], failures: [] };
    const auth = { Authorization: `Basic ${Buffer.from(`${s.config.accountSid}:${s.secrets.authToken}`).toString('base64')}` };
    const files = Array.from({ length: Math.min(5, Number(p.NumMedia) || 0) }, (_, i) => i).filter(i => p[`MediaUrl${i}`]).map(i => async () => {
      const f = await download(p[`MediaUrl${i}`], auth, ['twilio.com'], twBase());
      const mime = p[`MediaContentType${i}`] || f.mimetype;
      return { buffer: f.buffer, mimetype: mime, originalname: named(null, `mms-${i + 1}`, mime) };
    });
    return { failures: [], messages: [{ id: p.MessageSid, remoteId: p.From, phone: p.From, name: null, text: p.Body || '', files }] };
  }
  const b = JSON.parse(raw.toString('utf8'));
  const from = String(b?.from || '').replace(/[\s.-]/g, '').replace(/^00/, '+');
  if (!PHONE_RE.test(from)) throw fail('from : numéro au format international (+33…) attendu');
  if (typeof b.text !== 'string' || !b.text.trim()) throw fail('text : requis');
  return { failures: [], messages: [{ id: b.id ? String(b.id).slice(0, 200) : null, remoteId: from, phone: from, name: null, text: b.text, files: [] }] };
}
const READ = { whatsapp: readWhatsapp, messenger: (...a) => meta().read(...a), instagram: (...a) => meta().read(...a), telegram: readTelegram, sms: readSms };

// The space an address belongs to, or null (unknown, wrong secret, channel off)
async function resolve(channel, token) {
  const m = TOKEN_RE.exec(String(token || ''));
  if (!m || !CHANNELS.includes(channel)) return null;
  const [g] = await require('./globalDb').globalQuery("SELECT guild_id FROM guilds WHERE guild_id = ? AND status = 'active'", [m[1]]).catch(() => []);
  if (!g) return null;
  const db = getTenantDb(g.guild_id);
  const s = await load(db, channel);
  return s.token && same(s.token, token) && s.enabled ? { guildId: g.guild_id, db, s } : null;
}

// ── Incoming ──
const userFor = (ownerId, contact, guildId) => ({
  id: ownerId, username: (contact.name || contact.phone || LABELS[contact.channel]).slice(0, 100), bot: false,
  tag: [contact.name, contact.phone].filter(Boolean).join(' · ').slice(0, 100) || LABELS[contact.channel],
  send: async payload => sendToOwner(guildId, ownerId, () => payload),
});

// One person's messages one after the other: two sent together must not open two tickets
async function inTurn(key, fn) {
  const redis = require('./redis').getRedis(), mark = crypto.randomUUID();
  for (let i = 0; !(await redis.set(`lock:msgin:${key}`, mark, 'EX', 120, 'NX')); i++) {
    if (i >= 150) throw fail('Message précédent encore en cours', 503);
    await new Promise(r => setTimeout(r, 200));
  }
  try { return await fn(); } finally { if (await redis.get(`lock:msgin:${key}`).catch(() => null) === mark) await redis.del(`lock:msgin:${key}`).catch(() => null); }
}

async function receive(client, space, raw, headers) {
  const { messages, failures } = READ[space.s.channel](space.s, raw, headers);
  const out = [];
  for (const m of messages) {
    const r = await inTurn(`${space.guildId}:${ownerIdFor(space.s.channel, m.remoteId)}`, () => handle(client, space, m));
    out.push(r);
    if (r.ticketId) await logged(space.db, space.s.channel, { direction: 'in', ticketId: r.ticketId });
  }
  for (const f of failures) await onFailure(space, f);
  await space.db('UPDATE messaging_channels SET last_inbound_at = NOW(), last_error = NULL WHERE channel = ?', [space.s.channel]);
  return out;
}

// v20.3: the journal of the exchanges (utils/exchanges.js): that a message passed, never what it says
const logged = (db, channel, entry) => require('./exchanges').write(db, { connector: channel, what: 'message', ...entry });

async function handle(client, { guildId, db, s }, m) {
  // Each message once: the providers send again what they believe lost
  const fp = m.id && crypto.createHash('sha256').update(`${s.channel}:${m.id}`).digest('hex');
  if (fp && !(await db('INSERT IGNORE INTO email_inbound_seen (fingerprint) VALUES (?)', [fp])).affectedRows) return { skipped: 'doublon' };
  const ownerId = ownerIdFor(s.channel, m.remoteId);
  const i18n = require('./i18n');
  try {
    if (m.lang) await i18n.rememberLocale(ownerId, m.lang);
    const r = await i18n.inMemberLang(ownerId, guildId, client, () => handleInLang(client, { guildId, db, s }, m, ownerId));
    if (fp && r.ticketId) await db('UPDATE email_inbound_seen SET ticket_id = ? WHERE fingerprint = ?', [r.ticketId, fp]).catch(() => null);
    return r;
  } catch (err) {
    if (fp) await db('DELETE FROM email_inbound_seen WHERE fingerprint = ?', [fp]).catch(() => null); // the provider's next try is not lost
    throw err;
  }
}

async function handleInLang(client, { guildId, db, s }, m, ownerId) {
  const { t } = require('./i18n');
  const { allowBurst, firstOverflow } = require('./rateLimit');
  const tm = require('./ticketManager').createManager(db, client, guildId);
  if (await tm.isBlacklisted(ownerId)) return { skipped: 'bloqué' };
  const flood = `msgin:${guildId}:${ownerId}`;
  if (!(await allowBurst(flood, 40, 10 * 60 * 1000))) {
    if (await firstOverflow(flood)) await sendText(s, m, t('portal.tooManyMessages')).catch(() => null);
    return { skipped: 'trop de messages' };
  }
  const name = m.name ? String(m.name).replace(/[\r\n\t<>"]+/g, ' ').trim().slice(0, 100) || null : null;
  await db(`INSERT INTO messaging_contacts (owner_id, channel, remote_id, phone, name, last_inbound_at) VALUES (?, ?, ?, ?, ?, NOW())
    ON DUPLICATE KEY UPDATE phone = COALESCE(VALUES(phone), phone), name = COALESCE(VALUES(name), name), last_inbound_at = NOW()`, [ownerId, s.channel, String(m.remoteId).slice(0, 191), m.phone || null, name]);
  if (m.start) { await sendText(s, m, t('messaging.start')); return { skipped: 'start' }; }

  const [contact] = await db('SELECT channel, phone, name FROM messaging_contacts WHERE owner_id = ?', [ownerId]);
  if (!contact.name && m.lookup) {
    contact.name = String(await m.lookup() || '').replace(/[\r\n\t<>"]+/g, ' ').trim().slice(0, 100) || null;
    if (contact.name) await db('UPDATE messaging_contacts SET name = ? WHERE owner_id = ?', [contact.name, ownerId]);
  }
  const user = userFor(ownerId, contact, guildId);
  let text = String(m.text || '').trim().slice(0, 4000);
  const files = [];
  for (const get of m.files) {
    try { const f = await get(); files.push({ ...f, size: f.buffer.length }); } catch (err) {
      if (err.status !== 400) throw err;
      text = [text, `*[${err.message}]*`].filter(Boolean).join('\n');
    }
  }
  if (!text && !files.length) text = '*[message non pris en charge]*';

  const add = async (ticket, said, joined) => {
    if (!joined.length) return tm.relayToTicket(ticket, user, said, []);
    const r = await require('./requesterFiles').addFiles({ db, guildId, tm, ticket, user, files: joined, text: said });
    return r.sent;
  };
  // Their open ticket goes on; one closed a short while ago opens again; else a new one
  const [opened] = await db("SELECT * FROM tickets WHERE owner_id = ? AND status = 'open' AND deleted_at IS NULL ORDER BY id DESC LIMIT 1", [ownerId]);
  if (opened) {
    if (!(await add(opened, text, files))) throw fail('Ticket injoignable', 503);
    return { ticketId: opened.id, created: false };
  }
  const hours = Number(s.config.reopenHours) || 0;
  const [closed] = hours ? await db("SELECT * FROM tickets WHERE owner_id = ? AND status = 'closed' AND deleted_at IS NULL AND anonymized_at IS NULL AND closed_at >= NOW() - INTERVAL ? HOUR ORDER BY id DESC LIMIT 1", [ownerId, hours]) : [];
  if (closed) {
    await tm.reopenTicket(closed, { ...user, reason: 'message' });
    const [fresh] = await db('SELECT * FROM tickets WHERE id = ?', [closed.id]);
    if (!(await add(fresh, text, files))) throw fail('Ticket injoignable', 503);
    return { ticketId: closed.id, created: false, reopened: true };
  }
  const [cfg] = await db('SELECT max_tickets_per_day FROM guild_config WHERE id = 1');
  const max = cfg?.max_tickets_per_day;
  if (max && await tm.getDailyTicketCount(ownerId) >= max) { await sendText(s, m, t('portal.dailyLimit', { max })).catch(() => null); return { skipped: 'limite quotidienne' }; }
  if (!(await allowBurst(`msgnew:${guildId}:${s.channel}`, NEW_PER_HOUR, 3600 * 1000))) return { skipped: 'trop de nouveaux tickets' };
  const subject = text && !text.startsWith('*[') ? text.replace(/\s+/g, ' ').slice(0, 80) : LABELS[s.channel];
  const r = await tm.createTicket(user, text || files.map(f => `📎 ${f.originalname}`).join('\n'), [], subject, { forceNew: true, distinct: true });
  if (!r?.ticket) throw fail('Ticket impossible à ouvrir', 503);
  if (files.length) await add(r.ticket, '', files);
  if (s.config.ack !== false) await tm.sendWelcomeDm(user, true, subject, r.ticket.id).catch(() => null);
  return { ticketId: r.ticket.id, created: true };
}

// ── Outgoing ──
// The words only: a staff reply is its text, a notice keeps its title. No header, footer nor buttons
function plain(payload, staffReply) {
  const { markdownToText } = require('./emailFormat');
  const p = typeof payload === 'string' ? { content: payload } : payload || {};
  const blocks = p.content ? [markdownToText(p.content)] : [];
  for (const e of p.embeds || []) {
    const d = typeof e?.toJSON === 'function' ? e.toJSON() : e?.data || e || {};
    blocks.push([!staffReply && d.title, d.description, ...(d.fields || []).map(f => `${String(f.name).replace(/\u200b/g, '')}${f.name && f.name !== '\u200b' ? ' : ' : ''}${f.value}`)].filter(Boolean).map(x => markdownToText(x)).join('\n\n'));
  }
  return { text: blocks.filter(Boolean).join('\n\n').trim(), files: (p.files || []).filter(f => Buffer.isBuffer(f?.attachment)).map(f => ({ name: f.name || 'fichier', content: f.attachment })) };
}
// Cut between two words, never inside one character
function split(text, max) {
  const out = [];
  let left = text;
  while (left.length > max) {
    const cut = Math.max(left.lastIndexOf('\n', max), left.lastIndexOf(' ', max));
    let at = cut > max / 2 ? cut : max;
    if (/[\uD800-\uDBFF]/.test(left[at - 1])) at--;
    out.push(left.slice(0, at)); left = left.slice(at).trimStart();
  }
  return left ? [...out, left] : out;
}
// Where the provider counts bytes, each piece is cut again until it fits
const pieces = (text, channel) => split(text, MAX_TEXT[channel]).flatMap(function fit(p) {
  return !MAX_BYTES[channel] || Buffer.byteLength(p) <= MAX_BYTES[channel] ? [p] : split(p, Math.ceil(p.length / 2)).flatMap(fit);
});
const waTo = c => (c.phone ? { to: c.phone.slice(1) } : { recipient: c.remoteId });
const waReason = r => r.json?.error?.error_data?.details || r.json?.error?.message || `réponse ${r.status}`;

async function sendWhatsapp(s, c, message) {
  try {
    const j = jsonBody({ messaging_product: 'whatsapp', recipient_type: 'individual', ...waTo(c), ...message });
    const r = await call(`${waBase()}/${s.config.phoneNumberId}/messages`, { ...j, headers: { ...j.headers, Authorization: `Bearer ${s.secrets.accessToken}` } });
    return r.ok ? { ok: true, id: r.json?.messages?.[0]?.id || null } : { error: waReason(r), status: r.status };
  } catch { return { error: 'injoignable', status: 0 }; }
}
// One text → { ok, id } or { error, status }
async function sendText(s, c, text) {
  try {
    if (s.channel === 'telegram') {
      const r = await telegram(s.secrets.botToken, 'sendMessage', { chat_id: c.remoteId, text, link_preview_options: { is_disabled: true } });
      return r.error ? r : { ok: true, id: String(r.result?.message_id || '') };
    }
    if (s.channel === 'whatsapp') {
      return await sendWhatsapp(s, c, { type: 'text', text: { body: text, preview_url: false } });
    }
    if (PAGES.includes(s.channel)) return await meta().sendText(s, c, text);
    if (s.config.provider === 'twilio') {
      const r = await call(`${twBase()}/2010-04-01/Accounts/${encodeURIComponent(s.config.accountSid)}/Messages.json`, {
        headers: { Authorization: `Basic ${Buffer.from(`${s.config.accountSid}:${s.secrets.authToken}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ To: c.phone, From: s.config.from, Body: text }).toString() });
      return r.ok ? { ok: true, id: r.json?.sid || null } : { error: r.json?.message || `réponse ${r.status}`, status: r.status };
    }
    const r = await require('./webhookEmitter').safePostJson(s.config.url, JSON.stringify({ to: c.phone, text }), s.secrets.token ? { Authorization: `Bearer ${s.secrets.token}` } : {});
    return r.status >= 200 && r.status < 300 ? { ok: true, id: null } : { error: r.blocked ? 'adresse refusée (privée ou non https)' : `réponse ${r.status || 'absente'}`, status: r.blocked ? 400 : r.status || 0 };
  } catch { return { error: 'injoignable', status: 0 }; }
}
async function sendFile(s, c, f) {
  try {
    const type = Object.entries(EXT).find(([, e]) => f.name.toLowerCase().endsWith(`.${e}`))?.[0] || 'application/octet-stream';
    if (PAGES.includes(s.channel)) return await meta().sendFile(s, c, f, type);
    const blob = new Blob([f.content], { type });
    if (s.channel === 'telegram') {
      const r = await telegram(s.secrets.botToken, 'sendDocument', null, formBody([['chat_id', c.remoteId], ['document', blob, f.name]]));
      return r.error ? r : { ok: true, id: String(r.result?.message_id || '') };
    }
    const auth = { Authorization: `Bearer ${s.secrets.accessToken}` };
    const up = await call(`${waBase()}/${s.config.phoneNumberId}/media`, { headers: auth, body: formBody([['messaging_product', 'whatsapp'], ['type', type], ['file', blob, f.name]]) });
    if (!up.ok || !up.json?.id) return { error: waReason(up), status: up.status };
    return await sendWhatsapp(s, c, { type: 'document', document: { id: up.json.id, filename: f.name } });
  } catch { return { error: 'injoignable', status: 0 }; }
}
// Refused for a moment (cut, too many, server down): one more try. A cut while SMS leave is not
// tried again: it may have gone out, and each one is paid for
async function trying(s, fn) {
  const r = await fn();
  if (r.ok || !(r.status === 429 || r.status >= 500 || (r.status === 0 && s.channel === 'telegram'))) return r;
  await new Promise(ok => setTimeout(ok, 1500));
  return fn();
}
async function smsLeft(guildId) {
  const key = `msgsms:${guildId}:${new Date().toISOString().slice(0, 10)}`, redis = require('./redis').getRedis();
  const n = await redis.incr(key).catch(() => 0);
  if (n === 1) await redis.expire(key, 2 * 86400).catch(() => null);
  return n <= SMS_PER_DAY;
}

// What the bot would have sent by DM; returns a message-like object, or null (not sent)
async function sendToOwner(guildId, ownerId, build, ticketId = null, opts = {}) {
  const db = getTenantDb(guildId);
  const channel = channelOf(ownerId);
  const s = await load(db, channel);
  const [row] = await db('SELECT channel, remote_id, phone, name, last_inbound_at FROM messaging_contacts WHERE owner_id = ?', [ownerId]).catch(() => []);
  if (!row) return null;
  const c = { ...row, remoteId: row.remote_id };
  const { text, files } = plain(await build(userFor(ownerId, c, guildId)), !!opts.sender);
  if (!text && !files.length) return null;
  const ticket = await require('./emailTickets').requesterTicket(db, ownerId, ticketId);
  const parts = pieces([text, ...(channel === 'sms' ? files.map(f => `📎 ${f.name}`) : [])].filter(Boolean).join('\n'), channel);
  let r = !s.enabled ? { error: 'canal désactivé' } : WINDOWED.includes(channel) && !windowOpen(c.last_inbound_at) ? { error: `plus de 24 h depuis le dernier message de la personne, ${LABELS[channel]} refuse les réponses libres` } : { ok: true };
  const ids = [];
  const steps = [...parts.map(p => () => sendText(s, c, p)), ...(channel === 'sms' ? [] : files.map(f => () => sendFile(s, c, f)))];
  for (const step of steps) {
    if (!r.ok) break;
    if (channel === 'sms' && !(await smsLeft(guildId))) { r = { error: `limite de ${SMS_PER_DAY} SMS par jour atteinte` }; break; }
    r = await trying(s, step);
    if (r.ok && r.id) ids.push(r.id);
  }
  await logged(db, channel, { result: r.ok ? 'ok' : 'failed', status: r.status, error: r.error, ticketId: ticket?.id });
  if (!r.ok) {
    await setError(db, channel, `Envoi : ${r.error}`);
    // Only a reply written by the team is worth telling: a notice that did not leave is in the settings
    if (opts.sender && ticket) await undelivered(db, guildId, ticket.id, channel, r.error);
    return null;
  }
  // WhatsApp says later that a message did not arrive (onFailure)
  if (channel === 'whatsapp' && ticket && opts.sender) for (const id of ids) await watch(guildId, id, ticket.id);
  return { id: ids[0] || `${channel}-${Date.now()}`, channelId: null, [channel]: true, attachments: { first: () => null } };
}
const watch = (guildId, id, ticketId) => (id ? require('./redis').getRedis().set(`msgout:${guildId}:${id}`, String(ticketId), 'EX', 7 * 86400).catch(() => null) : null);
const windowOpen = at => !!at && Date.now() - new Date(at).getTime() < WINDOW_MS;

async function onFailure({ guildId, db }, { id, reason }) {
  const ticketId = id && await require('./redis').getRedis().getdel(`msgout:${guildId}:${id}`);
  if (ticketId) await undelivered(db, guildId, Number(ticketId), 'whatsapp', reason || 'message refusé');
}
// The ticket says it, and the people in charge are told (like an e-mail sent back, utils/emailBounces.js)
async function undelivered(db, guildId, ticketId, channel, reason) {
  const [ticket] = await db('SELECT id, subject FROM tickets WHERE id = ?', [ticketId]);
  if (!ticket) return;
  const { broadcast, sendToUser } = require('./sse');
  const content = `📭 Réponse non remise par ${LABELS[channel]}\n${String(reason).slice(0, 300)}`;
  const ins = await db("INSERT INTO ticket_notes (ticket_id, author_id, author_tag, content, source) VALUES (?, 'system', ?, ?, 'web')", [ticket.id, LABELS[channel], content]);
  broadcast('note', { ticketId: ticket.id, note: { id: ins.insertId, ticket_id: ticket.id, author_id: 'system', author_tag: LABELS[channel], content, source: 'web', created_at: new Date() } }, guildId);
  for (const a of await db('SELECT user_id FROM ticket_assignees WHERE ticket_id = ?', [ticket.id])) sendToUser(guildId, a.user_id, 'reminder', { ticketId: ticket.id, subject: ticket.subject, note: content.split('\n')[0] });
}

// For the ticket page: can the person still be answered freely? null for the other channels.
// templates: a message approved by Meta may still leave (utils/waTemplates.js)
async function stateOf(db, ownerId) {
  const channel = channelOf(ownerId);
  if (!WINDOWED.includes(channel)) return null;
  const [c] = await db('SELECT last_inbound_at FROM messaging_contacts WHERE owner_id = ?', [ownerId]).catch(() => []);
  const s = channel === 'whatsapp' ? await load(db, channel) : null;
  return { channel, label: LABELS[channel], open: windowOpen(c?.last_inbound_at), until: c?.last_inbound_at ? new Date(new Date(c.last_inbound_at).getTime() + WINDOW_MS) : null, templates: !!(s?.enabled && s.config.businessId) };
}

// « Vérifier » (v20.3): the saved keys are read back from the provider, nothing is sent and nothing changes.
// → { ok, detail } or { error }
async function check(db, channel) {
  const s = await load(db, channel), k = s.secrets, c = s.config, name = LABELS[channel];
  const r = await checkKeys(channel, k, c).catch(() => ({ error: 'injoignable' }));
  if (r.skip) return { error: r.skip };
  await logged(db, channel, { what: 'test', result: r.error ? 'failed' : 'ok', status: r.status, error: r.error });
  if (r.error) return { error: `${name} : ${r.error}` };
  if (!s.enabled) await setError(db, channel, null);
  return { ok: true, detail: r.detail };
}
async function checkKeys(channel, k, c) {
  const missing = { skip: 'Enregistre d\'abord les clés' };
  if (channel === 'telegram') {
    if (!k.botToken) return missing;
    const me = await telegram(k.botToken, 'getMe');
    return me.error ? me : { detail: `Le jeton est bon : bot @${me.result?.username}.` };
  }
  if (channel === 'whatsapp') {
    if (!k.accessToken || !c.phoneNumberId) return missing;
    const r = await call(`${waBase()}/${c.phoneNumberId}?fields=verified_name,display_phone_number`, { headers: { Authorization: `Bearer ${k.accessToken}` } });
    return r.ok ? { detail: `Le jeton est bon : numéro ${r.json?.display_phone_number || c.phoneNumberId}.` } : { error: waReason(r), status: r.status };
  }
  if (PAGES.includes(channel)) {
    const id = channel === 'instagram' ? c.accountId : c.pageId;
    if (!k.pageToken || !id) return missing;
    const r = await call(`${meta().base()}/${encodeURIComponent(id)}?fields=name`, { headers: { Authorization: `Bearer ${k.pageToken}` } });
    return r.ok ? { detail: `Le jeton est bon : ${r.json?.name || id}.` } : { error: waReason(r), status: r.status };
  }
  if (c.provider !== 'twilio') return { skip: 'Une passerelle HTTP ne se vérifie qu\'en envoyant un SMS : active le canal et écris-toi depuis un téléphone' };
  if (!k.authToken || !c.accountSid) return missing;
  const r = await call(`${twBase()}/2010-04-01/Accounts/${encodeURIComponent(c.accountSid)}/IncomingPhoneNumbers.json?PhoneNumber=${encodeURIComponent(c.from || '')}`, { headers: { Authorization: `Basic ${Buffer.from(`${c.accountSid}:${k.authToken}`).toString('base64')}` } });
  if (!r.ok) return { error: r.json?.message || `réponse ${r.status}`, status: r.status };
  return (r.json?.incoming_phone_numbers || []).some(n => n.phone_number === c.from) ? { detail: `Le compte répond et le numéro ${c.from} est dessus.` } : { error: 'ce numéro n\'est pas sur ce compte', status: 404 };
}

module.exports = { check, inTurn, download, call, same, fail, named, waBase, waReason, sendWhatsapp, watch, pieces, CHANNELS, WINDOWED, LABELS, PHONE_RE, isMessagingOwner, channelOf, ownerIdFor, checkWord, load, view, views, save, regenerate, resolve, receive, sendToOwner, setError, stateOf, split, plain };
