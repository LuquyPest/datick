import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import api from '../../api';
import { fmtDay } from '../../utils/format';
import { fmtSeconds } from '../../utils/duration';
import { SkeletonCard } from '../Skeleton';
import { fmtMinutes } from '../SlaBadge';
import { CARD, FIELD, pct } from '../sla/shared';

// Analytiques → Rapport hebdomadaire, Rapport mensuel (v19.1): read here before, or without, their sending
const B = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-primary-light bg-primary/10 border border-primary/20 hover:bg-primary/20';
const one = v => String(v).replace('.', ',');
const Figures = ({ list }) => <dl className="grid grid-cols-2 md:grid-cols-4 gap-3">{list.map(([l, v]) => <div key={l} className={CARD}><dt className="text-xs text-ink-3">{l}</dt><dd className="mt-1 text-xl font-bold text-ink-1 tabular-nums">{v ?? '—'}</dd></div>)}</dl>;
function Table({ title, head, rows, empty }) {
  return (
    <section aria-label={title} className={`${CARD} space-y-2`}>
      <h3 className="text-sm font-semibold text-ink-1">{title}</h3>
      {!rows.length ? <p className="text-xs text-ink-3">{empty}</p> : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={title}>
          <table className="w-full text-xs"><thead><tr className="text-left text-ink-3 border-b border-overlay/6">{head.map(h => <th key={h} scope="col" className="py-2 pr-3 font-medium">{h}</th>)}</tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-overlay/4 last:border-0 text-ink-2">{r.map((c, k) => (k ? <td key={k} className="py-2 pr-3 tabular-nums">{c ?? '—'}</td> : <th key={k} scope="row" translate="no" className="py-2 pr-3 text-left font-medium text-ink-1 wrap-anywhere">{c}</th>))}</tr>)}</tbody></table>
        </div>
      )}
    </section>
  );
}
function useRead(url, params) {
  const [d, setD] = useState(null), key = JSON.stringify(params);
  useEffect(() => { let live = true; setD(null); api.get(url, { params }).then(r => { if (live) setD(r.data?.staff ? r.data : false); }).catch(() => { if (live) setD(false); }); return () => { live = false; }; }, [url, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return d;
}
const Failed = () => <p role="alert" className="text-sm text-red-400">Impossible de charger le rapport.</p>;

export function Weekly({ founder }) {
  const d = useRead('/reports/weekly');
  return (
    <div className="space-y-5">
      <p className="text-xs text-ink-3">{d && <><span>{`${fmtDay(d.from)} → ${fmtDay(d.to)}`}</span>{' · '}</>}<span>Le même contenu part chaque lundi à 9 h dans le salon choisi.</span>{founder && <>{' '}<Link to="/reglages/salons" className="text-primary-light underline">Choisir le salon</Link></>}</p>
      {d === null && <SkeletonCard />}{d === false && <Failed />}
      {d && <>
        <Figures list={[['Ouverts', d.opened], ['Fermés', d.closed], ['Non attribués en ce moment', d.unclaimed], ['Première réponse (moyenne)', d.responseSeconds === null ? null : fmtSeconds(d.responseSeconds)], ['Résolution (moyenne)', d.resolutionSeconds === null ? null : fmtSeconds(d.resolutionSeconds)]]} />
        <Table title="Classement du staff" head={['Membre du staff', 'Fermés', 'Attribués', '1re réponse', 'Note']} rows={d.staff.map(s => [s.name, s.closed, s.claimed, s.responseSeconds ? fmtSeconds(s.responseSeconds) : null, s.rating ? `${one(s.rating)} / 5` : null])} empty="Aucune activité cette semaine." />
      </>}
    </div>
  );
}

const ym = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export function Monthly() {
  const now = new Date(), [month, setMonth] = useState(ym(new Date(now.getFullYear(), now.getMonth() - 1, 1)));
  const d = useRead('/reports/monthly', { month, format: 'json' });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <label className="inline-flex items-center gap-2 text-ink-2"><span>Mois du rapport</span><input type="month" value={month} max={ym(now)} onChange={e => e.target.value && setMonth(e.target.value)} className={FIELD} /></label>
        <a href={`/api/reports/monthly?month=${month}`} className={B}><Download size={12} aria-hidden="true" />Télécharger le PDF</a>
        <Link to="/analytics/programmes/nouveau?modele=direction" className="py-1 text-primary-light underline">L'envoyer chaque mois par e-mail</Link>
      </div>
      {d === null && <SkeletonCard />}{d === false && <Failed />}
      {d && <>
        <Figures list={[['Tickets ouverts', d.opened], ['Tickets fermés', d.closed], ['Première réponse (médiane)', d.firstResponse.medianMinutes === null ? null : fmtMinutes(d.firstResponse.medianMinutes)], ['Satisfaction', d.satisfaction.average === null ? null : `${one(d.satisfaction.average)} / 5`]]} />
        <Table title="Délais par statut" head={['Statut', 'Passages', 'Durée médiane', 'Hors délai', 'Respect']} rows={d.stages.map(s => [s.label, s.measured, s.medianMinutes === null ? null : fmtMinutes(s.medianMinutes), s.slaHours ? s.breached : null, pct(s.compliance)])} empty="Aucun ticket sur la période" />
        <div className="grid gap-5 lg:grid-cols-2">
          <Table title="Classement du staff" head={['Membre du staff', 'Tickets fermés', 'Note']} rows={d.staff.map(s => [s.name, s.closed, s.rating === null ? null : `${one(s.rating)} / 5`])} empty="Aucun ticket fermé par le staff ce mois-ci." />
          <Table title="Sujets les plus fréquents" head={['Sujet', 'Tickets']} rows={d.subjects.map(s => [s.subject, s.n])} empty="Aucun ticket sur la période" />
        </div>
      </>}
    </div>
  );
}
