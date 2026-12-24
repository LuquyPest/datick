// v19.1 (conception/v19-rapports.md): a report of the builder kept under a name. Only the choices are kept
// (rows, columns, measures, comparison, period), never the figures: they are computed for who opens it, with
// what that person may see. Each person has theirs; the founders and the view_audit permission can share one
// with everybody who has the reports.
const builder = require('./reportBuilder');
const { parseJsonField } = require('./jsonField');

const MAX_OWN = 50, PERIODS = [7, 30, 90, 365];
const shape = (r, userId) => ({ id: r.id, name: r.name, shared: !!Number(r.shared), options: parseJsonField(r.options, {}) || {}, mine: String(r.owner_id) === String(userId), ownerName: r.username || null, updatedAt: r.updated_at });

async function list(db, userId) {
  const rows = await db('SELECT s.*, u.username FROM saved_reports s LEFT JOIN dashboard_users u ON u.user_id = s.owner_id WHERE s.owner_id = ? OR s.shared = 1 ORDER BY s.name, s.id', [String(userId)]);
  return rows.map(r => shape(r, userId));
}
// days: the period it opens on; none: the one of the page
function optionsOf(input) {
  const o = input && typeof input === 'object' ? input : {}, days = Number(o.days);
  const measures = Array.isArray(o.measures) ? o.measures.join(',') : o.measures;
  if (!builder.DIMENSIONS.includes(o.rows)) return null;
  return { ...builder.options({ ...o, measures }), days: PERIODS.includes(days) ? days : null };
}
// actor: { userId, isFounder, canShare }
async function save(db, id, input = {}, actor) {
  const name = typeof input.name === 'string' ? input.name.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  if (!name) return { error: 'Nom du rapport requis' };
  const options = optionsOf(input.options);
  if (!options) return { error: 'Regroupement inconnu' };
  const shared = input.shared === true;
  if (id) {
    const [now] = await db('SELECT owner_id, shared FROM saved_reports WHERE id = ?', [id]);
    const own = now && String(now.owner_id) === String(actor.userId);
    if (!now || (!own && !Number(now.shared))) return { error: 'Rapport introuvable', status: 404 };
    if (!own && !actor.isFounder) return { error: 'Seuls son auteur et les fondateurs peuvent le modifier', status: 403 };
    if (shared && !Number(now.shared) && !actor.canShare) return { error: 'Permission insuffisante', status: 403 };
    await db('UPDATE saved_reports SET name = ?, shared = ?, options = ?, updated_at = NOW() WHERE id = ?', [name, shared ? 1 : 0, JSON.stringify(options), id]);
    return { ok: true, id };
  }
  if (shared && !actor.canShare) return { error: 'Permission insuffisante', status: 403 };
  const [n] = await db('SELECT COUNT(*) AS n FROM saved_reports WHERE owner_id = ?', [String(actor.userId)]);
  if (Number(n.n) >= MAX_OWN) return { error: `${MAX_OWN} rapports enregistrés au plus` };
  const r = await db('INSERT INTO saved_reports (owner_id, name, shared, options) VALUES (?, ?, ?, ?)', [String(actor.userId), name, shared ? 1 : 0, JSON.stringify(options)]);
  return { ok: true, id: r.insertId };
}
async function remove(db, id, actor) {
  const [now] = await db('SELECT owner_id, shared FROM saved_reports WHERE id = ?', [id]);
  const own = now && String(now.owner_id) === String(actor.userId);
  if (!now || (!own && !Number(now.shared))) return { error: 'Rapport introuvable', status: 404 };
  if (!own && !actor.isFounder) return { error: 'Seuls son auteur et les fondateurs peuvent le modifier', status: 403 };
  await db('DELETE FROM saved_reports WHERE id = ?', [id]);
  return { ok: true };
}

module.exports = { list, save, remove, optionsOf };
