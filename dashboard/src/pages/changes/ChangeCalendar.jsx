import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Ban, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import api from '../../api';
import ChangeBlackouts from '../../components/ChangeBlackouts';
import { CHANGE_STATUS, RISK, TONES } from '../../utils/changeLabels';
import { fmtDate, fmtTime } from '../../utils/format';

// v15.4: the changes on a calendar, by month or by week, with the blocked periods and the windows
// that cross (GET /api/changes/calendar). The day and the scale live in the address.
const NAV = 'p-1.5 rounded-lg border border-overlay/8 text-ink-2 hover:text-ink-1';
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const monday = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return addDays(x, -((x.getDay() + 6) % 7)); };
const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = s => { const d = /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? new Date(`${s}T00:00:00`) : new Date(); return Number.isNaN(d.getTime()) ? new Date() : d; };
const LIMIT = 3;

export default function ChangeCalendar({ canBlock }) {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const week = params.get('pas') === 'semaine', dayKey = params.get('jour');
  const [from, to, day] = useMemo(() => {
    const d = parse(dayKey);
    if (week) return [monday(d), addDays(monday(d), 7), d];
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return [monday(new Date(d.getFullYear(), d.getMonth(), 1)), addDays(monday(last), 7), d];
  }, [dayKey, week]);
  const load = useCallback(() => api.get('/changes/calendar', { params: { from: from.toISOString(), to: to.toISOString() } })
    .then(r => setData({ changes: r.data?.changes || [], blackouts: r.data?.blackouts || [] })).catch(() => setData({ changes: [], blackouts: [], failed: true })), [from, to]);
  useEffect(() => { setData(null); load(); }, [load]);
  const go = (d, scale = week) => setParams(p => { const n = new URLSearchParams(p); n.set('jour', key(d)); if (scale) n.set('pas', 'semaine'); else n.delete('pas'); return n; }, { replace: true });
  const step = n => go(week ? addDays(day, 7 * n) : new Date(day.getFullYear(), day.getMonth() + n, 1));

  const days = [];
  for (let d = from; d < to; d = addDays(d, 1)) days.push(d);
  const today = key(new Date());
  const cells = data ? days.map(d => {
    const next = addDays(d, 1);
    return { d, changes: data.changes.filter(c => new Date(c.startsAt) < next && (new Date(c.endsAt || c.startsAt) > d || +new Date(c.startsAt) >= +d)), blocked: data.blackouts.filter(b => new Date(b.startsAt) < next && new Date(b.endsAt) > d) };
  }) : [];
  // Each pair once
  const pairs = data ? data.changes.flatMap(c => c.conflicts.filter(id => id > c.id).map(id => [c, data.changes.find(x => x.id === id)])).filter(([, b]) => b) : [];

  const item = (c, d) => (
    <Link key={c.id} to={`/changements/${c.id}`} className={`block rounded-md border px-1.5 py-1 text-[11px] leading-snug hover:underline ${TONES[c.status]}`}>
      {c.conflicts.length > 0 && <span className="inline-flex items-center gap-1 mr-1 text-amber-300 font-semibold"><AlertTriangle size={10} aria-hidden="true" />Conflit</span>}
      <span className="tabular-nums">{new Date(c.startsAt) >= d ? fmtTime(c.startsAt) : '…'}{week && c.endsAt && `–${new Date(c.endsAt) <= addDays(d, 1) ? fmtTime(c.endsAt) : '…'}`}</span>{' '}
      <span className="wrap-anywhere text-ink-1" translate="no">{c.title}</span>
      {week ? <span className="block text-ink-3"><span>{CHANGE_STATUS[c.status]}</span> · <span>{RISK[c.risk]}</span>{c.assigneeName && <> · <span translate="no">{c.assigneeName}</span></>}</span> : <span className="sr-only"> ({CHANGE_STATUS[c.status]})</span>}
    </Link>
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => step(-1)} aria-label={week ? 'Semaine précédente' : 'Mois précédent'} className={NAV}><ChevronLeft size={14} /></button>
        <button type="button" onClick={() => go(new Date())} className="px-2.5 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1">Aujourd'hui</button>
        <button type="button" onClick={() => step(1)} aria-label={week ? 'Semaine suivante' : 'Mois suivant'} className={NAV}><ChevronRight size={14} /></button>
        <h2 aria-live="polite" className="text-sm font-semibold text-ink-1 first-letter:uppercase">{week ? `${fmtDate(from, { day: 'numeric', month: 'short' })} – ${fmtDate(addDays(to, -1), { day: 'numeric', month: 'short', year: 'numeric' })}` : fmtDate(day, { month: 'long', year: 'numeric' })}</h2>
        <div role="group" aria-label="Échelle du calendrier" className="ml-auto inline-flex rounded-lg border border-overlay/8 p-0.5">
          {[[false, 'Mois'], [true, 'Semaine']].map(([v, l]) => <button key={l} type="button" aria-pressed={week === v} onClick={() => go(day, v)} className={`px-2.5 py-1 rounded-md text-xs ${week === v ? 'bg-primary/15 text-ink-1 font-medium' : 'text-ink-3 hover:text-ink-1'}`}>{l}</button>)}
        </div>
      </div>
      {!data ? <div className="py-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div> : (
        <>
          {data.failed && <p role="alert" className="text-sm text-red-300">Calendrier indisponible.</p>}
          {pairs.length > 0 && (
            <section aria-label="Conflits de créneau" className="rounded-2xl border border-amber-500/30 bg-amber-500/8 p-4 text-xs text-ink-1 space-y-1">
              <h3 className="font-semibold flex items-center gap-1.5"><AlertTriangle size={13} aria-hidden="true" className="text-amber-300" />Changements prévus en même temps</h3>
              <ul className="space-y-0.5">{pairs.map(([a, b]) => <li key={`${a.id}-${b.id}`}><Link to={`/changements/${a.id}`} className="underline hover:text-primary-light" translate="no">{a.title}</Link> <span>en même temps que</span> <Link to={`/changements/${b.id}`} className="underline hover:text-primary-light" translate="no">{b.title}</Link></li>)}</ul>
            </section>
          )}
          <div>
            <div aria-hidden="true" className="hidden sm:grid grid-cols-7 gap-1.5 mb-1.5">{days.slice(0, 7).map(d => <span key={key(d)} className="px-1.5 text-[11px] font-semibold text-ink-3 first-letter:uppercase">{fmtDate(d, { weekday: 'short' })}</span>)}</div>
            <ol aria-label="Calendrier des changements" className="grid gap-1.5 grid-cols-1 sm:grid-cols-7">
              {cells.map(({ d, changes, blocked }) => {
                const k = key(d), other = !week && d.getMonth() !== day.getMonth(), shown = week ? changes : changes.slice(0, LIMIT);
                return (
                  // On a phone only the days with something are listed
                  <li key={k} className={`${changes.length || blocked.length ? '' : 'hidden sm:block'} min-w-0 rounded-xl border p-1.5 space-y-1 ${week ? 'sm:min-h-64' : 'sm:min-h-28'} ${k === today ? 'border-primary/40' : 'border-overlay/6'} ${blocked.length ? 'bg-red-500/5' : other ? 'bg-transparent' : 'bg-surface-card'}`}>
                    <p className={`px-0.5 text-[11px] font-semibold ${k === today ? 'text-primary-light' : 'text-ink-3'}`}><span className="sm:hidden">{fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}</span><span className="hidden sm:inline">{other || d.getDate() === 1 ? fmtDate(d, { day: 'numeric', month: 'short' }) : d.getDate()}</span></p>
                    {blocked.map(b => <p key={b.id} className="flex items-start gap-1 rounded-md bg-red-500/10 text-red-300 px-1.5 py-0.5 text-[11px]"><Ban size={10} aria-hidden="true" className="mt-0.5 shrink-0" /><span className="sr-only">Période bloquée : </span><span className="min-w-0 wrap-anywhere" translate="no">{b.title}</span></p>)}
                    {shown.map(c => item(c, d))}
                    {changes.length > shown.length && <button type="button" onClick={() => go(d, true)} className="px-1.5 text-[11px] text-primary-light hover:underline">{`+ ${changes.length - shown.length} autre(s)`}</button>}
                  </li>
                );
              })}
            </ol>
            {!cells.some(c => c.changes.length || c.blocked.length) && <p className="sm:mt-3 text-sm text-ink-3">Rien de prévu sur cette période.</p>}
          </div>
        </>
      )}
      <ChangeBlackouts canEdit={canBlock} onChange={load} />
    </div>
  );
}
