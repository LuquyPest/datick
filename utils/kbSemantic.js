// Search by meaning in the knowledge base (v12, ROADMAP 5.2), for the staff: « je n'arrive plus à entrer »
// finds « Réinitialiser son mot de passe ». It only adds to the word search (utils/kbSuggest.js), which
// stays alone when this one is off, over its limit or out of reach.
// Off until two people turn it on, like the writing help: the owner of the instance sets a service
// (Instance → Santé), then a founder allows it for the space (Réglages → Tickets).
//
// A model turns a text into a vector; two texts that mean the same have close vectors. The vectors of the
// articles are kept in faq_embeddings, the comparison is done here: the service only ever sees texts.
// What leaves: the published articles, what the staff types in the search of the knowledge base, the subject
// and first message of a ticket; all through aiAssist.clean (secrets, addresses, phone numbers, names).
// Never: an article kept to a team or to grades, a confidential or anonymised ticket.
const crypto = require('crypto');
const { getSetting, setSetting } = require('./instanceSettings');
const { seal, open } = require('./secretBox');
const { LIVE } = require('./knowledgeBase');
const providers = require('./aiProviders');

const KEY = 'ai_search';
const DEFAULT_LIMIT = 1000;
const BATCH = 16;            // articles per request
const ARTICLE_MAX = 6000;    // characters read of an article, and of a question
const QUERY_MAX = 2000;
const MAX_ARTICLES = 2000;   // compared at each search
const QUERY_TIMEOUT_MS = 5000; // someone is waiting
const ELIGIBLE = `${LIVE} AND translation_of IS NULL AND visibility NOT IN ('team', 'grades')`;
const fail = (error, status = 400) => ({ error, status });
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const redis = () => require('./redis').getRedis();

// ── Vectors: kept with a length of 1, so that the product of two of them is their likeness ──

function unit(v) {
  const f = Float32Array.from(v);
  let n = 0;
  for (const x of f) n += x * x;
  n = Math.sqrt(n);
  if (!Number.isFinite(n) || n === 0) return null;
  return f.map(x => x / n);
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const pack = f => Buffer.from(f.buffer, f.byteOffset, f.byteLength);
const unpack = b => new Float32Array(new Uint8Array(b).buffer); // a copy: the offset of a Buffer is not always a multiple of 4

// ── Settings of the instance ──

async function rawSettings() {
  const s = await getSetting(KEY, {});
  if (!s.url) return null;
  let token = null;
  if (s.token) { try { token = open(s.token); } catch { /* key changed: to give again */ } }
  return { ...s, token, dailyLimit: Number(s.dailyLimit) || DEFAULT_LIMIT, key: sha(`${s.url}|${s.model}`).slice(0, 16) };
}
const hostOf = s => { try { return new URL(s.url).host; } catch { return ''; } };
async function settings() {
  const s = await rawSettings();
  return { url: s?.url || '', model: s?.model || '', dailyLimit: s?.dailyLimit || DEFAULT_LIMIT, tokenSet: !!s?.token };
}

// « Close » is not the same number from one model to the next (0.4 here, 0.85 there). These pairs, a question
// and the article that answers it, give the scale of the model: the limit is set between what it says of two
// texts that have nothing to do with each other and what it says of a pair (40 % of the way, tried on three models).
const PAIRS = [
  ['Je n\'arrive plus à entrer dans mon espace, il me dit que l\'accès est refusé', 'Réinitialiser son mot de passe. Clique sur « Mot de passe oublié » puis suis le lien reçu par e-mail.'],
  ['Mon colis n\'est toujours pas là', 'Suivre une livraison. Le numéro de suivi figure dans l\'e-mail d\'expédition ; compte trois jours ouvrés.'],
  ['You charged me twice this month', 'Invoices and refunds. A duplicate payment is refunded on the same card within five days.'],
  ['Nothing comes out when I print, the light keeps blinking', 'Printer troubleshooting. Check the paper tray, remove jammed paper and restart the printer.'],
];
function scale(vectors) {
  const q = vectors.slice(0, PAIRS.length), a = vectors.slice(PAIRS.length);
  const same = [], other = [];
  q.forEach((x, i) => a.forEach((y, j) => (i === j ? same : other).push(dot(x, y))));
  const mean = l => l.reduce((s, x) => s + x, 0) / l.length;
  return { same: mean(same), other: mean(other) };
}

async function saveSettings(input = {}) {
  const str = (k, max) => (typeof input[k] === 'string' ? input[k].trim().slice(0, max) : '');
  if (!str('url', 500)) { await setSetting(KEY, {}); return { ok: true }; }
  const cur = await getSetting(KEY, {});
  const u = providers.serviceUrl(str('url', 500));
  if (u.error) return u;
  const limit = input.dailyLimit === undefined ? (cur.dailyLimit || DEFAULT_LIMIT) : Number(input.dailyLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100000) return { error: 'Limite : de 1 à 100 000 demandes par jour et par espace' };
  const next = { url: u.url, model: str('model', 100), dailyLimit: limit };
  if (!next.model) return { error: 'Indique le modèle à utiliser' };
  // The key kept is only ever sent to the service it was given for
  next.token = str('token', 500) ? seal(str('token', 500)) : cur.url === next.url ? cur.token || null : null;
  // Tried before it is kept: the service answers, and its model tells texts apart
  const r = await embed({ ...next, token: next.token ? open(next.token) : null }, [...PAIRS.map(p => p[0]), ...PAIRS.map(p => p[1])], 30000);
  if (r.error) return r;
  const s = scale(r.vectors);
  if (s.same - s.other < 0.03) return { error: 'Ce modèle ne rapproche pas les textes de même sens : choisis un modèle d\'« embeddings »' };
  next.threshold = Number((s.other + (s.same - s.other) * 0.4).toFixed(4));
  await setSetting(KEY, next);
  return { ok: true };
}

async function embed(s, texts, timeoutMs) {
  const r = await providers.embed(s, texts, timeoutMs);
  if (r.error) return r;
  const vectors = r.vectors.map(unit);
  return vectors.some(v => !v) ? { error: providers.BAD_VECTORS } : { vectors };
}

// ── The space ──

const counterKey = guildId => `ai:search:${guildId}:${new Date().toISOString().slice(0, 10)}`;
const downKey = guildId => `ai:search:down:${guildId}`;
async function enabled(db) {
  const [c] = await db('SELECT kb_semantic FROM guild_config WHERE id = 1');
  return !!Number(c?.kb_semantic);
}
async function status(db, guildId) {
  const s = await rawSettings();
  const on = await enabled(db);
  const out = { available: !!s, enabled: on, ready: !!s && on };
  if (!s) return out;
  const [{ total }] = await db(`SELECT COUNT(*) AS total FROM faq_entries WHERE ${ELIGIBLE}`);
  const [{ indexed }] = await db(`SELECT COUNT(*) AS indexed FROM faq_embeddings e JOIN faq_entries f ON f.id = e.faq_id WHERE e.model_key = ? AND ${ELIGIBLE}`, [s.key]);
  return { ...out, host: hostOf(s), model: s.model, limit: s.dailyLimit, used: Number(await redis().get(counterKey(guildId)).catch(() => 0)) || 0, total: Number(total), indexed: Number(indexed) };
}

// One request to the service, within the limit of the day
async function ask(guildId, s, texts, timeoutMs) {
  const key = counterKey(guildId);
  const n = await redis().incr(key).catch(() => 0);
  if (n === 1) await redis().expire(key, 2 * 86400).catch(() => null);
  if (n > s.dailyLimit) { await redis().decr(key).catch(() => null); return fail('Limite de recherches par le sens du jour atteinte pour cet espace', 429); }
  return embed(s, texts, timeoutMs);
}

// ── The index: compared with the articles every ten minutes, whoever wrote them and however ──

const articleText = a => require('./aiAssist').clean(`${a.question}\n${a.keywords || ''}\n${a.answer || ''}`).slice(0, ARTICLE_MAX);

async function sync(db, guildId) {
  const s = await rawSettings();
  if (!s || !await enabled(db)) { // turned off: nothing is kept
    const r = await db('DELETE FROM faq_embeddings');
    return { indexed: 0, removed: r.affectedRows || 0 };
  }
  const lock = `ai:search:sync:${guildId}`;
  if (await redis().set(lock, '1', 'EX', 600, 'NX').catch(() => 'OK') !== 'OK') return fail('Une mise à jour est déjà en cours', 429);
  try {
    const removed = (await db(`DELETE e FROM faq_embeddings e JOIN faq_entries f ON f.id = e.faq_id WHERE NOT (${ELIGIBLE})`)).affectedRows || 0;
    const known = new Map((await db('SELECT faq_id, text_hash FROM faq_embeddings WHERE model_key = ?', [s.key])).map(r => [r.faq_id, r.text_hash]));
    const todo = (await db(`SELECT id, question, keywords, answer FROM faq_entries WHERE ${ELIGIBLE} ORDER BY id LIMIT ${MAX_ARTICLES}`))
      .map(a => { const text = articleText(a); return { id: a.id, text, hash: sha(text) }; }).filter(a => known.get(a.id) !== a.hash);
    let indexed = 0;
    for (let i = 0; i < todo.length; i += BATCH) {
      const part = todo.slice(i, i + BATCH);
      const r = await ask(guildId, s, part.map(a => a.text), 60000);
      if (r.error) return { ...r, status: r.status || 502, indexed, removed };
      for (const [j, a] of part.entries()) {
        // The article may have been deleted meanwhile: INSERT … SELECT then writes nothing
        await db(`INSERT INTO faq_embeddings (faq_id, model_key, text_hash, vec) SELECT id, ?, ?, ? FROM faq_entries WHERE id = ?
          ON DUPLICATE KEY UPDATE model_key = VALUES(model_key), text_hash = VALUES(text_hash), vec = VALUES(vec), updated_at = NOW()`, [s.key, a.hash, pack(r.vectors[j]), a.id]);
        indexed++;
      }
    }
    return { indexed, removed };
  } finally {
    await redis().del(lock).catch(() => null);
  }
}

async function runSync() {
  const { getTenantDb } = require('./tenantDb');
  const logger = require('./logger');
  for (const g of await require('./globalDb').globalQuery('SELECT guild_id FROM guilds WHERE status = "active"')) {
    try {
      const r = await sync(getTenantDb(g.guild_id), g.guild_id);
      if (r.error) logger.warn('index de la base de connaissances', { guildId: g.guild_id, err: r.error });
    } catch (err) { logger.error('index de la base de connaissances', { guildId: g.guild_id, err: err.message }); }
  }
}

// ── One search ──

// text: what is looked for. names: people to leave out. filter: the articles the reader may read.
// Returns the closest articles [{ id, score }], or null when the search by meaning did not take place.
async function search(db, guildId, text, { filter, names = [], limit = 10 }) {
  const s = await rawSettings();
  if (!s || !await enabled(db)) return null;
  const q = require('./aiAssist').clean(text, names).replace(/\s+/g, ' ').trim().slice(0, QUERY_MAX);
  if (q.length < 3) return null;
  const rows = await db(`SELECT e.faq_id, e.vec FROM faq_embeddings e JOIN (SELECT id FROM faq_entries WHERE ${ELIGIBLE} AND ${filter.sql}) f ON f.id = e.faq_id
    WHERE e.model_key = ? LIMIT ${MAX_ARTICLES}`, [...filter.params, s.key]);
  if (!rows.length) return null;

  // The vector of a question is kept a day: opening the same ticket again asks nothing. The key is a
  // fingerprint, the text itself is not kept.
  const cacheKey = `ai:search:q:${s.key}:${sha(q)}`;
  const kept = await redis().get(cacheKey).catch(() => null);
  let v = kept ? unpack(Buffer.from(kept, 'base64')) : null;
  if (!v) {
    if (await redis().get(downKey(guildId)).catch(() => null)) return null; // it just failed: nobody waits for it again
    const r = await ask(guildId, s, [q], QUERY_TIMEOUT_MS);
    if (r.error) { await redis().set(downKey(guildId), '1', 'EX', 60).catch(() => null); return null; }
    v = r.vectors[0];
    await redis().set(cacheKey, pack(v).toString('base64'), 'EX', 86400).catch(() => null);
  }
  return rows.map(r => ({ id: r.faq_id, vector: unpack(r.vec) })).filter(r => r.vector.length === v.length)
    .map(r => ({ id: r.id, score: dot(v, r.vector) })).filter(r => r.score >= s.threshold)
    .sort((a, b) => b.score - a.score || a.id - b.id).slice(0, limit);
}

// Two rankings into one (reciprocal rank fusion): what both found comes first, whatever their scales
function merge(byWords, byMeaning, limit) {
  const score = new Map();
  for (const list of [byWords, byMeaning]) list.forEach((id, i) => score.set(id, (score.get(id) || 0) + 1 / (60 + i)));
  return [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id);
}

module.exports = { settings, saveSettings, status, sync, runSync, search, merge, hostOf, PAIRS, scale, unit };
