// Home page of the member space (v14): what a client sees on arriving, made of blocks that the space
// arranges — banner, search, requests of the catalogue, their tickets, help articles, state of the
// services, text, links. One page for the space, and one per organisation that wants its own: a member
// gets their organisation's, else its parent's, else the space's. Without any page turned on, the
// member space opens on the list of tickets, as before.
//
// Everything written is plain text, an https address or a small image, checked on the way in and
// again on the way out: no HTML, no script, whatever an imported configuration contains.
const { parseJsonField } = require('./jsonField');
const { cleanUrl } = require('./portalBranding');

const SPACE = 0; // organization_id of the page of the space
const MAX = { blocks: 20, links: 12, services: 50, image: 400_000, images: 3, title: 100, text: 4000, label: 60, description: 160 };
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MAGIC = { png: '89504e47', jpeg: 'ffd8ff', webp: '52494646' };
const PLACES = ['new', 'tickets', 'help', 'organization'];

const line = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const text = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, max) : '');
const pick = (v, list) => (list.includes(v) ? v : list[0]);
const int = (v, min, max, def) => (Number.isInteger(Number(v)) && v !== null && v !== '' ? Math.min(max, Math.max(min, Number(v))) : def);
const ids = v => [...new Set((Array.isArray(v) ? v : []).map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, MAX.services);
function image(v) {
  if (typeof v !== 'string' || v.length > MAX.image) return null;
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(v);
  return m && Buffer.from(m[2].slice(0, 32), 'base64').toString('hex').startsWith(MAGIC[m[1]]) ? v : null;
}
// Where a button or a link goes: a page of the member space, a request of the catalogue, or an https address
function target(v) {
  if (PLACES.includes(v)) return v;
  if (/^service:\d{1,9}$/.test(String(v || ''))) return v;
  return cleanUrl(v);
}

// Settings of each kind of block, always complete and checked
const KINDS = {
  banner: b => ({ text: text(b.text, 500), image: image(b.image), color: COLOR_RE.test(b.color || '') ? b.color.toLowerCase() : null, align: pick(b.align, ['left', 'center']), size: pick(b.size, ['medium', 'small', 'large']),
    button: line(b.button, MAX.label), to: target(b.to) || 'new' }),
  search: b => ({ hint: line(b.hint, 100) }),
  services: b => ({ ids: ids(b.ids), columns: int(b.columns, 1, 4, 3), grouped: b.grouped !== false, other: b.other !== false }),
  tickets: b => ({ count: int(b.count, 1, 10, 5) }),
  articles: b => ({ category: line(b.category, 160), count: int(b.count, 1, 12, 5) }),
  status: () => ({}),
  text: b => ({ text: text(b.text, MAX.text), framed: b.framed !== false }),
  links: b => ({ columns: int(b.columns, 1, 4, 2), items: (Array.isArray(b.items) ? b.items : []).slice(0, MAX.links)
    .map(i => ({ icon: line(i?.icon, 8), label: line(i?.label, MAX.label), description: line(i?.description, MAX.description), to: target(i?.to) })).filter(i => i.label && i.to) }),
};

// A page read from the database or received → a page that can be shown
function clean(input) {
  const p = input && typeof input === 'object' ? input : {}, seen = new Set(), blocks = [];
  let images = 0;
  for (const b of Array.isArray(p.blocks) ? p.blocks.slice(0, MAX.blocks) : []) {
    if (!b || !Object.hasOwn(KINDS, b.type)) continue;
    let id = /^[a-z0-9]{1,20}$/.test(b.id || '') ? b.id : `b${blocks.length + 1}`;
    while (seen.has(id)) id = `${id.slice(0, 16)}x${blocks.length}`;
    seen.add(id);
    const out = { id, type: b.type, title: line(b.title, MAX.title), half: b.half === true, ...KINDS[b.type](b) };
    if (out.image && ++images > MAX.images) out.image = null;
    blocks.push(out);
  }
  return { width: pick(p.width, ['normal', 'wide']), blocks };
}

// What the editor sends: refused, with the reason, rather than silently changed
function problem(p) {
  if (!p || typeof p !== 'object' || !Array.isArray(p.blocks)) return 'Page invalide';
  if (p.blocks.length > MAX.blocks) return `${MAX.blocks} blocs au plus`;
  let images = 0;
  for (const b of p.blocks) {
    if (!b || !Object.hasOwn(KINDS, b.type)) return 'Type de bloc inconnu';
    if (b.image) { if (!image(b.image)) return 'Image invalide : PNG, JPEG ou WebP de 300 Ko au plus'; images++; }
    if (b.type === 'banner' && b.to && !target(b.to)) return 'Adresse de lien invalide : une adresse https:// est attendue';
    if (b.type === 'links') {
      if ((b.items || []).length > MAX.links) return `${MAX.links} liens au plus par bloc`;
      for (const i of b.items || []) {
        if (!line(i?.label, MAX.label)) return 'Chaque lien a un libellé';
        if (!target(i?.to)) return 'Adresse de lien invalide : une adresse https:// est attendue';
      }
    }
  }
  return images > MAX.images ? `${MAX.images} images au plus par page` : null;
}

const shape = r => (r ? { enabled: !!Number(r.enabled), page: clean(parseJsonField(r.page, {})), updatedAt: r.updated_at, updatedBy: r.updated_by } : null);
const known = async (db, org) => org === SPACE || (await db('SELECT 1 FROM organizations WHERE id = ?', [org])).length > 0;
async function get(db, org) { return shape((await db('SELECT * FROM portal_homes WHERE organization_id = ?', [org]))[0]); }
async function save(db, org, input = {}, by = null) {
  if (!(await known(db, org))) return { error: 'Organisation introuvable', status: 404 };
  const error = problem(input.page);
  if (error) return { error };
  const page = clean(input.page), enabled = input.enabled === true;
  if (enabled && !page.blocks.length) return { error: 'Ajoute au moins un bloc avant de mettre la page en ligne' };
  await db('INSERT INTO portal_homes (organization_id, enabled, page, updated_by) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE enabled = VALUES(enabled), page = VALUES(page), updated_by = VALUES(updated_by)', [org, enabled ? 1 : 0, JSON.stringify(page), by]);
  return { ok: true, enabled, blocks: page.blocks.length };
}
const remove = async (db, org) => (await db('DELETE FROM portal_homes WHERE organization_id = ?', [org])).affectedRows > 0;
// Which organisations have a page of their own
const list = async db => (await db('SELECT organization_id, enabled, updated_at FROM portal_homes')).map(r => ({ organizationId: r.organization_id, enabled: !!Number(r.enabled), updatedAt: r.updated_at }));

// The page of a member: their organisation's, its parent's, the space's — the first one turned on
async function pageFor(db, orgIds = []) {
  const order = [...orgIds.map(Number), SPACE];
  const rows = await db('SELECT * FROM portal_homes WHERE enabled = 1 AND organization_id IN (?)', [order]).catch(() => []);
  const row = order.map(id => rows.find(r => Number(r.organization_id) === id)).find(Boolean);
  const page = row && shape(row).page;
  return page?.blocks.length ? page : null;
}
async function orgIdsOf(db, memberIds) {
  const [r] = memberIds.length ? await db(`SELECT c.organization_id, o.parent_id FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id
    JOIN organizations o ON o.id = c.organization_id WHERE ci.value IN (?) ORDER BY c.id ASC LIMIT 1`, [memberIds]).catch(() => []) : [];
  return r ? [r.organization_id, r.parent_id].filter(Boolean).map(Number) : [];
}
// → { page, status? } or null: the state of the services goes with it only when a block shows it
async function homeFor(db, memberIds) {
  const page = await pageFor(db, await orgIdsOf(db, memberIds));
  return page && { page, ...(await extras(db, page)) };
}
async function extras(db, page) {
  return page.blocks.some(b => b.type === 'status') ? { status: await require('./statusPage').summary(db) } : {};
}

// A page to start from, in the language of the member of the team who asks for it
const TEXTS = {
  fr: ['Bonjour, comment pouvons-nous t\'aider ?', 'Fais une demande, suis tes tickets ou trouve une réponse.', 'Faire une demande', 'Mes derniers tickets', 'Réponses fréquentes'],
  en: ['Hello, how can we help you?', 'Make a request, follow your tickets or find an answer.', 'Make a request', 'My latest tickets', 'Common answers'],
  es: ['Hola, ¿cómo podemos ayudarte?', 'Haz una solicitud, sigue tus tickets o encuentra una respuesta.', 'Hacer una solicitud', 'Mis últimos tickets', 'Respuestas frecuentes'],
  de: ['Hallo, wie können wir dir helfen?', 'Stelle eine Anfrage, verfolge deine Tickets oder finde eine Antwort.', 'Anfrage stellen', 'Meine letzten Tickets', 'Häufige Antworten'],
  it: ['Ciao, come possiamo aiutarti?', 'Fai una richiesta, segui i tuoi ticket o trova una risposta.', 'Fai una richiesta', 'I miei ultimi ticket', 'Risposte frequenti'],
  pt: ['Olá, como podemos ajudar?', 'Faça um pedido, acompanhe seus tickets ou encontre uma resposta.', 'Fazer um pedido', 'Meus últimos tickets', 'Respostas frequentes'],
};
function starter(lang) {
  const [hello, intro, ask, mine, faq] = TEXTS[lang] || TEXTS.fr;
  return clean({ width: 'wide', blocks: [{ id: 'accueil', type: 'banner', title: hello, text: intro }, { id: 'recherche', type: 'search' }, { id: 'demandes', type: 'services', title: ask },
    { id: 'tickets', type: 'tickets', title: mine, half: true }, { id: 'aide', type: 'articles', title: faq, half: true }] });
}

module.exports = { SPACE, MAX, KINDS: Object.keys(KINDS), clean, get, save, remove, list, pageFor, homeFor, extras, orgIdsOf, starter };
