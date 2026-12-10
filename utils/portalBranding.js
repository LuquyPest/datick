// Portal of a space (v12, ROADMAP 2.8, conception/v12.md §3.14): displayed name, logo, favicon,
// accent colour, welcome text, custom links, terms of service and privacy policy. Set per space
// (guild_config.portal_*), and optionally per organisation (organization_portal) for the members
// attached to it: a value of the organisation wins over its parent's, which wins over the space's.
// Everything is plain text or an https address, checked here on the way in and again on the way
// out (an imported configuration or a hand-edited row never reaches a page unchecked). Images are
// small data URLs whose bytes are checked against their declared type.
const { parseJsonField } = require('./jsonField');

const LIMITS = { name: 80, welcome: 500, label: 60, url: 500, legal: 20000, links: 5, logo: 200_000, favicon: 50_000 };
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

// Magic bytes of the accepted image types (the declared type must match the content)
const MAGIC = {
  png: b => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  jpeg: b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  webp: b => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
  'x-icon': b => b.length > 4 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0,
};

// data:image/<type>;base64,… of one of `types`, `max` characters at most → true / false
function validImage(v, max, types) {
  if (typeof v !== 'string' || v.length > max) return false;
  const m = /^data:image\/(png|jpeg|webp|x-icon);base64,([A-Za-z0-9+/]+={0,2})$/.exec(v);
  if (!m || !types.includes(m[1])) return false;
  return MAGIC[m[1]](Buffer.from(m[2].slice(0, 64), 'base64'));
}
const validLogo = v => validImage(v, LIMITS.logo, ['png', 'jpeg', 'webp']);
const validFavicon = v => validImage(v, LIMITS.favicon, ['png', 'webp', 'x-icon']);

// https only, no credentials, no space or control character → the normalised address, or null
function cleanUrl(v) {
  if (typeof v !== 'string') return null;
  const s = v.trim();
  if (!s || s.length > LIMITS.url || /[\s\u0000-\u001f\u007f]/.test(s)) return null;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' || !u.hostname || u.username || u.password) return null;
  return u.href.length <= LIMITS.url ? u.href : null;
}

// Plain text: control characters removed (line breaks kept when multiline), trimmed
function cleanText(v, { multiline = false } = {}) {
  if (typeof v !== 'string') return '';
  const s = v.replace(/\r\n?/g, '\n');
  return (multiline ? s.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '') : s.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ')).trim();
}

// [{ label, url }] → { value } or { error }; empty rows are refused (the page drops them)
function cleanLinks(v) {
  if (v === null || v === undefined || v === '') return { value: [] };
  const list = typeof v === 'string' ? parseJsonField(v, null) : v;
  if (!Array.isArray(list)) return { error: 'Liens du portail invalides' };
  if (list.length > LIMITS.links) return { error: `${LIMITS.links} liens au plus dans le portail` };
  const out = [];
  for (const l of list) {
    const label = cleanText(l?.label);
    if (!label || label.length > LIMITS.label) return { error: `Chaque lien du portail a un libellé de ${LIMITS.label} caractères au plus` };
    const url = cleanUrl(l?.url);
    if (!url) return { error: 'Adresse de lien invalide : une adresse https:// est attendue' };
    out.push({ label, url });
  }
  return { value: out };
}

// The same, never failing: what a page receives (invalid rows dropped)
const safeLinks = v => (Array.isArray(v) || typeof v === 'string' ? (typeof v === 'string' ? parseJsonField(v, []) : v) : [])
  .slice(0, LIMITS.links).map(l => ({ label: cleanText(l?.label).slice(0, LIMITS.label), url: cleanUrl(l?.url) })).filter(l => l.label && l.url);

// One field of the portal settings → { value } or { error }. `kind` says how it is checked.
const FIELDS = {
  name: { kind: 'line', max: LIMITS.name, error: `Nom du portail : ${LIMITS.name} caractères au plus` },
  welcome: { kind: 'text', max: LIMITS.welcome, error: `Message d'accueil : ${LIMITS.welcome} caractères au plus` },
  logo: { kind: 'logo', error: 'Logo invalide : image PNG, JPEG ou WebP de 200 Ko au plus' },
  favicon: { kind: 'favicon', error: 'Icône d\'onglet invalide : image PNG, WebP ou ICO de 50 Ko au plus' },
  color: { kind: 'color', error: 'Couleur invalide (format #rrggbb)' },
  links: { kind: 'links' },
  termsText: { kind: 'text', max: LIMITS.legal, error: `Conditions d'utilisation : ${LIMITS.legal} caractères au plus` },
  termsUrl: { kind: 'url', error: 'Adresse des conditions d\'utilisation invalide : une adresse https:// est attendue' },
  privacyText: { kind: 'text', max: LIMITS.legal, error: `Politique de confidentialité : ${LIMITS.legal} caractères au plus` },
  privacyUrl: { kind: 'url', error: 'Adresse de la politique de confidentialité invalide : une adresse https:// est attendue' },
};

function cleanField(key, v) {
  const f = FIELDS[key];
  if (f.kind === 'links') return cleanLinks(v);
  if (v === null || v === undefined || v === '') return { value: null };
  if (f.kind === 'line' || f.kind === 'text') {
    if (typeof v !== 'string') return { error: f.error };
    const s = cleanText(v, { multiline: f.kind === 'text' });
    return s.length > f.max ? { error: f.error } : { value: s || null };
  }
  if (f.kind === 'url') { const u = cleanUrl(v); return u ? { value: u } : { error: f.error }; }
  if (f.kind === 'color') return typeof v === 'string' && COLOR_RE.test(v) ? { value: v.toLowerCase() } : { error: f.error };
  if (f.kind === 'logo') return validLogo(v) ? { value: v } : { error: f.error };
  if (f.kind === 'favicon') return validFavicon(v) ? { value: v } : { error: f.error };
  return { error: 'Champ inconnu' };
}

// Settings of the space (web/routes/config.js): API keys of the new fields → their checked value.
// Mutates `updates`; returns an error message or null.
const CONFIG_KEYS = { portalName: 'name', portalFavicon: 'favicon', portalLinks: 'links', portalTermsText: 'termsText', portalTermsUrl: 'termsUrl', portalPrivacyText: 'privacyText', portalPrivacyUrl: 'privacyUrl' };
function normalizeConfigUpdates(updates) {
  for (const [apiKey, field] of Object.entries(CONFIG_KEYS)) {
    if (!(apiKey in updates)) continue;
    const r = cleanField(field, updates[apiKey]);
    if (r.error) return r.error;
    updates[apiKey] = r.value;
  }
  return null;
}

// ── Organisations ──
const ORG_COLUMNS = { name: 'name', logo: 'logo', favicon: 'favicon', color: 'color', welcome: 'welcome', links: 'links', termsText: 'terms_text', termsUrl: 'terms_url', privacyText: 'privacy_text', privacyUrl: 'privacy_url' };

const orgRowToApi = row => Object.fromEntries(Object.entries(ORG_COLUMNS).map(([k, col]) => [k, k === 'links' ? safeLinks(row?.[col]) : row?.[col] ?? null]));

async function getOrgPortal(db, orgId) {
  const [row] = await db('SELECT * FROM organization_portal WHERE organization_id = ?', [orgId]).catch(() => []);
  return orgRowToApi(row);
}

// Writes the whole override of an organisation (a missing field = the space's value)
async function saveOrgPortal(db, orgId, input = {}) {
  if (!(await db('SELECT 1 FROM organizations WHERE id = ?', [orgId])).length) return { error: 'Organisation introuvable', status: 404 };
  const value = {};
  for (const key of Object.keys(ORG_COLUMNS)) {
    const r = cleanField(key, input?.[key]);
    if (r.error) return { error: r.error };
    value[key] = r.value;
  }
  const cols = Object.values(ORG_COLUMNS);
  const vals = Object.keys(ORG_COLUMNS).map(k => (k === 'links' ? (value.links.length ? JSON.stringify(value.links) : null) : value[k]));
  await db(`INSERT INTO organization_portal (organization_id, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')})
    ON DUPLICATE KEY UPDATE ${cols.map(c => `${c} = VALUES(${c})`).join(', ')}`, [orgId, ...vals]);
  return { ok: true, value: { ...value } };
}

// ── What the pages receive ──
const spaceLayer = cfg => ({
  name: cfg?.portal_name, logo: cfg?.portal_logo, favicon: cfg?.portal_favicon, color: cfg?.portal_color, welcome: cfg?.portal_welcome,
  links: cfg?.portal_links, termsText: cfg?.portal_terms_text, termsUrl: cfg?.portal_terms_url, privacyText: cfg?.portal_privacy_text, privacyUrl: cfg?.portal_privacy_url,
});
const orgLayer = row => Object.fromEntries(Object.entries(ORG_COLUMNS).map(([k, col]) => [k, row?.[col]]));

// Layers from the most specific to the space → one branding, every value checked again
function merge(layers) {
  const first = (key, ok) => { for (const l of layers) { const v = l?.[key]; if (v !== null && v !== undefined && v !== '' && ok(v)) return v; } return null; };
  const legal = kind => {
    for (const l of layers) {
      const text = typeof l?.[`${kind}Text`] === 'string' ? cleanText(l[`${kind}Text`], { multiline: true }).slice(0, LIMITS.legal) : '';
      const url = cleanUrl(l?.[`${kind}Url`]);
      if (text || url) return { text: text || null, url: url || null };
    }
    return null;
  };
  let links = [];
  for (const l of layers) { const s = safeLinks(l?.links); if (s.length) { links = s; break; } }
  const name = first('name', v => typeof v === 'string');
  const welcome = first('welcome', v => typeof v === 'string');
  return {
    name: name ? cleanText(name).slice(0, LIMITS.name) || null : null,
    logo: first('logo', validLogo), favicon: first('favicon', validFavicon), color: first('color', v => COLOR_RE.test(v)),
    welcome: welcome ? cleanText(welcome, { multiline: true }).slice(0, LIMITS.welcome) || null : null,
    links, terms: legal('terms'), privacy: legal('privacy'),
  };
}

const SPACE_SQL = 'SELECT portal_name, portal_logo, portal_favicon, portal_color, portal_welcome, portal_links, portal_terms_text, portal_terms_url, portal_privacy_text, portal_privacy_url FROM guild_config WHERE id = 1';

// The organisation of a requester in this space (one database: never another space's) and its parent
async function memberOrgIds(db, ids) {
  if (!ids?.length) return [];
  const [r] = await db(`SELECT c.organization_id, o.parent_id FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id
    JOIN organizations o ON o.id = c.organization_id WHERE ci.value IN (?) ORDER BY c.id ASC LIMIT 1`, [ids]).catch(() => []);
  return r ? [r.organization_id, r.parent_id].filter(Boolean).map(Number) : [];
}

// Branding of the space, for an anonymous visitor (ids empty) or a requester (their identities)
async function brandingFor(db, ids = []) {
  const [cfg] = await db(SPACE_SQL).catch(() => []);
  const orgIds = await memberOrgIds(db, ids);
  let layers = [];
  if (orgIds.length) {
    const rows = await db('SELECT * FROM organization_portal WHERE organization_id IN (?)', [orgIds]).catch(() => []);
    layers = orgIds.map(id => rows.find(r => Number(r.organization_id) === id)).filter(Boolean).map(orgLayer);
  }
  return merge([...layers, spaceLayer(cfg)]);
}

module.exports = { LIMITS, cleanUrl, cleanLinks, safeLinks, validFavicon, validLogo, normalizeConfigUpdates, getOrgPortal, saveOrgPortal, brandingFor, merge };
