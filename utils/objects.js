// Custom objects (v13): what a space follows besides its tickets — orders, contracts, vehicles,
// housing… A type is defined by the space (name, fields, who sees it); its objects have a name, the
// values of its fields, a contact and/or an organisation, tickets, and a history. A field may point
// to an object of another type. Computers and software have their own place: utils/assets.js.
//
// Who sees a type: everyone on the staff, or the grades chosen (and the founders). Every function
// that reads or writes objects takes the types its reader may see; the others do not exist for them.
const { parseJsonField } = require('./jsonField');

const FIELD_TYPES = ['text', 'longtext', 'number', 'date', 'checkbox', 'choice', 'link', 'object'];
const MAX_TYPES = 30, MAX_FIELDS = 40, MAX_OBJECTS = 200000, MAX_PER_TICKET = 50, MAX_ROWS = 5000;

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const keyOf = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
const ids = v => [...new Set((Array.isArray(v) ? v : []).map(Number).filter(n => Number.isInteger(n) && n > 0))];
const likeOf = s => `%${s.replace(/[\\%_]/g, m => `\\${m}`)}%`;
const fail = (error, status = 400, conflict) => ({ error, status, ...(conflict ? { conflict } : {}) });
const WATCH_MAX = 365; // days before a date from which it waits for someone (v22.4)
const versionOf = t => require('crypto').createHash('md5').update(JSON.stringify([t.name, t.plural, t.icon, t.fields, t.grade_ids])).digest('hex').slice(0, 16);

// ── Types ──
const shapeType = t => ({ id: t.id, name: t.name, plural: t.plural, icon: t.icon || '', fields: parseJsonField(t.fields, []) || [], gradeIds: ids(parseJsonField(t.grade_ids, [])), count: Number(t.count || 0), version: versionOf(t) });
async function listTypes(db) {
  return (await db('SELECT t.*, (SELECT COUNT(*) FROM custom_objects o WHERE o.type_id = t.id) AS count FROM object_types t ORDER BY t.position, t.name')).map(shapeType);
}
// viewer: { founder, gradeIds } → the types they may see
async function typesFor(db, viewer) {
  const mine = new Set(viewer.gradeIds || []);
  return (await listTypes(db)).filter(t => viewer.founder || !t.gradeIds.length || t.gradeIds.some(g => mine.has(g)));
}

async function cleanFields(db, raw, ownId) {
  if (raw !== undefined && !Array.isArray(raw)) return fail('Champs invalides');
  if ((raw || []).length > MAX_FIELDS) return fail(`${MAX_FIELDS} champs au plus`);
  const out = [];
  for (const f of raw || []) {
    const label = str(f?.label, 60);
    if (!label) return fail('Chaque champ a un nom');
    if (!FIELD_TYPES.includes(f.type)) return fail('Type de champ inconnu');
    const key = keyOf(f.key || label) || `champ_${out.length + 1}`;
    if (out.some(x => x.key === key || x.label.toLowerCase() === label.toLowerCase())) return fail(`Deux champs portent le nom « ${label} »`);
    const field = { key, label, type: f.type, required: !!f.required };
    if (f.type === 'choice') {
      field.options = [...new Set((Array.isArray(f.options) ? f.options : String(f.options || '').split(',')).map(o => str(String(o), 60)).filter(Boolean))].slice(0, 100);
      if (!field.options.length) return fail(`Le champ « ${label} » a besoin de choix`);
    }
    if (f.type === 'object') {
      field.target = f.target === 'self' ? ownId || 'self' : Number(f.target);
      if (field.target !== 'self' && field.target !== ownId && !(await db('SELECT 1 FROM object_types WHERE id = ?', [field.target || 0])).length) return fail(`Le champ « ${label} » pointe vers un type inconnu`);
    }
    // v22.4: a date to watch, and from how many days before
    if (f.type === 'date' && f.watch !== undefined && f.watch !== null && f.watch !== '') {
      field.watch = Number(f.watch);
      if (!Number.isInteger(field.watch) || field.watch < 0 || field.watch > WATCH_MAX) return fail(`« ${label} » : un nombre de jours entre 0 et ${WATCH_MAX}`);
    }
    out.push(field);
  }
  return { value: out };
}
async function saveType(db, id, input = {}) {
  const name = str(input.name, 60), plural = str(input.plural, 60) || name;
  if (!name) return fail('Nom du type requis');
  const [cur] = id ? await db('SELECT * FROM object_types WHERE id = ?', [id]) : [];
  if (id && !cur) return fail('Type introuvable', 404);
  // v22.4: the type as it was shown; someone else's change is told, not overwritten
  if (cur && input.expected !== undefined && input.expected !== versionOf(cur)) return fail('Ce type a été modifié entre-temps : recharge la page pour voir ce qui a changé', 409, { field: 'type' });
  if ((await db('SELECT 1 FROM object_types WHERE name = ? AND id <> ?', [name, id || 0])).length) return fail('Ce type existe déjà');
  const f = await cleanFields(db, input.fields, id);
  if (f.error) return f;
  const grades = ids(input.gradeIds);
  if (grades.length && (await db('SELECT id FROM grades WHERE id IN (?)', [grades])).length !== grades.length) return fail('Grade introuvable');
  const vals = [name, plural, str(input.icon, 8) || null, JSON.stringify(f.value), grades.length ? JSON.stringify(grades) : null];
  if (id) await db('UPDATE object_types SET name = ?, plural = ?, icon = ?, fields = ?, grade_ids = ? WHERE id = ?', [...vals, id]);
  else {
    const [{ n }] = await db('SELECT COUNT(*) AS n FROM object_types');
    if (Number(n) >= MAX_TYPES) return fail(`${MAX_TYPES} types au plus`);
    id = (await db('INSERT INTO object_types (name, plural, icon, fields, grade_ids, position) VALUES (?, ?, ?, ?, ?, ?)', [...vals, Number(n)])).insertId;
    if (f.value.some(x => x.target === 'self')) await db('UPDATE object_types SET fields = ? WHERE id = ?', [JSON.stringify(f.value.map(x => (x.target === 'self' ? { ...x, target: id } : x))), id]);
  }
  // A field taken out, or no longer pointing to an object: its links go, the other values stay unread
  const keys = f.value.filter(x => x.type === 'object').map(x => x.key);
  await db(`DELETE r FROM object_refs r JOIN custom_objects o ON o.id = r.from_id WHERE o.type_id = ? ${keys.length ? 'AND r.field_key NOT IN (?)' : ''}`, [id, ...(keys.length ? [keys] : [])]);
  return { ok: true, id };
}
async function deleteType(db, id) {
  const types = await listTypes(db), t = types.find(x => x.id === id);
  if (!t) return fail('Type introuvable', 404);
  if (t.count) return fail(`Ce type a encore ${t.count} objet(s)`, 409);
  const user = types.find(x => x.id !== id && x.fields.some(f => f.target === id));
  if (user) return fail(`Un champ de « ${user.name} » pointe vers ce type`, 409);
  await db('DELETE FROM object_types WHERE id = ?', [id]);
  return { ok: true };
}

// ── Objects ──
const SELECT = `SELECT o.*, c.display_name AS contact_name, g.name AS org_name FROM custom_objects o
  LEFT JOIN contacts c ON c.id = o.contact_id LEFT JOIN organizations g ON g.id = o.organization_id`;
function shape(o, type) {
  const values = parseJsonField(o.fields, {}) || {};
  return {
    id: o.id, typeId: o.type_id, typeName: type?.name || null, typeIcon: type?.icon || '', name: o.name, contactId: o.contact_id || null, contactName: o.contact_name || null,
    organizationId: o.organization_id || null, organizationName: o.org_name || null, createdAt: o.created_at, updatedAt: o.updated_at,
    fields: Object.fromEntries((type?.fields || []).filter(f => values[f.key] !== undefined).map(f => [f.key, values[f.key]])),
  };
}
// The objects named by the « object » fields: { id: { id, name } }, only of the types seen
async function named(db, list, types) {
  const wanted = new Set();
  for (const o of list) for (const f of types.find(t => t.id === o.typeId)?.fields || []) if (f.type === 'object' && o.fields[f.key]) wanted.add(Number(o.fields[f.key]));
  if (!wanted.size) return {};
  const rows = await db('SELECT id, name FROM custom_objects WHERE id IN (?) AND type_id IN (?)', [[...wanted], types.map(t => t.id)]);
  return Object.fromEntries(rows.map(r => [r.id, { id: r.id, name: r.name }]));
}

// v15.3: what the list of a type can be ordered by — « f_ » and the key of a field for its values
const SORTS = { name: 'o.name', contact: 'c.display_name', organization: 'g.name', created: 'o.created_at', updated: 'o.updated_at', number: 'o.id' };
const pathOf = f => `$."${f.key}"`; // a key only holds letters, numbers and _
const fieldOf = (type, id) => type?.fields.find(f => `f_${f.key}`.slice(0, 40) === id);

// values (v15.3): { field key: value } — the choice, or « oui » / « non » of a checkbox; one type only
async function list(db, types, { typeId = null, q = '', contactId = null, organizationId = null, ticketId = null, limit = 50, offset = 0, sort = 'name', dir = 'asc', values = {} } = {}) {
  const seen = types.filter(t => !typeId || t.id === Number(typeId)).map(t => t.id);
  const type = typeId ? types.find(t => t.id === Number(typeId)) : null;
  if (!seen.length) return { total: 0, objects: [], names: {} };
  const where = ['o.type_id IN (?)'], params = [seen];
  if (contactId === 'aucun') where.push('o.contact_id IS NULL');
  else if (contactId) { where.push('o.contact_id = ?'); params.push(Number(contactId) || 0); }
  if (organizationId === 'aucune') where.push('o.organization_id IS NULL');
  else if (organizationId) { where.push('o.organization_id = ?'); params.push(Number(organizationId) || 0); }
  if (ticketId) { where.push('o.id IN (SELECT object_id FROM object_tickets WHERE ticket_id = ?)'); params.push(Number(ticketId) || 0); }
  const term = str(q, 100);
  if (term) { where.push('(o.name LIKE ? OR o.search LIKE ?)'); params.push(likeOf(term), likeOf(term)); }
  for (const f of type?.fields || []) {
    const v = Object.hasOwn(values, f.key) ? values[f.key] : null;
    if (!v || !['choice', 'checkbox'].includes(f.type)) continue;
    if (f.type === 'choice') { where.push('JSON_VALUE(o.fields, ?) = ?'); params.push(pathOf(f), String(v)); }
    else { where.push(`COALESCE(JSON_VALUE(o.fields, ?), '0') ${v === 'oui' ? '' : 'NOT '}IN ('1', 'true')`); params.push(pathOf(f)); }
  }
  const w = where.join(' AND ');
  const field = fieldOf(type, sort), by = field ? (field.type === 'number' ? 'CAST(JSON_VALUE(o.fields, ?) AS DOUBLE)' : 'JSON_VALUE(o.fields, ?)') : Object.hasOwn(SORTS, sort) ? SORTS[sort] : SORTS.name;
  const at = field ? [pathOf(field), pathOf(field)] : [];
  const [{ total }] = await db(`SELECT COUNT(*) AS total FROM custom_objects o WHERE ${w}`, params);
  const rows = await db(`${SELECT} WHERE ${w} ORDER BY ${by} IS NULL, ${by} ${dir === 'desc' ? 'DESC' : 'ASC'}, o.name, o.id LIMIT ? OFFSET ?`, [...params, ...at, Math.min(500, Math.max(1, Number(limit) || 50)), Math.max(0, Number(offset) || 0)]);
  const objects = rows.map(o => shape(o, types.find(t => t.id === o.type_id)));
  return { total: Number(total), objects, names: await named(db, objects, types) };
}
// vis (v22.4): the tickets the reader may see; without it, the history says nothing of the tickets linked
async function get(db, types, id, { vis = null } = {}) {
  const [row] = types.length ? await db(`${SELECT} WHERE o.id = ? AND o.type_id IN (?)`, [Number(id) || 0, types.map(t => t.id)]) : [];
  if (!row) return null;
  const o = shape(row, types.find(t => t.id === row.type_id));
  const from = await db('SELECT DISTINCT o.id, o.name, o.type_id FROM object_refs r JOIN custom_objects o ON o.id = r.from_id WHERE r.to_id = ? AND o.type_id IN (?) ORDER BY o.name LIMIT 200', [o.id, types.map(t => t.id)]);
  const history = await db('SELECT actor_tag, changes, created_at FROM object_history WHERE object_id = ? ORDER BY id DESC LIMIT 100', [o.id]);
  // v15.3: where the page of its contact is
  const [who] = o.contactId ? await db('SELECT COALESCE(MAX(CASE WHEN ci.value = c.seed THEN ci.value END), MIN(ci.value)) AS value FROM contacts c JOIN contact_identities ci ON ci.contact_id = c.id WHERE c.id = ?', [o.contactId]) : [];
  return { ...o, contactIdentity: who?.value || null, names: await named(db, [o], types), usedBy: from.map(x => ({ id: x.id, name: x.name, typeName: types.find(t => t.id === x.type_id)?.name })),
    history: await readable(db, types, types.find(t => t.id === o.typeId), history, vis) };
}
// v22.4: a history that says names, not numbers. What the reader may not see is told as changed, never named
async function readable(db, types, type, rows, vis) {
  const list_ = rows.map(h => ({ by: h.actor_tag, changes: parseJsonField(h.changes, {}) || {}, at: h.created_at }));
  const kindOf = k => (k === 'contact_id' ? 'contacts' : k === 'organization_id' ? 'organizations' : type?.fields.find(f => f.label === k)?.type === 'object' ? 'objects' : null);
  const wanted = { contacts: new Set(), organizations: new Set(), objects: new Set(), tickets: new Set() };
  for (const h of list_) {
    if (h.changes.ticket) wanted.tickets.add(Number(h.changes.ticket.id));
    for (const [k, c] of Object.entries(h.changes)) { const kind = kindOf(k); if (kind) for (const v of [c?.before, c?.after]) if (v) wanted[kind].add(Number(v)); }
  }
  const read = async (set, sql, params = []) => new Map(set.size ? (await db(sql, [[...set], ...params])).map(x => [Number(x.id), x.name]) : []);
  const names = {
    contacts: await read(wanted.contacts, 'SELECT id, display_name AS name FROM contacts WHERE id IN (?)'), organizations: await read(wanted.organizations, 'SELECT id, name FROM organizations WHERE id IN (?)'),
    objects: await read(wanted.objects, 'SELECT id, name FROM custom_objects WHERE id IN (?) AND type_id IN (?)', [types.map(t => t.id)]),
    tickets: vis ? await read(wanted.tickets, `SELECT t.id, t.subject AS name FROM tickets t WHERE t.id IN (?) AND ${vis.sql}`, vis.params) : new Map(),
  };
  return list_.filter(h => !h.changes.ticket || names.tickets.has(Number(h.changes.ticket.id))).map(h => ({ ...h, changes: Object.fromEntries(Object.entries(h.changes).map(([k, c]) => {
    if (k === 'ticket') return [k, { ...c, subject: names.tickets.get(Number(c.id)) || '' }];
    const kind = kindOf(k);
    if (!kind) return [k, c];
    const said = v => (v ? names[kind].get(Number(v)) ?? null : null), lost = [c?.before, c?.after].some(v => v && !names[kind].has(Number(v)));
    return [k, { before: said(c?.before), after: said(c?.after), ...(lost ? { hidden: true } : {}) }];
  })) }));
}

// ── What waits (v22.4) ── a date watched by its type that is near or past, a required field left empty
const today = async db => (await db("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS d"))[0].d;
const plusDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const waitKinds = type => (type?.fields || []).flatMap(f => [...(f.type === 'date' && Number.isInteger(f.watch) ? [{ f, kind: 'date' }] : []), ...(f.required && f.type !== 'checkbox' ? [{ f, kind: 'empty' }] : [])]);
// Of one object already read → [{ key, label, kind, on?, late? }]
const waitsOf = (type, fields, day) => waitKinds(type).filter(({ f, kind }) => (kind === 'empty' ? [undefined, null].includes(fields[f.key]) : fields[f.key] && fields[f.key] <= plusDays(day, f.watch)))
  .map(({ f, kind }) => ({ key: f.key, label: f.label, kind, ...(kind === 'date' ? { on: fields[f.key], late: fields[f.key] < day } : {}) }));
// → { total, groups: [{ typeId, key, kind, label, total, late, items: [{ id, name, contactName, organizationName, on, late }] }] }
async function attention(db, types, { typeId = null, key = '', kind = '', offset = 0, limit = 5 } = {}) {
  const day = await today(db), groups = [];
  for (const t of types.filter(x => !typeId || x.id === Number(typeId))) {
    const kinds = waitKinds(t).filter(w => (!key || w.f.key === key) && (!kind || w.kind === kind));
    if (!kinds.length) continue;
    const cond = w => (w.kind === 'empty' ? ['JSON_VALUE(o.fields, ?) IS NULL', [pathOf(w.f)]] : ['JSON_VALUE(o.fields, ?) <= ?', [pathOf(w.f), plusDays(day, w.f.watch)]]);
    const cols = kinds.map((w, i) => { const [sql, v] = cond(w); return [`SUM(CASE WHEN ${sql} THEN 1 ELSE 0 END) AS n${i}, SUM(CASE WHEN ${w.kind === 'date' ? 'JSON_VALUE(o.fields, ?) < ?' : '0'} THEN 1 ELSE 0 END) AS l${i}`, [...v, ...(w.kind === 'date' ? [pathOf(w.f), day] : [])]]; });
    const [n] = await db(`SELECT ${cols.map(c => c[0]).join(', ')} FROM custom_objects o WHERE o.type_id = ?`, [...cols.flatMap(c => c[1]), t.id]);
    for (const [i, w] of kinds.entries()) {
      const total = Number(n[`n${i}`] || 0);
      if (!total && !key) continue;
      const [sql, v] = cond(w);
      const rows = total ? await db(`${SELECT} WHERE o.type_id = ? AND ${sql} ORDER BY ${w.kind === 'date' ? 'JSON_VALUE(o.fields, ?), ' : ''}o.name, o.id LIMIT ? OFFSET ?`, [t.id, ...v, ...(w.kind === 'date' ? [pathOf(w.f)] : []), limit, Math.max(0, Number(offset) || 0)]) : [];
      groups.push({ typeId: t.id, key: w.f.key, kind: w.kind, label: w.f.label, total, late: Number(n[`l${i}`] || 0),
        items: rows.map(o => shape(o, t)).map(o => ({ id: o.id, name: o.name, contactName: o.contactName, organizationName: o.organizationName, ...(w.kind === 'date' ? { on: o.fields[w.f.key], late: o.fields[w.f.key] < day } : {}) })) });
    }
  }
  return { total: groups.reduce((x, g) => x + g.total, 0), groups };
}

const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
// One value → { value } (null: empty) or { error }
async function cleanValue(db, f, raw, types, selfId) {
  if (f.type === 'checkbox') return { value: raw === true || raw === 'true' || raw === 1 || /^(1|oui|yes)$/i.test(String(raw ?? '')) };
  const s = raw === null || raw === undefined ? '' : String(raw).trim();
  if (!s) return { value: null };
  const bad = why => fail(`« ${f.label} » : ${why}`);
  switch (f.type) {
    case 'number': { const n = Number(s.replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? { value: n } : bad('un nombre'); }
    case 'date': return validDate(s) ? { value: s } : bad('une date AAAA-MM-JJ');
    case 'choice': { const o = f.options.find(x => x.toLowerCase() === s.toLowerCase()); return o ? { value: o } : bad('un des choix proposés'); }
    case 'link': { let u = null; try { u = new URL(s); } catch { /* refused below */ } return u && ['http:', 'https:'].includes(u.protocol) && s.length <= 500 ? { value: s } : bad('une adresse http(s)'); }
    case 'object': {
      const target = types.find(t => t.id === f.target), n = Number(s);
      if (!target || !Number.isInteger(n) || n === selfId || !(await db('SELECT 1 FROM custom_objects WHERE id = ? AND type_id = ?', [n, target.id])).length) return bad('objet introuvable');
      return { value: n };
    }
    default: return { value: String(raw).trim().slice(0, f.type === 'longtext' ? 5000 : 300) };
  }
}

// input: { typeId (creation), name, contactId, organizationId, fields: { key: value } } — what is not
// given does not change. v22.4 — expected: { name, contactId, organizationId, fields: { key: value } } as they
// were shown (409 when one changed since); dry: what it would change, nothing written; pending: { key: name },
// objects that the same import creates first
async function save(db, types, id, input = {}, actor, { dry = false, pending = {}, again = 0 } = {}) {
  const [cur] = id ? await db('SELECT *, MD5(fields) AS fields_sum FROM custom_objects WHERE id = ?', [id]) : [];
  const type = types.find(t => t.id === (cur ? cur.type_id : Number(input.typeId)));
  if (id && (!cur || !type)) return fail('Objet introuvable', 404);
  if (!type) return fail('Type introuvable');
  const v = {};
  if (!cur || input.name !== undefined) { v.name = str(input.name, 200); if (!v.name) return fail('Nom de l\'objet requis'); }
  for (const [key, col, table, what] of [['contactId', 'contact_id', 'contacts', 'Contact introuvable'], ['organizationId', 'organization_id', 'organizations', 'Organisation introuvable']]) {
    if (input[key] === undefined) continue;
    v[col] = input[key] ? Number(input[key]) || 0 : null;
    if (v[col] !== null && !(await db(`SELECT 1 FROM ${table} WHERE id = ?`, [v[col]])).length) return fail(what);
  }
  const given = input.fields === undefined ? {} : input.fields;
  if (!given || typeof given !== 'object' || Array.isArray(given)) return fail('Champs invalides');
  const unknown = Object.keys(given).find(k => !type.fields.some(f => f.key === k));
  if (unknown) return fail(`Champ inconnu : ${unknown.slice(0, 40)}`);
  const before = parseJsonField(cur?.fields, {}) || {}, after = {};
  const stale = cur ? staleOf(cur, before, type, input.expected) : null;
  if (stale) return fail('Cette fiche a changé entre-temps', 409, { ...stale, ...(await lastChange(db, cur.id)) });
  for (const f of type.fields) {
    if (dry && Object.hasOwn(pending, f.key)) after[f.key] = pending[f.key];
    else if (Object.hasOwn(given, f.key)) {
      // A link to an object the writer may not see is kept as it is, never read nor replaced by them
      const r = f.type === 'object' && String(given[f.key] ?? '') === String(before[f.key] ?? '') ? { value: before[f.key] ?? null } : await cleanValue(db, f, given[f.key], types, cur?.id);
      if (r.error) return r;
      if (r.value !== null) after[f.key] = r.value;
    } else if (before[f.key] !== undefined) after[f.key] = before[f.key];
    if (f.required && f.type !== 'checkbox' && after[f.key] === undefined && (!cur || Object.hasOwn(given, f.key))) return fail(`« ${f.label} » : requis`);
  }
  const next = { name: v.name ?? cur?.name, contact_id: v.contact_id === undefined ? cur?.contact_id ?? null : v.contact_id, organization_id: v.organization_id === undefined ? cur?.organization_id ?? null : v.organization_id };
  const changes = {};
  if (cur) {
    for (const k of Object.keys(next)) if ((next[k] ?? null) !== (cur[k] ?? null)) changes[k] = { before: cur[k] ?? null, after: next[k] ?? null };
    for (const f of type.fields) if ((after[f.key] ?? null) !== (before[f.key] ?? null)) changes[f.label] = { before: before[f.key] ?? null, after: after[f.key] ?? null };
    if (!Object.keys(changes).length) return { ok: true, id: cur.id, changed: false };
  } else {
    const [{ n }] = await db('SELECT COUNT(*) AS n FROM custom_objects');
    if (Number(n) >= MAX_OBJECTS) return fail(`${MAX_OBJECTS} objets au plus`);
  }
  if (dry) return { ok: true, id: cur?.id || null, changed: true, changes };
  const text = type.fields.filter(f => ['text', 'longtext', 'choice', 'number', 'date'].includes(f.type) && after[f.key] !== undefined).map(f => String(after[f.key]).slice(0, 300)).join(' ').slice(0, 2000);
  const vals = [next.name, next.contact_id, next.organization_id, JSON.stringify(after), text || null];
  if (cur) {
    // Written over what was read, and nothing else: someone who saved in between is not erased
    const done = await db('UPDATE custom_objects SET name = ?, contact_id = ?, organization_id = ?, fields = ?, search = ? WHERE id = ? AND name = ? AND contact_id <=> ? AND organization_id <=> ? AND MD5(fields) <=> ?', [...vals, cur.id, cur.name, cur.contact_id, cur.organization_id, cur.fields_sum]);
    if (!done.affectedRows) return again < 3 ? save(db, types, id, input, actor, { again: again + 1 }) : fail('Cette fiche a changé entre-temps', 409, { field: 'object', ...(await lastChange(db, cur.id)) });
  }
  else id = (await db('INSERT INTO custom_objects (name, contact_id, organization_id, fields, search, type_id) VALUES (?, ?, ?, ?, ?, ?)', [...vals, type.id])).insertId;
  await db('DELETE FROM object_refs WHERE from_id = ?', [id]);
  for (const f of type.fields) if (f.type === 'object' && after[f.key]) await db('INSERT IGNORE INTO object_refs (from_id, field_key, to_id) VALUES (?, ?, ?)', [id, f.key, after[f.key]]);
  await db('INSERT INTO object_history (object_id, actor_tag, changes) VALUES (?, ?, ?)', [id, String(actor?.tag || actor?.username || '—').slice(0, 100), JSON.stringify(cur ? changes : { created: true })]);
  return { ok: true, id, changed: true };
}
// The first value that is no longer the one shown → { field, current }
const plain = v => (v === undefined || v === null || v === '' || v === false ? '' : String(v));
function staleOf(cur, values, type, expected) {
  if (!expected || typeof expected !== 'object') return null;
  for (const [k, now] of [['name', cur.name], ['contactId', cur.contact_id], ['organizationId', cur.organization_id]]) if (Object.hasOwn(expected, k) && plain(expected[k]) !== plain(now)) return { field: k, current: now ?? null };
  const shown = expected.fields && typeof expected.fields === 'object' ? expected.fields : {};
  // A link to an object the reader may not see is not told
  for (const f of type.fields) if (Object.hasOwn(shown, f.key) && plain(shown[f.key]) !== plain(values[f.key])) return { field: f.label, ...(f.type === 'object' ? {} : { current: values[f.key] ?? null }) };
  return null;
}
const lastChange = async (db, id) => { const [h] = await db('SELECT actor_tag, created_at FROM object_history WHERE object_id = ? ORDER BY id DESC LIMIT 1', [id]); return h ? { by: h.actor_tag, at: h.created_at } : {}; };
async function remove(db, types, id) {
  const o = await get(db, types, id);
  if (!o) return fail('Objet introuvable', 404);
  // Those that name it, seen or not, no longer do
  for (const r of await db('SELECT from_id, field_key FROM object_refs WHERE to_id = ?', [o.id])) {
    await db('UPDATE custom_objects SET fields = JSON_REMOVE(fields, ?) WHERE id = ?', [`$."${r.field_key}"`, r.from_id]);
  }
  await db('DELETE FROM custom_objects WHERE id = ?', [o.id]);
  return { ok: true, name: o.name };
}

// ── Tickets ──
const ofTicket = async (db, types, ticketId) => {
  const day = await today(db);
  return (await list(db, types, { ticketId, limit: MAX_PER_TICKET })).objects.map(o => ({ ...o, waits: waitsOf(types.find(t => t.id === o.typeId), o.fields, day) }));
};
const wrote = (db, objectId, actor, ticketId, linked) => db('INSERT INTO object_history (object_id, actor_tag, changes) VALUES (?, ?, ?)', [objectId, String(actor?.tag || actor?.username || '—').slice(0, 100), JSON.stringify({ ticket: { id: ticketId, linked } })]);
// Those of the requester or of their organisation, not linked yet
async function suggested(db, types, ticket) {
  if (!types.length) return [];
  const [c] = await db('SELECT contact_id FROM contact_identities WHERE value = ?', [String(ticket.owner_id)]);
  if (!c && !ticket.organization_id) return [];
  const rows = await db(`${SELECT} WHERE o.type_id IN (?) AND (o.contact_id = ? OR (o.contact_id IS NULL AND o.organization_id = ?)) AND o.id NOT IN (SELECT object_id FROM object_tickets WHERE ticket_id = ?) ORDER BY o.updated_at DESC LIMIT 8`,
    [types.map(t => t.id), c?.contact_id || 0, ticket.organization_id || 0, ticket.id]);
  return rows.map(o => shape(o, types.find(t => t.id === o.type_id)));
}
async function link(db, types, objectId, ticketId, actor = null) {
  if (!(await get(db, types, objectId))) return fail('Objet introuvable', 404);
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM object_tickets WHERE ticket_id = ?', [ticketId]);
  if (Number(n) >= MAX_PER_TICKET) return fail(`${MAX_PER_TICKET} objets au plus par ticket`);
  const changed = !!(await db('INSERT IGNORE INTO object_tickets (object_id, ticket_id) VALUES (?, ?)', [objectId, ticketId])).affectedRows;
  if (changed) await wrote(db, objectId, actor, ticketId, true);
  return { ok: true, changed };
}
async function unlink(db, types, objectId, ticketId, actor = null) {
  if (!(await get(db, types, objectId))) return fail('Objet introuvable', 404);
  const changed = !!(await db('DELETE FROM object_tickets WHERE object_id = ? AND ticket_id = ?', [objectId, ticketId])).affectedRows;
  if (changed) await wrote(db, objectId, actor, ticketId, false);
  return { ok: true, changed };
}
const ticketsOf = (db, objectId, vis) => db(`SELECT t.id, t.subject, t.status FROM object_tickets l JOIN tickets t ON t.id = l.ticket_id WHERE l.object_id = ? AND ${vis.sql} ORDER BY t.id DESC LIMIT 100`, [objectId, ...vis.params]);

// ── CSV, one type at a time ──
// A spreadsheet runs what starts with = + - @: such a text is written behind an apostrophe
const cell = v => { let s = String(v ?? ''); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
async function exportCsv(db, types, type) {
  const rows = await db(`${SELECT.replace('AS org_name', 'AS org_name, c.email AS contact_email')} WHERE o.type_id = ? ORDER BY o.id`, [type.id]);
  const list_ = rows.map(o => ({ ...shape(o, type), email: o.contact_email })), names = await named(db, list_, types);
  const lines = [['id', 'nom', 'contact', 'organisation', ...type.fields.map(f => f.label)]];
  for (const o of list_) lines.push([o.id, o.name, o.email, o.organizationName, ...type.fields.map(f => { const v = o.fields[f.key]; return f.type === 'object' ? names[v]?.name : f.type === 'checkbox' ? (v ? 'oui' : 'non') : v; })]);
  return lines.map(l => l.map(cell).join(';')).join('\n');
}
// Columns by name: nom, contact (e-mail), organisation, then the fields by their label. « id », or
// else the same name, updates the object. An empty cell leaves the value as it is.
// v22.4: the columns can be chosen (mapping: { header: target }), and the same function says what it would do
// (dry) and does it, so that what was shown is what is done. unknown: 'without' keeps a line whose contact,
// organisation or named object is not known, without it.
const TARGETS = { id: ['id'], name: ['nom', 'name'], contact: ['contact', 'email'], organization: ['organisation', 'organization'] };
const ALSO = { name: ['libelle', 'intitule', 'designation', 'reference', 'nom_de_l_objet'], contact: ['e_mail', 'mail', 'adresse_e_mail', 'proprietaire', 'utilisateur', 'owner', 'user'], organization: ['societe', 'entreprise', 'client', 'company'] };
const cut = (v, n = 80) => String(v ?? '').slice(0, n), MAX_SHOWN = 100;
function targetOf(header, type) {
  const k = keyOf(header), by = map => Object.entries(map).find(([, names]) => names.includes(k))?.[0];
  if (!k) return '';
  const f = type.fields.find(x => keyOf(x.label) === k || x.key === k);
  return by(TARGETS) || (f ? `field:${f.key}` : by(ALSO) || '');
}
async function importCsv(db, types, type, text, actor, { dry = false, mapping = null, unknown = 'skip' } = {}) {
  const { dateOf, numberOf } = require('./assetImport');
  let rows;
  try { rows = require('./helpdeskImport').parse('csv', String(text || '').replace(/^\ufeff/, '')); } catch (err) { return fail(err.message); }
  if (!Array.isArray(rows) || !rows.length) return fail('Aucune ligne');
  if (rows.length > MAX_ROWS) return fail(`${MAX_ROWS} lignes au plus`);
  const given = mapping && typeof mapping === 'object' && !Array.isArray(mapping) ? mapping : {};
  const known = t => t === '' || Object.hasOwn(TARGETS, t) || type.fields.some(f => t === `field:${f.key}`);
  const columns = Object.keys(rows[0]).map(header => ({ header, target: Object.hasOwn(given, header) && known(String(given[header] ?? '')) ? String(given[header] ?? '') : targetOf(header, type), sample: cut(rows.find(r => String(r[header] ?? '').trim())?.[header]) }));
  const out = { created: 0, updated: 0, unchanged: 0, errors: [] }, view = { create: [], update: [], same: [], error: [] };
  const show = (what, line) => { if (dry && view[what].length < MAX_SHOWN) view[what].push(line); };
  const cache = new Map(), once = async (key, read) => { if (!cache.has(key)) cache.set(key, await read()); return cache.get(key); };
  const first = new Map(); // names this file creates, with their line (dry)
  for (const [i, row] of rows.entries()) {
    const line = i + 2, cellOf = t => { for (const c of columns) if (c.target === t) { const v = String(row[c.header] ?? '').trim().replace(/^'(?=[=+\-@])/, ''); if (v) return v; } return ''; };
    const name = cellOf('name'), warnings = [], pending = {};
    const problem = why => { out.errors.push(`Ligne ${line} : ${why}`); show('error', { line, error: why, name: cut(name) }); };
    if (!name) { problem('nom manquant'); continue; }
    const input = { typeId: type.id, name, fields: {} };
    const email = cellOf('contact').toLowerCase(), org = cellOf('organization');
    let bad = null;
    const without = why => { if (unknown === 'without') warnings.push(why); else bad ||= why; };
    if (email) { const c = await once(`c:${email}`, async () => (await db('SELECT id FROM contacts WHERE email = ? LIMIT 1', [email]))[0] || null); if (c) input.contactId = c.id; else without(`contact « ${cut(email)} » inconnu`); }
    if (org) { const o = await once(`o:${org}`, async () => (await db('SELECT id FROM organizations WHERE name = ?', [org]))[0] || null); if (o) input.organizationId = o.id; else without(`organisation « ${cut(org)} » inconnue`); }
    for (const f of type.fields) {
      if (bad) break;
      const v = cellOf(`field:${f.key}`);
      if (!v) continue;
      if (f.type === 'date') { input.fields[f.key] = dateOf(v); if (!input.fields[f.key]) bad = `« ${f.label} » : date « ${cut(v)} » non comprise`; continue; }
      if (f.type === 'number') { input.fields[f.key] = numberOf(v); if (input.fields[f.key] === null) bad = `« ${f.label} » : nombre « ${cut(v)} » non compris`; continue; }
      if (f.type !== 'object') { input.fields[f.key] = v; continue; }
      const found = types.some(t => t.id === f.target) ? await db('SELECT id FROM custom_objects WHERE type_id = ? AND name = ? LIMIT 2', [f.target, v]) : [];
      if (found.length === 1) input.fields[f.key] = found[0].id;
      else if (dry && !found.length && f.target === type.id && first.has(v.toLowerCase())) pending[f.key] = v;
      else without(`« ${f.label} » : ${found.length ? 'plusieurs objets portent ce nom' : 'objet introuvable'}`);
    }
    if (bad) { problem(bad); continue; }
    const id = cellOf('id');
    const same = /^\d+$/.test(id) ? await db('SELECT id FROM custom_objects WHERE id = ? AND type_id = ?', [Number(id), type.id]) : await db('SELECT id FROM custom_objects WHERE type_id = ? AND name = ? LIMIT 2', [type.id, name]);
    if (same.length > 1) { problem('plusieurs objets portent ce nom : ajoute la colonne « id »'); continue; }
    const shown = { line, name, warnings };
    // The same name twice in the file: the first line creates it, the next one completes it
    if (dry && !same.length && first.has(name.toLowerCase())) { out.updated++; show('update', { ...shown, sameAs: first.get(name.toLowerCase()), changes: [] }); continue; }
    const r = await save(db, types, same[0]?.id || null, input, actor, { dry, pending });
    if (r.error) { problem(r.error); continue; }
    if (!same.length) first.set(name.toLowerCase(), line);
    out[!same.length ? 'created' : r.changed ? 'updated' : 'unchanged']++;
    if (dry) show(!same.length ? 'create' : r.changed ? 'update' : 'same', { ...shown, ...(same.length ? { id: same[0].id, changes: r.changed ? (await readable(db, types, type, [{ changes: JSON.stringify(r.changes) }]))[0].changes : {} } : {}) });
  }
  return dry ? { ...out, same: out.unchanged, total: rows.length, columns, rows: view } : { ...out, same: out.unchanged };
}

module.exports = { FIELD_TYPES, listTypes, typesFor, saveType, deleteType, list, get, save, remove, ofTicket, suggested, link, unlink, ticketsOf, exportCsv, importCsv, attention, keyOf };
