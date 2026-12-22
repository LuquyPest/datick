// Automatic translation of the requester's messages (v12.4), for the staff who reads a ticket in another
// language. Off by default: the space must have allowed the AI help (utils/aiAssist.js) and this too.
// Only when someone of the staff opens the ticket, only the messages of the requester, cleaned as for the
// rest of the help; a message already in the reader's language does not leave the server.
// The original stays in front: the translation is shown under it. It is kept 30 days in Redis, by ticket
// and by content (a corrected message is translated again), never in the database, the transcripts nor
// the backups, and goes with the ticket when it is erased or anonymised (forget).
const crypto = require('crypto');
const AI = require('./aiAssist');
const { guess } = require('./langGuess');

const KEEP_S = 30 * 86400;
const MAX_MESSAGES = 200;   // of a ticket, the newest
const BATCH = 10;           // messages of one request
const BATCH_CHARS = 12000;
const MESSAGE_CHARS = 6000; // a longer one is translated up to there
const redis = () => require('./redis').getRedis();
const cacheKey = (guildId, ticketId) => `aitr:${guildId}:${ticketId}`;
const field = (lang, content) => `${lang}:${crypto.createHash('sha256').update(content).digest('hex').slice(0, 32)}`;

const SYSTEM = lang => `You translate the messages of a customer into ${AI.LANGS[lang]} for the support agent who reads them. For each <message id="N"> answer with exactly one <t id="N" from="xx">translation</t>, where xx is the two-letter code of the language of the message. When a message is already in ${AI.LANGS[lang]}, answer <t id="N" from="${lang}"/>. Translate faithfully, without adding, removing or explaining anything; keep the line breaks, links, numbers, names and code. Answer with these tags only.`;

// What the model answered, only for the messages that were asked
function parse(text, ids) {
  const out = new Map();
  for (const m of String(text).matchAll(/<t id="(\d+)" from="([a-zA-Z]{2,3})"\s*(?:\/>|>([\s\S]*?)<\/t>)/g)) {
    const id = Number(m[1]);
    if (ids.has(id) && !out.has(id)) out.set(id, { from: m[2].toLowerCase(), text: (m[3] || '').trim() });
  }
  return out;
}

// → { translations: { noteId: { from, text } }, more } ; more: some are left, ask again
async function translate({ db, guildId, ticket, lang, actor }) {
  if (!Object.hasOwn(AI.LANGS, String(lang))) return { error: 'Langue inconnue', status: 400 };
  const [c] = await db('SELECT ai_translate FROM guild_config WHERE id = 1');
  if (!Number(c?.ai_translate)) return { error: 'La traduction automatique n\'est pas activée sur cet espace', status: 403 };
  const gate = await AI.allowed(db, ticket);
  if (gate.error) return gate;

  const rows = (await db("SELECT id, content FROM ticket_notes WHERE ticket_id = ? AND source = 'user' AND deleted_at IS NULL ORDER BY id DESC LIMIT ?", [ticket.id, MAX_MESSAGES]))
    .map(r => ({ id: r.id, field: field(lang, r.content || ''), content: r.content || '' }));
  const key = cacheKey(guildId, ticket.id);
  const kept = rows.length ? await redis().hmget(key, ...rows.map(r => r.field)) : [];
  const translations = {}, missing = [];
  const names = AI.namesOf(ticket);
  const own = {}; // already in the reader's language, seen here: nothing to ask
  rows.forEach((r, i) => {
    if (kept[i]) { const t = JSON.parse(kept[i]); if (t.text) translations[r.id] = t; return; }
    const text = AI.clean(r.content, names).slice(0, MESSAGE_CHARS);
    // Nothing to read once the files, links and hidden data are left out
    const words = text.replace(/\[[^\]\n]{1,20}\]|https?:\/\/\S+/g, ' ').match(/\p{L}{2,}/gu);
    if (!words || guess(text) === lang) { own[r.field] = JSON.stringify({ from: lang }); return; }
    missing.push({ ...r, text });
  });
  if (Object.keys(own).length) await redis().multi().hset(key, own).expire(key, KEEP_S).exec();
  if (!missing.length) return { translations, more: false };

  // Two people opening the same ticket: one request, the other asks again a little later
  const lock = `${key}:${lang}:busy`;
  if (await redis().set(lock, '1', 'EX', 130, 'NX') !== 'OK') return { translations, more: true, wait: true };
  try {
    const batch = [];
    let size = 0;
    for (const m of missing) {
      if (batch.length && (batch.length >= BATCH || size + m.text.length > BATCH_CHARS)) break;
      size += m.text.length;
      batch.push(m);
    }
    const text = batch.map(m => `<message id="${m.id}">\n${m.text.replace(/<(\/?)t\b/gi, '‹$1t')}\n</message>`).join('\n');
    const r = await AI.request({ db, guildId, s: gate.s, ticket, actor, task: 'auto_translate', system: `${SYSTEM(lang)}\n\n${AI.DATA}\n\n${AI.PLACEHOLDERS}`, text });
    if (r.error) return r;
    const got = parse(r.text, new Set(batch.map(m => m.id)));
    if (!got.size) return { error: 'La réponse de l\'IA est illisible', status: 502 };
    const store = {};
    for (const m of batch) {
      const t = got.get(m.id);
      // Left out by the model: kept as « nothing to show », not asked again and again
      const value = t && t.from !== lang && t.text ? { from: t.from, text: t.text, ...(m.text.length >= MESSAGE_CHARS ? { cut: true } : {}) } : { from: t?.from || null };
      store[m.field] = JSON.stringify(value);
      if (value.text) translations[m.id] = value;
    }
    await redis().multi().hset(key, store).expire(key, KEEP_S).exec();
    return { translations, more: missing.length > batch.length };
  } finally { await redis().del(lock).catch(() => null); }
}

// The tickets erased or anonymised
const forget = (guildId, ids) => (guildId && ids.length ? redis().del(...ids.map(id => cacheKey(guildId, id))).catch(() => null) : null);

module.exports = { translate, forget, parse };
