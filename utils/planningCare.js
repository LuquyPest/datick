// « À régler » of the shared plannings (v22.3, conception/v22-planning.md): what does not hold in the days
// to come, and who could take each slot. Everything is computed from the plannings the reader sees: a slot
// of another planning is neither told nor hinted at. An absence is said, never its reason.
//   open       nobody is on the slot
//   gone       the person on it is no longer in the planning
//   absent     they are absent during part of it
//   overlap    they have another slot at the same time
//   skill      the slot asks for a skill they do not have
//   uncovered  an hour the planning must cover, without any slot (planning.cover)
//   overload   more hours in the week, Monday to Sunday, than planning.maxHours
const SP = require('./sharedPlanning');
const C = require('./calendars');
const KINDS = ['open', 'gone', 'absent', 'overlap', 'skill', 'uncovered', 'overload'];
const DAY = 864e5, MAX_ISSUES = 200, MIN_GAP = 15 * 6e4;
const ms = d => new Date(d).getTime();
const cross = (a, b) => ms(a.startsAt) < ms(b.endsAt) && ms(a.endsAt) > ms(b.startsAt);
const hours = s => (ms(s.endsAt) - ms(s.startsAt)) / 36e5;
const round = h => Math.round(h * 10) / 10;

// The Monday 00:00 of the week holding an instant, and the one n weeks later, in a time zone
function monday(at, tz, n = 0) {
  const p = C.parts(ms(at), tz);
  return C.zoned(p.y, p.m, p.d - ((p.wd + 6) % 7) + 7 * n, 0, 0, tz);
}
// The hours a planning must cover: null, or the calendar
async function coverOf(db, p) {
  if (p.cover === 'none') return null;
  let id = p.calendarId;
  if (p.cover === 'space') id = (await db('SELECT calendar_id FROM guild_config WHERE id = 1').catch(() => []))[0]?.calendar_id;
  return C.calendarOf(db, id);
}

// Everything read once for some plannings, over whole weeks
async function context(db, plannings, { from, to, tz }) {
  const start = new Date(monday(from, tz)), end = new Date(Math.max(monday(to, tz, 1), ms(to)));
  const people = new Map();
  for (const p of plannings) people.set(p.id, await SP.staffOf(db, p.id));
  const slots = await SP.slots(db, { planningIds: plannings.map(p => p.id), from: start, to: end });
  const ids = [...new Set([...[...people.values()].flat().map(x => x.id), ...slots.map(s => s.userId).filter(Boolean).map(String)])];
  const [absences, skills] = ids.length ? await Promise.all([
    db('SELECT user_id, starts_at, ends_at FROM staff_absences WHERE user_id IN (?) AND starts_at < ? AND ends_at > ?', [ids, end, start]).catch(() => []),
    db('SELECT user_id, skill_id FROM staff_skills WHERE user_id IN (?)', [ids]).catch(() => []),
  ]) : [[], []];
  const away = new Map(), has = new Set(skills.map(s => `${s.user_id}:${s.skill_id}`)), taken = new Map();
  for (const a of absences) { const k = String(a.user_id); if (!away.has(k)) away.set(k, []); away.get(k).push({ startsAt: a.starts_at, endsAt: a.ends_at }); }
  for (const s of slots) if (s.userId) { const k = String(s.userId); if (!taken.has(k)) taken.set(k, []); taken.get(k).push(s); }
  const ctx = { tz, people, slots, away: (uid, s) => (away.get(uid) || []).find(a => cross(a, s)), can: (uid, skillId) => !skillId || has.has(`${uid}:${skillId}`), of: uid => taken.get(uid) || [] };
  ctx.week = (uid, planningId, at) => { const a = monday(at, tz), b = monday(at, tz, 1); return ctx.of(uid).filter(s => s.planningId === planningId && ms(s.startsAt) >= a && ms(s.startsAt) < b); };
  return ctx;
}
// Who could take this time: those who can first, the least busy of the week before the others.
// why: null (they can) | absent | busy | skill | overload
function candidates(ctx, planning, slot, except = null) {
  const long = hours(slot);
  return ctx.people.get(planning.id).filter(p => p.id !== String(except || '')).map(p => {
    const week = ctx.week(p.id, planning.id, slot.startsAt).filter(s => s.key !== slot.key).reduce((n, s) => n + hours(s), 0);
    const why = ctx.away(p.id, slot) ? 'absent' : ctx.of(p.id).some(s => s.key !== slot.key && cross(s, slot)) ? 'busy' : !ctx.can(p.id, slot.skillId) ? 'skill'
      : planning.maxHours > 0 && week + long > planning.maxHours ? 'overload' : null;
    return { id: p.id, name: p.name, hours: round(week), why };
  }).sort((a, b) => !!a.why - !!b.why || a.hours - b.hours || a.name.localeCompare(b.name));
}

async function attention(db, plannings, { from, to, tz, only = null }) {
  const ctx = await context(db, plannings, { from, to, tz }), byId = new Map(plannings.map(p => [p.id, p])), now = Date.now();
  const issues = [], shown = p => !only || p.id === only;
  const add = (kind, planning, slot, o = {}) => issues.push({ id: `${kind}:${planning.id}:${slot.key || slot.startsAt}${o.other?.key ? `:${o.other.key}` : ''}`, kind, planningId: planning.id, planning: planning.name, slot, ...o });
  const coming = ctx.slots.filter(s => ms(s.endsAt) > Math.max(ms(from), now) && ms(s.startsAt) < ms(to));
  for (const s of coming) {
    const p = byId.get(s.planningId), uid = s.userId ? String(s.userId) : null;
    if (uid) for (const o of ctx.of(uid)) if (o.key !== s.key && cross(o, s) && (ms(o.startsAt) < ms(s.startsAt) || (ms(o.startsAt) === ms(s.startsAt) && o.key < s.key)) && ms(o.endsAt) > now && (shown(p) || o.planningId === only)) {
      add('overlap', p, s, { other: { key: o.key, title: o.title, planning: o.planning, startsAt: o.startsAt, endsAt: o.endsAt } });
    }
    if (!shown(p)) continue;
    if (!uid) { add('open', p, s); continue; }
    if (!ctx.people.get(p.id).some(x => x.id === uid)) add('gone', p, s);
    const a = ctx.away(uid, s);
    if (a) add('absent', p, s, { away: a });
    if (!ctx.can(uid, s.skillId)) add('skill', p, s);
  }
  for (const p of plannings.filter(shown)) {
    // Hours to cover without any slot: a slot nobody can hold is already told above
    const cal = await coverOf(db, p), k = cal && C.asCal(cal);
    if (k && C.hasHours(k)) {
      const own = ctx.slots.filter(s => s.planningId === p.id).map(s => [ms(s.startsAt), ms(s.endsAt)]).sort((a, b) => a[0] - b[0]);
      for (const [a, b] of C.openRanges(k, Math.max(ms(from), now), Math.ceil((ms(to) - ms(from)) / DAY) + 2)) {
        if (a >= ms(to)) break;
        const holes = []; let at = a;
        for (const [x, y] of own) { if (y <= at) continue; if (x >= b) break; if (x > at) holes.push([at, x]); at = Math.max(at, y); }
        if (at < b) holes.push([at, b]);
        for (const [x, y] of holes) if (y - x >= MIN_GAP) add('uncovered', p, { startsAt: new Date(x), endsAt: new Date(y), title: p.name, skillId: null });
      }
    }
    if (p.maxHours > 0) for (const person of ctx.people.get(p.id)) {
      const weeks = new Map();
      for (const s of ctx.of(person.id)) if (s.planningId === p.id) { const w = monday(s.startsAt, tz); if (!weeks.has(w)) weeks.set(w, []); weeks.get(w).push(s); }
      for (const [w, l] of weeks) {
        const total = l.reduce((n, s) => n + hours(s), 0);
        if (total <= p.maxHours) continue;
        // The slot to give away: the one that goes over, or the next one still to come
        let n = 0; const over = [...l].sort((a, b) => ms(a.startsAt) - ms(b.startsAt)).filter(s => { n += hours(s); return n > p.maxHours && ms(s.startsAt) > now && ms(s.startsAt) < ms(to); });
        if (over.length) add('overload', p, over[0], { hours: round(total), max: p.maxHours, week: new Date(w) });
      }
    }
  }
  issues.sort((a, b) => ms(a.slot.startsAt) - ms(b.slot.startsAt) || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  const counts = {}, byPlanning = {};
  for (const i of issues) { counts[i.kind] = (counts[i.kind] || 0) + 1; byPlanning[i.planningId] = (byPlanning[i.planningId] || 0) + 1; }
  return { total: issues.length, counts, byPlanning, items: issues.slice(0, MAX_ISSUES).map(i => ({ ...i, people: candidates(ctx, byId.get(i.planningId), i.slot, i.slot.userId) })) };
}

// Who is free for a slot being written
async function people(db, plannings, planning, { startsAt, endsAt, skillId, key, tz }) {
  const slot = { startsAt, endsAt, skillId, key };
  return candidates(await context(db, plannings, { from: startsAt, to: endsAt, tz }), planning, slot);
}
// The hours without any slot are still empty: two people do not fill them twice
async function stillEmpty(db, planningId, startsAt, endsAt) {
  return !(await SP.slots(db, { planningId, from: startsAt, to: endsAt })).length;
}

module.exports = { KINDS, attention, people, stillEmpty, coverOf, context, candidates, monday };
