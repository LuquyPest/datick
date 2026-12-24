import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ChevronRight, Download, Loader2, X } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../App';
import PeriodBar, { readPeriod } from '../../components/PeriodBar';
import ObjectPicker, { INPUT, searchTickets } from '../../components/ObjectPicker';
import { SECONDARY } from '../../components/RecordPage';
import { CostHeader, money, span } from '../../components/costs';

// What the support cost over a period, read from the top down: the total, what is missing from it, then
// each line, which opens the tickets behind it, which open their detail. All of it in the address.
const BY = { organization: 'Par organisation', ticket: 'Par ticket', user: 'Par personne', team: 'Par équipe' };
const day = (s, plus = 0) => { const d = new Date(`${s}T00:00:00`); d.setDate(d.getDate() + plus); return d; };
const CELL = 'sm:px-3 sm:py-2 tabular-nums';

export default function CostReport() {
  const { user } = useAuth(), navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const period = readPeriod(params), inside = params.get('dans') || '';
  const by = inside ? 'ticket' : BY[params.get('par')] ? params.get('par') : 'organization';
  const set = o => setParams(p => { const n = new URLSearchParams(p); for (const [k, v] of Object.entries(o)) if (v === null || v === '') n.delete(k); else n.set(k, v); return n; }, { replace: !('dans' in o) });
  const from = day(period.from), to = day(period.to, 1), days = Math.round((to - from) / 864e5);
  const query = { from: from.toISOString(), to: to.toISOString(), by, ...(inside ? { in: inside } : {}) };
  const asked = JSON.stringify(query);
  const [got, setGot] = useState(null), [before, setBefore] = useState(null), [failed, setFailed] = useState(''), [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(''); setBefore(null);
    api.get('/costs/report', { params: query }).then(r => { if (live) setGot({ asked, ...r.data }); }).catch(err => { if (live) setFailed(err.response?.data?.error || 'Erreur'); });
    // The same length of time just before, to compare
    api.get('/costs/report', { params: { ...query, from: day(period.from, -days).toISOString(), to: query.from } }).then(r => { if (live) setBefore(r.data); }).catch(() => {});
    return () => { live = false; };
  }, [asked, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const data = got, late = !!got && got.asked !== asked;
  const sums = data?.sums || {}, cur = data?.currency;
  const change = before && data && before.totalCents > 0 ? Math.round((data.totalCents - before.totalCents) / before.totalCents * 100) : null;
  const pick = r => { if (by === 'ticket') return `/couts/tickets/${r.key}`; const n = new URLSearchParams(params); n.set('dans', `${by}:${r.key}`); n.set('nom', r.label); return `/couts?${n}`; };
  const csv = `/api/costs/report?${new URLSearchParams({ ...query, format: 'csv' })}`;
  const cells = r => [['Tickets', r.tickets], ['Temps', <>{span(r.seconds)}{r.unratedSeconds > 0 && <span className="block text-amber-400">{`dont ${span(r.unratedSeconds)} sans taux`}</span>}</>], ['Coût du temps', money(r.timeCents, cur)], ['Forfaits', money(r.fixedCents, cur)], ['Frais', money(r.extraCents, cur)], ['Total', <strong key="t" className="text-ink-1">{money(r.totalCents, cur)}</strong>]];
  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-6xl">
      <CostHeader here="/couts"><div className="w-full sm:w-64"><ObjectPicker onPick={t => t && navigate(`/couts/tickets/${t.id}`)} search={searchTickets} label="Voir le coût d'un ticket" placeholder="Le coût d'un ticket : numéro ou sujet" /></div></CostHeader>
      <div className="flex flex-wrap items-center gap-3">
        <PeriodBar period={period} onChange={set} />
        {!inside && <select value={by} onChange={e => set({ par: e.target.value === 'organization' ? null : e.target.value })} aria-label="Regrouper par" className={`${INPUT} w-auto!`}>{Object.entries(BY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
        <a href={csv} className={`${SECONDARY} ml-auto`}><Download size={12} aria-hidden="true" />CSV</a>
      </div>
      {inside && <p className="flex flex-wrap items-center gap-2 text-sm text-ink-2"><span>Tickets de</span> <strong className="text-ink-1 wrap-anywhere" translate={inside.endsWith(':') ? undefined : 'no'}>{params.get('nom') || inside}</strong>
        <button type="button" onClick={() => set({ dans: null, nom: null })} className={SECONDARY}><X size={12} aria-hidden="true" />Tout le rapport</button></p>}
      {failed ? <p role="alert" className="text-sm text-ink-2"><span>{failed}</span> <button type="button" onClick={() => setTick(t => t + 1)} className="text-primary-light underline">Réessayer</button></p>
        : !data ? <Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" /> : (
          <div className={`space-y-4 ${late ? 'opacity-60' : ''}`} aria-busy={late || undefined}>
            <dl className="grid gap-3 grid-cols-2 lg:grid-cols-4">
              {[['Total', data.totalCents, change === null ? null : `${change > 0 ? '+' : ''}${change} % par rapport à la période d'avant`], ['Temps passé', sums.timeCents, span(sums.seconds)], ['Forfaits', sums.fixedCents, by === 'user' ? 'Comptés par ticket, pas par personne' : null], ['Frais ajoutés', sums.extraCents, null]].map(([label, c, sub], i) => (
                <div key={label} className="min-w-0 rounded-2xl border border-overlay/6 bg-surface-card p-4"><dt className="text-xs text-ink-3">{label}</dt><dd className={`${i ? 'text-lg' : 'text-2xl'} font-bold text-ink-1 tabular-nums wrap-anywhere`}>{money(c, cur)}</dd>{sub && <dd className="text-xs text-ink-3">{sub}</dd>}</div>
              ))}
            </dl>
            {data.unrated?.length > 0 && (
              <section aria-label="Temps sans taux" className="rounded-2xl border border-amber-500/25 bg-amber-500/6 p-4 space-y-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-1"><AlertTriangle size={16} className="shrink-0 text-amber-400" aria-hidden="true" /><span>{`${span(sums.unratedSeconds)} sans taux, comptées à zéro`}</span></h2>
                <p className="text-xs text-ink-2">Ni la personne, ni l'équipe du ticket, ni l'espace n'ont de taux. Le total est donc trop bas.</p>
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">{data.unrated.slice(0, 12).map(u => <li key={u.userId}><strong className="font-semibold text-ink-1" translate="no">{u.name}</strong> <span>{`${span(u.seconds)}, ${u.tickets} ticket(s)`}</span></li>)}</ul>
                {user?.role === 'fondateur' ? <Link to={`/couts/taux?personne=${encodeURIComponent(data.unrated[0].userId)}`} className={SECONDARY}>Donner un taux</Link> : <p className="text-xs text-ink-3">Les taux sont réglés par les fondateurs.</p>}
              </section>
            )}
            {!data.rows.length ? <p className="rounded-2xl border border-dashed border-overlay/12 px-6 py-10 text-center text-sm text-ink-3">Rien sur cette période : ni temps passé, ni frais.</p> : (
              <div className="rounded-2xl border border-overlay/6 bg-surface-card sm:overflow-x-auto" tabIndex={0} role="region" aria-label="Rapport des coûts">
                <table className="block sm:table w-full text-xs">
                  <thead className="hidden sm:table-header-group"><tr className="text-left text-ink-3 border-b border-overlay/6">{['Groupe', 'Tickets', 'Temps', 'Coût du temps', 'Forfaits', 'Frais', 'Total'].map(h => <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
                  <tbody className="block sm:table-row-group divide-y divide-overlay/5">
                    {data.rows.map(r => (
                      <tr key={r.key || r.label} className="block sm:table-row p-3 sm:p-0 hover:bg-overlay/3">
                        <th scope="row" className="block sm:table-cell sm:px-3 sm:py-2 text-left font-medium"><Link to={pick(r)} className="inline-flex items-center gap-1 text-ink-1 hover:text-primary-light"><span className="wrap-anywhere" translate={r.key ? 'no' : undefined}>{r.label}</span><ChevronRight size={12} className="shrink-0 text-ink-4" aria-hidden="true" /></Link></th>
                        {cells(r).map(([label, v]) => <td key={label} className={`${CELL} flex justify-between gap-3 py-0.5 sm:table-cell text-ink-2`}><span className="sm:hidden text-ink-3">{label}</span><span>{v}</span></td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-xs text-ink-3">Le temps compte à sa date, les frais à la leur, le forfait au jour d'ouverture du ticket. Seuls les tickets que tu as le droit de voir sont comptés.</p>
          </div>
        )}
    </div>
  );
}
