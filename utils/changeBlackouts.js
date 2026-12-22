// Blocked periods of the changes (v14.2): days when nothing goes to production (sales, end of the
// accounting year, holidays). A change planned in one is refused, unless its exception is explained:
// the reason is shown to the people who approve it and kept in the journal. The same when a change
// or a release starts while a period is running.
const { recordEvent } = require('./audit');

const MAX = 200;
const text = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const shape = b => ({ id: b.id, title: b.title, reason: b.reason || '', startsAt: b.starts_at, endsAt: b.ends_at });

// Those of the last month, running and to come
const list = async db => (await db('SELECT * FROM change_blackouts WHERE ends_at > NOW() - INTERVAL 30 DAY ORDER BY starts_at LIMIT 200')).map(shape);
async function between(db, from, to = null) {
  if (!from && !to) return [];
  const a = new Date(from || to), b = to && new Date(to) > a ? new Date(to) : new Date(a.getTime() + 60000);
  return (await db('SELECT * FROM change_blackouts WHERE starts_at < ? AND ends_at > ? ORDER BY starts_at LIMIT 50', [b, a])).map(shape);
}
async function save(db, id, input = {}, actor) {
  const title = text(input.title, 150);
  if (!title) return { error: 'Nom de la période requis' };
  const from = new Date(input.startsAt || NaN), to = new Date(input.endsAt || NaN);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return { error: 'Dates de la période requises' };
  if (to <= from) return { error: 'La fin de la période doit suivre son début' };
  const row = [title, text(input.reason, 500) || null, from, to];
  if (id) {
    const r = await db('UPDATE change_blackouts SET title = ?, reason = ?, starts_at = ?, ends_at = ? WHERE id = ?', [...row, id]);
    if (!r.affectedRows && !(await db('SELECT 1 FROM change_blackouts WHERE id = ?', [id])).length) return { error: 'Période introuvable', status: 404 };
  } else {
    if (Number((await db('SELECT COUNT(*) AS n FROM change_blackouts WHERE ends_at > NOW()'))[0].n) >= MAX) return { error: `${MAX} périodes au plus` };
    id = (await db('INSERT INTO change_blackouts (title, reason, starts_at, ends_at, created_by) VALUES (?, ?, ?, ?, ?)', [...row, actor?.id || null])).insertId;
  }
  await recordEvent(db, { actor, action: 'change_blackout', targetType: 'change_blackout', targetId: id, details: { title, from, to } });
  return { ok: true, id };
}
async function remove(db, id, actor) {
  const [b] = await db('SELECT title FROM change_blackouts WHERE id = ?', [id]);
  if (!b) return { error: 'Période introuvable', status: 404 };
  await db('DELETE FROM change_blackouts WHERE id = ?', [id]);
  await recordEvent(db, { actor, action: 'change_blackout', targetType: 'change_blackout', targetId: id, details: { title: b.title, removed: true } });
  return { ok: true };
}
const refusal = found => ({ error: `Période bloquée : ${found[0].title}. Explique l'exception pour continuer`, status: 409, blackout: found[0] });

module.exports = { list, between, save, remove, refusal, text };
