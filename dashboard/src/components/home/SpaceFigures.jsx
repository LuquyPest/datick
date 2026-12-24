import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, BarChart2, CheckCircle, Clock, Flag, Ticket, TrendingUp, Users } from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import api from '../../api';
import ChartData from '../ChartData';
import Folds from '../Fold';
import { SkeletonCard } from '../Skeleton';
import StatCard from '../StatCard';
import { useAutoRefresh } from '../../hooks/useAutoRefresh';
import { useSSE } from '../../hooks/useSSE';
import { fmtDay, fmtDuration } from '../../utils/format';
import { Choice } from './shared';

// v21: the figures of the space, gathered: four always in sight, the rest by subject, one open at a time
// and read only when it is opened. Which one is open is in the address (?chiffres=).
const TICK = { fill: 'var(--color-ink-3)', fontSize: 11 };
const TIP = { background: 'var(--color-surface-elevated)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 12, fontSize: 12, color: 'var(--color-ink-1)' };
const PRIORITIES = [['urgent', 'Urgent', '#f43f5e'], ['normal', 'Normal', '#7c6ef3'], ['low', 'Faible', '#22d3ee']];
const Wait = () => <div className="h-24 rounded-xl shimmer bg-surface-hover" />;
const Nothing = ({ text = 'Aucune donnée' }) => <p className="py-6 text-center text-sm text-ink-3">{text}</p>;

// Read when shown, then kept fresh. null: loading; false: failed
function useRead(url) {
  const [data, setData] = useState(null);
  useEffect(() => { let on = true; setData(null); api.get(url).then(r => on && setData(r.data)).catch(() => on && setData(false)); return () => { on = false; }; }, [url]);
  useAutoRefresh(() => api.get(url).then(r => setData(r.data)).catch(() => {}), 60000);
  return data;
}

function byDay({ opened = [], closed = [], unclaimed = [] }, days) {
  const map = {}, now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now); d.setDate(d.getDate() - i);
    map[d.toISOString().slice(0, 10)] = { date: fmtDay(d, { day: '2-digit', month: 'short' }), opened: 0, closed: 0, unclaimed: 0 };
  }
  for (const [k, list] of Object.entries({ opened, closed, unclaimed })) for (const r of list || []) if (map[r.date]) map[r.date][k] = r.count;
  return Object.values(map);
}

function ActivityTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl px-3.5 py-2.5 text-xs bg-surface-elevated border border-overlay/10 shadow-card">
      <p className="text-ink-3 mb-1 font-medium">{label}</p>
      {payload.map(p => <p key={p.name} className="flex items-center gap-1.5 py-0.5"><span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: p.color }} /><span className="text-ink-2">{p.name}</span><span className="font-bold ml-auto pl-3 tabular-nums text-ink-1">{p.value}</span></p>)}
    </div>
  );
}

function Volume() {
  const [days, setDays] = useState(7), read = useRead(`/dashboard/activity?days=${days}`);
  const data = read && byDay(read, days);
  return (
    <div className="space-y-3">
      <Choice label="Période" value={days} onChange={setDays} options={[7, 14, 30].map(n => [n, `${n} jours`])} />
      {read === null ? <Wait /> : !data ? <Nothing text="Indisponible pour l'instant." /> : (
        <>
          <ResponsiveContainer width="100%" height={200}>
            <AreaChart data={data} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
              <CartesianGrid stroke="var(--color-overlay)" strokeOpacity={0.06} vertical={false} />
              <XAxis dataKey="date" tick={TICK} axisLine={false} tickLine={false} /><YAxis tick={TICK} axisLine={false} tickLine={false} allowDecimals={false} />
              <Tooltip content={<ActivityTip />} /><Legend wrapperStyle={{ fontSize: '11px' }} />
              <Area type="monotone" dataKey="opened" name="Ouverts" stroke="#7c6ef3" fill="#7c6ef3" fillOpacity={0.15} strokeWidth={2} dot={false} />
              <Area type="monotone" dataKey="closed" name="Fermés" stroke="#10b981" fill="#10b981" fillOpacity={0.12} strokeWidth={2} dot={false} />
              <Area type="monotone" dataKey="unclaimed" name="Non attribués" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.08} strokeWidth={1.5} dot={false} strokeDasharray="4 2" />
            </AreaChart>
          </ResponsiveContainer>
          <ChartData label="Activité des tickets" data={data} x={['Jour', 'date']} series={[['Ouverts', 'opened'], ['Fermés', 'closed'], ['Non attribués', 'unclaimed']]} />
        </>
      )}
    </div>
  );
}

function Hours() {
  const data = useRead('/dashboard/heatmap');
  if (data === null) return <Wait />;
  if (!Array.isArray(data) || !data.length) return <Nothing />;
  const max = Math.max(1, ...data.map(h => h.count));
  return (
    <>
      <p className="mb-2 text-xs text-ink-3">Tickets ouverts par heure, sur les 30 derniers jours.</p>
      <ResponsiveContainer width="100%" height={120}>
        <BarChart data={data} margin={{ top: 0, right: 0, left: -30, bottom: 0 }}>
          <XAxis dataKey="hour" tick={TICK} tickFormatter={h => (h % 6 === 0 ? `${String(h).padStart(2, '0')}h` : '')} axisLine={false} tickLine={false} /><YAxis tick={TICK} axisLine={false} tickLine={false} allowDecimals={false} />
          <Tooltip formatter={v => [v, 'Tickets']} labelFormatter={h => `${String(h).padStart(2, '0')}:00`} contentStyle={TIP} />
          <Bar dataKey="count" radius={[3, 3, 0, 0]}>{data.map(h => <Cell key={h.hour} fill={`rgba(124,110,243,${0.35 + 0.6 * (h.count / max)})`} />)}</Bar>
        </BarChart>
      </ResponsiveContainer>
      <ChartData label="Heures d'arrivée" data={data} x={['Heure', h => `${String(h.hour).padStart(2, '0')} h`]} series={[['Tickets', 'count']]} />
    </>
  );
}

function Priorities({ of }) {
  const data = PRIORITIES.map(([key, name, color]) => ({ key, name, color, value: of?.[key] || 0 })), total = data.reduce((n, d) => n + d.value, 0);
  if (!total) return <Nothing text="Aucun ticket" />;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <div className="w-40 shrink-0"><ResponsiveContainer width="100%" height={150}><PieChart>
        <Pie data={data} cx="50%" cy="50%" innerRadius={42} outerRadius={64} dataKey="value" paddingAngle={3} stroke="none">{data.map(d => <Cell key={d.key} fill={d.color} />)}</Pie>
        <Tooltip formatter={(v, n) => [v, n]} contentStyle={TIP} />
      </PieChart></ResponsiveContainer></div>
      <dl data-chart-data className="flex-1 min-w-44 max-w-sm space-y-2">
        {data.map(d => <div key={d.key} className="flex items-center gap-2 text-xs"><span className="w-2 h-2 rounded-full shrink-0" style={{ background: d.color }} aria-hidden="true" /><dt className="text-ink-2">{d.name}</dt><dd className="ml-auto font-semibold text-ink-1 tabular-nums">{d.value}</dd><dd className="w-12 text-right text-ink-3 tabular-nums">{`${Math.round((100 * d.value) / total)} %`}</dd></div>)}
      </dl>
    </div>
  );
}

const Ranked = ({ rows }) => (
  <ol className="space-y-1.5">{rows.map((r, i) => (
    <li key={r.id} className="flex items-center gap-3 rounded-xl bg-surface px-3 py-2">
      <span className="w-5 text-xs font-bold text-ink-3 tabular-nums">{i + 1}</span><span className="flex-1 min-w-0 wrap-anywhere text-sm text-ink-1" translate="no">{r.name}</span>
      <span className="text-xs text-ink-2 tabular-nums">{r.text}</span>{r.rating && <span className="text-xs text-amber-400 tabular-nums">{`★ ${r.rating}`}</span>}
    </li>))}
  </ol>
);

function People() {
  const [period, setPeriod] = useState('month');
  const top = useRead('/dashboard/top-staff'), board = useRead(`/dashboard/leaderboard?period=${period}`);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <section className="min-w-0"><h4 className="mb-2 text-xs font-semibold text-ink-2">Le plus de tickets fermés (actifs ces 7 jours)</h4>
        {top === null ? <Wait /> : !top?.length ? <Nothing /> : <Ranked rows={top.map(s => ({ id: s.admin_id, name: s.admin_tag, text: `${s.tickets_closed} fermé(s)`, rating: s.avgRating }))} />}
      </section>
      {board?.enabled !== false && (
        <section className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2"><h4 className="text-xs font-semibold text-ink-2">Classement, par tickets traités</h4><span className="ml-auto"><Choice label="Période du classement" value={period} onChange={setPeriod} options={[['week', 'Semaine'], ['month', 'Mois']]} /></span></div>
          {board === null ? <Wait /> : !board?.staff?.length ? <Nothing text="Pas encore de données" /> : <Ranked rows={board.staff.slice(0, 5).map(s => ({ id: s.userId, name: s.username, text: `${s.ticketsHandled} traité(s)`, rating: s.avgRating ? parseFloat(s.avgRating).toFixed(1) : null }))} />}
        </section>
      )}
    </div>
  );
}

export default function SpaceFigures() {
  const [params, setParams] = useSearchParams();
  const open = params.get('chiffres');
  const show = id => setParams(p => { const n = new URLSearchParams(p); if (id) n.set('chiffres', id); else n.delete('chiffres'); return n; }, { replace: true });
  const [stats, setStats] = useState(null);
  const load = useCallback(() => { api.get('/dashboard/stats').then(r => setStats(r.data || false)).catch(() => setStats(s => s || false)); }, []);
  useEffect(() => { load(); }, [load]);
  useAutoRefresh(load);
  useSSE({ new_ticket: load });
  const rating = stats?.avgRating ? `${stats.avgRating}/5` : '—';
  const times = stats && [
    ['1re réponse, en moyenne', fmtDuration(stats.avgResponseSeconds)], ['Résolution, en moyenne', fmtDuration(stats.avgResolutionSeconds)],
    ['Note moyenne', rating, stats.totalRatings ? `${stats.totalRatings} avis` : null], ['Tickets ouverts pris en charge', stats.claimRate != null ? `${stats.claimRate} %` : '—'], ['Tickets fermés depuis le début', stats.closedTickets ?? '—'],
  ];
  return (
    <section aria-labelledby="chiffres" data-home="figures" className="space-y-3">
      <h2 id="chiffres" className="pt-2 text-base font-semibold text-ink-1">Chiffres de l'espace</h2>
      {stats === false ? <p className="text-sm text-ink-3">Indisponible pour l'instant.</p> : (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          {!stats ? Array.from({ length: 4 }, (_, i) => <SkeletonCard key={i} />) : <>
            <StatCard label="Tickets ouverts" value={stats.openTickets} icon={Ticket} color="indigo" />
            <StatCard label="Non attribués" value={stats.unclaimedTickets} icon={AlertTriangle} color="amber" sub={stats.unclaimedTickets > 0 ? 'en attente' : null} />
            <StatCard label="Ouverts aujourd'hui" value={stats.openedToday} icon={TrendingUp} color="sky" />
            <StatCard label="Fermés aujourd'hui" value={stats.closedToday} icon={CheckCircle} color="emerald" />
          </>}
        </div>
      )}
      <Folds heading="h3" open={open} onOpen={show} items={[
        { id: 'delais', title: 'Délais et satisfaction', icon: Clock, summary: stats ? `1re réponse ${fmtDuration(stats.avgResponseSeconds)} · résolution ${fmtDuration(stats.avgResolutionSeconds)} · note ${rating}` : null,
          content: !times ? <Wait /> : <dl className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">{times.map(([l, v, sub]) => <div key={l} className="min-w-0 rounded-xl bg-surface p-3"><dt className="text-xs text-ink-3">{l}</dt><dd className="mt-1 text-lg font-semibold text-ink-1 tabular-nums">{v}</dd>{sub && <dd className="text-[11px] text-ink-3">{sub}</dd>}</div>)}</dl> },
        { id: 'activite', title: 'Activité des tickets', icon: BarChart2, summary: 'Ouvertures, fermetures et tickets non attribués, jour par jour', content: <Volume /> },
        { id: 'priorites', title: 'Répartition par priorité', icon: Flag, summary: 'Tous les tickets, ouverts et fermés', content: stats ? <Priorities of={stats.priorityBreakdown} /> : <Wait /> },
        { id: 'heures', title: 'Heures d\'arrivée', icon: Clock, summary: 'À quelle heure les tickets s\'ouvrent', content: <Hours /> },
        { id: 'equipe', title: 'Dans l\'équipe', icon: Users, summary: 'Qui a fermé et traité le plus de tickets', content: <People /> },
      ]} />
    </section>
  );
}
