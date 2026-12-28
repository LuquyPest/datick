import { uiLocale } from '../../i18n';

// Dates and entries of the planning (v16.0), shared by its three views
export const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const startOfDay = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
export const startOfWeek = d => { const x = startOfDay(d); return addDays(x, -((x.getDay() + 6) % 7)); };
export const lastOf7 = monday => addDays(monday, 7);
export const startOfMonth = d => { const x = startOfDay(d); x.setDate(1); return x; };
export const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
export const time = d => new Date(d).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' });
export const fmt = (d, o) => d.toLocaleDateString(uiLocale(), o);
export const isoDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const localInput = d => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };

// The days a view shows
export function daysOf(view, date) {
  if (view === 'jour') return [startOfDay(date)];
  if (view === 'semaine') return Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(date), i));
  const first = startOfWeek(startOfMonth(date)), last = addDays(startOfMonth(addDays(startOfMonth(date), 32)), -1);
  const weeks = Math.ceil((Math.round((last - first) / 864e5) + 1) / 7);
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i));
}

export const TONES = {
  task: 'border-overlay/12 bg-surface text-ink-1',
  slot: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
  change: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  deadline: 'border-red-500/30 bg-red-500/10 text-red-300',
  absence: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  blackout: 'border-red-500/30 bg-red-500/10 text-red-300',
};

// Everything of the planning as entries { key, kind, start, end, item }
export function entriesOf(data) {
  const at = d => new Date(d);
  return [
    ...(data.blackouts || []).map(b => ({ key: `b${b.id}`, kind: 'blackout', start: at(b.startsAt), end: at(b.endsAt), item: b })),
    ...(data.absences || []).map(a => ({ key: `a${a.id}`, kind: 'absence', start: at(a.startsAt), end: at(a.endsAt), item: a })),
    ...(data.slots || []).map(s => ({ key: `s${s.key}`, kind: 'slot', start: at(s.startsAt), end: at(s.endsAt), item: s })),
    ...(data.tasks || []).map(k => ({ key: `t${k.id}`, kind: 'task', start: at(k.dueAt), end: new Date(at(k.dueAt).getTime() + (k.plannedMinutes || 30) * 6e4), item: k })),
    ...(data.changes || []).map(c => ({ key: `c${c.id}`, kind: 'change', start: at(c.startsAt), end: at(c.endsAt || c.startsAt), item: c })),
    ...(data.deadlines || []).map(d => ({ key: `d${d.ticketId}`, kind: 'deadline', start: at(d.dueAt), end: at(d.dueAt), item: d })),
  ];
}

// The entries of a day: all day long at the top, the others by hour. A task belongs to its own day only.
export function entriesOn(entries, day) {
  const next = addDays(day, 1);
  const own = entries.filter(e => (e.kind === 'task' || e.end <= e.start ? sameDay(e.start, day) : e.start < next && e.end > day));
  const long = e => e.kind === 'absence' || e.kind === 'blackout' || (e.start <= day && e.end >= next);
  return { top: own.filter(long), timed: own.filter(e => !long(e)).sort((a, b) => a.start - b.start) };
}

// Side by side when they overlap: each entry gets its column and the number of columns of its group
export function layout(boxes) {
  const out = [];
  let group = [], end = -Infinity;
  const flush = () => { const cols = Math.max(0, ...group.map(b => b.col)) + 1; group.forEach(b => out.push({ ...b, cols })); group = []; };
  for (const b of [...boxes].sort((x, y) => x.top - y.top || y.height - x.height)) {
    if (b.top >= end) { flush(); end = -Infinity; }
    const taken = new Set(group.filter(g => g.top + g.height > b.top).map(g => g.col));
    let col = 0; while (taken.has(col)) col += 1;
    group.push({ ...b, col });
    end = Math.max(end, b.top + b.height);
  }
  flush();
  return out;
}
