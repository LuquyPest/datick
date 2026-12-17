// Antivirus of the files that Datick keeps (v9, conception/v9.md §3.2): ClamAV's clamd, spoken to
// directly over TCP with its INSTREAM command (no dependency). Set at the level of the instance:
//   CLAMAV_HOST / CLAMAV_PORT (or config.json « antivirus »: { host, port, failClosed })
//   CLAMAV_FAIL_CLOSED=1 — refuse a file when clamd does not answer (by default it is kept)
// Without a host the antivirus is off and every file passes as before.
// The one place that calls it for tickets is utils/emailAttachments.js decide(), which every kept
// file goes through (e-mail, member space, widget); the images of the knowledge base too.
const net = require('net');
const logger = require('./logger');

const CHUNK = 64 * 1024;
const TIMEOUT_MS = 20 * 1000;
// The standard EICAR test file: every antivirus reports it, it does nothing
const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

function settings() {
  const c = require('./config').config.antivirus || {};
  const host = String(process.env.CLAMAV_HOST || c.host || '').trim();
  const port = Number(process.env.CLAMAV_PORT || c.port || 3310);
  const failClosed = process.env.CLAMAV_FAIL_CLOSED === '1' || c.failClosed === true;
  return { enabled: !!host, host, port: Number.isInteger(port) && port > 0 && port < 65536 ? port : 3310, failClosed };
}

// One command to clamd; resolves with its answer (without the final NUL)
function talk(command, body = null) {
  const { host, port } = settings();
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    const parts = [];
    let done = false;
    const finish = (err, value) => { if (done) return; done = true; socket.destroy(); err ? reject(err) : resolve(value); };
    socket.setTimeout(TIMEOUT_MS, () => finish(new Error('clamd ne répond pas')));
    socket.on('error', err => finish(err));
    socket.on('data', d => { parts.push(d); if (d.includes(0)) finish(null, Buffer.concat(parts).toString('utf8').replace(/\0[\s\S]*$/, '').trim()); });
    socket.on('end', () => finish(null, Buffer.concat(parts).toString('utf8').replace(/\0[\s\S]*$/, '').trim()));
    socket.on('connect', () => {
      socket.write(`z${command}\0`);
      if (!body) return;
      for (let i = 0; i < body.length; i += CHUNK) {
        const piece = body.subarray(i, i + CHUNK);
        const len = Buffer.alloc(4); len.writeUInt32BE(piece.length);
        socket.write(len); socket.write(piece);
      }
      socket.write(Buffer.alloc(4)); // end of the stream
    });
  });
}

// Counters shared by the containers (Redis): Prometheus and the Instance page read them
async function count(kind) {
  try { await require('./redis').getRedis().hincrby('antivirus:stats', kind, 1); } catch { /* Redis down: no counter */ }
}
async function stats() {
  try {
    const h = await require('./redis').getRedis().hgetall('antivirus:stats');
    return { scanned: Number(h?.scanned) || 0, infected: Number(h?.infected) || 0, errors: Number(h?.errors) || 0, lastError: h?.lastError || null, lastErrorAt: Number(h?.lastErrorAt) || null };
  } catch { return { scanned: 0, infected: 0, errors: 0, lastError: null, lastErrorAt: null }; }
}

// → { status: 'off' } | { status: 'clean' } | { status: 'infected', signature } | { status: 'error', error }
async function scan(buffer) {
  if (!settings().enabled) return { status: 'off' };
  if (!Buffer.isBuffer(buffer)) buffer = Buffer.from(String(buffer ?? ''));
  try {
    const answer = await talk('INSTREAM', buffer);
    const found = /^stream: (.+) FOUND$/.exec(answer);
    await count('scanned');
    if (found) { await count('infected'); return { status: 'infected', signature: found[1].replace(/[^\w.:/-]/g, '').slice(0, 100) || 'inconnu' }; }
    if (/^stream: OK$/.test(answer)) return { status: 'clean' };
    throw new Error(answer.slice(0, 200) || 'réponse vide');
  } catch (err) {
    await count('errors');
    try { await require('./redis').getRedis().hset('antivirus:stats', 'lastError', String(err.message).slice(0, 200), 'lastErrorAt', String(Date.now())); } catch { /* ignore */ }
    logger.warn('Antivirus : analyse impossible', { err: err.message });
    return { status: 'error', error: err.message };
  }
}

// What to do with a file: { keep: true } or { keep: false, reason, signature? }
async function verdict(buffer) {
  const r = await scan(buffer);
  if (r.status === 'infected') return { keep: false, reason: 'virus', signature: r.signature };
  if (r.status === 'error' && settings().failClosed) return { keep: false, reason: 'unscanned' };
  return { keep: true, scanned: r.status === 'clean' };
}

// For the Instance page: settings, clamd version (signatures), counters
async function status() {
  const s = settings();
  const out = { enabled: s.enabled, host: s.host || null, port: s.port, failClosed: s.failClosed, version: null, reachable: false, ...(await stats()) };
  if (!s.enabled) return out;
  try { out.version = (await talk('VERSION')).slice(0, 200); out.reachable = true; } catch (err) { out.versionError = err.message; }
  return out;
}

// « Tester »: the EICAR file must be reported
async function test() {
  if (!settings().enabled) return { ok: false, error: 'Antivirus non configuré (CLAMAV_HOST)' };
  const r = await scan(Buffer.from(EICAR));
  if (r.status === 'infected') return { ok: true, signature: r.signature };
  if (r.status === 'error') return { ok: false, error: `clamd injoignable : ${r.error}` };
  return { ok: false, error: 'Le fichier de test EICAR n\'a pas été détecté' };
}

// Files a requester sends on Discord are relayed as links to Discord's CDN (v11): with the antivirus
// on, each one is downloaded and scanned first; an infected one is not relayed, its name stays in
// the message with the reason. A file that cannot be downloaded is relayed as before.
const DISCORD_CDN = /^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//;
const MAX_LINKED = 25 * 1024 * 1024;
async function screenLinks(db, content, attachments) {
  if (!settings().enabled || !Array.isArray(attachments) || !attachments.length) return { content, attachments };
  const keep = [], lines = [];
  for (const a of attachments) {
    const name = String(a?.name || a?.filename || 'fichier').replace(/[\r\n]/g, ' ').slice(0, 150);
    if (!a?.url || !DISCORD_CDN.test(a.url)) { keep.push(a); continue; }
    let buf;
    try {
      const r = await require('axios').get(a.url, { responseType: 'arraybuffer', timeout: 30000, maxContentLength: MAX_LINKED, maxRedirects: 2 });
      buf = Buffer.from(r.data);
    } catch { keep.push(a); continue; }
    const v = await verdict(buf);
    if (v.reason === 'virus') {
      lines.push(`📎 ${name} (bloqué : virus détecté)`);
      if (db) await require('./audit').recordEvent(db, { actor: require('./audit').SYSTEM, action: 'attachment_virus', details: { file: name, signature: v.signature, via: 'discord' } }).catch(() => null);
    } else if (v.reason === 'unscanned') lines.push(`📎 ${name} (bloqué : analyse antivirus impossible)`);
    else keep.push(a);
  }
  return { content: [content, ...lines].filter(Boolean).join('\n'), attachments: keep };
}

// A file sent by the staff (dashboard, API): { ok } or { status, error } — nothing is sent when refused
async function screenUpload(db, buffer, name, actor = null) {
  // v12: a program under the name of a document (« facture.pdf »), whoever sends it
  const hidden = require('./fileType').disguisedProgram(buffer, name);
  if (hidden) return { status: 422, error: `Fichier refusé : son contenu est un programme (.${hidden}), pas ce que son nom annonce` };
  const v = await verdict(buffer);
  if (v.reason === 'virus') {
    if (db) await require('./audit').recordEvent(db, { actor: actor || require('./audit').SYSTEM, action: 'attachment_virus', details: { file: String(name).slice(0, 150), signature: v.signature, via: 'staff' } }).catch(() => null);
    return { status: 422, error: 'Fichier refusé : virus détecté' };
  }
  if (v.reason === 'unscanned') return { status: 503, error: 'Fichier refusé : analyse antivirus impossible, réessaie plus tard' };
  return { ok: true };
}

module.exports = { EICAR, settings, scan, verdict, status, stats, test, screenLinks, screenUpload };
