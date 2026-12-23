import React, { useEffect, useMemo, useState } from 'react';
import { Area, Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Download, Loader2 } from 'lucide-react';
import api from '../api';
import { fmtDay } from '../utils/format';
import ChartData from './ChartData';

// Analytique → Prévision (v14.3, utils/forecast.js): the tickets to expect, the ones left open, the hours
// and the people there, over two or four weeks. The method, its margin and its past error are written below.
const SELECT = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs';
const day = d => fmtDay(`${d}T12:00:00`, { weekday: 'short', day: 'numeric', month: 'short' });
const num = n => String(n).replace('.', ',');

function Tip({ active, payload }) {
  const p = active && payload?.[0]?.payload;
  if (!p) return null;
  return (
    <div className="bg-surface-elevated border border-overlay/10 rounded-xl px-3.5 py-2.5 text-xs shadow-2xl space-y-0.5">
      <p className="text-ink-3 font-medium">{p.label}</p>
      {p.count !== undefined && <p className="text-ink-1">{`Reçus : ${p.count}`}</p>}
      {p.expected !== undefined && <p className="text-ink-1">{`Attendus : ${num(p.expected)}`}</p>}
      {p.range && <p className="text-ink-3">{`Entre ${p.range[0]} et ${p.range[1]}`}</p>}
    </div>
  );
}
function Figure({ label, value, children }) {
  return (
    <div className="bg-surface-card border border-overlay/6 rounded-2xl p-4">
      <p className="text-xs text-ink-3">{label}</p>
      <p className="mt-1 text-2xl font-bold text-ink-1 tabular-nums">{value}</p>
      <div className="mt-1 text-xs text-ink-3 space-y-0.5">{children}</div>
    </div>
  );
}

export default function ForecastTab() {
  const [days, setDays] = useState(14);
  const [team, setTeam] = useState('');
  const [teams, setTeams] = useState([]);
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { api.get('/teams').then(r => setTeams(Array.isArray(r.data) ? r.data : r.data?.teams || [])).catch(() => {}); }, []);
  useEffect(() => {
    let alive = true;
    setData(null); setFailed(false);
    api.get('/analytics/forecast', { params: { days, team: team || undefined } }).then(r => { if (alive) setData(r.data); }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [days, team]);
  const rows = useMemo(() => (!data?.ready ? [] : [
    ...data.history.map(h => ({ label: day(h.date), count: h.count })),
    ...data.next.map(n => ({ label: day(n.date), expected: n.expected, range: [n.low, n.high] })),
  ]), [data]);
  const busiest = data?.ready ? [...data.next].sort((a, b) => b.expected - a.expected)[0] : null;
  const short = data?.ready && data.staff > 0 ? data.next.filter(n => n.present < data.staff && !n.closed) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select value={days} onChange={e => setDays(Number(e.target.value))} aria-label="Durée de la prévision" className={SELECT}><option value={14}>2 semaines</option><option value={28}>4 semaines</option></select>
        <select value={team} onChange={e => setTeam(e.target.value)} aria-label="Équipe" className={SELECT}><option value="">Toutes les équipes</option>{teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        {data?.ready && <a href={`/api/analytics/export/forecast.csv?days=${days}${team ? `&team=${team}` : ''}`} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-ink-2 border border-overlay/8 hover:text-ink-1"><Download size={12} aria-hidden="true" />CSV</a>}
      </div>
      {failed && <p className="text-sm text-red-400">La prévision n'a pas pu être calculée.</p>}
      {!data && !failed && <Loader2 size={16} className="animate-spin text-ink-4" />}
      {data && !data.ready && (
        <div className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-1">
          <p className="text-sm font-semibold text-ink-1">Pas encore assez d'historique</p>
          <p className="text-sm text-ink-3">{`Il faut ${data.needed} jours de tickets pour prévoir ; il y en a ${data.known}.`}</p>
        </div>
      )}
      {data?.ready && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Figure label="Tickets attendus" value={data.total.expected}>
              <p>{`Entre ${data.total.low} et ${data.total.high}`}</p>
              {data.change !== null && <p>{`${data.change > 0 ? '+' : ''}${data.change} % par rapport aux ${data.horizon} derniers jours`}</p>}
            </Figure>
            <Figure label="Ouverts à la fin" value={data.openAtEnd}><p>{`${data.open} aujourd'hui`}</p><p>Au rythme actuel des fermetures</p></Figure>
            <Figure label="Temps à prévoir" value={data.hours ? `${data.hours.total} h` : '—'}>
              <p>{data.hours ? `${num(data.hours.perTicket)} h par ticket en moyenne` : 'Note le temps passé sur les tickets pour l\'estimer'}</p>
            </Figure>
            <Figure label="Jour le plus chargé" value={num(busiest.expected)}><p>{day(busiest.date)}</p></Figure>
          </div>
          <section className="bg-surface-card border border-overlay/6 rounded-2xl p-5" aria-label="Tickets reçus et attendus">
            <h3 className="text-sm font-semibold text-ink-2">Tickets reçus et attendus, par jour</h3>
            <p className="mt-1 mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3">
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-[var(--viz-1)]" aria-hidden="true" />Reçus</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-4 h-0.5 bg-[var(--viz-2)]" aria-hidden="true" />Attendus</span>
              <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-[var(--viz-2)]/25" aria-hidden="true" />8 jours sur 10</span>
            </p>
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--overlay-rgb, 128 128 128) / 0.15)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10 }} interval="preserveStartEnd" minTickGap={24} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                <Tooltip content={<Tip />} />
                <Bar dataKey="count" name="Reçus" fill="var(--viz-1)" radius={[3, 3, 0, 0]} maxBarSize={18} />
                <Area dataKey="range" name="8 jours sur 10" fill="var(--viz-2)" fillOpacity={0.22} stroke="none" type="monotone" />
                <Line dataKey="expected" name="Attendus" stroke="var(--viz-2)" strokeWidth={2} dot={false} type="monotone" />
              </ComposedChart>
            </ResponsiveContainer>
            <ChartData label="Prévision par jour" data={data.next} x={['Jour', n => day(n.date)]} series={[['Attendus', n => num(n.expected)], ['Au moins', 'low'], ['Au plus', 'high'], ['Ouverts', 'open'], ['Présents', 'present']]} />
          </section>
          {short.length > 0 && (
            <section className="bg-surface-card border border-overlay/6 rounded-2xl p-5" aria-label="Jours avec des absences">
              <h3 className="text-sm font-semibold text-ink-2 mb-2">Jours avec des absences</h3>
              <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2 text-xs text-ink-2">
                {short.map(n => <li key={n.date} className="flex justify-between gap-3 min-h-6"><span>{day(n.date)}</span><span className="text-ink-3">{`${n.present} sur ${data.staff} présents · ${num(n.expected)} tickets attendus`}</span></li>)}
              </ul>
            </section>
          )}
          <section className="text-xs text-ink-3 space-y-1 max-w-3xl" aria-label="Comment c'est calculé">
            <h3 className="font-semibold text-ink-2">Comment c'est calculé</h3>
            <p>{`Moyenne de chaque jour de la semaine sur les ${data.known} derniers jours, où les semaines récentes comptent plus. Les jours de fermeture du calendrier sont prévus comme le jour le plus calme.`}</p>
            <p>{data.error === null ? 'Pas encore assez d\'historique pour mesurer l\'erreur de cette méthode.' : `Appliquée aux quatre dernières semaines, cette méthode s'est trompée de ${data.error} % en moyenne sur le total de la semaine.`}</p>
            <p>Un événement inhabituel (panne, lancement, soldes) ne peut pas être deviné.</p>
          </section>
        </>
      )}
    </div>
  );
}
