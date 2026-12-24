// Messenger and Instagram (v14.9), next to WhatsApp, Telegram and SMS (utils/messaging.js). Both go
// through the Facebook page of the space, on the Graph API: the Instagram account is the professional
// one linked to that page. Meta signs what it sends with the secret of the application. An answer is
// free for 24 hours after the person's last message; later it is refused, and nothing here works
// around it. Files leave as an address Meta reads once (GET /api/messaging-files/<secret>, 15 minutes).
const crypto = require('crypto');
const { config } = require('./config');

const FIELDS = 'messages'; // what the page is asked to send us
const FILE_TTL = 15 * 60, MAX_OUT = 8 * 1024 * 1024;
const HOSTS = ['fbsbx.com', 'facebook.com', 'fbcdn.net', 'cdninstagram.com', 'instagram.com'];
const ID_RE = /^\d{5,32}$/;
const base = () => (process.env.META_API_URL || 'https://graph.facebook.com/v27.0').replace(/\/$/, '');
const M = () => require('./messaging');
const auth = s => ({ Authorization: `Bearer ${s.secrets.pageToken}` });
const reason = r => r.json?.error?.message || `réponse ${r.status}`;

// The settings given by a founder → { cfg } or { error }
function clean(channel, enabled, secrets, str) {
  const cfg = { pageId: str('pageId', 32), ...(channel === 'instagram' ? { accountId: str('accountId', 32) } : {}) };
  const name = M().LABELS[channel];
  if (Object.values(cfg).some(v => v && !ID_RE.test(v))) return { error: `${name} : les identifiants ne contiennent que des chiffres` };
  if (enabled && (Object.values(cfg).some(v => !v) || !secrets.pageToken || !secrets.appSecret)) return { error: channel === 'instagram'
    ? 'Instagram : identifiant de la page, identifiant du compte Instagram, jeton de la page et clé secrète de l\'application requis'
    : 'Messenger : identifiant de la page, jeton de la page et clé secrète de l\'application requis' };
  return { cfg };
}
// The page is told to send its messages to the application: one thing less to do on Meta's site
async function subscribe(channel, secrets, cfg) {
  try {
    const r = await M().call(`${base()}/${cfg.pageId}/subscribed_apps?subscribed_fields=${FIELDS}`, { method: 'POST', headers: auth({ secrets }) });
    return r.ok ? { ok: true } : { error: `${M().LABELS[channel]} : ${reason(r)}` };
  } catch { return { error: `${M().LABELS[channel]} : injoignable` }; }
}

// ── What Meta sends → the same shape as the other channels ──
function read(s, raw, headers) {
  const H = M();
  if (!s.secrets.appSecret || !H.same(headers['x-hub-signature-256'], `sha256=${crypto.createHmac('sha256', s.secrets.appSecret).update(raw).digest('hex')}`)) throw H.fail('Signature Meta invalide', 401);
  const body = JSON.parse(raw.toString('utf8'));
  const own = s.channel === 'instagram' ? s.config.accountId : s.config.pageId;
  const messages = [];
  if (body?.object !== (s.channel === 'instagram' ? 'instagram' : 'page')) return { messages, failures: [] };
  for (const entry of Array.isArray(body.entry) ? body.entry : []) {
    if (String(entry?.id) !== own) continue;
    for (const e of Array.isArray(entry.messaging) ? entry.messaging : []) {
      const m = e?.message, from = e?.sender?.id;
      // What the page itself wrote comes back as an echo; a message taken back has nothing to say
      if (!m?.mid || !from || m.is_echo || m.is_deleted || String(from) === own) continue;
      const files = [], links = [];
      for (const a of (Array.isArray(m.attachments) ? m.attachments : []).slice(0, 5)) {
        const url = typeof a?.payload?.url === 'string' ? a.payload.url : null;
        if (!url) continue;
        if (!['image', 'video', 'audio', 'file'].includes(a.type)) { if (/^https:\/\//.test(url)) links.push(url); continue; }
        files.push(async () => {
          const f = await H.download(url, {}, HOSTS, base());
          return { ...f, originalname: H.named(null, a.type, f.mimetype) };
        });
      }
      messages.push({ id: m.mid, remoteId: String(from), phone: null, name: null, text: [typeof m.text === 'string' ? m.text : '', ...links].filter(Boolean).join('\n'), files, lookup: () => nameOf(s, String(from)) });
    }
  }
  return { messages, failures: [] };
}
// Asked once per person; Meta may refuse (permission not granted, account without a profile)
async function nameOf(s, id) {
  const fields = s.channel === 'instagram' ? 'name,username' : 'first_name,last_name';
  const r = await M().call(`${base()}/${encodeURIComponent(id)}?fields=${fields}`, { headers: auth(s) }).catch(() => null);
  const p = r?.ok ? r.json || {} : {};
  return [p.first_name, p.last_name].filter(Boolean).join(' ') || p.name || p.username || null;
}

// ── Sending ──
async function post(s, c, message) {
  const r = await M().call(`${base()}/${s.config.pageId}/messages`, {
    headers: { 'Content-Type': 'application/json', ...auth(s) },
    body: JSON.stringify({ recipient: { id: c.remoteId }, ...(s.channel === 'messenger' ? { messaging_type: 'RESPONSE' } : {}), message }),
  });
  return r.ok ? { ok: true, id: r.json?.message_id || null } : { error: reason(r), status: r.status };
}
const sendText = (s, c, text) => post(s, c, { text });
async function sendFile(s, c, f, type) {
  if (f.content.length > MAX_OUT) return { error: `« ${f.name} » dépasse 8 Mo`, status: 400 };
  const secret = crypto.randomBytes(32).toString('base64url');
  await require('./redis').getRedis().set(`msgfile:${secret}`, JSON.stringify({ name: f.name, type, data: f.content.toString('base64') }), 'EX', FILE_TTL);
  const url = `${(config.webServerBaseUrl || '').replace(/\/$/, '')}/api/messaging-files/${secret}`;
  const kind = /^(image|video|audio)\//.exec(type)?.[1] || 'file';
  return post(s, c, { attachment: { type: kind, payload: { url } } });
}
async function fileAt(secret) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(String(secret))) return null;
  const kept = await require('./redis').getRedis().get(`msgfile:${secret}`).catch(() => null);
  if (!kept) return null;
  const { name, type, data } = JSON.parse(kept);
  return { name, type, content: Buffer.from(data, 'base64') };
}

module.exports = { base, clean, subscribe, read, sendText, sendFile, fileAt };
