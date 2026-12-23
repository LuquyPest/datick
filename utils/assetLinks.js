// Inventory and the rest of the service desk (v7, conception/v7.md §3.4):
// - elements linked to tickets, problems and changes (seen from both sides);
// - the requester picks one of their own elements when opening a ticket (member space);
// - impact of a change: the elements that depend on those it touches (« depends on », « installed
//   on », « part of », followed backwards), and the open tickets about them;
// - CSV export (the import: utils/assetImport.js).
const { parseJsonField } = require('./jsonField');
const A = require('./assets');

const TARGETS = ['ticket', 'problem', 'change'];
const MAX_PER_TARGET = 50;

async function targetExists(db, type, id) {
  const table = { ticket: 'tickets', problem: 'problems', change: 'changes' }[type];
  return !!(await db(`SELECT 1 FROM ${table} WHERE id = ?`, [id]).catch(() => [])).length;
}
async function link(db, assetId, type, targetId) {
  if (!TARGETS.includes(type)) return { error: 'Lien : ticket, problem ou change' };
  if (!(await db('SELECT 1 FROM assets WHERE id = ?', [assetId])).length) return { error: 'Élément introuvable', status: 404 };
  if (!(await targetExists(db, type, targetId))) return { error: 'Introuvable', status: 404 };
  const [{ n }] = await db('SELECT COUNT(*) AS n FROM asset_links WHERE target_type = ? AND target_id = ?', [type, targetId]);
  if (Number(n) >= MAX_PER_TARGET) return { error: `${MAX_PER_TARGET} éléments au plus` };
  const r = await db('INSERT IGNORE INTO asset_links (asset_id, target_type, target_id) VALUES (?, ?, ?)', [assetId, type, targetId]);
  return { ok: true, changed: !!r.affectedRows };
}
async function unlink(db, assetId, type, targetId) {
  const r = await db('DELETE FROM asset_links WHERE asset_id = ? AND target_type = ? AND target_id = ?', [assetId, type, targetId]);
  return { ok: true, changed: !!r.affectedRows };
}
// The elements of a ticket, a problem or a change
async function ofTarget(db, type, targetId) {
  return (await db(`SELECT a.id, a.name, a.status, a.serial, t.name AS type_name, t.icon AS type_icon FROM asset_links l JOIN assets a ON a.id = l.asset_id JOIN asset_types t ON t.id = a.type_id
    WHERE l.target_type = ? AND l.target_id = ? ORDER BY a.name`, [type, targetId]).catch(() => [])).map(a => ({ id: a.id, name: a.name, status: a.status, serial: a.serial || '', typeName: a.type_name, typeIcon: a.type_icon || '' }));
}
// What an element is linked to (tickets through the reader's visibility)
async function ofAsset(db, assetId, vis) {
  const tickets = await db(`SELECT t.id, t.subject, t.status, l.created_at AS linkedAt FROM asset_links l JOIN tickets t ON t.id = l.target_id WHERE l.asset_id = ? AND l.target_type = 'ticket' AND ${vis.sql} ORDER BY t.id DESC LIMIT 100`, [assetId, ...vis.params]).catch(() => []);
  const problems = await db("SELECT p.id, p.title, p.status, l.created_at AS linkedAt FROM asset_links l JOIN problems p ON p.id = l.target_id WHERE l.asset_id = ? AND l.target_type = 'problem' ORDER BY p.id DESC", [assetId]).catch(() => []);
  const changes = await db("SELECT c.id, c.title, c.status, l.created_at AS linkedAt FROM asset_links l JOIN changes c ON c.id = l.target_id WHERE l.asset_id = ? AND l.target_type = 'change' ORDER BY c.id DESC", [assetId]).catch(() => []);
  return { tickets, problems, changes };
}

// Impact of a change: its elements, and every element that depends on them (up to 6 steps)
async function impact(db, changeId, vis) {
  const direct = await ofTarget(db, 'change', changeId);
  const level = new Map(direct.map(a => [a.id, 0]));
  let frontier = direct.map(a => a.id);
  for (let depth = 1; frontier.length && depth <= 6; depth++) {
    const rows = await db('SELECT DISTINCT from_id FROM asset_relations WHERE to_id IN (?)', [frontier]);
    frontier = rows.map(r => r.from_id).filter(id => !level.has(id));
    for (const id of frontier) level.set(id, depth);
    if (level.size > 2000) break;
  }
  const ids = [...level.keys()];
  if (!ids.length) return { assets: [], tickets: [] };
  const assets = (await db('SELECT a.id, a.name, a.status, t.name AS type_name, o.name AS org_name FROM assets a JOIN asset_types t ON t.id = a.type_id LEFT JOIN organizations o ON o.id = a.owner_org_id WHERE a.id IN (?) ORDER BY a.name', [ids]))
    .map(a => ({ id: a.id, name: a.name, status: a.status, typeName: a.type_name, orgName: a.org_name || null, depth: level.get(a.id) })).sort((a, b) => a.depth - b.depth || a.name.localeCompare(b.name));
  const tickets = await db(`SELECT DISTINCT t.id, t.subject, l.asset_id FROM asset_links l JOIN tickets t ON t.id = l.target_id WHERE l.target_type = 'ticket' AND l.asset_id IN (?) AND t.status = 'open' AND ${vis.sql} ORDER BY t.id DESC LIMIT 200`, [ids, ...vis.params]).catch(() => []);
  return { assets, tickets: tickets.map(t => ({ id: t.id, subject: t.subject, assetId: t.asset_id })) };
}

// ── Member space: the requester's own elements ──
async function ofRequester(db, ownerIds) {
  if (!(await A.enabled(db))) return [];
  return (await db(`SELECT DISTINCT a.id, a.name, t.name AS type_name, t.icon AS type_icon FROM contact_identities ci JOIN assets a ON a.owner_contact_id = ci.contact_id JOIN asset_types t ON t.id = a.type_id
    WHERE ci.value IN (?) AND a.status <> 'retired' ORDER BY a.name LIMIT 100`, [ownerIds]).catch(() => [])).map(a => ({ id: a.id, name: a.name, typeName: a.type_name, typeIcon: a.type_icon || '' }));
}

// ── CSV ──
const SEP = ';';
const cell = v => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const STATUS_LABELS = { in_use: 'en service', in_stock: 'en stock', maintenance: 'en maintenance', retired: 'retiré' };
const YMD = d => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : d ? String(d).slice(0, 10) : '');
// v19.4: the ends, the licence and the cost, after the columns it always had. The import reads them back
const MORE = [['garantie_jusquau', a => YMD(a.warranty_ends_on)], ['support_jusquau', a => YMD(a.support_ends_on)], ['licence_jusquau', a => YMD(a.licence_expires_on)], ['sieges', a => a.seats ?? ''], ['cout', a => (a.cost == null ? '' : Number(a.cost))], ['se_prete', a => (Number(a.loanable) ? 'oui' : 'non')]];

async function exportCsv(db) {
  const types = await A.listTypes(db);
  const keys = [...new Map(types.flatMap(t => t.fields.map(f => [f.label, f]))).values()];
  const rows = await db('SELECT a.*, t.name AS type_name, o.name AS org_name, c.email AS contact_email FROM assets a JOIN asset_types t ON t.id = a.type_id LEFT JOIN organizations o ON o.id = a.owner_org_id LEFT JOIN contacts c ON c.id = a.owner_contact_id ORDER BY t.name, a.name');
  const head = ['id', 'type', 'nom', 'statut', 'numero_de_serie', 'lieu', 'organisation', 'contact', ...keys.map(f => f.label), 'notes', ...MORE.map(([k]) => k)];
  const lines = [head.map(cell).join(SEP)];
  for (const a of rows) {
    const t = types.find(x => x.id === a.type_id);
    const f = parseJsonField(a.fields, {}) || {};
    lines.push([a.id, a.type_name, a.name, STATUS_LABELS[a.status] || a.status, a.serial, a.location, a.org_name, a.contact_email,
      ...keys.map(k => { const def = t?.fields.find(x => x.label === k.label); return def ? f[def.key] ?? '' : ''; }), a.notes, ...MORE.map(([, of]) => of(a))].map(cell).join(SEP));
  }
  return lines.join('\n');
}

module.exports = { TARGETS, link, unlink, ofTarget, ofAsset, impact, ofRequester, exportCsv };
