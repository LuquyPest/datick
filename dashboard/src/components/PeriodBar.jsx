import React from 'react';
import { CalendarRange } from 'lucide-react';
import { fmtDay } from '../utils/format';

// The one period of the analytics (v16.0), kept in the address: ?days=30, ?periode=month, or
// ?days=0&from=…&to=… (the form the report builder already used). `params` is what the reports take.
const FIELD = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const MAX_DAYS = 366;
export const PRESETS = [['today', "Aujourd'hui"], ['week', 'Cette semaine'], ['month', 'Ce mois-ci'], ['7', '7 jours'], ['30', '30 jours'], ['90', '90 jours'], ['365', '12 mois'], ['free', 'Dates libres']];
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const span = (from, to) => Math.round((new Date(`${to}T12:00:00`) - new Date(`${from}T12:00:00`)) / 864e5) + 1;

// { id, params, from, to, compare } from the query of the address
export function readPeriod(q) {
  const now = new Date(), today = iso(now);
  const from = q.get('from'), to = q.get('to');
  const named = q.get('periode');
  if (['today', 'week', 'month'].includes(named)) {
    const start = new Date(now);
    if (named === 'week') start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    if (named === 'month') start.setDate(1);
    const p = { from: iso(start), to: today };
    return { id: named, ...p, params: p, compare: named === 'today' ? p : { period: named } };
  }
  if (isDay(from) && isDay(to) && from <= to && span(from, to) <= MAX_DAYS) return { id: 'free', from, to, params: { from, to }, compare: { from, to } };
  const days = [7, 30, 90, 365].includes(Number(q.get('days'))) ? Number(q.get('days')) : 30;
  const start = new Date(now); start.setDate(start.getDate() - (days - 1));
  return { id: String(days), from: iso(start), to: today, params: { days }, compare: days === 30 || days === 90 ? { period: `${days}d` } : { days } };
}

// The parameters of the address for a choice; null removes one
const query = (id, from, to) => (id === 'free' ? { days: '0', from, to, periode: null }
  : /^\d+$/.test(id) ? { days: id, from: null, to: null, periode: null } : { days: null, from: null, to: null, periode: id });

export default function PeriodBar({ period, onChange, disabled }) {
  const pick = (id, from = period.from, to = period.to) => onChange(query(id, from, to));
  const limit = (from, days) => { const d = new Date(`${from}T12:00:00`); d.setDate(d.getDate() + days); return iso(d); };
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <label className="inline-flex items-center gap-2 text-ink-2 font-medium">
        <CalendarRange size={14} className="text-primary-light" aria-hidden="true" /><span>Période</span>
        <select value={period.id} aria-label="Période" disabled={disabled} onChange={e => pick(e.target.value)} className={`${FIELD} disabled:opacity-60`}>
          {PRESETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      {period.id === 'free' && !disabled ? (
        <>
          <input type="date" value={period.from} max={period.to} min={limit(period.to, 1 - MAX_DAYS)} aria-label="Du" className={FIELD}
            onChange={e => isDay(e.target.value) && e.target.value <= period.to && pick('free', e.target.value, period.to)} />
          <input type="date" value={period.to} min={period.from} max={limit(period.from, MAX_DAYS - 1)} aria-label="Au" className={FIELD}
            onChange={e => isDay(e.target.value) && e.target.value >= period.from && pick('free', period.from, e.target.value)} />
        </>
      ) : !disabled && <span className="text-ink-3 tabular-nums">{period.from === period.to ? fmtDay(`${period.from}T12:00:00`) : `${fmtDay(`${period.from}T12:00:00`)} → ${fmtDay(`${period.to}T12:00:00`)}`}</span>}
    </div>
  );
}
