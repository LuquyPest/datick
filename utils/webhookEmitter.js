const http   = require('http');
const https  = require('https');
const dns    = require('dns').promises;
const net    = require('net');

// SSRF blocklist: loopback, RFC1918 (incl. Docker networks), link-local / cloud metadata, CGNAT,
// documentation/benchmark ranges, multicast and reserved. net.BlockList does the matching —
// hand-rolled bit masks broke on ranges >= 128.0.0.0 (JS `&` yields signed ints).
const BLOCKED = new net.BlockList();
for (const [addr, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) BLOCKED.addSubnet(addr, prefix, 'ipv4');

function isPrivateIp(ip) {
  if (net.isIPv6(ip)) return true; // block all IPv6 including ::1, fc00::/7 and IPv4-mapped
  if (!net.isIPv4(ip)) return true;
  return BLOCKED.check(ip, 'ipv4');
}

// Resolves the hostname once (IPv4: the connection is then made to that address, so a service that
// also has an IPv6 address is not refused), verifies all returned IPs, and returns the first
// safe IP to use as a pinned address — prevents DNS rebinding attacks where a
// second resolution at request time could return a private IP.
async function resolveAndPin(hostname) {
  if (net.isIP(hostname)) {
    return isPrivateIp(hostname) ? null : hostname;
  }
  try {
    const results = await dns.lookup(hostname, { all: true, family: 4 });
    if (!results.length) return null;
    if (results.some(r => isPrivateIp(r.address))) return null;
    return results[0].address;
  } catch { return null; }
}

// POST a JSON body to an external HTTPS URL with the SSRF protections (public IP only, DNS pinned).
async function safePostJson(webhookUrl, body, extraHeaders = {}) {
  let url;
  try { url = new URL(webhookUrl); } catch { return { blocked: true }; }
  if (url.protocol !== 'https:') return { blocked: true };
  if (!url.hostname || url.hostname.length > 253) return { blocked: true };

  // Resolve DNS once and pin the IP — https.request uses the pinned IP,
  // avoiding a second OS-level resolution that a DNS rebinding attack could hijack.
  const resolvedIp = await resolveAndPin(url.hostname);
  if (!resolvedIp) return { blocked: true };

  if (typeof body !== 'string') body = JSON.stringify(body);
  const headers = {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
    'User-Agent': 'Datick/1.0',
    'Host': url.hostname,
    ...extraHeaders,
  };

  const options = {
    hostname: resolvedIp,        // pinned — no second DNS resolution at connection time
    port: parseInt(url.port) || 443,
    path: url.pathname + url.search,
    method: 'POST',
    headers,
    servername: url.hostname,    // TLS SNI uses the original hostname
    timeout: 5000,
  };

  return new Promise(resolve => {
    const req = https.request(options, res => {
      res.resume();
      resolve({ status: res.statusCode });
    });
    req.on('error', () => resolve({ error: true }));
    req.on('timeout', () => { req.destroy(); resolve({ timeout: true }); });
    req.write(body);
    req.end();
  });
}

// Request to an https address given by a user, whose answer is needed: public address only, DNS
// pinned, no redirection, limited size. → { status, ok, text }; throws { blocked: true } when the
// address is refused. allowPrivate: an explicit choice of the host in the .env (also allows http).
async function safeFetch(address, { method = 'GET', headers = {}, body = null, timeoutMs = 10000, maxBytes = 2 * 1024 * 1024, allowPrivate = false } = {}) {
  const refused = () => Object.assign(new Error('Adresse refusée (privée ou introuvable)'), { blocked: true });
  let url;
  try { url = new URL(address); } catch { throw refused(); }
  if (url.protocol !== 'https:' && !(allowPrivate && url.protocol === 'http:')) throw refused();
  const options = { method, headers: { 'User-Agent': 'Datick/1.0', ...headers, ...(body === null ? {} : { 'Content-Length': Buffer.byteLength(body) }) }, signal: AbortSignal.timeout(timeoutMs) };
  if (!allowPrivate) {
    const ip = await resolveAndPin(url.hostname);
    if (!ip) throw refused();
    options.lookup = (host, o, cb) => (o?.all ? cb(null, [{ address: ip, family: 4 }]) : cb(null, ip, 4));
  }
  return new Promise((resolve, reject) => {
    const req = (url.protocol === 'http:' ? http : https).request(url, options, res => {
      const chunks = [];
      let size = 0;
      res.on('data', c => { size += c.length; if (size > maxBytes) req.destroy(new Error('Réponse trop volumineuse')); else chunks.push(c); });
      res.on('end', () => resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, text: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(body === null ? undefined : body);
  });
}

// An internal note was written. Its text stays inside: the receiver reads it with the API, if its key
// may. `via` lets an integration that writes notes ignore its own (otherwise: note → webhook → note…)
const fireNoteWebhook = (db, { ticketId, noteId, author, via }) => fireTicketWebhook(db, 'ticket_note', { ticketId, noteId, author, via }).catch(() => null);

// Fire webhook if enabled for this guild
// v12: each call is a recorded delivery, sent again when the receiver fails (utils/webhookDeliveries.js)
async function fireTicketWebhook(db, event, payload) {
  try {
    // Confidential ticket: the outside service only learns that ticket N moved, never who or what
    let safe = payload;
    if (payload?.ticketId) {
      const [t] = await db('SELECT visibility_grade_id FROM tickets WHERE id = ?', [payload.ticketId]);
      if (t?.visibility_grade_id === require('./gradePermissions').CONFIDENTIAL) safe = { ticketId: payload.ticketId, confidential: true };
    }
    const deliveries = require('./webhookDeliveries');
    // The extensions of the space (v7), each with its own signature, side by side with the space's webhook
    const jobs = [require('./extensions').deliver(db, event, safe).catch(() => null), require('./apiHooks').deliver(db, event, safe).catch(() => null)];
    const [cfg] = await db('SELECT webhooks_enabled, webhook_url, webhook_events FROM guild_config LIMIT 1');
    if (cfg?.webhooks_enabled && cfg.webhook_url) {
      let events = [];
      try { events = Array.isArray(cfg.webhook_events) ? cfg.webhook_events : JSON.parse(cfg.webhook_events || '[]'); } catch {}
      // « rule_applied » is the « webhook » action of a rule: asked for by the rule itself, not by this list
      if ((!events.length && require('./webhookEvents').FIRST.includes(event)) || event === 'rule_applied' || events.includes(event)) jobs.push(deliveries.deliver(db, 'space', event, safe).catch(err => console.error('webhook', err.message)));
    }
    await Promise.all(jobs);
  } catch {}
}

module.exports = { fireTicketWebhook, fireNoteWebhook, safePostJson, safeFetch, resolveAndPin, isPrivateIp };
