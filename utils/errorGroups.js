// The same error, once (v21.5): the rows of error_logs gathered by fingerprint (utils/errorText.js), with
// the first and last time, how many, which spaces, and whether the owner has dealt with it. An error dealt
// with keeps its rows, and comes back by itself: it is « handled » only up to the row the owner had seen.
const { globalQuery } = require('./globalDb');
const { clean, fingerprint } = require('./errorText');
const FP = /^[0-9a-f]{40}$/;
const LAST = 25, MAX_GROUPS = 2000;

// The rows written before v21.5, or by hand
async function fill() {
  for (let turn = 0; turn < 20; turn++) {
    const rows = await globalQuery('SELECT id, context, message FROM error_logs WHERE fingerprint IS NULL ORDER BY id DESC LIMIT 2000');
    if (!rows.length) return;
    const by = new Map();
    for (const r of rows) { const f = fingerprint(r.context, r.message); by.set(f, [...(by.get(f) || []), r.id]); }
    for (const [f, ids] of by) await globalQuery('UPDATE error_logs SET fingerprint = ? WHERE id IN (?)', [f, ids]);
  }
}

const stateOf = g => (!g.handled_at ? 'open' : Number(g.top) > Number(g.last_id) ? 'back' : 'handled');
const shape = g => ({
  id: g.fingerprint, context: clean(g.context, 100), message: clean(g.message, 400), n: Number(g.n), total: Number(g.total), day: Number(g.day), firstAt: g.first_at, lastAt: g.last_at, lastId: Number(g.top),
  state: stateOf(g), handledAt: g.handled_at || null, handledBy: g.handled_by_name || null, note: g.note || '',
});
// where: { sql, params } on « e » (web/routes/instance.js errorFilters). n: within the filters; the rest: of the error
async function rows(where = { sql: '', params: [] }) {
  await fill();
  return globalQuery(
    `SELECT a.*, f.n, l.context, l.message, h.handled_at, h.handled_by_name, h.last_id, h.note
     FROM (SELECT e.fingerprint, COUNT(*) AS n FROM error_logs e ${where.sql} GROUP BY e.fingerprint) f
     JOIN (SELECT fingerprint, COUNT(*) AS total, SUM(created_at >= DATE_SUB(NOW(), INTERVAL 1 DAY)) AS day, MIN(created_at) AS first_at, MAX(created_at) AS last_at, MAX(id) AS top FROM error_logs GROUP BY fingerprint) a ON a.fingerprint = f.fingerprint
     JOIN error_logs l ON l.id = a.top
     LEFT JOIN error_handled h ON h.fingerprint = f.fingerprint
     ORDER BY a.top DESC LIMIT ${MAX_GROUPS}`, where.params);
}
async function spacesOf(ids) {
  const out = new Map(ids.map(id => [id, []]));
  if (!ids.length) return out;
  for (const r of await globalQuery(`SELECT e.fingerprint AS f, e.guild_id AS id, g.guild_name AS name, COUNT(*) AS n FROM error_logs e LEFT JOIN guilds g ON g.guild_id = e.guild_id
      WHERE e.fingerprint IN (?) GROUP BY e.fingerprint, e.guild_id, g.guild_name ORDER BY n DESC`, [ids])) out.get(r.f).push({ id: r.id, name: r.name || r.id, n: Number(r.n) });
  return out;
}

const RANK = { back: 0, open: 1, handled: 2 }, STATES = ['waiting', 'open', 'back', 'handled', 'all'];
const within = (g, state) => (state === 'all' ? true : state === 'waiting' ? g.state !== 'handled' : g.state === state);
const idsIn = async (where, state) => (await rows(where)).map(shape).filter(g => within(g, state)).map(g => g.id);
async function list(where, { state = 'waiting', limit = 50, offset = 0 } = {}) {
  const all = (await rows(where)).map(shape), counts = { open: 0, back: 0, handled: 0 };
  for (const g of all) counts[g.state]++;
  const kept = all.filter(g => within(g, state)).sort((a, b) => RANK[a.state] - RANK[b.state]);
  const page = kept.slice(offset, offset + limit), spaces = await spacesOf(page.map(g => g.id));
  return { groups: page.map(g => ({ ...g, spaces: spaces.get(g.id) })), total: kept.length, counts, entries: kept.reduce((n, g) => n + g.n, 0) };
}

async function one(id) {
  if (!FP.test(String(id))) return null;
  const [g] = await rows({ sql: 'WHERE e.fingerprint = ?', params: [id] });
  if (!g) return null;
  const [spaces, last, days] = await Promise.all([
    spacesOf([id]),
    globalQuery(`SELECT e.id, e.guild_id, g.guild_name, e.message, e.stack, e.created_at FROM error_logs e LEFT JOIN guilds g ON g.guild_id = e.guild_id WHERE e.fingerprint = ? ORDER BY e.id DESC LIMIT ${LAST}`, [id]),
    // Days ago (0: the last 24 hours): the same whatever the time zones of the database and the browser
    globalQuery('SELECT FLOOR(TIMESTAMPDIFF(HOUR, created_at, NOW()) / 24) AS ago, COUNT(*) AS n FROM error_logs WHERE fingerprint = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) GROUP BY ago', [id]),
  ]);
  return { ...shape(g), spaces: spaces.get(id), days: days.map(d => ({ ago: Number(d.ago), n: Number(d.n) })), entries: last.map(cleanRow) };
}
const cleanRow = r => ({ ...r, ...(r.context === undefined ? {} : { context: clean(r.context, 100) }), message: clean(r.message, 2000), stack: r.stack ? clean(r.stack, 5000) : null });

// lastId: the last row the owner had on the screen; one written since keeps the error open
async function handle(id, { handled, note = '', lastId = null } = {}, actor) {
  const g = await one(id);
  if (!g) return null;
  if (!handled) await globalQuery('DELETE FROM error_handled WHERE fingerprint = ?', [id]);
  else await globalQuery(
    `INSERT INTO error_handled (fingerprint, handled_at, handled_by_id, handled_by_name, last_id, note) VALUES (?, NOW(), ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE handled_at = NOW(), handled_by_id = VALUES(handled_by_id), handled_by_name = VALUES(handled_by_name), last_id = VALUES(last_id), note = VALUES(note)`,
    [id, actor.id, actor.username, Math.min(Number.isInteger(lastId) && lastId > 0 ? lastId : g.lastId, g.lastId), clean(String(note || '').trim(), 300) || null]);
  return one(id);
}

// Errors nobody has dealt with, written in the last hours: { n, groups }, and by space
async function waiting(hours = 24) {
  await fill();
  const list = await globalQuery(
    `SELECT e.guild_id AS id, e.fingerprint AS f, COUNT(*) AS n FROM error_logs e LEFT JOIN error_handled h ON h.fingerprint = e.fingerprint
     WHERE e.created_at >= DATE_SUB(NOW(), INTERVAL ? HOUR) AND (h.last_id IS NULL OR EXISTS (SELECT 1 FROM error_logs n WHERE n.fingerprint = e.fingerprint AND n.id > h.last_id))
     GROUP BY e.guild_id, e.fingerprint`, [hours]);
  const spaces = {};
  for (const r of list) if (r.id) spaces[r.id] = (spaces[r.id] || 0) + 1;
  return { n: new Set(list.map(r => r.f)).size, spaces };
}

module.exports = { list, one, handle, waiting, cleanRow, fill, idsIn, STATES };
