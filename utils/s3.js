// Minimal S3 client for the scheduled backups (v9, conception/v9.md §3.3): PUT, list and DELETE of
// objects, signed with AWS Signature V4 by hand (no SDK). Path-style addresses
// (https://endpoint/bucket/key), which AWS, Scaleway, OVHcloud, Backblaze B2 and MinIO all accept.
const crypto = require('crypto');
const fs = require('fs');
const axios = require('axios');

const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
// RFC 3986, as S3 wants it (each path segment encoded, « / » kept)
const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const encPath = p => p.split('/').map(enc).join('/');

function fileSha256(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

// t: { endpoint, region, bucket, accessKey, secret } ; key: object key (no leading /)
function signed(t, method, key, { query = {}, payloadHash, headers = {} } = {}) {
  const base = new URL(t.endpoint);
  const host = base.host;
  const path = `${base.pathname.replace(/\/$/, '')}/${enc(t.bucket)}${key ? `/${encPath(key)}` : ''}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const day = amzDate.slice(0, 8);
  const region = t.region || 'us-east-1';
  const scope = `${day}/${region}/s3/aws4_request`;
  const qs = Object.keys(query).sort().map(k => `${enc(k)}=${enc(String(query[k]))}`).join('&');
  const all = { ...headers, host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const names = Object.keys(all).map(h => h.toLowerCase()).sort();
  const lower = Object.fromEntries(Object.entries(all).map(([k, v]) => [k.toLowerCase(), String(v).trim()]));
  const canonical = [method, path, qs, names.map(n => `${n}:${lower[n]}\n`).join(''), names.join(';'), payloadHash].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canonical)].join('\n');
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${t.secret}`, day), region), 's3'), 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(toSign).digest('hex');
  const authorization = `AWS4-HMAC-SHA256 Credential=${t.accessKey}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`;
  return { url: `${base.protocol}//${host}${path}${qs ? `?${qs}` : ''}`, headers: { ...all, Authorization: authorization } };
}

// The address checked as public (utils/scheduledBackup.js) is the one connected to: no second DNS
// answer pointing elsewhere (DNS rebinding)
const net = require('net');
const pinned = t => (t.ip ? { lookup: (host, opts, cb) => (opts?.all ? cb(null, [{ address: t.ip, family: net.isIPv6(t.ip) ? 6 : 4 }]) : cb(null, t.ip, net.isIPv6(t.ip) ? 6 : 4)) } : {});

const fail = (what, err) => {
  const status = err.response?.status;
  const code = /<Code>([^<]+)<\/Code>/.exec(String(err.response?.data || ''))?.[1];
  return new Error(`S3 ${what} : ${status ? `HTTP ${status}${code ? ` ${code}` : ''}` : err.message}`);
};

async function putFile(t, key, file) {
  const size = fs.statSync(file).size;
  const payloadHash = await fileSha256(file);
  const r = signed(t, 'PUT', key, { payloadHash, headers: { 'content-length': size, 'content-type': 'application/octet-stream' } });
  try {
    await axios.put(r.url, fs.createReadStream(file), { headers: r.headers, maxBodyLength: Infinity, maxContentLength: 1024 * 1024, timeout: 30 * 60 * 1000, maxRedirects: 0, ...pinned(t) });
  } catch (err) { throw fail('envoi', err); }
  return size;
}

async function putSmall(t, key, body) {
  const buf = Buffer.from(body);
  const r = signed(t, 'PUT', key, { payloadHash: sha256(buf), headers: { 'content-length': buf.length, 'content-type': 'text/plain' } });
  try { await axios.put(r.url, buf, { headers: r.headers, timeout: 30000, maxRedirects: 0, ...pinned(t) }); } catch (err) { throw fail('envoi', err); }
}

// Keys under a prefix (ListObjectsV2, every page)
async function list(t, prefix) {
  const keys = [];
  let token = null;
  for (let page = 0; page < 50; page++) {
    const query = { 'list-type': '2', prefix, ...(token ? { 'continuation-token': token } : {}) };
    const r = signed(t, 'GET', '', { query, payloadHash: sha256('') });
    let xml;
    try { xml = String((await axios.get(r.url, { headers: r.headers, timeout: 30000, responseType: 'text', maxRedirects: 0, ...pinned(t) })).data); } catch (err) { throw fail('liste', err); }
    for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) keys.push(m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'"));
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? /<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml)?.[1] : null;
    if (!token) break;
  }
  return keys;
}

// Downloads an object to a file (v11: restoring from the destination), maxBytes at most
async function getFile(t, key, file, maxBytes) {
  const r = signed(t, 'GET', key, { payloadHash: sha256('') });
  let res;
  try { res = await axios.get(r.url, { headers: r.headers, responseType: 'stream', timeout: 30 * 60 * 1000, maxRedirects: 0, maxContentLength: maxBytes, ...pinned(t) }); } catch (err) { throw fail('lecture', err); }
  if (Number(res.headers['content-length']) > maxBytes) { res.data.destroy(); throw new Error('S3 lecture : archive trop grosse'); }
  let n = 0;
  await new Promise((resolve, reject) => {
    const w = fs.createWriteStream(file, { mode: 0o600 });
    res.data.on('data', c => { n += c.length; if (n > maxBytes) { res.data.destroy(); w.destroy(); reject(new Error('S3 lecture : archive trop grosse')); } });
    res.data.on('error', reject);
    w.on('finish', resolve).on('error', reject);
    res.data.pipe(w);
  });
  return n;
}

async function remove(t, key) {
  const r = signed(t, 'DELETE', key, { payloadHash: sha256('') });
  try { await axios.delete(r.url, { headers: r.headers, timeout: 30000, maxRedirects: 0, ...pinned(t) }); } catch (err) { throw fail('suppression', err); }
}

module.exports = { signed, putFile, putSmall, list, remove, getFile };
