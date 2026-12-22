// WhatsApp templates (v14.9): 24 hours after the person's last message, WhatsApp only lets a message
// approved beforehand by Meta through. The approved ones are read from the WhatsApp Business account;
// the one picked is sent with its words filled in, and kept in the ticket as an answer of the team.
// Meta charges for them. Only those that are entirely text are offered: a picture in the heading or an
// address to complete in a button would need more than words.
const M = require('./messaging');

const TTL = 300, MAX_VALUE = 500;
const PLACE_RE = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g;
const placesOf = text => [...new Set([...String(text || '').matchAll(PLACE_RE)].map(m => m[1]))];
const fill = (text, values) => String(text || '').replace(PLACE_RE, (_, k) => values[k] ?? '');

// What Meta describes → { name, language, category, named, header, body, footer, fields: [{ part, key }] } or null
function shape(t) {
  if (t?.status !== 'APPROVED' || typeof t.name !== 'string' || typeof t.language !== 'string') return null;
  const parts = Object.fromEntries((Array.isArray(t.components) ? t.components : []).map(c => [String(c?.type).toUpperCase(), c]));
  const { HEADER: h, BODY: b, FOOTER: f, BUTTONS: bt } = parts;
  if (!b?.text || (h && String(h.format).toUpperCase() !== 'TEXT')) return null;
  if (Object.keys(parts).some(k => !['HEADER', 'BODY', 'FOOTER', 'BUTTONS'].includes(k))) return null;
  // A code to copy or an address to complete is a value to give for the button
  if ((bt?.buttons || []).some(x => !['QUICK_REPLY', 'PHONE_NUMBER', 'URL'].includes(String(x?.type).toUpperCase()) || placesOf(x?.url).length)) return null;
  return {
    name: t.name, language: t.language, category: t.category || null, named: String(t.parameter_format).toUpperCase() === 'NAMED',
    header: h?.text || '', body: b.text, footer: f?.text || '',
    fields: [...placesOf(h?.text).map(key => ({ part: 'header', key })), ...placesOf(b.text).map(key => ({ part: 'body', key }))],
  };
}

// → { templates, left } (left: approved but not offered) or { error }
async function list(guildId, db, { fresh = false } = {}) {
  const s = await M.load(db, 'whatsapp');
  if (!s.enabled) return { error: 'WhatsApp n\'est pas activé' };
  if (!s.config.businessId) return { error: 'L\'identifiant du compte WhatsApp Business manque dans les réglages' };
  const redis = require('./redis').getRedis(), key = `watpl:${guildId}:${s.config.businessId}`;
  const kept = !fresh && await redis.get(key).catch(() => null);
  if (kept) return JSON.parse(kept);
  const out = { templates: [], left: 0 };
  let after = '';
  try {
    for (let page = 0; page < 5; page++) {
      const r = await M.call(`${M.waBase()}/${s.config.businessId}/message_templates?fields=name,language,status,category,components,parameter_format&limit=100${after && `&after=${encodeURIComponent(after)}`}`, { headers: { Authorization: `Bearer ${s.secrets.accessToken}` } });
      if (!r.ok) return { error: `WhatsApp : ${M.waReason(r)}` };
      for (const t of r.json?.data || []) {
        const x = shape(t);
        if (x) out.templates.push(x); else if (t?.status === 'APPROVED') out.left++;
      }
      after = r.json?.paging?.next ? r.json.paging.cursors?.after || '' : '';
      if (!after) break;
    }
  } catch { return { error: 'WhatsApp : injoignable' }; }
  out.templates.sort((a, b) => a.name.localeCompare(b.name) || a.language.localeCompare(b.language));
  await redis.set(key, JSON.stringify(out), 'EX', TTL).catch(() => null);
  return out;
}

// One value per word to fill in: « header.1 », « body.nom » → { text, components } or { error }
function build(t, given) {
  const values = { header: {}, body: {} };
  for (const f of t.fields) {
    // Meta refuses a value holding a line break, a tab or a run of spaces
    const v = String(given?.[`${f.part}.${f.key}`] ?? '').replace(/\s+/g, ' ').trim();
    if (!v || v.length > MAX_VALUE) return { error: `À compléter (${MAX_VALUE} caractères au plus) : {{${f.key}}}` };
    values[f.part][f.key] = v;
  }
  const components = ['header', 'body'].map(part => ({ type: part, parameters: t.fields.filter(f => f.part === part)
    .sort((a, b) => (t.named ? 0 : Number(a.key) - Number(b.key)))
    .map(f => ({ type: 'text', ...(t.named ? { parameter_name: f.key } : {}), text: values[part][f.key] })) })).filter(c => c.parameters.length);
  return { components, text: [t.header && `**${fill(t.header, values.header)}**`, fill(t.body, values.body), t.footer].filter(Boolean).join('\n\n') };
}

// Sends it and returns the words the person reads → { ok, text } or { error, status }
async function send(guildId, db, ticket, { name, language, values }) {
  if (M.channelOf(ticket.owner_id) !== 'whatsapp') return { error: 'Cette personne n\'écrit pas par WhatsApp', status: 400 };
  const all = await list(guildId, db);
  if (all.error) return { error: all.error, status: 400 };
  const t = all.templates.find(x => x.name === name && x.language === language);
  if (!t) return { error: 'Modèle introuvable ou plus approuvé', status: 404 };
  const made = build(t, values);
  if (made.error) return { error: made.error, status: 400 };
  const [row] = await db('SELECT remote_id, phone FROM messaging_contacts WHERE owner_id = ?', [ticket.owner_id]);
  if (!row) return { error: 'Coordonnées WhatsApp introuvables', status: 409 };
  const s = await M.load(db, 'whatsapp');
  const r = await M.sendWhatsapp(s, { phone: row.phone, remoteId: row.remote_id }, { type: 'template', template: { name: t.name, language: { code: t.language }, ...(made.components.length ? { components: made.components } : {}) } });
  if (!r.ok) return { error: `WhatsApp : ${r.error}`, status: 502 };
  await M.watch(guildId, r.id, ticket.id);
  return { ok: true, text: made.text };
}

module.exports = { shape, list, build, send };
