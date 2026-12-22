// Transcript pages opened from Discord by a temporary link (/t/<token>), for 10 minutes. Kept in the
// memory of the container; with several containers at work (HA_MODE=active, v13) in Redis, since any
// of them may be asked for the page — compressed, and never more than SHARED_MAX in all.
const { randomUUID } = require('crypto');
const { promisify } = require('util');
const zlib = require('zlib');
const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);

const TTL_MS = 10 * 60 * 1000;
const MAX_PAGES = 200; // bounded memory: oldest temporary transcripts are dropped first
const SHARED_MAX = 16 * 1048576;
const INDEX = 'tpages'; // sorted by end of life: « token:size »
const pages = new Map();

const shared = () => process.env.HA_MODE === 'active';
const redis = () => require('./redis').getRedis();

function keepHere(token, html) {
  if (pages.size >= MAX_PAGES) {
    const [oldest, page] = pages.entries().next().value;
    clearTimeout(page.timer);
    pages.delete(oldest);
  }
  const timer = setTimeout(() => pages.delete(token), TTL_MS);
  timer.unref?.();
  pages.set(token, { html, timer });
}

async function keepShared(token, html) {
  const data = await gzip(html), r = redis();
  if (data.length > SHARED_MAX) throw new Error('Transcript trop volumineux');
  await r.zremrangebyscore(INDEX, 0, Date.now());
  const kept = await r.zrange(INDEX, 0, -1);
  let total = data.length + kept.reduce((n, m) => n + Number(m.split(':')[1]), 0);
  while (kept.length && (total > SHARED_MAX || kept.length >= MAX_PAGES)) {
    const oldest = kept.shift(), [t, size] = oldest.split(':');
    await r.multi().del(`tpage:${t}`).zrem(INDEX, oldest).exec();
    total -= Number(size);
  }
  await r.multi().set(`tpage:${token}`, data, 'PX', TTL_MS).zadd(INDEX, Date.now() + TTL_MS, `${token}:${data.length}`).pexpire(INDEX, TTL_MS).exec();
}

async function hostTranscript(html) {
  const token = randomUUID();
  // Redis refusing: at least the container that made the page can show it
  if (shared()) { try { await keepShared(token, html); return token; } catch (err) { require('./logger').warn('Transcript gardé dans ce conteneur seulement', { err: err.message }); } }
  keepHere(token, html);
  return token;
}

// The page of a link, or null when it is over
async function readPage(token) {
  const here = pages.get(token);
  if (here) return here.html;
  if (!shared()) return null;
  const data = await redis().getBuffer(`tpage:${token}`);
  return data ? (await gunzip(data)).toString('utf8') : null;
}

function buildUrl(baseUrl, token) {
  return `${baseUrl.replace(/\/$/, '')}/t/${token}`;
}

module.exports = { hostTranscript, readPage, buildUrl };
