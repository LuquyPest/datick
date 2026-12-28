// Typical weeks of a shared planning (v22.3): some slots by day of the week, applied over a period. What
// will be written is shown first, day by day; the writing is refused when the planning changed since.
const crypto = require('crypto');
const SP = require('./sharedPlanning');
const Care = require('./planningCare');
const C = require('./calendars');
const { parseJsonField } = require('./jsonField');
const MAX_WEEKS = 20, MAX_LINES = 60, MAX_DAYS = 184;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/, DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

// A line: { day: 0 (Monday) … 6, start: 'HH:MM', end: 'HH:MM' (the next day when not after start), title, userId, skillId }
async function clean(db, planningId, input = {}) {
  const name = str(input.name, 80);
  if (!name) return { error: 'Nom de la semaine type requis' };
  const lines = Array.isArray(input.slots) ? input.slots : [];
  if (!lines.length) return { error: 'Ajoute au moins un créneau à la semaine' };
  if (lines.length > MAX_LINES) return { error: `${MAX_LINES} créneaux au plus dans une semaine type` };
  const people = await SP.peopleOf(db, planningId), known = new Set((await db('SELECT id FROM skills').catch(() => [])).map(s => s.id)), out = [];
  for (const l of lines) {
    const title = str(l?.title, 120), day = Number(l?.day), userId = l?.userId ? String(l.userId) : null, skillId = l?.skillId ? Number(l.skillId) : null;
    if (!title) return { error: 'Intitulé du créneau requis' };
    if (!Number.isInteger(day) || day < 0 || day > 6 || !HHMM.test(l.start) || !HHMM.test(l.end)) return { error: 'Jour ou heure d\'un créneau invalide' };
    if (userId && !people.includes(userId)) return { error: 'Cette personne ne fait pas partie du planning' };
    if (skillId && !known.has(skillId)) return { error: 'Compétence introuvable' };
    out.push({ day, start: l.start, end: l.end, title, userId, skillId });
  }
  return { value: { name, slots: out.sort((a, b) => a.day - b.day || (a.start < b.start ? -1 : 1)) } };
}
const shape = r => ({ id: r.id, name: r.name, slots: parseJsonField(r.slots, []) || [], version: Number(r.version) || 1, updatedAt: r.updated_at });
const list = async (db, planningId) => (await db('SELECT * FROM planning_weeks WHERE planning_id = ? ORDER BY name, id', [planningId])).map(shape);
async function save(db, planningId, id, input, actor) {
  const c = await clean(db, planningId, input);
  if (c.error) return c;
  const { name, slots } = c.value;
  if (id) {
    const [was] = await db('SELECT version FROM planning_weeks WHERE id = ? AND planning_id = ?', [id, planningId]);
    if (!was) return { error: 'Semaine type introuvable', status: 404 };
    if (input.version !== undefined && Number(input.version) !== Number(was.version)) return { error: 'Cette semaine type a été modifiée entre-temps', status: 409, conflict: { field: 'week', ...(await SP.lastBy(db, planningId)) } };
    await db('UPDATE planning_weeks SET name = ?, slots = ?, version = version + 1 WHERE id = ?', [name, JSON.stringify(slots), id]);
  } else {
    if (Number((await db('SELECT COUNT(*) AS n FROM planning_weeks WHERE planning_id = ?', [planningId]))[0].n) >= MAX_WEEKS) return { error: `${MAX_WEEKS} semaines types au plus` };
    id = (await db('INSERT INTO planning_weeks (planning_id, name, slots) VALUES (?, ?, ?)', [planningId, name, JSON.stringify(slots)])).insertId;
  }
  await SP.log(db, planningId, 'week_save', { name }, actor);
  return { ok: true, id };
}
async function remove(db, planningId, id, actor) {
  const [w] = await db('SELECT name FROM planning_weeks WHERE id = ? AND planning_id = ?', [id, planningId]);
  if (!w) return { error: 'Semaine type introuvable', status: 404 };
  await db('DELETE FROM planning_weeks WHERE id = ?', [id]);
  await SP.log(db, planningId, 'week_delete', { name: w.name }, actor);
  return { ok: true };
}

// What a week would write between two days (both included), in a time zone. already: the planning has a slot
// of the same name at the same time, whoever is on it: it is not written twice. why: as in « À régler ».
async function preview(db, planning, plannings, id, { from, to, tz: asked } = {}) {
  const [row] = await db('SELECT * FROM planning_weeks WHERE id = ? AND planning_id = ?', [id, planning.id]);
  if (!row) return { error: 'Semaine type introuvable', status: 404 };
  const tz = asked && C.validTz(asked) ? asked : 'Europe/Paris', first = Date.parse(`${from}T00:00:00Z`), last = Date.parse(`${to}T00:00:00Z`);
  if (!DATE.test(from) || !DATE.test(to) || Number.isNaN(first) || Number.isNaN(last) || last < first) return { error: 'Choisis le premier et le dernier jour' };
  if (last - first >= MAX_DAYS * 864e5) return { error: 'Six mois au plus à la fois' };
  const week = shape(row), now = Date.now(), items = [];
  for (let d = first; d <= last; d += 864e5) {
    const day = new Date(d), wd = (day.getUTCDay() + 6) % 7, [y, m, n] = [day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate()];
    for (const l of week.slots.filter(x => x.day === wd)) {
      const [ah, am] = l.start.split(':').map(Number), [bh, bm] = l.end.split(':').map(Number);
      const a = C.zoned(y, m, n, ah, am, tz), b = C.zoned(y, m, n + (l.end > l.start ? 0 : 1), bh, bm, tz);
      if (b > now) items.push({ title: l.title, userId: l.userId, skillId: l.skillId, startsAt: new Date(a), endsAt: new Date(b) });
    }
  }
  if (!items.length) return { value: { items: [], count: 0, already: 0, signature: 'vide', tz } };
  const ctx = await Care.context(db, plannings, { from: items[0].startsAt, to: items.at(-1).endsAt, tz });
  const names = new Map(ctx.people.get(planning.id).map(p => [p.id, p.name])), there = new Set(ctx.slots.filter(s => s.planningId === planning.id).map(s => `${s.title}|${+s.startsAt}|${+s.endsAt}`));
  // The new ones count too: two lines of the week can overlap, or go over the hours of a person
  const written = [];
  for (const i of items) {
    i.already = there.has(`${i.title}|${+i.startsAt}|${+i.endsAt}`);
    i.username = i.userId ? names.get(i.userId) || null : null;
    if (i.already) continue;
    const mine = i.userId ? [...ctx.of(i.userId), ...written.filter(w => w.userId === i.userId)] : [];
    const a = Care.monday(i.startsAt, tz), b = Care.monday(i.startsAt, tz, 1), long = s => (new Date(s.endsAt) - new Date(s.startsAt)) / 36e5;
    i.why = !i.userId ? null : !names.has(i.userId) ? 'gone' : ctx.away(i.userId, i) ? 'absent' : mine.some(s => +new Date(s.startsAt) < +i.endsAt && +new Date(s.endsAt) > +i.startsAt) ? 'busy' : !ctx.can(i.userId, i.skillId) ? 'skill'
      : planning.maxHours > 0 && mine.filter(s => (s.planningId ?? planning.id) === planning.id && +new Date(s.startsAt) >= a && +new Date(s.startsAt) < b).reduce((n, s) => n + long(s), long(i)) > planning.maxHours ? 'overload' : null;
    written.push(i);
  }
  const signature = crypto.createHash('sha256').update(JSON.stringify([week.version, items.map(i => [i.title, i.userId, i.skillId, +i.startsAt, +i.endsAt, i.already, i.why || null])])).digest('hex').slice(0, 24);
  return { name: week.name, value: { items, count: written.length, already: items.length - written.length, signature, tz } };
}
async function apply(db, planning, plannings, id, input, actor) {
  const p = await preview(db, planning, plannings, id, input);
  if (p.error) return p;
  const { items, count, signature, tz } = p.value;
  if (input.signature !== signature) return { error: 'Le planning a changé depuis l\'aperçu : regarde-le de nouveau', status: 409, conflict: { field: 'preview', preview: p.value } };
  if (!count) return { error: 'Rien à écrire sur cette période' };
  if (count > await SP.room(db, planning.id)) return { error: `${SP.MAX_SLOTS} créneaux au plus` };
  const batch = crypto.randomBytes(9).toString('hex'), changes = [];
  for (const i of items.filter(x => !x.already)) {
    // Someone who left the planning since the week was written: the slot is to be filled
    const userId = i.why === 'gone' ? null : i.userId;
    await SP.insertSlot(db, planning.id, { title: i.title, user_id: userId, skill_id: i.skillId, starts_at: i.startsAt, ends_at: i.endsAt, weekly: 0, until: null, tz }, actor, batch);
    if (userId) changes.push({ kind: 'given', slot: { ...i, userId, planning: planning.name } });
  }
  await SP.log(db, planning.id, 'week_apply', { name: p.name, n: count, from: input.from, to: input.to, batch }, actor);
  return { ok: true, count, changes };
}
// Takes back what a week wrote, except what was changed since
async function undo(db, planningId, batch, actor) {
  const [e] = /^[0-9a-f]{18}$/.test(String(batch)) ? await db("SELECT detail FROM planning_events WHERE planning_id = ? AND kind = 'week_apply' AND detail LIKE ?", [planningId, `%"${batch}"%`]) : [];
  const rows = e ? await db('SELECT s.*, p.name AS planning FROM planning_slots s JOIN shared_plannings p ON p.id = s.planning_id WHERE s.planning_id = ? AND s.batch = ? AND s.version = 1', [planningId, batch]) : [];
  if (!rows.length) return { error: 'Il ne reste rien à retirer', status: 404 };
  await db('DELETE FROM planning_slots WHERE id IN (?)', [rows.map(r => r.id)]);
  await SP.log(db, planningId, 'week_undo', { name: parseJsonField(e.detail, {})?.name, n: rows.length }, actor);
  return { ok: true, count: rows.length, changes: rows.filter(r => r.user_id && new Date(r.ends_at) > new Date()).map(r => ({ kind: 'removed', slot: { title: r.title, userId: r.user_id, planning: r.planning, startsAt: r.starts_at, endsAt: r.ends_at } })) };
}

module.exports = { list, save, remove, preview, apply, undo };
