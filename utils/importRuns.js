// What was imported from another tool (v20.4): one line per import, by hand or on a schedule. Only
// counts, the lines refused by their number and a reason: never what the file said.
const KEEP = 200;
const STOPPED = 'Trop d\'erreurs : import arrêté';
const WHY = { name: 'nom manquant', email: 'adresse e-mail manquante ou invalide', requester: 'adresse du demandeur manquante ou invalide', article: 'titre ou contenu manquant', write: 'écriture refusée', stopped: 'trop d\'erreurs, import arrêté' };

async function record(db, { source, kind, format = null, update = false, actor = null, startedAt = new Date(), result, error = null }) {
  const r = result || {};
  const refused = (r.refused || []).filter(x => WHY[x.why]).slice(0, 100).map(x => ({ line: x.line, why: x.why }));
  const { insertId } = await db(`INSERT INTO import_runs (source, kind, format, with_update, by_id, by_tag, started_at, finished_at, rows_read, created, updated, skipped, refused, refused_lines, error)
    VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?, ?, ?)`,
  [source, kind, format, update ? 1 : 0, actor?.id ? String(actor.id).slice(0, 80) : null, actor ? String(actor.tag || actor.username || '').slice(0, 100) || null : null, startedAt,
    r.rows || 0, r.created || 0, r.updated || 0, r.skipped || 0, r.refusedCount ?? refused.length, refused.length ? JSON.stringify(refused) : null, error ? String(error).slice(0, 200) : null]);
  await db('DELETE FROM import_runs WHERE id <= ?', [insertId - KEEP]);
  return insertId;
}
const view = r => ({ id: r.id, source: r.source, kind: r.kind, update: !!Number(r.with_update), by: r.by_tag, at: r.started_at, finishedAt: r.finished_at,
  rows: Number(r.rows_read), created: Number(r.created), updated: Number(r.updated), skipped: Number(r.skipped), refused: Number(r.refused),
  lines: require('./jsonField').parseJsonField(r.refused_lines, []) || [], error: r.error });
async function list(db, { limit = 25, offset = 0, source = null, refused = false } = {}) {
  const where = [], params = [];
  if (source) { where.push('source = ?'); params.push(source); }
  if (refused) where.push('(refused > 0 OR error IS NOT NULL)');
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows, [{ total }]] = await Promise.all([db(`SELECT * FROM import_runs ${w} ORDER BY id DESC LIMIT ? OFFSET ?`, [...params, limit, offset]), db(`SELECT COUNT(*) AS total FROM import_runs ${w}`, params)]);
  return { rows: rows.map(view), total: Number(total) };
}

module.exports = { WHY, KEEP, STOPPED, record, list };
