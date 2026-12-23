// Inventory / CMDB of a space (v7, conception/v7.md §3.4). Off until a space turns it on.
// - Types defined by the space (computer, server, software, licence, service…), each with its fields.
// - Elements: a type, a name, a status, an owner (a contact and/or an organisation), a location,
//   a serial number, the values of their type's fields and notes; every change is in their history.
// - Relations between elements: « depends on », « installed on », « part of » (no element related
//   to itself; « part of » and « installed on » without loops). Seen from both sides.
// The map of an element (v15.3): what it rests on, and what rests on it, a few steps away.
// v19.4: its repairs and its way out (utils/assetLife.js), what waits for someone (utils/assetAttention.js).
// Links to tickets, problems and changes, the requester's choice and impact: utils/assetLinks.js.
const { parseJsonField } = require('./jsonField');

const STATUSES = ['in_use', 'in_stock', 'maintenance', 'retired'];
const FIELD_TYPES = ['text', 'number', 'date', 'choice'];
// v19.4: who should have an element of a type, to say when nobody does
const OWNER_RULES = ['any', 'person', 'none'];
const RELATIONS = ['depends_on', 'installed_on', 'part_of'];
const MAX_TYPES = 50, MAX_FIELDS = 30, MAX_ASSETS = 100000, MAX_RELATIONS = 200;

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const keyOf = label => label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);

async function enabled(db) {
  const [c] = await db('SELECT assets_enabled FROM guild_config WHERE id = 1').catch(() => []);
  return Number(c?.assets_enabled) === 1;
}

// ── Types ──
const shapeType = t => ({ id: t.id, name: t.name, icon: t.icon || '', fields: parseJsonField(t.fields, []) || [], ownerRule: OWNER_RULES.includes(t.owner_rule) ? t.owner_rule : 'any', count: Number(t.count || 0) });
async function listTypes(db) {
  return (await db('SELECT t.*, (SELECT COUNT(*) FROM assets a WHERE a.type_id = t.id) AS count FROM asset_types t ORDER BY t.position, t.name').catch(() => [])).map(shapeType);
}
function cleanFields(raw) {
  const fields = [];
  for (const f of (Array.isArray(raw) ? raw : []).slice(0, MAX_FIELDS)) {
    const label = str(f?.label, 60);
    if (!label) return { error: 'Chaque champ a un nom' };
    const type = FIELD_TYPES.includes(f.type) ? f.type : 'text';
    const key = keyOf(f.key || label) || `champ_${fields.length + 1}`;
    if (fields.some(x => x.key === key)) return { error: `Deux champs portent le nom « ${label} »` };
    const options = type === 'choice' ? [...new Set((Array.isArray(f.options) ? f.options : String(f.options || '').split(',')).map(o => str(String(o), 60)).filter(Boolean))].slice(0, 50) : undefined;
    if (type === 'choice' && !options.length) return { error: `Le champ « ${label} » a besoin de choix` };
    fields.push({ key, label, type, ...(options ? { options } : {}) });
  }
  return { value: fields };
}
async function saveType(db, id, input = {}) {
  const name = str(input.name, 60);
  if (!name) return { error: 'Nom du type requis' };
  const f = cleanFields(input.fields);
  if (f.error) return f;
  const icon = str(input.icon, 8);
  if (input.ownerRule !== undefined && !OWNER_RULES.includes(input.ownerRule)) return { error: 'Propriétaire attendu invalide' };
  if ((await db('SELECT 1 FROM asset_types WHERE name = ? AND id <> ?', [name, id || 0])).length) return { error: 'Ce type existe déjà' };
  if (id) {
    const r = await db('UPDATE asset_types SET name = ?, icon = ?, fields = ?, owner_rule = COALESCE(?, owner_rule) WHERE id = ?', [name, icon || null, JSON.stringify(f.value), input.ownerRule ?? null, id]);
    return r.affectedRows ? { ok: true, id } : { error: 'Type introuvable', status: 404 };
  }
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM asset_types');
  if (Number(n) >= MAX_TYPES) return { error: `${MAX_TYPES} types au plus` };
  return { ok: true, id: (await db('INSERT INTO asset_types (name, icon, fields, position, owner_rule) VALUES (?, ?, ?, ?, ?)', [name, icon || null, JSON.stringify(f.value), Number(n), input.ownerRule || 'any'])).insertId };
}
async function deleteType(db, id) {
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM assets WHERE type_id = ?', [id]);
  if (Number(n)) return { error: `Ce type a encore ${n} élément(s)`, status: 409 };
  const r = await db('DELETE FROM asset_types WHERE id = ?', [id]);
  return r.affectedRows ? { ok: true } : { error: 'Type introuvable', status: 404 };
}

// ── Elements ──
const shape = a => ({
  id: a.id, typeId: a.type_id, typeName: a.type_name || null, typeIcon: a.type_icon || '', name: a.name, status: a.status, serial: a.serial || '', location: a.location || '',
  ownerContactId: a.owner_contact_id || null, ownerContactName: a.owner_contact_name || null, ownerOrgId: a.owner_org_id || null, ownerOrgName: a.owner_org_name || null,
  fields: parseJsonField(a.fields, {}) || {}, notes: a.notes || '', createdAt: a.created_at, updatedAt: a.updated_at,
  // v8: warranty, vendor support, licence (seats, expiry, cost; the seats used come with the element)
  warrantyEndsOn: ymdOf(a.warranty_ends_on), supportEndsOn: ymdOf(a.support_ends_on), licenceExpiresOn: ymdOf(a.licence_expires_on),
  seats: a.seats == null ? null : Number(a.seats), cost: a.cost == null ? null : Number(a.cost), seatsUsed: a.seats_used == null ? null : Number(a.seats_used),
  loanable: !!Number(a.loanable), // v14.2
  statusSince: a.status_since || null, retiredOn: ymdOf(a.retired_on), retiredReason: a.retired_reason || null, retiredNote: a.retired_note || '', // v19.4
});
function ymdOf(d) { return d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : d ? String(d).slice(0, 10) : null; }
const SELECT = `SELECT a.*, t.name AS type_name, t.icon AS type_icon, c.display_name AS owner_contact_name, o.name AS owner_org_name,
    (SELECT COUNT(*) FROM asset_assignments x WHERE x.licence_id = a.id) AS seats_used
  FROM assets a JOIN asset_types t ON t.id = a.type_id LEFT JOIN contacts c ON c.id = a.owner_contact_id LEFT JOIN organizations o ON o.id = a.owner_org_id`;

// v15.3: what the list can be ordered by. Rows without a value stay last, whatever the order
const NEXT_END = "NULLIF(LEAST(COALESCE(a.warranty_ends_on, '9999-12-31'), COALESCE(a.support_ends_on, '9999-12-31'), COALESCE(a.licence_expires_on, '9999-12-31')), '9999-12-31')";
const SORTS = { name: 'a.name', type: 't.name', status: "FIELD(a.status, 'in_use', 'in_stock', 'maintenance', 'retired')", serial: 'a.serial', location: 'a.location', owner: 'c.display_name', organization: 'o.name', ends: NEXT_END, cost: 'a.cost', updated: 'a.updated_at', number: 'a.id' };

// people: the search also looks at the owner, the organisation and the number (dashboard)
async function listAssets(db, { typeId = null, status = null, orgId = null, contactId = null, q = '', limit = 200, offset = 0, expiring = false, unseen = false, importId = null, people = false, sort = 'name', dir = 'asc' } = {}) {
  const where = [], params = [];
  // v8: « expire bientôt » — warranty, support or licence ending within 30 days (or over)
  if (expiring) { const until = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10); where.push("a.status <> 'retired' AND (a.warranty_ends_on <= ? OR a.support_ends_on <= ? OR a.licence_expires_on <= ? OR a.seats < (SELECT COUNT(*) FROM asset_assignments x WHERE x.licence_id = a.id))"); params.push(until, until, until); }
  // v14.8: a source knew it, and none has seen it for 30 days (utils/assetSources.js)
  if (unseen) where.push("a.status <> 'retired' AND (SELECT MAX(x.seen_at) FROM asset_sightings x WHERE x.asset_id = a.id) < NOW() - INTERVAL 30 DAY");
  if (importId) { where.push('a.id IN (SELECT i.asset_id FROM asset_import_items i WHERE i.import_id = ?)'); params.push(Number(importId) || 0); } // v19.4
  if (typeId) { where.push('a.type_id = ?'); params.push(Number(typeId)); }
  if (STATUSES.includes(status)) { where.push('a.status = ?'); params.push(status); }
  if (orgId === 'aucune') where.push('a.owner_org_id IS NULL');
  else if (orgId) { where.push('(a.owner_org_id = ? OR a.owner_org_id IN (SELECT id FROM organizations WHERE parent_id = ?))'); params.push(Number(orgId), Number(orgId)); }
  if (contactId === 'aucun') where.push('a.owner_contact_id IS NULL');
  else if (contactId) { where.push('a.owner_contact_id = ?'); params.push(Number(contactId)); }
  const term = str(q, 100);
  if (term) {
    const like = `%${term.replace(/[\\%_]/g, m => `\\${m}`)}%`;
    where.push(`(a.name LIKE ? OR a.serial LIKE ? OR a.location LIKE ?${people ? ' OR a.owner_contact_id IN (SELECT id FROM contacts WHERE display_name LIKE ? OR email LIKE ?) OR a.owner_org_id IN (SELECT id FROM organizations WHERE name LIKE ?) OR a.id = ?' : ''})`);
    params.push(...Array(people ? 6 : 3).fill(like), ...(people ? [Number(/^#?(\d{1,9})$/.exec(term)?.[1]) || 0] : []));
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [{ total }] = await db(`SELECT COUNT(*) AS total FROM assets a ${w}`, params);
  const by = Object.hasOwn(SORTS, sort) ? SORTS[sort] : SORTS.name;
  const rows = await db(`${SELECT} ${w} ORDER BY ${by} IS NULL, ${by} ${dir === 'desc' ? 'DESC' : 'ASC'}, a.name, a.id LIMIT ? OFFSET ?`, [...params, Math.min(500, Math.max(1, Number(limit) || 200)), Math.max(0, Number(offset) || 0)]);
  return { total: Number(total), assets: rows.map(shape) };
}
// The history keeps the numbers of the people and organisations (an erased contact must not stay named
// there): their names are read when it is shown
async function readable(db, entries) {
  const sides = entries.flatMap(h => [h.changes, h.before].filter(Boolean)); // v19.4: what it was, too
  for (const [key, sql] of [['contact', 'SELECT id, display_name AS name FROM contacts WHERE id IN (?)'], ['contact avant', 'SELECT id, display_name AS name FROM contacts WHERE id IN (?)'], ['organisation', 'SELECT id, name FROM organizations WHERE id IN (?)'], ['type', 'SELECT id, name FROM asset_types WHERE id IN (?)']]) {
    const ids = [...new Set(sides.map(h => h[key]).filter(v => Number.isInteger(v)))];
    if (!ids.length) continue;
    const names = new Map((await db(sql, [ids])).map(r => [r.id, r.name]));
    for (const h of sides) if (Number.isInteger(h[key])) h[key] = names.get(h[key]) || `#${h[key]}`;
  }
  return entries;
}
// v19.4: a page of the history (the page of the element, then « Voir plus »)
async function historyOf(db, id, { limit = 100, offset = 0 } = {}) {
  const rows = await db('SELECT actor_tag, changes, previous, created_at FROM asset_history WHERE asset_id = ? ORDER BY id DESC LIMIT ? OFFSET ?', [id, limit, offset]);
  return readable(db, rows.map(h => ({ by: h.actor_tag, changes: parseJsonField(h.changes, {}) || {}, before: parseJsonField(h.previous, null), at: h.created_at })));
}
async function getAsset(db, id) {
  const [a] = await db(`${SELECT} WHERE a.id = ?`, [id]);
  if (!a) return null;
  const out = await db(`SELECT r.kind, r.to_id AS id, b.name, t.name AS type_name, b.status FROM asset_relations r JOIN assets b ON b.id = r.to_id JOIN asset_types t ON t.id = b.type_id WHERE r.from_id = ? ORDER BY b.name`, [id]);
  const inc = await db(`SELECT r.kind, r.from_id AS id, b.name, t.name AS type_name, b.status FROM asset_relations r JOIN assets b ON b.id = r.from_id JOIN asset_types t ON t.id = b.type_id WHERE r.to_id = ? ORDER BY b.name`, [id]);
  // v15.3: where the page of its owner is
  const [own] = a.owner_contact_id ? await db('SELECT COALESCE(MAX(CASE WHEN ci.value = c.seed THEN ci.value END), MIN(ci.value)) AS value FROM contacts c JOIN contact_identities ci ON ci.contact_id = c.id WHERE c.id = ?', [a.owner_contact_id]) : [];
  return {
    ...shape(a), ownerIdentity: own?.value || null,
    relations: [...out.map(r => ({ ...r, direction: 'out' })), ...inc.map(r => ({ ...r, direction: 'in' }))].map(r => ({ id: r.id, name: r.name, typeName: r.type_name, status: r.status, kind: r.kind, direction: r.direction })),
    history: await historyOf(db, id),
    ...(await require('./assetLife').ofAsset(db, a)), // v19.4: repairs, licences it uses, since when its owner has it
    sightings: await require('./assetSources').ofAsset(db, id), // v14.8
    assignments: a.seats == null ? [] : await require('./assetLifecycle').assignmentsOf(db, id), // v8: licence seats
  };
}

async function clean(db, input, cur = null) {
  const v = {};
  const typeId = input.typeId !== undefined ? Number(input.typeId) : cur?.type_id;
  const [type] = typeId ? await db('SELECT * FROM asset_types WHERE id = ?', [typeId]) : [];
  if (!type) return { error: 'Type d\'élément introuvable' };
  v.type_id = type.id;
  if (!cur || input.name !== undefined) { v.name = str(input.name, 150); if (!v.name) return { error: 'Nom de l\'élément requis' }; }
  if (input.status !== undefined) { if (!STATUSES.includes(input.status)) return { error: 'Statut invalide' }; v.status = input.status; }
  if (input.serial !== undefined) v.serial = str(input.serial, 100) || null;
  if (input.location !== undefined) v.location = str(input.location, 200) || null;
  if (input.notes !== undefined) v.notes = typeof input.notes === 'string' ? input.notes.slice(0, 5000) : null;
  if (input.ownerContactId !== undefined) {
    v.owner_contact_id = input.ownerContactId ? Number(input.ownerContactId) : null;
    if (v.owner_contact_id && !(await db('SELECT 1 FROM contacts WHERE id = ?', [v.owner_contact_id])).length) return { error: 'Contact introuvable' };
  }
  if (input.ownerOrgId !== undefined) {
    v.owner_org_id = input.ownerOrgId ? Number(input.ownerOrgId) : null;
    if (v.owner_org_id && !(await db('SELECT 1 FROM organizations WHERE id = ?', [v.owner_org_id])).length) return { error: 'Organisation introuvable' };
  }
  if (input.loanable !== undefined) v.loanable = input.loanable ? 1 : 0; // v14.2: utils/assetLoans.js
  // v8: warranty, support, licence
  const lc = require('./assetLifecycle').clean(input);
  if (lc.error) return lc;
  Object.assign(v, lc.value);
  if (input.fields !== undefined || (cur && v.type_id !== cur.type_id)) {
    const defs = parseJsonField(type.fields, []) || [];
    const given = input.fields && typeof input.fields === 'object' && !Array.isArray(input.fields) ? input.fields : (parseJsonField(cur?.fields, {}) || {});
    const out = {};
    for (const f of defs) {
      const raw = given[f.key];
      if (raw === undefined || raw === null || String(raw).trim() === '') continue;
      const s = String(raw).trim().slice(0, 500);
      if (f.type === 'number' && !Number.isFinite(Number(s))) return { error: `« ${f.label} » : un nombre` };
      if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(s)) return { error: `« ${f.label} » : une date AAAA-MM-JJ` };
      if (f.type === 'choice' && !f.options.includes(s)) return { error: `« ${f.label} » : un des choix proposés` };
      out[f.key] = f.type === 'number' ? Number(s) : s;
    }
    v.fields = JSON.stringify(out);
  }
  return { value: v };
}
const LABELS = { type_id: 'type', name: 'nom', status: 'statut', serial: 'n° de série', location: 'lieu', notes: 'notes', owner_contact_id: 'contact', owner_org_id: 'organisation', fields: 'champs',
  warranty_ends_on: 'fin de garantie', support_ends_on: 'fin du support', seats: 'sièges', licence_expires_on: 'échéance de licence', cost: 'coût', loanable: 'prêt possible' };
async function history(db, assetId, actor, changes, previous = null) {
  await db('INSERT INTO asset_history (asset_id, actor_tag, changes, previous) VALUES (?, ?, ?, ?)', [assetId, String(actor?.username || actor?.tag || 'Système').slice(0, 100), JSON.stringify(changes), previous && Object.keys(previous).length ? JSON.stringify(previous) : null]);
}

// dry: only checked (utils/assetImport.js, v19.4)
async function createAsset(db, input = {}, actor, { dry = false } = {}) {
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM assets');
  if (Number(n) >= MAX_ASSETS) return { error: `${MAX_ASSETS} éléments au plus` };
  const r = await clean(db, input);
  if (r.error) return r;
  if (dry) return { ok: true };
  const v = { status: 'in_use', fields: '{}', ...r.value };
  const cols = Object.keys(v);
  const id = (await db(`INSERT INTO assets (${cols.join(', ')}, status_since, retired_on) VALUES (${cols.map(() => '?').join(', ')}, NOW(), ${v.status === 'retired' ? 'CURDATE()' : 'NULL'})`, cols.map(c => v[c]))).insertId;
  await history(db, id, actor, { created: v.name });
  return { ok: true, id };
}
// The value of a column, as it is compared: a date read from the base and « 2027-03-31 » are the same
const flat = v => (v instanceof Date ? ymdOf(v) : v === null || v === undefined ? '' : typeof v !== 'boolean' && /^-?\d+\.\d+$/.test(String(v)) ? String(Number(v)) : String(v));
// merge (v15.3): only the fields of the type that are given change, the others stay
// note (v19.4): what the history says besides the values; « before »: the values as they were
async function updateAsset(db, id, input = {}, actor, { merge = false, note = {}, dry = false } = {}) {
  const [cur] = await db('SELECT * FROM assets WHERE id = ?', [id]);
  if (!cur) return { error: 'Élément introuvable', status: 404 };
  const old = parseJsonField(cur.fields, {}) || {};
  if (merge && input.fields && typeof input.fields === 'object' && !Array.isArray(input.fields)) input = { ...input, fields: { ...old, ...input.fields } };
  const r = await clean(db, input, cur);
  if (r.error) return r;
  const sorted = o => JSON.stringify(Object.entries(o || {}).sort(([x], [y]) => (x < y ? -1 : 1))); // whatever the order they were kept in
  const changed = Object.entries(r.value).filter(([k, val]) => (k === 'fields' ? sorted(parseJsonField(val, {})) !== sorted(old) : flat(val) !== flat(cur[k])));
  if (!changed.length) return { ok: true, changed: false };
  if (dry) {
    // What it would change; the fields of the type one by one
    const defs = parseJsonField((await db('SELECT fields FROM asset_types WHERE id = ?', [r.value.type_id]))[0]?.fields, []) || [], next = parseJsonField(r.value.fields, {}) || {};
    return { ok: true, changed: true, diff: changed.flatMap(([k, val]) => (k === 'fields' ? defs.filter(f => String(old[f.key] ?? '') !== String(next[f.key] ?? '')).map(f => ({ column: k, label: f.label, from: old[f.key] ?? null, to: next[f.key] ?? null }))
      : [{ column: k, label: LABELS[k] || k, from: flat(cur[k]) || null, to: flat(val) || null }])) };
  }
  const moved = changed.some(([k]) => k === 'status');
  await db(`UPDATE assets SET ${changed.map(([k]) => `${k} = ?`).join(', ')}${moved ? `, status_since = NOW(), retired_on = ${r.value.status === 'retired' ? 'CURDATE()' : 'NULL'}, retired_reason = NULL, retired_note = NULL` : ''} WHERE id = ?`, [...changed.map(([, val]) => val), id]);
  // Out of maintenance by whatever way: its repair is over
  if (moved && cur.status === 'maintenance') await db("UPDATE asset_repairs SET returned_on = CURDATE(), outcome = 'closed' WHERE asset_id = ? AND returned_on IS NULL", [id]);
  // Who had it before is kept too: giving it back takes the name off the page
  const before = cur.owner_contact_id && changed.some(([k]) => k === 'owner_contact_id') ? { 'contact avant': cur.owner_contact_id } : {};
  await history(db, id, actor, Object.assign(Object.fromEntries(changed.map(([k, val]) => [LABELS[k] || k, k === 'fields' ? 'modifiés' : k === 'notes' ? 'modifiées' : (val ?? '—')])), before, note), previousOf(changed, cur, old, parseJsonField((await db('SELECT fields FROM asset_types WHERE id = ?', [r.value.type_id]))[0]?.fields, []) || []));
  return { ok: true, changed: true };
}
// What the values were. A text field and the notes: only their name, never what was written there
function previousOf(changed, cur, old, defs) {
  const out = {};
  for (const [k, val] of changed) {
    if (k === 'notes' || k === 'owner_contact_id') continue; // the owner before is in « contact avant »
    if (k !== 'fields') { out[LABELS[k] || k] = cur[k] instanceof Date ? ymdOf(cur[k]) : cur[k] ?? null; continue; }
    const now = parseJsonField(val, {}) || {};
    out.champs = defs.filter(f => flat(now[f.key]) !== flat(old[f.key])).map(f => ({ label: f.label, ...(f.type === 'text' ? {} : { from: old[f.key] ?? null, to: now[f.key] ?? null }) }));
  }
  return out;
}
async function deleteAsset(db, id) {
  const r = await db('DELETE FROM assets WHERE id = ?', [id]);
  return r.affectedRows ? { ok: true } : { error: 'Élément introuvable', status: 404 };
}

// ── Relations ──
// Would from → to (kind) close a loop of « part of » / « installed on »?
async function loops(db, from, to, kind) {
  if (kind === 'depends_on') return false;
  let frontier = [to];
  const seen = new Set();
  for (let depth = 0; frontier.length && depth < 50; depth++) {
    if (frontier.includes(from)) return true;
    frontier.forEach(x => seen.add(x));
    const rows = await db('SELECT to_id FROM asset_relations WHERE kind = ? AND from_id IN (?)', [kind, frontier]);
    frontier = rows.map(r => r.to_id).filter(x => !seen.has(x));
  }
  return frontier.includes(from);
}
async function relate(db, from, to, kind, actor) {
  from = Number(from); to = Number(to);
  if (!RELATIONS.includes(kind)) return { error: `Relation : ${RELATIONS.join(', ')}` };
  if (!from || !to || from === to) return { error: 'Un élément ne se relie pas à lui-même' };
  const found = await db('SELECT id, name FROM assets WHERE id IN (?)', [[from, to]]);
  if (found.length !== 2) return { error: 'Élément introuvable', status: 404 };
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM asset_relations WHERE from_id = ?', [from]);
  if (Number(n) >= MAX_RELATIONS) return { error: `${MAX_RELATIONS} relations au plus par élément` };
  if (await loops(db, from, to, kind)) return { error: 'Cette relation ferait une boucle' };
  const r = await db('INSERT IGNORE INTO asset_relations (from_id, to_id, kind) VALUES (?, ?, ?)', [from, to, kind]);
  if (r.affectedRows) {
    const name = id => found.find(x => x.id === id)?.name;
    await history(db, from, actor, { relation: `${kind} ${name(to)}` });
    await history(db, to, actor, { relation: `${name(from)} ${kind}` });
  }
  return { ok: true };
}
async function unrelate(db, from, to, kind, actor) {
  const r = await db('DELETE FROM asset_relations WHERE from_id = ? AND to_id = ? AND kind = ?', [Number(from), Number(to), kind]);
  if (r.affectedRows) await history(db, Number(from), actor, { relationRemoved: `${kind} #${to}` });
  return { ok: true };
}

// v15.3: the map of an element. Level 0: itself; 1, 2…: what it rests on; -1, -2…: what rests on it.
// → { nodes: [{ id, name, typeName, typeIcon, status, level }], edges: [{ from, to, kind }], more }
async function mapOf(db, id, { depth = 2, max = 60 } = {}) {
  const level = new Map([[Number(id), 0]]), edges = new Map();
  let more = false;
  for (const [near, far, step] of [['from_id', 'to_id', 1], ['to_id', 'from_id', -1]]) {
    let frontier = [Number(id)];
    for (let d = 1; frontier.length && d <= depth; d++) {
      const rows = await db(`SELECT from_id, to_id, kind FROM asset_relations WHERE ${near} IN (?) ORDER BY ${far} LIMIT 500`, [frontier]);
      const next = [];
      for (const r of rows) {
        if (!level.has(r[far])) {
          if (level.size >= max) { more = true; continue; }
          level.set(r[far], d * step); next.push(r[far]);
        }
        edges.set(`${r.from_id}-${r.to_id}-${r.kind}`, { from: r.from_id, to: r.to_id, kind: r.kind });
      }
      frontier = next;
    }
    // Something further away than what is drawn
    if (frontier.length && (await db(`SELECT 1 FROM asset_relations WHERE ${near} IN (?) AND ${far} NOT IN (?) LIMIT 1`, [frontier, [...level.keys()]])).length) more = true;
  }
  const rows = await db('SELECT a.id, a.name, a.status, t.name AS type_name, t.icon AS type_icon FROM assets a JOIN asset_types t ON t.id = a.type_id WHERE a.id IN (?) ORDER BY a.name, a.id', [[...level.keys()]]);
  return { nodes: rows.map(a => ({ id: a.id, name: a.name, typeName: a.type_name, typeIcon: a.type_icon || '', status: a.status, level: level.get(a.id) })), edges: [...edges.values()], more };
}

module.exports = { mapOf, STATUSES, FIELD_TYPES, RELATIONS, OWNER_RULES, historyOf, history, enabled, listTypes, saveType, deleteType, listAssets, getAsset, createAsset, updateAsset, deleteAsset, relate, unrelate, loops };
