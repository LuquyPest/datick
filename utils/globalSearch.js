// Global search (v12, ROADMAP 1.12; v21.1): the pickers, the command palette and the search page, one
// engine, each type with the reader's rights:
//   - tickets: visibilityFilter (grades, tags, trash); « #42 » or « 42 » finds the ticket by number
//   - articles: those the reader sees in the knowledge base; the pickers (search) keep them for who manages them
//   - organisations: names, for everyone on the staff (same as GET /api/organizations)
//   - custom objects (v13): of the types the reader may see
//   - assets: when the inventory is on (name, serial number, location)
const LIMIT = 5;
const PAGE = 20;
const CAP = 1000; // a counter stops there: « 1000+ » costs the same whatever the size of the space
const MAX_SECONDS = 5, MAX_SECONDS_ALL = 2; // one type asked for; all of them at once
const escape = v => String(v).replace(/[%_\\]/g, '\\$&');
const like = v => `%${escape(v)}%`;
const clean = q => String(q || '').replace(/\s+/g, ' ').trim().slice(0, 100);
const tooShort = text => text.length < 2 && !/^#?\d+$/.test(text);

// v21.1: each word somewhere in one of the columns, in any order
function every(text, cols) {
  const words = [...new Set(text.split(' '))].slice(0, 6);
  return { sql: `(${words.map(() => `(${cols.map(c => `${c} LIKE ?`).join(' OR ')})`).join(' AND ')})`, params: words.flatMap(w => cols.map(() => like(w))) };
}

const starting = text => {
  const words = require('./messageSearch').terms(text);
  return words.length && words.every(w => w.length >= 3) ? { sql: 'MATCH(tickets.subject, tickets.owner_tag) AGAINST (? IN BOOLEAN MODE)', params: [words.map(w => `+${w}*`).join(' ')] } : { sql: '0=1', params: [] };
};

// The filters of the tickets (v21.1), also those of the messages. t: the alias, dot included
function ticketFilters({ status, days, team, priority }, t) {
  const sql = [], params = [];
  if (status) { sql.push(`${t}status = ?`); params.push(status); }
  if (team) { sql.push(`${t}team_id = ?`); params.push(team); }
  if (priority) { sql.push(`${t}priority = ?`); params.push(priority); }
  return { sql, params, since: days ? new Date(Date.now() - days * 864e5) : null };
}

// One search for each type: what it reads (from), under which condition (the rights of the reader first),
// in which order. The palette, the search page and the pickers all go through them.
const FINDERS = {
  tickets(db, text, { vis, filters = {}, fieldHits = [], indexed = false }) {
    const num = /^#?(\d{1,10})$/.exec(text), w = indexed ? starting(text) : every(text, ['tickets.subject', 'tickets.owner_tag']), f = ticketFilters(filters, 'tickets.');
    const or = [w.sql, ...(num ? ['tickets.id = ?'] : []), ...(fieldHits.length ? ['tickets.id IN (?)'] : [])];
    return {
      key: 'tickets.id', cols: 'tickets.id, tickets.subject, tickets.status, tickets.owner_tag, tickets.priority, tickets.created_at', from: 'tickets',
      where: [vis.sql, ...f.sql, ...(f.since ? ['tickets.created_at >= ?'] : []), `(${or.join(' OR ')})`],
      params: [...vis.params, ...f.params, ...(f.since ? [f.since] : []), ...w.params, ...(num ? [Number(num[1])] : []), ...(fieldHits.length ? [fieldHits.map(h => h.ticket_id)] : [])],
      order: `${num ? 'tickets.id = ? DESC, ' : ''}tickets.status = 'open' DESC, tickets.id DESC`, orderParams: num ? [Number(num[1])] : [],
    };
  },
  // The same people as « Contacts » (/profils): those with a ticket the reader can see
  contacts(db, text, { visT }) {
    const w = every(text, ['c.display_name', 'c.email']);
    return {
      key: 'c.id', cols: 'c.id, c.display_name AS name, c.email, c.seed, (SELECT g.name FROM organizations g WHERE g.id = c.organization_id) AS organization', from: 'contacts c',
      where: [`(${w.sql} OR c.id IN (SELECT contact_id FROM contact_identities WHERE label LIKE ? OR value = ?))`,
        // not EXISTS: MariaDB would read every ticket of the space first; here, only those of the contacts found
        `(SELECT t.id FROM contact_identities ci JOIN tickets t ON t.owner_id = ci.value WHERE ci.contact_id = c.id AND ${visT.sql} LIMIT 1) IS NOT NULL`],
      params: [...w.params, like(text), text, ...visT.params], order: 'c.display_name IS NULL, c.display_name, c.id',
    };
  },
  articles(db, text, { faqFilter, answers = false }) {
    const w = every(text, ['question', 'keywords', ...(answers ? ['answer'] : [])]), title = every(text, ['question', 'keywords']);
    return { key: 'id', cols: `id, question, active, status, category${answers ? ', answer' : ''}`, from: 'faq_entries', where: [faqFilter.sql, w.sql], params: [...faqFilter.params, ...w.params], order: `${title.sql} DESC, active DESC, solved_count DESC, id`, orderParams: title.params };
  },
  // Their name alone: the rest of the page is for those who manage them
  organizations(db, text) {
    const w = every(text, ['o.name']);
    return { key: 'o.id', cols: 'o.id, o.name, (SELECT p.name FROM organizations p WHERE p.id = o.parent_id) AS parent', from: 'organizations o', where: [w.sql], params: w.params, order: 'o.name, o.id' };
  },
  assets(db, text) {
    const w = every(text, ['a.name', 'a.serial', 'a.location']);
    return { key: 'a.id', cols: 'a.id, a.name, a.serial, a.location, (SELECT y.name FROM asset_types y WHERE y.id = a.type_id) AS type', from: 'assets a', where: [w.sql], params: w.params, order: 'a.name, a.id' };
  },
};

// → { items, total, capped }: one reading gives the order, the number (up to CAP) and the page; the lines of
// the page are read after. A search too long for a big space is stopped: err.broad
async function run(db, { key, cols, from, where, params, order, orderParams = [] }, { limit = LIMIT, offset = 0, count = true, seconds = MAX_SECONDS } = {}) {
  const bounded = sql => `SET STATEMENT max_statement_time = ${seconds} FOR ${sql}`;
  try {
    const found = await db(bounded(`SELECT ${key} AS k FROM ${from} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ${count ? CAP + 1 : Number(limit)}`), [...params, ...orderParams]);
    const ids = found.slice(0, CAP).slice(offset, offset + limit).map(r => r.k);
    const rows = ids.length ? await db(`SELECT ${cols} FROM ${from} WHERE ${key} IN (?)`, [ids]) : [];
    return { items: ids.map(k => rows.find(r => r.id === k)).filter(Boolean), total: Math.min(found.length, CAP), capped: found.length > CAP };
  } catch (err) {
    if (err?.errno === 1969) throw Object.assign(new Error('Recherche trop large : ajoute un mot plus précis'), { broad: true, status: 422 });
    throw err;
  }
}

// q: the typed text; ctx: { vis, canManage, faqFilter: { sql, params } }
async function search(db, q, { vis, canManage, faqFilter, objectTypes = [] }) {
  const text = clean(q), out = { tickets: [], articles: [], organizations: [], assets: [], objects: [] };
  if (tooShort(text)) return out;
  const ctx = { vis, faqFilter, objectTypes }, first = async (type, shape) => (await run(db, FINDERS[type](db, text, ctx), { count: false }).catch(() => ({ items: [] }))).items.map(shape);
  out.tickets = (await runTickets(db, text, ctx, { count: false })).items.map(({ id, subject, status, owner_tag }) => ({ id, subject, status, owner_tag }));
  if (canManage) out.articles = await first('articles', ({ id, question, active }) => ({ id, question, active }));
  out.organizations = await first('organizations', ({ id, name }) => ({ id, name }));
  if (await require('./assets').enabled(db)) out.assets = await first('assets', ({ id, name, serial }) => ({ id, name, serial }));
  if (objectTypes.length) {
    out.objects = (await require('./objects').list(db, objectTypes, { q: text, limit: LIMIT })).objects.map(o => ({ id: o.id, name: o.name, type: o.typeName }));
  }
  return out;
}

// Tickets: anywhere in the subject and the name; too long to read in a very big space, what the words start with,
// through the full-text index, as the messages
async function runTickets(db, text, ctx, options) {
  try { return await run(db, FINDERS.tickets(db, text, ctx), options); }
  catch (err) { if (!err.broad) throw err; return run(db, FINDERS.tickets(db, text, { ...ctx, indexed: true }), options); }
}

// The words known to the reader, besides those of the tickets they see (utils/didYouMean.js)
const titlesOf = async (db, { articles, faqFilter }) => [
  ...(articles ? await db(`SELECT question AS s FROM faq_entries WHERE ${faqFilter.sql} LIMIT 1000`, faqFilter.params).catch(() => []) : []),
  ...await db('SELECT name AS s FROM organizations LIMIT 2000').catch(() => []),
  ...(await require('./assets').enabled(db) ? await db('SELECT name AS s FROM assets LIMIT 2000').catch(() => []) : []),
].map(r => r.s);

// v12.3: nothing found: the same search with the closest known words (utils/didYouMean.js)
async function searchForgiving(db, q, ctx) {
  const found = await search(db, q, ctx);
  if (Object.values(found).some(l => l.length) || String(q || '').trim().length < 4) return found;
  const better = await require('./didYouMean').suggest(db, String(q).slice(0, 100), ctx.vis, await titlesOf(db, { articles: ctx.canManage, faqFilter: ctx.faqFilter }));
  if (!better) return found;
  const again = await search(db, better, ctx);
  return Object.values(again).some(l => l.length) ? { ...again, corrected: better } : found;
}

// ── v21.1: the search page and the palette — every type with its number, or one type page by page ──
const TYPES = ['tickets', 'messages', 'contacts', 'articles', 'organizations', 'assets', 'objects'];

// Tickets found by a custom field the reader may see (what the value starts with, through its index)
async function fieldsHit(db, text, fields) {
  if (!fields.length || text.length < 3) return [];
  return db('SELECT ticket_id, field_id, value FROM ticket_field_values WHERE field_id IN (?) AND value LIKE ? LIMIT 200', [fields.map(f => f.id), `${escape(text)}%`]).catch(() => []);
}

const SHAPE = {
  tickets: async (db, rows, ctx) => rows.map(t => {
    const h = (ctx.fieldHits || []).find(x => x.ticket_id === t.id);
    return { id: t.id, subject: t.subject, owner: t.owner_tag, status: t.status, priority: t.priority, at: t.created_at, ...(h ? { field: { label: ctx.fields.find(f => f.id === h.field_id).label, value: h.value } } : {}) };
  }),
  contacts: async (db, rows, ctx) => {
    if (!rows.length) return [];
    const counts = await db(`SELECT ci.contact_id AS id, MIN(ci.value) AS value, MAX(ci.value = c.seed) AS seeded, COUNT(DISTINCT t.id) AS tickets, COUNT(DISTINCT CASE WHEN t.status = 'open' THEN t.id END) AS open
      FROM contact_identities ci JOIN contacts c ON c.id = ci.contact_id JOIN tickets t ON t.owner_id = ci.value WHERE ci.contact_id IN (?) AND ${ctx.visT.sql} GROUP BY ci.contact_id`, [rows.map(r => r.id), ...ctx.visT.params]);
    return rows.map(c => { const n = counts.find(x => x.id === c.id); return { id: Number(n?.seeded) ? c.seed : n?.value || c.seed, name: c.name, email: c.email, organization: c.organization, tickets: Number(n?.tickets || 0), open: Number(n?.open || 0) }; });
  },
  articles: async (db, rows, { text }) => rows.map(a => {
    const words = text.toLowerCase().split(' '), inTitle = words.every(w => String(a.question).toLowerCase().includes(w));
    return { id: a.id, question: a.question, category: a.category, published: a.status === 'published' && !!Number(a.active), excerpt: inTitle ? null : require('./messageSearch').snippet(a.answer || '', words) };
  }),
};

// ctx: { view, vis, visT, faqFilter, objectTypes, fields } (web/routes/search.js) — a type the reader has no
// right to, or whose module is off, is not in the answer at all, not even as a zero.
// type: one of TYPES, page by page; else the first ones of each. → { groups: [{ type, total, capped, items, broad? }], terms }
async function find(db, q, ctx, { type = null, types = TYPES, page = 1, filters = {}, source = '' } = {}) {
  const text = clean(q), terms = require('./messageSearch').terms(text);
  if (tooShort(text)) return { groups: [], terms };
  const on = { tickets: ctx.view, messages: ctx.view && text.length >= 2, contacts: ctx.view, articles: true, organizations: true, assets: await require('./assets').enabled(db), objects: ctx.objectTypes.length > 0 };
  const wanted = (type ? [type] : types).filter(t => on[t]);
  // One type alone may take its time: nobody waits for the others behind it
  const at = { limit: type ? PAGE : LIMIT, offset: type ? (page - 1) * PAGE : 0, seconds: wanted.length === 1 ? MAX_SECONDS : MAX_SECONDS_ALL };
  const full = { ...ctx, text, filters, answers: true, fieldHits: wanted.includes('tickets') ? await fieldsHit(db, text, ctx.fields || []) : [] };
  const one = async t => {
    if (t === 'messages') {
      const f = ticketFilters(filters, 't.');
      const r = await require('./messageSearch').searchMessages(db, { q: text, source, vis: ctx.visT, page: type ? page : 1, limit: at.limit, seconds: at.seconds, written: true, where: f, since: f.since });
      return { items: r.results.map(({ ticket: x, hits, match }) => ({ id: x.id, subject: x.subject, owner: x.owner_tag, status: x.status, hits, match })), total: r.total, capped: false };
    }
    if (t === 'objects') {
      const r = await require('./objects').list(db, ctx.objectTypes, { q: text, limit: at.limit, offset: at.offset });
      return { items: r.objects.map(o => ({ id: o.id, name: o.name, type: o.typeName })), total: Number(r.total), capped: false };
    }
    if (t === 'contacts') await require('./contacts').sync(db, { key: ctx.guildId });
    const r = t === 'tickets' ? await runTickets(db, text, full, at) : await run(db, FINDERS[t](db, text, full), at);
    return { ...r, items: SHAPE[t] ? await SHAPE[t](db, r.items, full) : r.items };
  };
  const safe = async t => { try { return { type: t, ...await one(t) }; } catch (err) { if (err.broad || err.status === 422) return { type: t, total: 0, capped: false, items: [], broad: true }; throw err; } };
  // The messages beside the rest, the rest one after the other: a search never takes every connection of the space
  const list = [];
  const [messages] = await Promise.all([wanted.includes('messages') ? safe('messages') : null, (async () => { for (const t of wanted) if (t !== 'messages') list.push(await safe(t)); })()]);
  if (messages) list.push(messages);
  return { groups: wanted.map(t => list.find(g => g.type === t)), terms };
}

async function findForgiving(db, q, ctx, options = {}) {
  const found = await find(db, q, ctx, options), text = clean(q);
  if (options.exact || options.type || text.length < 4 || found.groups.some(g => g.total || g.broad)) return found;
  const better = await require('./didYouMean').suggest(db, text, ctx.vis, await titlesOf(db, { articles: true, faqFilter: ctx.faqFilter }));
  const again = better ? await find(db, better, ctx, options) : null;
  return again?.groups.some(g => g.total) ? { ...again, corrected: better } : found;
}

module.exports = { search, searchForgiving, find, findForgiving, TYPES, LIMIT, PAGE, CAP };
