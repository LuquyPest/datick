import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Minus } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../api';
import { fmtDuration } from '../utils/format';
import DataList from './DataList';

// The figures of the team (v16.3, utils/teamInsight.js): a month next to the one before — for the
// current month, next to the same days — or everything since the beginning
export const PERIODS = [['month', 'Ce mois-ci'], ['last', 'Le mois dernier'], ['all', 'Depuis le début']];
export const COMPARED = { month: 'Comparé aux mêmes jours du mois d\'avant.', last: 'Comparé au mois précédent.', all: 'Tous les chiffres depuis le début, sans comparaison.' };

export function PeriodPicker({ value, onChange }) {
  return (
    <div role="group" aria-label="Période" className="inline-flex flex-wrap rounded-lg border border-overlay/8 p-0.5">
      {PERIODS.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={`px-3 py-1.5 rounded-md text-xs font-medium ${value === v ? 'bg-primary/15 text-ink-1' : 'text-ink-3 hover:text-ink-1'}`}>{l}</button>)}
    </div>
  );
}

// The difference with the period before, in words for screen readers; « lower »: less is better
export function Delta({ now, before, lower = false, show = v => String(v) }) {
  if (before === null || before === undefined || now === null || now === undefined) return null;
  const d = Math.round((now - before) * 10) / 10, Icon = d > 0 ? ArrowUp : d < 0 ? ArrowDown : Minus, good = lower ? d < 0 : d > 0;
  return (
    <span className={`relative inline-flex items-center gap-0.5 text-[11px] tabular-nums ${d === 0 ? 'text-ink-3' : good ? 'text-emerald-400' : 'text-red-400'}`}>
      <Icon size={10} aria-hidden="true" /><span aria-hidden="true">{d === 0 ? '=' : show(Math.abs(d))}</span><span className="sr-only">{`avant : ${show(before)}`}</span>
    </span>
  );
}
const num = v => (v === null || v === undefined ? null : Number(v));
export const FIGURES = [
  { id: 'tickets_closed', label: 'Tickets fermés', show: v => String(v) },
  { id: 'tickets_claimed', label: 'Pris en charge', show: v => String(v) },
  { id: 'avgResponseSeconds', label: '1re réponse, en moyenne', show: v => fmtDuration(Math.round(v)), lower: true },
  { id: 'avgRating', label: 'Note moyenne', show: v => (Math.round(v * 10) / 10).toFixed(1) },
];
export function Figure({ f, row }) {
  const now = num(row?.[f.id]);
  return <span className="inline-flex items-baseline gap-1.5"><span className="text-ink-1 tabular-nums">{now === null ? '—' : f.show(now)}</span>{row?.previous && <Delta now={now} before={num(row.previous[f.id])} lower={f.lower} show={f.show} />}</span>;
}

export default function TeamFigures() {
  const [period, setPeriod] = useState('month'), [rows, setRows] = useState(null);
  useEffect(() => {
    let on = true;
    setRows(null);
    api.get('/staff', { params: period === 'all' ? {} : { period } }).then(r => on && setRows((Array.isArray(r.data) ? r.data : []).map(x => ({ ...x, id: x.admin_id })))).catch(() => on && setRows(false));
    return () => { on = false; };
  }, [period]);
  // The rank by tickets closed, and the one of the period before
  const rank = (row, of) => { const n = of(row); return n > 0 ? 1 + rows.filter(x => of(x) > n).length : null; };
  const columns = [
    { id: 'name', label: 'Personne', text: r => r.admin_tag },
    { id: 'rank', label: 'Rang', text: r => String(rank(r, x => x.tickets_closed) ?? ''), sort: r => rank(r, x => x.tickets_closed), render: r => { const now = rank(r, x => x.tickets_closed), before = r.previous ? rank(r, x => x.previous?.tickets_closed || 0) : null; return now === null ? '—' : <span className="inline-flex items-baseline gap-1.5"><span className="text-ink-1 tabular-nums">{now}</span>{before !== null && <Delta now={now} before={before} lower />}</span>; } },
    ...FIGURES.map(f => ({ id: f.id, label: f.label, text: r => (num(r[f.id]) === null ? '' : String(r[f.id])), sort: r => num(r[f.id]), render: r => <Figure f={f} row={r} /> })),
  ];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3"><PeriodPicker value={period} onChange={setPeriod} /><p className="text-xs text-ink-3">{COMPARED[period]}</p></div>
      {rows === false ? <p className="text-sm text-ink-3">Indisponible.</p> : rows === null ? <Loader2 size={16} className="animate-spin text-ink-4" />
        : <DataList id="staffFigures" label="Statistiques de l'équipe" rows={rows} columns={columns} defaultSort="tickets_closed:desc" href={r => `/reglages/equipe/${r.admin_id}?onglet=activite`} searchLabel="Chercher une personne" empty="Aucune activité sur cette période." />}
      <p className="text-xs text-ink-3"><span>Pour comparer sur une autre période :</span> <Link to="/analytics?tab=staff" className="text-primary-light underline">Analytiques, Comparatif Staff</Link></p>
    </div>
  );
}
