import { fmtDate } from './format';

// The day of a date in words, in the time zone chosen by the person: today, tomorrow, yesterday, else the date
const keyOf = d => fmtDate(d, { year: 'numeric', month: '2-digit', day: '2-digit' });
export function dayLabel(date, now = Date.now()) {
  const k = keyOf(date);
  for (const [n, label] of [[0, 'Aujourd\'hui'], [1, 'Demain'], [-1, 'Hier']]) if (k === keyOf(new Date(now + n * 86400000))) return label;
  const d = new Date(date), far = Math.abs(d - now) > 300 * 86400000;
  return fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long', ...(far ? { year: 'numeric' } : {}) });
}

// [{ key, label, items }], in the order of the list
export function byDay(items, dateOf) {
  const out = [];
  for (const x of items) {
    const key = keyOf(dateOf(x));
    if (out.at(-1)?.key !== key) out.push({ key, label: dayLabel(dateOf(x)), items: [] });
    out.at(-1).items.push(x);
  }
  return out;
}
