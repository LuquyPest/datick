// Shared plannings and coverage (v8, conception/v8.md §3.3; v22.3, conception/v22-planning.md).
// - A shared planning (« Astreinte », « Permanence N1 »…) has members — people and teams — and
//   slots: a title, a time, the person on it, the skill it asks for, repeated every week or not.
//   Founders create them and choose their members; members fill the slots. A person's slots show
//   in their own planning and their iCal feed.
// - v22.3: one occurrence of a repeated slot can be skipped or have its own values (a row of
//   planning_slot_exceptions, by its number in the repetition); a slot changed by two people at the
//   same moment is refused to the second one (« version »); every change is kept (planning_events)
//   and told to the person concerned (utils/slotNotify.js).
// - Coverage: for a skill, a language, a team or a shared planning, how many of its people are
//   there each day (not absent). Zero is shown in red.
const C = require('./calendars');
const MAX_PLANNINGS = 50, MAX_SLOTS = 500, MAX_MEMBERS = 200, KEPT_EVENTS = 1000;
const WEEK = 7 * 864e5;
const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const pad = n => String(n).padStart(2, '0');

// ── Plannings ──
async function membersOf(db, id) {
  const rows = await db('SELECT kind, ref FROM shared_planning_members WHERE planning_id = ?', [id]).catch(() => []);
  return { userIds: rows.filter(r => r.kind === 'user').map(r => r.ref), teamIds: rows.filter(r => r.kind === 'team').map(r => Number(r.ref)) };
}
// Everyone in it: its people and the members of its teams
async function peopleOf(db, id) {
  const { userIds, teamIds } = await membersOf(db, id);
  const viaTeams = teamIds.length ? (await db('SELECT user_id FROM team_members WHERE team_id IN (?)', [teamIds])).map(r => String(r.user_id)) : [];
  return [...new Set([...userIds, ...viaTeams])];
}
async function isMember(db, id, userId) { return (await peopleOf(db, id)).includes(String(userId)); }
const shape = (p, m) => ({ id: p.id, name: p.name, description: p.description || '', userIds: m.userIds, teamIds: m.teamIds,
  cover: p.cover || 'none', calendarId: p.calendar_id || null, maxHours: Number(p.max_hours ?? 40), version: Number(p.version) || 1 });
async function list(db, { userId, all = false }) {
  const rows = await db('SELECT * FROM shared_plannings ORDER BY name').catch(() => []);
  const out = [];
  for (const p of rows) {
    if (!all && !(await isMember(db, p.id, userId))) continue;
    out.push(shape(p, await membersOf(db, p.id)));
  }
  return out;
}
// The ones who can be given a slot, by name
async function staffOf(db, id) {
  const people = await peopleOf(db, id);
  return people.length ? (await db("SELECT user_id, username FROM dashboard_users WHERE user_id IN (?) AND role IN ('support', 'fondateur') ORDER BY username", [people])).map(u => ({ id: String(u.user_id), name: u.username || String(u.user_id) })) : [];
}
// The fields not given keep their value
async function save(db, id, input = {}, actor = null) {
  const [was] = id ? await db('SELECT * FROM shared_plannings WHERE id = ?', [id]) : [];
  if (id && !was) return { error: 'Planning introuvable', status: 404 };
  const name = str(input.name, 80);
  if (!name) return { error: 'Nom du planning requis' };
  const description = str(input.description, 300) || null;
  const userIds = [...new Set((Array.isArray(input.userIds) ? input.userIds : []).map(String).filter(u => /^[\w:-]{1,32}$/.test(u)))];
  const teamIds = [...new Set((Array.isArray(input.teamIds) ? input.teamIds : []).map(Number).filter(n => n > 0))];
  if (userIds.length + teamIds.length > MAX_MEMBERS) return { error: `${MAX_MEMBERS} membres au plus` };
  if (userIds.length && (await db("SELECT COUNT(*) AS n FROM dashboard_users WHERE user_id IN (?) AND role IN ('support', 'fondateur')", [userIds]))[0].n < userIds.length) return { error: 'Seul le staff peut être membre' };
  if (teamIds.length && (await db('SELECT COUNT(*) AS n FROM teams WHERE id IN (?)', [teamIds]))[0].n < teamIds.length) return { error: 'Équipe introuvable' };
  const cover = input.cover === undefined ? was?.cover || 'none' : input.cover;
  if (!['none', 'space', 'calendar'].includes(cover)) return { error: 'Heures à couvrir inconnues' };
  const calendarId = cover === 'calendar' ? Number(input.calendarId === undefined ? was?.calendar_id : input.calendarId) || null : null;
  if (cover === 'calendar' && !(await C.calendarOf(db, calendarId))) return { error: 'Calendrier introuvable' };
  const maxHours = input.maxHours === undefined ? Number(was?.max_hours ?? 40) : Number(input.maxHours);
  if (!Number.isInteger(maxHours) || maxHours < 0 || maxHours > 168) return { error: 'Heures par semaine : de 0 à 168' };
  if (id) {
    if (input.version !== undefined && Number(input.version) !== Number(was.version)) return { error: 'Ce planning a été modifié entre-temps', status: 409, conflict: { field: 'planning', ...(await lastBy(db, id)) } };
    await db('UPDATE shared_plannings SET name = ?, description = ?, cover = ?, calendar_id = ?, max_hours = ?, version = version + 1 WHERE id = ?', [name, description, cover, calendarId, maxHours, id]);
  } else {
    if (Number((await db('SELECT COUNT(*) AS n FROM shared_plannings'))[0].n) >= MAX_PLANNINGS) return { error: `${MAX_PLANNINGS} plannings communs au plus` };
    id = (await db('INSERT INTO shared_plannings (name, description, cover, calendar_id, max_hours) VALUES (?, ?, ?, ?, ?)', [name, description, cover, calendarId, maxHours])).insertId;
  }
  await db('DELETE FROM shared_planning_members WHERE planning_id = ?', [id]);
  for (const u of userIds) await db("INSERT INTO shared_planning_members (planning_id, kind, ref) VALUES (?, 'user', ?)", [id, u]);
  for (const t of teamIds) await db("INSERT INTO shared_planning_members (planning_id, kind, ref) VALUES (?, 'team', ?)", [id, String(t)]);
  await log(db, id, was ? 'planning_edit' : 'planning_create', { name, ...(was && was.name !== name ? { was: was.name } : {}) }, actor);
  return { ok: true, id };
}
// → { ok, name, changes }: the slots to come that people lose
async function remove(db, id) {
  const [p] = await db('SELECT name FROM shared_plannings WHERE id = ?', [id]);
  if (!p) return { error: 'Planning introuvable', status: 404 };
  const now = new Date(), changes = (await slots(db, { planningId: id, from: now, to: new Date(now.getTime() + 60 * 864e5) })).filter(s => s.userId).map(s => ({ kind: 'removed', slot: s }));
  await db('DELETE FROM shared_plannings WHERE id = ?', [id]);
  return { ok: true, name: p.name, changes };
}

// ── History (v22.3): read by those who see the planning. Never an absence nor its reason ──
async function log(db, planningId, kind, detail, actor, slotId = null) {
  const { insertId } = await db('INSERT INTO planning_events (planning_id, slot_id, kind, detail, by_id, by_tag) VALUES (?, ?, ?, ?, ?, ?)',
    [planningId, slotId, kind, JSON.stringify(detail || {}), actor?.id ? String(actor.id).slice(0, 80) : null, actor?.username || actor?.tag ? String(actor.username || actor.tag).slice(0, 100) : null]);
  if (insertId % 100 === 0) {
    const [edge] = await db(`SELECT id FROM planning_events WHERE planning_id = ? ORDER BY id DESC LIMIT 1 OFFSET ${KEPT_EVENTS}`, [planningId]);
    if (edge) await db('DELETE FROM planning_events WHERE planning_id = ? AND id <= ?', [planningId, edge.id]);
  }
}
async function lastBy(db, planningId, slotId = null) {
  const [e] = await db(`SELECT by_tag, created_at FROM planning_events WHERE planning_id = ? ${slotId ? 'AND slot_id = ?' : ''} ORDER BY id DESC LIMIT 1`, [planningId, ...(slotId ? [slotId] : [])]).catch(() => []);
  return { by: e?.by_tag || null, at: e?.created_at || null };
}
async function history(db, planningId, { before = 0, limit = 50 } = {}) {
  const rows = await db(`SELECT * FROM planning_events WHERE planning_id = ? ${before > 0 ? 'AND id < ?' : ''} ORDER BY id DESC LIMIT ${limit + 1}`, [planningId, ...(before > 0 ? [before] : [])]);
  const { parseJsonField } = require('./jsonField');
  const items = rows.slice(0, limit).map(r => ({ id: r.id, kind: r.kind, detail: parseJsonField(r.detail, {}) || {}, by: r.by_tag, at: r.created_at }));
  // An applied week can be taken back while something of it is still there
  const batches = items.filter(i => i.kind === 'week_apply').map(i => i.detail.batch).filter(Boolean);
  const left = new Map(batches.length ? (await db('SELECT batch, COUNT(*) AS n FROM planning_slots WHERE planning_id = ? AND batch IN (?) AND version = 1 GROUP BY batch', [planningId, batches])).map(r => [r.batch, Number(r.n)]) : []);
  return { items: items.map(i => (i.kind === 'week_apply' ? { ...i, left: left.get(i.detail.batch) || 0 } : i)), more: rows.length > limit };
}

// ── Occurrences ──
// DATE column: a Date at local midnight (mysql2), or a string; the slot repeats through that whole day
const untilOf = s => (s.until instanceof Date ? `${s.until.getFullYear()}-${pad(s.until.getMonth() + 1)}-${pad(s.until.getDate())}` : s.until ? String(s.until).slice(0, 10) : null);
function untilMs(s) {
  const day = untilOf(s);
  if (!day) return Infinity;
  if (!s.tz) return new Date(`${day}T23:59:59`).getTime();
  const [y, m, d] = day.split('-').map(Number);
  return C.zoned(y, m, d + 1, 0, 0, s.tz) - 1;
}
// The k-th time of a slot, at the same wall-clock time in its time zone (summer time included)
function timesOf(s, k) {
  const start = new Date(s.starts_at).getTime(), end = new Date(s.ends_at).getTime();
  if (!k || !s.tz) return [start + k * WEEK, end + k * WEEK];
  return [start, end].map(ms => { const p = C.parts(ms, s.tz); return C.zoned(p.y, p.m, p.d + 7 * k, p.h, p.mi, s.tz); });
}
const isWeekly = s => !!Number(s.weekly);
const exists = (s, k) => Number.isInteger(k) && k >= 0 && (isWeekly(s) ? timesOf(s, k)[0] <= untilMs(s) : k === 0);
const dayOf = (ms, tz) => { if (tz) { const p = C.parts(ms, tz); return `${p.y}-${pad(p.m)}-${pad(p.d)}`; } const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const shapeSlot = (s, k, start, end, own = null) => {
  const v = own || s;
  return { id: s.id, key: `${s.id}:${k}`, occurrence: k, planningId: s.planning_id, planning: s.planning, title: v.title, userId: v.user_id, username: v.username || null, skillId: v.skill_id, skill: v.skill || null,
    startsAt: new Date(start), endsAt: new Date(end), weekly: isWeekly(s), until: untilOf(s), version: Number(s.version) || 1, ...(own ? { changed: true } : {}) };
};
const EXCEPTIONS = 'SELECT e.*, u.username, k.name AS skill FROM planning_slot_exceptions e LEFT JOIN dashboard_users u ON u.user_id = e.user_id LEFT JOIN skills k ON k.id = e.skill_id';
const SLOTS = `SELECT s.*, p.name AS planning, u.username, k.name AS skill FROM planning_slots s JOIN shared_plannings p ON p.id = s.planning_id
    LEFT JOIN dashboard_users u ON u.user_id = s.user_id LEFT JOIN skills k ON k.id = s.skill_id`;

// Occurrences between from and to: of a planning, of several, or of some people (in any planning)
async function slots(db, { planningId = null, planningIds = null, userIds = null, from, to }) {
  const plannings = planningId ? [planningId] : planningIds;
  if (plannings ? !plannings.length : !userIds?.length) return [];
  const mine = plannings ? 's.planning_id IN (?)' : '(s.user_id IN (?) OR EXISTS (SELECT 1 FROM planning_slot_exceptions x WHERE x.slot_id = s.id AND x.skipped = 0 AND x.user_id IN (?)))';
  const params = plannings ? [plannings] : [userIds, userIds];
  // One occurrence can have been moved away from the time of its slot: found by its own time
  const rows = await db(`${SLOTS} WHERE ${mine} AND ((s.starts_at < ? AND (s.weekly = 1 OR s.ends_at > ?))
      OR EXISTS (SELECT 1 FROM planning_slot_exceptions y WHERE y.slot_id = s.id AND y.skipped = 0 AND y.starts_at < ? AND y.ends_at > ?)) ORDER BY s.starts_at LIMIT 2000`, [...params, to, from, to, from]).catch(() => []);
  const own = new Map(), who = userIds && !plannings ? new Set(userIds.map(String)) : null;
  if (rows.some(isWeekly)) for (const e of await db(`${EXCEPTIONS} WHERE e.slot_id IN (?)`, [rows.map(r => r.id)])) { if (!own.has(e.slot_id)) own.set(e.slot_id, new Map()); own.get(e.slot_id).set(e.occurrence, e); }
  const out = [], a0 = from.getTime(), b0 = to.getTime();
  for (const s of rows) {
    const mineToo = !who || who.has(String(s.user_id)), special = own.get(s.id);
    for (const [k, e] of special || []) if (!Number(e.skipped) && (!who || who.has(String(e.user_id))) && new Date(e.starts_at).getTime() < b0 && new Date(e.ends_at).getTime() > a0) out.push(shapeSlot(s, k, e.starts_at, e.ends_at, e));
    if (!mineToo) continue;
    const start = new Date(s.starts_at).getTime(), len = new Date(s.ends_at).getTime() - start, last = untilMs(s);
    // One more on each side: a change of time moves an occurrence by an hour
    for (let k = isWeekly(s) ? Math.max(0, Math.floor((a0 - len - start) / WEEK) - 1) : 0; ; k++) {
      const [a, b] = timesOf(s, k);
      if (a >= b0 || a > last || (!isWeekly(s) && k > 0)) break;
      if (b > a0 && !special?.has(k)) out.push(shapeSlot(s, k, a, b));
      if (out.length > 3000) return out;
    }
  }
  return out.sort((x, y) => x.startsAt - y.startsAt);
}
// One occurrence as it is now, or null (skipped, past the end of the repetition)
async function occurrenceOf(db, planningId, slotId, k = 0) {
  const [s] = await db(`${SLOTS} WHERE s.id = ? AND s.planning_id = ?`, [slotId, planningId]);
  if (!s || !exists(s, k)) return { slot: s || null, now: null };
  const [e] = await db(`${EXCEPTIONS} WHERE e.slot_id = ? AND e.occurrence = ?`, [slotId, k]);
  if (e) return { slot: s, now: Number(e.skipped) ? null : shapeSlot(s, k, e.starts_at, e.ends_at, e) };
  return { slot: s, now: shapeSlot(s, k, ...timesOf(s, k)) };
}
// The repeated slots of a planning, with the occurrences skipped or changed that are still to come
async function repeated(db, planningId, now = Date.now()) {
  const rows = (await db(`${SLOTS} WHERE s.planning_id = ? AND s.weekly = 1 ORDER BY s.starts_at`, [planningId])).filter(s => untilMs(s) > now);
  const all = rows.length ? await db(`${EXCEPTIONS} WHERE e.slot_id IN (?) ORDER BY e.occurrence`, [rows.map(r => r.id)]) : [];
  return rows.map(s => {
    const special = new Set(all.filter(e => e.slot_id === s.id).map(e => e.occurrence));
    let first = Math.max(0, Math.ceil((now - new Date(s.ends_at).getTime()) / WEEK));
    while (special.has(first) && exists(s, first + 1)) first++;
    return { ...shapeSlot(s, first, ...timesOf(s, first)), exceptions: all.filter(e => e.slot_id === s.id && timesOf(s, e.occurrence)[1] > now)
      .map(e => ({ occurrence: e.occurrence, skipped: !!Number(e.skipped), at: new Date(timesOf(s, e.occurrence)[0]), startsAt: e.starts_at, endsAt: e.ends_at, username: e.username || null, userId: e.user_id })) };
  });
}

// ── Slots ──
async function cleanSlot(db, planningId, input) {
  const title = str(input.title, 120);
  if (!title) return { error: 'Intitulé du créneau requis' };
  const startsAt = new Date(input.startsAt), endsAt = new Date(input.endsAt);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || endsAt <= startsAt) return { error: 'Début et fin du créneau requis, la fin après le début' };
  if (endsAt - startsAt > 7 * 864e5) return { error: 'Un créneau dure une semaine au plus' };
  const userId = input.userId ? String(input.userId) : null;
  if (userId && !(await peopleOf(db, planningId)).includes(userId)) return { error: 'Cette personne ne fait pas partie du planning' };
  const skillId = input.skillId ? Number(input.skillId) : null;
  if (skillId && !(await db('SELECT 1 FROM skills WHERE id = ?', [skillId])).length) return { error: 'Compétence introuvable' };
  const until = input.weekly && input.until ? String(input.until).slice(0, 10) : null;
  if (until && !/^\d{4}-\d{2}-\d{2}$/.test(until)) return { error: 'Date de fin de répétition invalide' };
  const tz = input.tz && C.validTz(input.tz) ? input.tz : null;
  return { value: { title, user_id: userId, skill_id: skillId, starts_at: startsAt, ends_at: endsAt, weekly: input.weekly ? 1 : 0, until, tz } };
}
const INSERT = 'INSERT INTO planning_slots (planning_id, title, user_id, skill_id, starts_at, ends_at, weekly, until, tz, batch, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';
const insertSlot = async (db, planningId, v, actor, batch = null) => (await db(INSERT, [planningId, v.title, v.user_id, v.skill_id, v.starts_at, v.ends_at, v.weekly, v.until, v.tz, batch, actor?.id || null])).insertId;
// Those that are over do not count: a planning filled for years is never full
const room = async (db, planningId) => MAX_SLOTS - Number((await db('SELECT COUNT(*) AS n FROM planning_slots WHERE planning_id = ? AND ends_at > NOW() AND weekly = 0 OR planning_id = ? AND weekly = 1 AND (until IS NULL OR until >= CURDATE())', [planningId, planningId]))[0].n);
const said = o => ({ title: o.title, at: o.startsAt, end: o.endsAt, who: o.username, weekly: o.weekly });
// What a person is told: their slot given, moved or taken back — nothing about what is over
function told(before, after, now = Date.now()) {
  const on = o => o && o.userId && (new Date(o.endsAt).getTime() > now || (o.lasts ?? 0) > now);
  if (before?.userId && after?.userId && String(before.userId) === String(after.userId)) {
    return on(after) && (+new Date(before.startsAt) !== +new Date(after.startsAt) || +new Date(before.endsAt) !== +new Date(after.endsAt)) ? [{ kind: 'moved', slot: after, before }] : [];
  }
  return [...(on(before) ? [{ kind: 'removed', slot: before }] : []), ...(on(after) ? [{ kind: 'given', slot: after }] : [])];
}
const lasting = (o, s) => ({ ...o, lasts: isWeekly(s) ? untilMs(s) : 0 });

// input.occurrence and input.scope, for a repeated slot: « one » (this time only), « next » (from this time on),
// « all ». The time given is the one of the occurrence shown: « all » moves the whole repetition by as much.
// The fields not given keep their value; input.version: the one the page shows (409 when it is no longer).
async function saveSlot(db, planningId, slotId, input = {}, actor) {
  if (!(await db('SELECT 1 FROM shared_plannings WHERE id = ?', [planningId])).length) return { error: 'Planning introuvable', status: 404 };
  if (!slotId) {
    const c = await cleanSlot(db, planningId, input);
    if (c.error) return c;
    if (await room(db, planningId) <= 0) return { error: `${MAX_SLOTS} créneaux au plus` };
    const id = await insertSlot(db, planningId, c.value, actor), { slot, now } = await occurrenceOf(db, planningId, id);
    await log(db, planningId, 'slot_add', said(now), actor, id);
    return { ok: true, id, changes: told(null, lasting(now, slot)) };
  }
  const k = Number(input.occurrence) || 0, found = await occurrenceOf(db, planningId, slotId, k), { slot } = found;
  // The whole repetition can be changed from a time that was skipped
  const now = found.now || (slot && isWeekly(slot) && !['one', 'next'].includes(input.scope) && exists(slot, k) ? shapeSlot(slot, k, ...timesOf(slot, k)) : null);
  if (!slot || !now) return { error: 'Créneau introuvable', status: 404 };
  if (input.version !== undefined && Number(input.version) !== Number(slot.version)) return { error: 'Ce créneau a été modifié entre-temps', status: 409, conflict: { field: 'slot', current: now, ...(await lastBy(db, planningId, slotId)) } };
  const scope = isWeekly(slot) && ['one', 'next'].includes(input.scope) ? (input.scope === 'next' && k === 0 ? 'all' : input.scope) : 'all';
  const kept = Object.fromEntries(['title', 'userId', 'skillId', 'startsAt', 'endsAt', 'weekly', 'until'].map(f => [f, input[f] === undefined ? now[f] : input[f]]));
  // Someone who left the planning keeps the slots they have: only a new person is checked
  const same = String(kept.userId || '') === String(now.userId || '');
  const c = await cleanSlot(db, planningId, { ...kept, tz: input.tz || slot.tz, userId: same ? null : kept.userId });
  if (c.error) return c;
  const v = { ...c.value, ...(same ? { user_id: now.userId } : {}) };
  let id = slotId, before = now;
  if (scope === 'one') {
    await db(`INSERT INTO planning_slot_exceptions (slot_id, occurrence, skipped, title, user_id, skill_id, starts_at, ends_at) VALUES (?, ?, 0, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE skipped = 0, title = VALUES(title), user_id = VALUES(user_id), skill_id = VALUES(skill_id), starts_at = VALUES(starts_at), ends_at = VALUES(ends_at)`, [slotId, k, v.title, v.user_id, v.skill_id, v.starts_at, v.ends_at]);
    await db('UPDATE planning_slots SET version = version + 1 WHERE id = ?', [slotId]);
  } else if (scope === 'next') {
    if (v.until && dayOf(v.starts_at.getTime(), v.tz) > v.until) return { error: 'La répétition s\'arrête avant ce créneau' };
    id = await insertSlot(db, planningId, { ...v, weekly: 1 }, actor);
    await db('UPDATE planning_slot_exceptions SET slot_id = ?, occurrence = occurrence - ? WHERE slot_id = ? AND occurrence > ?', [id, k, slotId, k]);
    await cut(db, slot, k);
  } else {
    // The whole repetition moves by as much as the occurrence shown was moved
    const [a, b] = timesOf(slot, k), shift = isWeekly(slot) && v.weekly && k > 0;
    const start = shift ? new Date(new Date(slot.starts_at).getTime() + (v.starts_at.getTime() - a)) : v.starts_at, end = shift ? new Date(new Date(slot.ends_at).getTime() + (v.ends_at.getTime() - b)) : v.ends_at;
    if (v.weekly && v.until && dayOf(start.getTime(), v.tz) > v.until) return { error: 'La répétition s\'arrête avant ce créneau' };
    const weeks = Math.round((start.getTime() - new Date(slot.starts_at).getTime()) / WEEK);
    await db('DELETE FROM planning_slot_exceptions WHERE slot_id = ? AND (occurrence = ? OR occurrence < ? OR ? = 0)', [slotId, k, weeks, v.weekly]);
    if (weeks) await db(`UPDATE planning_slot_exceptions SET occurrence = occurrence - ? WHERE slot_id = ? ORDER BY occurrence ${weeks > 0 ? 'ASC' : 'DESC'}`, [weeks, slotId]);
    await db('UPDATE planning_slots SET title = ?, user_id = ?, skill_id = ?, starts_at = ?, ends_at = ?, weekly = ?, until = ?, tz = ?, version = version + 1 WHERE id = ?', [v.title, v.user_id, v.skill_id, start, end, v.weekly, v.until, v.tz, slotId]);
    if (isWeekly(slot)) before = shapeSlot(slot, k, a, b); // the person of the repetition, not the one of this occurrence
  }
  const at = scope === 'one' || (scope === 'all' && v.weekly) ? k : 0;
  const { slot: s2, now: after } = await occurrenceOf(db, planningId, id, at);
  const shown = after || now;
  await log(db, planningId, 'slot_edit', { ...said(shown), scope: isWeekly(slot) ? scope : null, was: said(now) }, actor, id);
  return { ok: true, id, occurrence: at, changes: scope === 'one' ? told(now, shown) : told(lasting(before, slot), lasting(shown, s2)) };
}
// The repetition stops before its k-th time
async function cut(db, slot, k) {
  await db('DELETE FROM planning_slot_exceptions WHERE slot_id = ? AND occurrence >= ?', [slot.id, k]);
  await db('UPDATE planning_slots SET until = ?, version = version + 1 WHERE id = ?', [dayOf(timesOf(slot, k - 1)[0], slot.tz), slot.id]);
}
async function deleteSlot(db, planningId, slotId, { occurrence, scope: asked, version } = {}, actor = null) {
  const k = Number(occurrence) || 0, { slot, now } = await occurrenceOf(db, planningId, slotId, k);
  const scope = slot && isWeekly(slot) && ['one', 'next'].includes(asked) ? (asked === 'next' && k === 0 ? 'all' : asked) : 'all';
  if (!slot || (!now && scope !== 'all')) return { error: 'Créneau introuvable', status: 404 };
  if (version !== undefined && Number(version) !== Number(slot.version)) return { error: 'Ce créneau a été modifié entre-temps', status: 409, conflict: { field: 'slot', current: now, ...(await lastBy(db, planningId, slotId)) } };
  const line = now || shapeSlot(slot, k, ...timesOf(slot, k));
  // Those who had one occurrence of it lose it too
  const others = scope === 'one' ? [] : (await db(`${EXCEPTIONS} WHERE e.slot_id = ? AND e.occurrence >= ? AND e.skipped = 0 AND e.ends_at > NOW() AND e.user_id IS NOT NULL`, [slotId, scope === 'next' ? k + 1 : 0]))
    .filter(e => String(e.user_id) !== String(slot.user_id || '') && e.occurrence !== k).map(e => ({ kind: 'removed', slot: shapeSlot(slot, e.occurrence, e.starts_at, e.ends_at, e) }));
  if (scope === 'one') {
    await db('INSERT INTO planning_slot_exceptions (slot_id, occurrence, skipped) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE skipped = 1, title = NULL, user_id = NULL, skill_id = NULL, starts_at = NULL, ends_at = NULL', [slotId, k]);
    await db('UPDATE planning_slots SET version = version + 1 WHERE id = ?', [slotId]);
  } else if (scope === 'next') await cut(db, slot, k);
  else await db('DELETE FROM planning_slots WHERE id = ?', [slotId]);
  await log(db, planningId, scope === 'one' ? 'slot_skip' : 'slot_delete', { ...said(line), scope: isWeekly(slot) ? scope : null }, actor, slotId);
  return { ok: true, changes: [...told(scope === 'one' ? line : lasting(line, slot), null), ...others] };
}
// One occurrence skipped or changed comes back as the repetition says
async function restoreOccurrence(db, planningId, slotId, k, actor) {
  const [s] = await db(`${SLOTS} WHERE s.id = ? AND s.planning_id = ?`, [slotId, planningId]);
  const was = s ? (await occurrenceOf(db, planningId, slotId, k)).now : null;
  const r = s ? await db('DELETE FROM planning_slot_exceptions WHERE slot_id = ? AND occurrence = ?', [slotId, k]) : null;
  if (!r?.affectedRows) return { error: 'Créneau introuvable', status: 404 };
  await db('UPDATE planning_slots SET version = version + 1 WHERE id = ?', [slotId]);
  const { now } = await occurrenceOf(db, planningId, slotId, k);
  if (now) await log(db, planningId, 'slot_restore', said(now), actor, slotId);
  return { ok: true, changes: told(was, now) };
}

// ── Coverage ──
async function holders(db, { skillId, lang }) {
  if (skillId) return (await db("SELECT ss.user_id FROM staff_skills ss JOIN dashboard_users u ON u.user_id = ss.user_id WHERE ss.skill_id = ? AND u.role IN ('support', 'fondateur')", [skillId])).map(r => String(r.user_id));
  if (lang) return (await db("SELECT user_id FROM dashboard_users WHERE role IN ('support', 'fondateur') AND FIND_IN_SET(?, languages)", [lang])).map(r => String(r.user_id));
  return [];
}
// [{ day: 'YYYY-MM-DD', present, total, absent: [names] }] for each day of the period
async function coverage(db, userIds, from, to) {
  const ids = userIds.length ? userIds : ['-'];
  const abs = await db('SELECT a.user_id, u.username, a.starts_at, a.ends_at FROM staff_absences a LEFT JOIN dashboard_users u ON u.user_id = a.user_id WHERE a.user_id IN (?) AND a.starts_at < ? AND a.ends_at > ?', [ids, to, from]).catch(() => []);
  const out = [];
  for (let d = new Date(from); d < to; d = new Date(d.getTime() + 864e5)) {
    const end = new Date(d.getTime() + 864e5);
    const away = abs.filter(a => new Date(a.starts_at) < end && new Date(a.ends_at) > d);
    const awayIds = new Set(away.map(a => String(a.user_id)));
    out.push({ day: d.toISOString(), total: userIds.length, present: userIds.filter(u => !awayIds.has(u)).length, absent: [...new Set(away.map(a => a.username || a.user_id))] });
  }
  return out;
}

module.exports = { WEEK, MAX_SLOTS, list, save, remove, membersOf, peopleOf, staffOf, isMember, log, lastBy, history, cleanSlot, insertSlot, room, saveSlot, deleteSlot, restoreOccurrence, occurrenceOf, repeated, slots, told, holders, coverage };
