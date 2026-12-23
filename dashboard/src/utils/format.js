import { uiLocale } from '../i18n';

// v12 (ROADMAP 3.6): dates follow the person's display preferences (utils/displayPrefs.js, synced
// with the account): time zone (the browser's by default), date order and clock.
//   dateFormat: auto (the language's) | dmy (31/12/2026) | mdy (12/31/2026) | ymd (2026-12-31)
//   clock:      auto | 24h | 12h
let prefs = { timeZone: null, dateFormat: 'auto', clock: 'auto' };
export const DATE_FORMATS = ['auto', 'dmy', 'mdy', 'ymd'];
export const CLOCKS = ['auto', '24h', '12h'];

const validTz = tz => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } };
export function setDatePrefs(p = {}) {
  prefs = {
    timeZone: p.timeZone && validTz(p.timeZone) ? p.timeZone : null,
    dateFormat: DATE_FORMATS.includes(p.dateFormat) ? p.dateFormat : 'auto',
    clock: CLOCKS.includes(p.clock) ? p.clock : 'auto',
  };
}
export const browserTimeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };

const clockOpts = () => (prefs.clock === '24h' ? { hourCycle: 'h23' } : prefs.clock === '12h' ? { hourCycle: 'h12' } : {});
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const pad = n => String(n).padStart(2, '0');

// Only numbers (no month or weekday name): the chosen order applies
function numericOnly(o) {
  if (o.dateStyle) return o.dateStyle === 'short';
  if (o.weekday || o.era) return false;
  return !o.month || o.month === 'numeric' || o.month === '2-digit';
}
const hasDate = o => !!(o.dateStyle || o.day || o.month || o.year);
const hasTime = o => !!(o.timeStyle || o.hour || o.minute);

// The date with the chosen order: « 31/12/2026 14:30 », « 12/31/2026 2:30 PM », « 2026-12-31 14:30 »
function ordered(date, o, timeZone) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(date).map(x => [x.type, x.value]));
  const withYear = !!(o.dateStyle || o.year);
  const out = [];
  if (hasDate(o)) {
    const y = withYear ? (o.year === '2-digit' ? p.year.slice(-2) : p.year) : null;
    if (prefs.dateFormat === 'ymd') out.push([withYear ? p.year : null, p.month, p.day].filter(Boolean).join('-'));
    else if (prefs.dateFormat === 'mdy') out.push([p.month, p.day, y].filter(Boolean).join('/'));
    else out.push([p.day, p.month, y].filter(Boolean).join('/'));
  }
  if (hasTime(o)) {
    const seconds = o.second || o.timeStyle === 'medium' || o.timeStyle === 'long';
    const h12 = prefs.clock === '12h' || (prefs.clock === 'auto' && prefs.dateFormat === 'mdy');
    const h = Number(p.hour) % 24;
    const hh = h12 ? String(h % 12 || 12) : pad(h);
    out.push(`${hh}:${p.minute}${seconds ? `:${p.second}` : ''}${h12 ? (h < 12 ? ' AM' : ' PM') : ''}`);
  }
  return out.join(' ');
}

function format(d, opts, { dateOnly = false } = {}) {
  const pure = dateOnly || (typeof d === 'string' && DATE_ONLY.test(d));
  const date = pure && typeof d === 'string' && DATE_ONLY.test(d) ? new Date(`${d}T12:00:00Z`) : new Date(d);
  if (Number.isNaN(date.getTime())) return '—';
  // A calendar date (« 2026-12-31 ») is the same day everywhere: never moved by a time zone
  const timeZone = pure ? 'UTC' : opts.timeZone || prefs.timeZone || undefined;
  if (prefs.dateFormat !== 'auto' && numericOnly(opts)) return ordered(date, opts, timeZone || browserTimeZone());
  return date.toLocaleString(uiLocale(), { ...opts, ...(timeZone ? { timeZone } : {}), ...(hasTime(opts) ? clockOpts() : {}) });
}

// Date and time
export function fmtDate(d, opts = { dateStyle: 'short', timeStyle: 'short' }) {
  if (!d) return '—';
  return format(d, opts);
}
// A day (a calendar date « YYYY-MM-DD » stays that day)
export function fmtDay(d, opts = { dateStyle: 'short' }) {
  if (!d) return '—';
  return format(d, opts);
}
// The time only
export function fmtTime(d, opts = { hour: '2-digit', minute: '2-digit' }) {
  if (!d) return '—';
  return format(d, opts);
}

export function fmtDuration(s) {
  if (!s) return '—';
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)}min`;
  return `${(s / 3600).toFixed(1)}h`;
}
// v15.4: how long, in the words of the language: « 45 min », « 3 h », « 2 j »
export function fmtSpan(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  const [n, unit] = m < 60 ? [m, 'minute'] : m < 2880 ? [Math.round(m / 60), 'hour'] : [Math.round(m / 1440), 'day'];
  return new Intl.NumberFormat(uiLocale(), { style: 'unit', unit, unitDisplay: 'short' }).format(n);
}
