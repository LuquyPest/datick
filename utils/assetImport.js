// CSV import of the inventory (v7; seen before it writes, v19.4).
// - The columns are found by their name, or chosen (mapping: { header: target }); a target is one of
//   TARGETS, « field:… » (a field of the types, by its label) or '' (left out).
// - An element with the same serial number, else the same type and name, is updated; an empty cell
//   changes nothing. The same function plans (dry) and writes, so that what was shown is what is done.
// - Each import is kept, with the elements it created or changed. Undoing one deletes only what it
//   created and nobody touched since.
const A = require('./assets');

const MAX_ROWS = 5000, MAX_SHOWN = 100, MAX_KEPT = 50;
// Each target: the usual names of its column. The first ones come before a field of the type with the
// same name (as they always did), the others after
const FIRST = {
  type: ['type', 'typedelement'], name: ['nom', 'name'], serial: ['numerodeserie', 'serie', 'serial', 'serialnumber'], location: ['lieu', 'location'],
  status: ['statut', 'status'], organization: ['organisation', 'organization'], contact: ['contact', 'email', 'proprietaire'], notes: ['notes'],
};
const THEN = {
  name: ['nomdelelement', 'hostname', 'computername', 'devicename', 'assetname'], serial: ['nodeserie', 'numeroserie', 'ndeserie', 'sn', 'servicetag'], location: ['emplacement', 'site', 'batiment', 'bureau'],
  organization: ['societe', 'entreprise', 'client', 'company'], contact: ['utilisateur', 'user', 'owner', 'owneremail', 'emailduproprietaire', 'adresseemail', 'mail'], notes: ['commentaire', 'commentaires', 'comment', 'comments', 'remarques'],
  warranty: ['garantiejusquau', 'findegarantie', 'garantie', 'warranty', 'warrantyend', 'warrantyexpiration'], support: ['supportjusquau', 'findusupport', 'supportend'], licence: ['licencejusquau', 'echeancedelicence', 'licenceexpires', 'licenseexpires'],
  seats: ['sieges', 'nombredesieges', 'seats'], cost: ['cout', 'prix', 'prixdachat', 'cost', 'price'], loanable: ['seprete', 'pretpossible', 'loanable'],
};
const TARGETS = [...new Set([...Object.keys(FIRST), ...Object.keys(THEN)])];
const DATES = { warranty: 'warrantyEndsOn', support: 'supportEndsOn', licence: 'licenceExpiresOn' };
const DATE_WORDS = { warranty: 'fin de garantie', support: 'fin du support', licence: 'échéance de licence' };
const STATUS_WORDS = { in_use: ['en service', 'in use', 'active', 'actif'], in_stock: ['en stock', 'in stock', 'spare'], maintenance: ['en maintenance', 'in maintenance', 'en reparation', 'in repair'], retired: ['retire', 'retired', 'hors service'] };

const flat = v => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const norm = v => flat(v).replace(/[^a-z0-9]+/g, '');
const cut = (v, n = 80) => String(v ?? '').slice(0, n);

// ── Values ──
// 2027-12-31, 31/12/2027, 31.12.27 → 2027-12-31, or null
function dateOf(raw) {
  const s = String(raw).trim(), iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s), day = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(s);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : day ? [day[3].length === 2 ? `20${day[3]}` : day[3], day[2], day[1]] : [];
  if (!y) return null;
  const out = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`, t = new Date(`${out}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === out ? out : null;
}
// « 1 234,56 € » → 1234.56, or null
function numberOf(raw) {
  let s = String(raw).replace(/[\s\u00a0\u202f€$£]/g, '');
  const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else s = s.replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}
const YES = ['oui', 'yes', 'true', 'vrai', '1', 'x', 'si', 'ja', 'sim'], NO = ['non', 'no', 'false', 'faux', '0', 'nein', 'nao'];
const statusOf = v => Object.entries(STATUS_WORDS).find(([k, words]) => flat(v) === k || words.includes(flat(v)))?.[0] || null;

// ── Columns ──
function guess(header, types) {
  const n = norm(header);
  if (!n) return '';
  const by = map => Object.entries(map).find(([, names]) => names.includes(n))?.[0];
  return by(FIRST) || (types.some(t => t.fields.some(f => norm(f.label) === n || norm(f.key) === n)) ? `field:${n}` : by(THEN) || '');
}
const known = (target, types) => target === '' || TARGETS.includes(target) || (/^field:/.test(target) && types.some(t => t.fields.some(f => `field:${norm(f.label)}` === target || `field:${norm(f.key)}` === target)));

// The file, read once: its rows and what each column is
function read(text, types, mapping) {
  let rows;
  try { rows = require('./helpdeskImport').parse('csv', String(text || '')); } catch (err) { return { error: err.message }; }
  if (!Array.isArray(rows) || !rows.length) return { error: 'Aucune ligne' };
  if (rows.length > MAX_ROWS) return { error: '5 000 lignes au plus' };
  const given = mapping && typeof mapping === 'object' && !Array.isArray(mapping) ? mapping : null;
  const columns = Object.keys(rows[0]).map(header => {
    const chosen = given && Object.hasOwn(given, header) ? String(given[header] ?? '') : null;
    return { header, target: chosen !== null && known(chosen, types) ? chosen : guess(header, types), sample: cut(rows.find(r => String(r[header] ?? '').trim())?.[header]) };
  });
  return { rows, columns };
}

// One line of the file → { input, type, warnings } or { error }
async function inputOf(db, row, { columns, types, cache, options, unknownTypes }) {
  const cell = target => { for (const c of columns) if (c.target === target) { const v = String(row[c.header] ?? '').trim(); if (v) return v; } return ''; };
  const warnings = [], typeName = cell('type'), chosen = options.types?.[typeName] ?? (typeName ? null : options.typeId);
  const own = types.find(t => t.name.toLowerCase() === typeName.toLowerCase()), type = own || types.find(t => t.id === Number(chosen));
  if (typeName && !own) unknownTypes.add(typeName); // told even once it is matched, so that the choice can change
  if (!type) return { error: `type « ${typeName || '?'} » inconnu` };
  const name = cell('name');
  if (!name) return { error: 'nom manquant' };
  const input = { typeId: type.id, name, fields: {} };
  for (const k of ['serial', 'location', 'notes']) { const v = cell(k); if (v) input[k] = v; }
  const status = cell('status');
  if (status) { input.status = statusOf(status); if (!input.status) return { error: `statut « ${cut(status)} » inconnu` }; }
  // Who has it: found once for the whole file
  const find = async (what, value, sql) => { const key = `${what}:${value.toLowerCase()}`; if (!cache.has(key)) cache.set(key, (await db(sql, [value]))[0] || null); return cache.get(key); };
  for (const [what, key, word, sql] of [['organization', 'ownerOrgId', 'organisation', 'SELECT id, name FROM organizations WHERE name = ? LIMIT 1'], ['contact', 'ownerContactId', 'contact', 'SELECT id, display_name AS name FROM contacts WHERE email = ? LIMIT 1']]) {
    const v = cell(what);
    if (!v) continue;
    const found = await find(what, what === 'contact' ? v.toLowerCase() : v, sql);
    if (found) input[key] = found.id;
    else if (options.unknown === 'without') warnings.push(`${word} « ${cut(v)} » ${what === 'contact' ? 'inconnu' : 'inconnue'}`);
    else return { error: `${word} « ${cut(v)} » ${what === 'contact' ? 'inconnu' : 'inconnue'}` };
  }
  for (const [k, key] of Object.entries(DATES)) { const v = cell(k); if (v) { input[key] = dateOf(v); if (!input[key]) return { error: `${DATE_WORDS[k]} : date « ${cut(v)} » non comprise` }; } }
  for (const [k, word] of [['seats', 'sièges'], ['cost', 'coût']]) { const v = cell(k); if (v) { input[k] = numberOf(v); if (input[k] === null) return { error: `${word} : nombre « ${cut(v)} » non compris` }; } }
  const lent = cell('loanable');
  if (lent) { if (!YES.includes(flat(lent)) && !NO.includes(flat(lent))) return { error: `se prête : « ${cut(lent)} » non compris (oui ou non)` }; input.loanable = YES.includes(flat(lent)); }
  for (const f of type.fields) {
    const names = [norm(f.label), norm(f.key)];
    const v = columns.filter(c => c.target && (names.some(n => c.target === `field:${n}`) || (!c.target.startsWith('field:') && names.includes(norm(c.header))))).map(c => String(row[c.header] ?? '').trim()).find(Boolean);
    if (!v) continue;
    const got = f.type === 'date' ? dateOf(v) : f.type === 'number' ? numberOf(v) : f.type === 'choice' ? f.options.find(o => flat(o) === flat(v)) ?? null : v;
    if (got === null) return { error: `« ${f.label} » : ${{ date: `date « ${cut(v)} » non comprise`, number: `nombre « ${cut(v)} » non compris`, choice: `« ${cut(v)} » n'est pas un des choix` }[f.type]}` };
    input.fields[f.key] = got;
  }
  if (!Object.keys(input.fields).length) delete input.fields;
  return { input, type, warnings };
}

// What an update changes, in words: [{ label, from, to }] (notes: only that they change)
async function changesOf(db, r, cache) {
  const name = async (table, id) => { if (!id) return null; const key = `${table}#${id}`; if (!cache.has(key)) cache.set(key, (await db(`SELECT ${table === 'contacts' ? 'display_name' : 'name'} AS name FROM ${table} WHERE id = ?`, [id]))[0]?.name || `#${id}`); return cache.get(key); };
  const out = [];
  for (const { column, label, from, to } of r.diff || []) {
    if (column === 'owner_contact_id' || column === 'owner_org_id') { const t = column === 'owner_org_id' ? 'organizations' : 'contacts'; out.push({ label, from: await name(t, from), to: await name(t, to) }); }
    else if (column === 'fields') out.push({ field: label, from, to });
    else if (column === 'notes') out.push({ label });
    else out.push({ label, from: from ?? null, to: to ?? null, ...(column === 'status' ? { status: true } : {}) });
  }
  return out;
}

// dry: nothing is written, and the lines say what would be done.
// → { created, updated, same, errors: ['Ligne 3 : …'], columns, rows: { create, update, same, error }, unknownTypes, importId }
async function run(db, text, actor, { dry = false, mapping = null, options = {}, fileName = '' } = {}) {
  const types = await A.listTypes(db), file = read(text, types, mapping);
  if (file.error) return file;
  const cache = new Map(), seen = new Map(), unknownTypes = new Set(), opts = options && typeof options === 'object' ? options : {};
  const out = { created: 0, updated: 0, same: 0, errors: [], total: file.rows.length, columns: file.columns, rows: { create: [], update: [], same: [], error: [] } };
  const show = (what, line) => { if (dry && out.rows[what].length < MAX_SHOWN) out.rows[what].push(line); };
  let importId = null;
  if (!dry) importId = (await db('INSERT INTO asset_imports (file_name, actor_tag) VALUES (?, ?)', [cut(fileName, 150) || null, cut(actor?.username || actor?.tag || 'Système', 100)])).insertId;
  for (const [i, row] of file.rows.entries()) {
    const line = i + 2, x = await inputOf(db, row, { columns: file.columns, types, cache, options: opts, unknownTypes });
    const refuse = error => { out.errors.push(`Ligne ${line} : ${error}`); show('error', { line, error, name: cut(row[file.columns.find(c => c.target === 'name')?.header]) }); };
    if (x.error) { refuse(x.error); continue; }
    const { input, type } = x, key = input.serial ? `n:${input.serial.toLowerCase()}` : `t:${type.id}:${input.name.toLowerCase()}`;
    const [existing] = input.serial ? await db('SELECT id FROM assets WHERE serial = ? LIMIT 1', [input.serial]) : await db('SELECT id FROM assets WHERE type_id = ? AND name = ? LIMIT 1', [type.id, input.name]);
    const shown = { line, name: input.name, typeName: type.name, typeIcon: type.icon, warnings: x.warnings };
    // The same element twice in the file: the first line creates it, the next one completes it
    if (dry && !existing && seen.has(key)) { out.updated++; show('update', { ...shown, sameAs: seen.get(key), changes: [] }); continue; }
    const r = existing ? await A.updateAsset(db, existing.id, input, actor, { merge: true, dry }) : await A.createAsset(db, input, actor, { dry });
    if (r.error) { refuse(r.error); continue; }
    if (!seen.has(key)) seen.set(key, line);
    if (!existing) out.created++; else if (r.changed) out.updated++; else out.same++;
    if (dry) show(!existing ? 'create' : r.changed ? 'update' : 'same', { ...shown, ...(existing ? { id: existing.id, changes: await changesOf(db, r, cache) } : { serial: input.serial || '' }) });
    else if (!existing || r.changed) {
      const assetId = existing?.id || r.id;
      await db('INSERT INTO asset_import_items (import_id, asset_id, created, history_id) VALUES (?, ?, ?, (SELECT MAX(id) FROM asset_history WHERE asset_id = ?)) ON DUPLICATE KEY UPDATE history_id = VALUES(history_id)', [importId, assetId, existing ? 0 : 1, assetId]);
    }
  }
  if (dry) return { ...out, unknownTypes: [...unknownTypes].slice(0, 100) };
  if (!out.created && !out.updated) { await db('DELETE FROM asset_imports WHERE id = ?', [importId]); importId = null; }
  else {
    await db('UPDATE asset_imports SET created = ?, updated = ?, unchanged = ?, errors = ? WHERE id = ?', [out.created, out.updated, out.same, out.errors.length, importId]);
    await db('DELETE FROM asset_imports WHERE id NOT IN (SELECT id FROM (SELECT id FROM asset_imports ORDER BY id DESC LIMIT ?) AS kept)', [MAX_KEPT]);
  }
  return { created: out.created, updated: out.updated, same: out.same, errors: out.errors, importId };
}

// ── The imports done ──
async function list(db) {
  const rows = await db('SELECT i.*, (SELECT COUNT(*) FROM asset_import_items x WHERE x.import_id = i.id AND x.created = 1) AS still FROM asset_imports i ORDER BY i.id DESC LIMIT ?', [MAX_KEPT]);
  return rows.map(i => ({ id: i.id, fileName: i.file_name || '', by: i.actor_tag, at: i.created_at, created: Number(i.created), updated: Number(i.updated), same: Number(i.unchanged), errors: Number(i.errors), still: Number(i.still), undoneAt: i.undone_at || null, undoneBy: i.undone_by || null, removed: Number(i.removed || 0) }));
}
// What it created, still as it left it: nothing written since, linked to nothing, seen by no source
const UNTOUCHED = `x.import_id = ? AND x.created = 1 AND x.history_id = (SELECT MAX(h.id) FROM asset_history h WHERE h.asset_id = x.asset_id)
  AND NOT EXISTS (SELECT 1 FROM asset_links l WHERE l.asset_id = x.asset_id) AND NOT EXISTS (SELECT 1 FROM asset_sightings s WHERE s.asset_id = x.asset_id)
  AND NOT EXISTS (SELECT 1 FROM asset_loans p WHERE p.asset_id = x.asset_id) AND NOT EXISTS (SELECT 1 FROM asset_assignments g WHERE g.licence_id = x.asset_id OR (g.kind = 'asset' AND g.ref = CAST(x.asset_id AS CHAR)))`;
async function undoPlan(db, id) {
  const [i] = await db('SELECT * FROM asset_imports WHERE id = ?', [id]);
  if (!i) return { error: 'Import introuvable', status: 404 };
  if (i.undone_at) return { error: 'Cet import est déjà défait', status: 409 };
  const [{ n }] = await db(`SELECT COUNT(*) AS n FROM asset_import_items x WHERE ${UNTOUCHED}`, [id]);
  const [{ still }] = await db('SELECT COUNT(*) AS still FROM asset_import_items WHERE import_id = ? AND created = 1', [id]);
  return { ok: true, removed: Number(n), kept: Number(still) - Number(n), updated: Number(i.updated) };
}
async function undo(db, id, actor) {
  const plan = await undoPlan(db, id);
  if (plan.error) return plan;
  // Taken first: two people never undo it together
  const taken = await db('UPDATE asset_imports SET undone_at = NOW(), undone_by = ? WHERE id = ? AND undone_at IS NULL', [cut(actor?.username || actor?.tag || 'Système', 100), id]);
  if (!taken.affectedRows) return { error: 'Cet import est déjà défait', status: 409 };
  let removed = 0;
  for (const { asset_id } of await db(`SELECT x.asset_id FROM asset_import_items x WHERE ${UNTOUCHED}`, [id])) if ((await A.deleteAsset(db, asset_id)).ok) removed++;
  await db('UPDATE asset_imports SET removed = ? WHERE id = ?', [removed, id]);
  return { ok: true, removed, kept: plan.kept + plan.removed - removed };
}

module.exports = { TARGETS, run, list, undoPlan, undo, dateOf, numberOf };
