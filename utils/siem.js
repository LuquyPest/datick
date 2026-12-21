// Audit journal to a SIEM (v11, conception/v11.md §3.5): the events of every space's journal
// (audit_log) and of the instance's (instance_audit_log) are sent, as they come, either in syslog
// (RFC 5424 messages, octet-counting framing of RFC 6587, over TCP or TLS) or to a webhook (JSON,
// signed with HMAC-SHA256). Set in Instance → Santé → Journal vers un SIEM (owner of the instance).
//
// A job every minute (« siem-forward », active container only) reads what is new since the last
// sent id of each journal (cursor in instance_settings), 500 events at most per journal and per
// run; a failed send keeps the cursor, so nothing is lost while the SIEM is down. Turning it on
// starts from now (the past journal is not sent).
const crypto = require('crypto');
const net = require('net');
const tls = require('tls');
const os = require('os');
const { globalQuery } = require('./globalDb');
const { getSetting, setSetting } = require('./instanceSettings');
const box = require('./secretBox');

const KEY = 'siem', CURSOR = 'siem_cursor';
const DEFAULTS = { enabled: false, mode: 'syslog', host: '', port: 6514, tls: true, ca: '', url: '', secret: null, spaces: true, instance: true };
const BATCH = 500;
const allowPrivate = () => process.env.SIEM_ALLOW_PRIVATE_HOSTS === 'true';

async function settings() {
  const s = { ...DEFAULTS, ...(await getSetting(KEY, DEFAULTS)) };
  return { enabled: !!s.enabled, mode: s.mode === 'webhook' ? 'webhook' : 'syslog', host: s.host || '', port: Number(s.port) || 6514, tls: s.tls !== false,
    caSet: !!s.ca, url: s.url || '', secretSet: !!s.secret, spaces: s.spaces !== false, instance: s.instance !== false,
    lastSentAt: s.lastSentAt || null, lastError: s.lastError || null };
}

function clean(input = {}, cur = {}) {
  const v = { ...DEFAULTS, ...cur };
  v.enabled = !!input.enabled;
  v.mode = input.mode === 'webhook' ? 'webhook' : 'syslog';
  v.host = typeof input.host === 'string' ? input.host.trim().slice(0, 255) : '';
  v.port = Number.isInteger(Number(input.port)) && Number(input.port) > 0 && Number(input.port) < 65536 ? Number(input.port) : 6514;
  v.tls = input.tls !== false;
  v.url = typeof input.url === 'string' ? input.url.trim().slice(0, 500) : '';
  v.spaces = input.spaces !== false; v.instance = input.instance !== false;
  if (typeof input.ca === 'string' && input.ca.trim()) {
    if (!/-----BEGIN CERTIFICATE-----/.test(input.ca)) return { error: 'Certificat de l\'autorité : format PEM attendu' };
    v.ca = input.ca.trim().slice(0, 20000);
  } else if (input.clearCa) v.ca = '';
  if (typeof input.secret === 'string' && input.secret.trim()) {
    if (input.secret.trim().length < 16) return { error: 'Secret de signature : 16 caractères au moins' };
    v.secret = box.seal(input.secret.trim());
  }
  if (v.host && !/^[a-z0-9.-]+$/i.test(v.host)) return { error: 'Hôte syslog invalide' };
  if (v.url) {
    let u;
    try { u = new URL(v.url); } catch { return { error: 'Adresse du webhook invalide' }; }
    if (u.protocol !== 'https:' && !(allowPrivate() && u.protocol === 'http:')) return { error: 'Webhook en https:// seulement' };
    if (u.username || u.password) return { error: 'Adresse du webhook invalide' };
  }
  if (v.enabled && v.mode === 'syslog' && !v.host) return { error: 'Hôte syslog requis' };
  if (v.enabled && v.mode === 'webhook' && !(v.url && v.secret)) return { error: 'Adresse du webhook et secret de signature requis' };
  return { value: v };
}

async function save(input, actor) {
  const cur = await getSetting(KEY, DEFAULTS);
  const c = clean(input, cur);
  if (c.error) return c;
  // Turned on: starts from now
  if (c.value.enabled && !cur.enabled) await setSetting(CURSOR, await currentMax());
  await setSetting(KEY, { ...c.value, lastError: null, updatedBy: actor?.username || null });
  return { value: await settings() };
}

async function currentMax() {
  const [i] = await globalQuery('SELECT COALESCE(MAX(id), 0) AS m FROM instance_audit_log').catch(() => [{ m: 0 }]);
  const spaces = {};
  for (const { guild_id } of await require('./guildScan').getActiveGuilds().catch(() => [])) {
    const [r] = await require('./tenantDb').getTenantDb(guild_id)('SELECT COALESCE(MAX(id), 0) AS m FROM audit_log').catch(() => [{ m: 0 }]);
    spaces[guild_id] = Number(r.m);
  }
  return { instance: Number(i.m), spaces };
}

// ── Formats ──
const iso = d => { const x = d instanceof Date ? d : new Date(String(d).replace(' ', 'T')); return Number.isNaN(x.getTime()) ? new Date().toISOString() : x.toISOString(); };
const sdEscape = v => String(v ?? '').replace(/[\\"\]]/g, c => `\\${c}`).slice(0, 255);
// One event: { source: 'instance' | 'space', guildId, id, at, actor, action, ... }
function syslogLine(e) {
  const host = (os.hostname() || 'datick').replace(/[^\x21-\x7e]/g, '').slice(0, 255) || 'datick';
  const sd = `[datick@32473 source="${sdEscape(e.source)}" id="${sdEscape(e.id)}"${e.guildId ? ` space="${sdEscape(e.guildId)}"` : ''} actor="${sdEscape(e.actor?.name)}" actorId="${sdEscape(e.actor?.id)}"]`;
  // facility 13 (log audit), severity 6 (informational) → 110
  const msg = `<110>1 ${e.at} ${host} datick - ${String(e.action).replace(/[^\x21-\x7e]/g, '_').slice(0, 32)} ${sd} ${JSON.stringify(e)}`;
  return `${Buffer.byteLength(msg)} ${msg}`;
}
const sign = (secret, ts, body) => crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');

// ── Sending ──
async function pinnedHost(host) {
  if (allowPrivate()) return null;
  const ip = await require('./webhookEmitter').resolveAndPin(host);
  if (!ip) throw new Error(`${host} : adresse privée ou introuvable`);
  return ip;
}
async function sendSyslog(s, events) {
  const ip = await pinnedHost(s.host);
  const payload = events.map(syslogLine).join('');
  await new Promise((resolve, reject) => {
    const opts = { host: ip || s.host, port: s.port, timeout: 15000 };
    const sock = s.tls
      ? tls.connect({ ...opts, servername: net.isIP(s.host) ? undefined : s.host, ...(s.ca ? { ca: s.ca } : {}), rejectUnauthorized: true }, () => sock.end(payload))
      : net.connect(opts, () => sock.end(payload));
    sock.on('timeout', () => { sock.destroy(); reject(new Error('syslog : délai dépassé')); });
    sock.on('error', err => reject(new Error(`syslog : ${err.message}`)));
    sock.on('close', hadError => { if (!hadError) resolve(); });
  });
}
async function sendWebhook(s, events) {
  const u = new URL(s.url);
  const ip = await pinnedHost(u.hostname);
  const body = JSON.stringify({ source: 'datick', events });
  const ts = Math.floor(Date.now() / 1000);
  const axios = require('axios');
  const lookup = ip ? { lookup: (h, o, cb) => (o?.all ? cb(null, [{ address: ip, family: net.isIPv6(ip) ? 6 : 4 }]) : cb(null, ip, net.isIPv6(ip) ? 6 : 4)) } : {};
  try {
    await axios.post(s.url, body, { headers: { 'Content-Type': 'application/json', 'X-Datick-Timestamp': String(ts), 'X-Datick-Signature': `sha256=${sign(box.open(s.secret), ts, body)}` },
      timeout: 15000, maxRedirects: 0, ...lookup });
  } catch (err) { throw new Error(`webhook : ${err.response?.status ? `HTTP ${err.response.status}` : err.message}`); }
}
const send = (s, events) => (s.mode === 'webhook' ? sendWebhook(s, events) : sendSyslog(s, events));

const parse = v => { if (v == null) return null; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch { return v; } };

// ── The job ──
async function forward() {
  const s = { ...DEFAULTS, ...(await getSetting(KEY, DEFAULTS)) };
  if (!s.enabled) return { sent: 0 };
  const cursor = await getSetting(CURSOR, { instance: 0, spaces: {} });
  cursor.spaces = cursor.spaces || {};
  let sent = 0;
  try {
    if (s.instance) {
      const rows = await globalQuery('SELECT id, actor_id, actor_name, action, guild_id, details, ip, created_at FROM instance_audit_log WHERE id > ? ORDER BY id LIMIT ?', [Number(cursor.instance) || 0, BATCH]);
      if (rows.length) {
        await send(s, rows.map(r => ({ source: 'instance', id: Number(r.id), at: iso(r.created_at), action: r.action, actor: { id: r.actor_id, name: r.actor_name }, guildId: r.guild_id || null, ip: r.ip || null, details: parse(r.details) })));
        cursor.instance = Number(rows[rows.length - 1].id); sent += rows.length;
        await setSetting(CURSOR, cursor);
      }
    }
    if (s.spaces) {
      for (const { guild_id } of await require('./guildScan').getActiveGuilds().catch(() => [])) {
        const db = require('./tenantDb').getTenantDb(guild_id);
        // A space seen for the first time starts from now
        if (cursor.spaces[guild_id] == null) { const [m] = await db('SELECT COALESCE(MAX(id), 0) AS m FROM audit_log').catch(() => [{ m: 0 }]); cursor.spaces[guild_id] = Number(m.m); await setSetting(CURSOR, cursor); continue; }
        const rows = await db('SELECT id, actor_id, actor_tag, action, source, ticket_id, target_type, target_id, details, created_at FROM audit_log WHERE id > ? ORDER BY id LIMIT ?', [Number(cursor.spaces[guild_id]) || 0, BATCH]).catch(() => []);
        if (!rows.length) continue;
        await send(s, rows.map(r => ({ source: 'space', guildId: String(guild_id), id: Number(r.id), at: iso(r.created_at), action: r.action, actor: { id: r.actor_id, name: r.actor_tag, via: r.source },
          ticketId: r.ticket_id || null, target: r.target_type ? { type: r.target_type, id: r.target_id } : null, details: parse(r.details) })));
        cursor.spaces[guild_id] = Number(rows[rows.length - 1].id); sent += rows.length;
        await setSetting(CURSOR, cursor);
      }
    }
    if (sent) await setSetting(KEY, { ...s, lastSentAt: new Date().toISOString(), lastError: null });
    else if (s.lastError) await setSetting(KEY, { ...s, lastError: null });
  } catch (err) {
    await setSetting(KEY, { ...s, lastError: { at: new Date().toISOString(), message: String(err.message).slice(0, 300) } });
    return { sent, error: err.message };
  }
  return { sent };
}

// End of each space's journal chain, once a day (v12, utils/auditChain.js): a copy kept elsewhere
async function sendAnchors(anchors) {
  const s = { ...DEFAULTS, ...(await getSetting(KEY, DEFAULTS)) };
  if (!s.enabled || !s.spaces) return;
  await send(s, anchors.map(a => ({ source: 'space', guildId: a.guildId, id: 0, at: new Date().toISOString(), action: 'audit_anchor', actor: { id: 'system', name: 'Datick' }, details: { seq: a.seq, hash: a.hash } })));
}

// « Tester »: one event, sent now
async function test() {
  const s = { ...DEFAULTS, ...(await getSetting(KEY, DEFAULTS)) };
  if (s.mode === 'syslog' ? !s.host : !(s.url && s.secret)) return { ok: false, error: 'Enregistre d\'abord la destination' };
  try {
    await send(s, [{ source: 'instance', id: 0, at: new Date().toISOString(), action: 'siem_test', actor: { id: 'system', name: 'Datick' }, details: { message: 'Événement de test de Datick' } }]);
    return { ok: true };
  } catch (err) { return { ok: false, error: String(err.message).slice(0, 300) }; }
}

module.exports = { KEY, settings, save, forward, sendAnchors, test, syslogLine, sign };
