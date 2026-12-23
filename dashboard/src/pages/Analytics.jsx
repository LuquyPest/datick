import React, { useEffect, useState, useCallback } from 'react';
import {
  BarChart2, Activity, Users, Shield, Clock, AlertTriangle,
  TrendingUp, CheckCircle, RefreshCw, Star, Download, Timer, X, Table2, MonitorPlay
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import ReportBuilder, { CalculationMethods } from '../components/ReportBuilder';
import { fmtSeconds } from '../utils/duration';
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend, LineChart, Line
} from 'recharts';
import api from '../api';
import toast from 'react-hot-toast';
import { useAuth } from '../App';
import { fmtDay } from '../utils/format';
import Badge from '../components/Badge';
import { SkeletonCard } from '../components/Skeleton';
import { fmtMinutes } from '../components/SlaBadge';
import SlaCompliance from '../components/SlaCompliance';
import Figure from '../components/Figure';
import ChartData from '../components/ChartData';
import ForecastTab from '../components/ForecastTab';
import PeriodBar, { readPeriod } from '../components/PeriodBar';

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmtDate(d) {
  return fmtDay(d, { day: '2-digit', month: 'short' });
}

// One point per day of the period, days without a ticket included
function buildVolumeData(opened, closed, { from, to }) {
  const map = {};
  for (const d = new Date(`${from}T12:00:00Z`), end = new Date(`${to}T12:00:00Z`); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const key = d.toISOString().slice(0, 10);
    map[key] = { day: key, date: fmtDate(`${key}T12:00:00`), opened: 0, closed: 0 };
  }
  opened.forEach(r => { if (map[r.date]) map[r.date].opened = r.count; });
  closed.forEach(r => { if (map[r.date]) map[r.date].closed = r.count; });
  return Object.values(map);
}

const HOUR_LABELS = Array.from({ length: 24 }, (_, h) => `${h}h`);

const SLA_COLORS = {
  ok: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
  approaching: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
  warning: 'text-orange-400 bg-orange-500/10 border-orange-500/20',
  critical: 'text-red-400 bg-red-500/10 border-red-500/20',
};
const SLA_LABELS = { ok: 'OK', approaching: 'Bientôt', warning: 'Dépassé', critical: 'Critique' };

const PRIORITY = { low: 'Basse', normal: 'Normale', urgent: 'Urgente' };
const GRID = 'rgb(var(--overlay-rgb, 128 128 128) / 0.15)';
const TICK = { fontSize: 10, fill: 'var(--color-ink-3)' };

function ChartCard({ title, icon: Icon, children, action }) {
  return (
    <div className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icon size={15} className="text-primary-light" />
          <h3 className="text-sm font-semibold text-ink-2">{title}</h3>
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-surface-elevated border border-overlay/10 rounded-xl px-3.5 py-2.5 text-xs shadow-2xl">
      <p className="text-ink-3 mb-2 font-medium">{label}</p>
      {payload.map(p => (
        <p key={p.name} className="flex items-center gap-1.5 py-0.5" style={{ color: p.color }}>
          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: p.color }} />
          <span className="text-ink-2">{p.name}</span>
          <span className="font-bold ml-auto pl-3 tabular-nums">{p.value}</span>
        </p>
      ))}
    </div>
  );
}

// ── Tab: Volume & Tendances ───────────────────────────────────────────────────

function TabVolume({ period }) {
  const { params } = period;
  const [volume, setVolume]     = useState(null);
  const [hourly, setHourly]     = useState(null);
  const [subjects, setSubjects] = useState(null);
  const [trend, setTrend]       = useState(null);
  const [loading, setLoading]   = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.get('/analytics/volume', { params }),
      api.get('/analytics/hourly', { params }),
      api.get('/analytics/subjects', { params }),
      api.get('/analytics/response-trend', { params }),
    ]).then(([v, h, s, t]) => {
      setVolume(v.data);
      setHourly(h.data);
      setSubjects(s.data);
      setTrend(t.data);
    }).finally(() => setLoading(false));
  }, [period.key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <div className="space-y-4">{[...Array(4)].map((_, i) => <SkeletonCard key={i} />)}</div>;

  const volumeData = volume ? buildVolumeData(volume.opened, volume.closed, period) : [];
  const hourlyData = hourly ? hourly.map(h => ({ hour: h.hour, name: HOUR_LABELS[h.hour], count: h.count })) : [];

  return (
    <div className="space-y-5">
      {/* Volume chart */}
      <ChartCard title="Volume de tickets" icon={BarChart2}>
        <ResponsiveContainer width="100%" height={200}>
          <AreaChart data={volumeData} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
            <defs>
              <linearGradient id="gradOpened" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--viz-1)" stopOpacity={0.3} />
                <stop offset="95%" stopColor="var(--viz-1)" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="gradClosed" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--viz-2)" stopOpacity={0.3} />
                <stop offset="95%" stopColor="var(--viz-2)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
            <XAxis dataKey="date" tick={TICK} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis tick={TICK} axisLine={false} tickLine={false} />
            <Tooltip content={<CustomTooltip />} />
            <Legend wrapperStyle={{ fontSize: 11 }} itemSorter={null} formatter={v => <span className="text-ink-2">{v}</span>} />
            <Area type="monotone" dataKey="opened" name="Ouverts" stroke="var(--viz-1)" fill="url(#gradOpened)" strokeWidth={2} dot={false} />
            <Area type="monotone" dataKey="closed" name="Fermés" stroke="var(--viz-2)" fill="url(#gradClosed)" strokeWidth={2} dot={false} />
          </AreaChart>
        </ResponsiveContainer>
<ChartData label="Volume de tickets" data={volumeData} x={['Jour', 'date']} series={[['Ouverts', 'opened', r => ({ kind: 'day', day: r.day, event: 'opened' })], ['Fermés', 'closed', r => ({ kind: 'day', day: r.day, event: 'closed' })]]} />
      </ChartCard>

      {/* Hourly heatmap + subjects side by side */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* Hourly */}
        <ChartCard title="Répartition horaire" icon={Clock}>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={hourlyData} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
              <XAxis dataKey="name" tick={TICK} axisLine={false} tickLine={false}
                interval={2} />
              <YAxis tick={TICK} axisLine={false} tickLine={false} />
              <Tooltip content={<CustomTooltip />} />
              <Bar dataKey="count" name="Tickets" fill="var(--viz-1)" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
<ChartData label="Répartition horaire" data={hourlyData} x={['Heure', 'name']} series={[['Tickets', 'count', r => ({ kind: 'hour', hour: r.hour, ...params })]]} />
        </ChartCard>

        {/* Subjects, ranked */}
        <ChartCard title="Répartition par sujet" icon={Activity}>
          {subjects?.length ? (
            <ul className="space-y-2 max-h-52 overflow-y-auto pr-1" tabIndex={0} aria-label="Répartition par sujet">
              {subjects.map(r => (
                <li key={r.subject} className="grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-x-3 gap-y-1 text-xs">
                  <span className="truncate text-ink-1" title={r.subject} translate="no">{r.subject}</span>
                  <span className="text-right tabular-nums text-ink-1"><Figure q={{ kind: 'subject', key: r.subject, ...params }} title={r.subject}>{r.count}</Figure></span>
                  <span className="h-2 rounded-r-[4px] bg-[var(--viz-1)]" style={{ width: `${Math.max(2, (100 * r.count) / subjects[0].count)}%` }} aria-hidden="true" />
                </li>
              ))}
            </ul>
          ) : (
            <div className="h-[180px] flex items-center justify-center">
              <p className="text-xs text-ink-4">Aucun sujet configuré</p>
            </div>
          )}
        </ChartCard>
      </div>

      {/* Response time trend */}
      <ChartCard title="Tendance temps de première réponse" icon={TrendingUp}>
        {trend?.length ? (
          <>
          <ResponsiveContainer width="100%" height={160}>
            <LineChart data={trend} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={GRID} />
              <XAxis dataKey="date" tick={TICK} axisLine={false} tickLine={false} minTickGap={24} tickFormatter={fmtDate} />
              <YAxis tick={TICK} axisLine={false} tickLine={false}
                tickFormatter={v => `${v}m`} />
              <Tooltip formatter={(v) => [`${v} min`, 'Moy. réponse']} labelFormatter={fmtDate} />
              <Line type="monotone" dataKey="avgMinutes" name="Moy. réponse (min)"
                stroke="var(--viz-1)" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
          <ChartData label="Tendance temps de première réponse" data={trend} x={['Jour', 'date']} series={[['Moy. réponse (min)', 'avgMinutes']]} />
          </>
        ) : (
          <p className="text-xs text-ink-4 py-8 text-center">Pas encore assez de données</p>
        )}
      </ChartCard>
    </div>
  );
}

// ── Tab: SLA ──────────────────────────────────────────────────────────────────

function TabSLA({ period }) {
  const [tickets, setTickets] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.get('/analytics/sla').then(r => setTickets(r.data)).finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <SkeletonCard />;

  const counts = { ok: 0, approaching: 0, warning: 0, critical: 0 };
  tickets?.forEach(t => { counts[t.slaStatus] = (counts[t.slaStatus] || 0) + 1; });

  return (
    <div className="space-y-5">
      {/* v12 (ROADMAP 2.3): compliance over a period */}
      <SlaCompliance period={period} />
      <div className="pt-2">
        <h2 className="text-sm font-semibold text-ink-1">En ce moment</h2>
        <p className="text-xs text-ink-3">Tous les tickets ouverts, quelle que soit la période choisie.</p>
      </div>
      {/* Summary badges */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { key: 'ok', label: 'Dans les délais', icon: CheckCircle },
          { key: 'approaching', label: 'Approche limite', icon: Clock },
          { key: 'warning', label: 'Dépassé', icon: AlertTriangle },
          { key: 'critical', label: 'Critique', icon: AlertTriangle },
        ].map(({ key, label, icon: Icon }) => (
          <div key={key} className={`p-3 rounded-xl border ${SLA_COLORS[key].replace('text-', 'border-').replace('bg-', '').replace(/\s.*/,'')}`}
            style={{ background: 'rgba(255,255,255,0.02)' }}>
            <div className="flex items-center gap-2 mb-1">
              <Icon size={13} className={SLA_COLORS[key].split(' ')[0]} />
              <span className={`text-xs font-bold tabular-nums ${SLA_COLORS[key].split(' ')[0]}`}>{counts[key]}</span>
            </div>
            <p className="text-[10px] text-ink-4">{label}</p>
          </div>
        ))}
      </div>

      {/* Tickets table */}
      <div className="bg-surface-card border border-overlay/6 rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-overlay/6">
          <h3 className="text-sm font-semibold text-ink-2">Tickets ouverts — Vue SLA</h3>
          <button onClick={load} aria-label="Actualiser" title="Actualiser" className="p-1.5 text-ink-4 hover:text-ink-1 transition-colors rounded-lg hover:bg-overlay/5">
            <RefreshCw size={13} aria-hidden="true" />
          </button>
        </div>
        {tickets?.length === 0 ? (
          <p className="text-sm text-ink-4 text-center py-10">Aucun ticket ouvert</p>
        ) : (
          <div className="divide-y divide-overlay/4">
            {tickets?.map(t => {
              const hours = Math.floor(t.age_minutes / 60);
              const mins = t.age_minutes % 60;
              const age = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
              const sc = SLA_COLORS[t.slaStatus];
              return (
                <div key={t.id}
                  className="flex items-center gap-4 px-5 py-3 hover:bg-overlay/2 transition-colors">
                  <span className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-md border ${sc}`}>
                    {SLA_LABELS[t.slaStatus]}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-ink-1 truncate">
                      #{t.id} · {t.owner_tag}
                      {t.subject && <span className="text-ink-4"> · {t.subject}</span>}
                    </p>
                    <p className="text-[10px] text-ink-4">
                      {t.claimer_name ? <><span>Attribué à</span> <span translate="no">{t.claimer_name}</span></> : <span>Non attribué</span>}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-mono tabular-nums text-ink-3">{age}</p>
                    <Badge variant={t.priority === 'urgent' ? 'danger' : t.priority === 'low' ? 'muted' : 'default'}
                      className="text-[9px]">
                      {PRIORITY[t.priority] || t.priority}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Tab: Comparatif Staff ─────────────────────────────────────────────────────

function TabStaff({ period }) {
  const [all, setAll]         = useState(false);
  const [staff, setStaff]     = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api.get('/analytics/staff-compare', { params: all ? { period: 'all' } : period.params })
      .then(r => setStaff(r.data))
      .finally(() => setLoading(false));
  }, [period.key, all]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 text-xs text-ink-2"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} className="accent-primary" />Depuis le début, sans tenir compte de la période</label>
        <StatsCsvDownload period={period} />
      </div>

      {loading ? <SkeletonCard /> : (
        <div className="bg-surface-card border border-overlay/6 rounded-2xl overflow-hidden">
          {staff?.length === 0 ? (
            <p className="text-sm text-ink-4 text-center py-10">Aucune donnée staff pour cette période</p>
          ) : (
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Comparatif Staff">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-overlay/6">
                  {['#', 'Staff', 'Tickets', 'Fermetures', 'Note moy.', 'Temps de réponse'].map(h => (
                    <th key={h} className="px-4 py-3 text-left text-[10px] font-semibold text-ink-4 uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-overlay/4">
                {staff?.map(s => (
                  <tr key={s.userId} className="hover:bg-overlay/2 transition-colors">
                    <td className="px-4 py-3 text-ink-4 font-mono tabular-nums">
                      <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-bold
                                       ${s.rank === 1 ? 'bg-amber-500/20 text-amber-300' :
                                         s.rank === 2 ? 'bg-slate-400/20 text-slate-300' :
                                         s.rank === 3 ? 'bg-orange-600/20 text-orange-400' :
                                         'text-ink-4'}`}>
                        {s.rank}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-ink-1 font-medium truncate max-w-[120px]">{s.username}</p>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-2 font-medium">{s.ticketsHandled}</td>
                    <td className="px-4 py-3 tabular-nums text-ink-2">{s.closures}</td>
                    <td className="px-4 py-3 tabular-nums">
                      {s.avgRating ? (
                        <span className="text-amber-300">★ {parseFloat(s.avgRating).toFixed(1)}</span>
                      ) : (
                        <span className="text-ink-4">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-3">
                      {s.avgFirstResponseMin ? fmtMinutes(s.avgFirstResponseMin) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ── Quality: first response, per-stage SLA compliance, satisfaction ──────────

const STAGE_NAME = { open: 'Ouvert', waiting: 'En attente', in_progress: 'En cours' };
const qcard = 'bg-surface-card border border-overlay/6 rounded-2xl p-5';

function Metric({ label, value, sub }) {
  return (
    <div className={qcard}>
      <p className="text-[11px] text-ink-4">{label}</p>
      <p className="text-2xl font-bold text-ink-1 tabular-nums mt-1">{value ?? '—'}</p>
      {sub && <p className="text-[11px] text-ink-3 mt-0.5">{sub}</p>}
    </div>
  );
}

// Time spent: per member (team view for fondateur / view_audit, own time otherwise), per subject,
// longest tickets
function TabTime({ period }) {
  const [data, setData] = useState(null);
  useEffect(() => { setData(null); api.get('/analytics/time', { params: period.params }).then(r => setData(r.data)).catch(() => setData(false)); }, [period.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const bar = (v, max) => <span className="block h-1.5 rounded-full bg-primary/70" style={{ width: `${Math.max(2, Math.round(100 * v / Math.max(1, max)))}%` }} />;
  const Table = ({ title, rows, label, extra }) => (
    <ChartCard title={title} icon={Timer}>
      {!rows.length ? <p className="text-xs text-ink-4">Aucun temps enregistré sur la période</p> : (
        <ul className="space-y-2.5">
          {rows.map((r, i) => (
            <li key={i} className="text-xs">
              <div className="flex items-baseline gap-2"><span className="text-ink-1 flex-1 truncate">{label(r)}</span><span className="text-ink-1 font-semibold tabular-nums">{fmtSeconds(r.seconds)}</span></div>
              {extra && <p className="text-[11px] text-ink-4">{extra(r)}</p>}
              <div className="mt-1">{bar(r.seconds, rows[0].seconds)}</div>
            </li>
          ))}
        </ul>
      )}
    </ChartCard>
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-ink-2 flex-1">{data ? <>Total : <strong className="text-ink-1">{fmtSeconds(data.total)}</strong>{data.scope === 'mine' ? ' (ton temps uniquement)' : ''}</> : ' '}</p>
        <a href={`/api/analytics/export/time.csv?${period.qs}`} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-primary-light bg-primary/10 border border-primary/20 hover:bg-primary/20">
          <Download size={12} /> Exporter le détail (CSV)
        </a>
      </div>
      {data === false && <p className="text-sm text-red-400">Impossible de charger le temps passé.</p>}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Table title={data.scope === 'mine' ? 'Mon temps' : 'Par membre du staff'} rows={data.byUser} label={r => r.user_tag} extra={r => `${r.tickets} ticket(s) · ${fmtSeconds(r.perTicket)} par ticket`} />
          <Table title="Par sujet" rows={data.bySubject} label={r => r.subject} extra={r => `${r.tickets} ticket(s) · ${fmtSeconds(r.perTicket)} par ticket`} />
          <Table title="Tickets les plus longs" rows={data.top} label={r => `#${r.ticket_id} ${r.subject || ''}`} />
        </div>
      )}
    </div>
  );
}

function TabQuality({ period }) {
  const [q, setQ] = useState(null);
  useEffect(() => { setQ(null); api.get('/analytics/quality', { params: period.params }).then(r => setQ(r.data)).catch(() => setQ(false)); }, [period.key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (q === null) return <div className="space-y-4">{[...Array(3)].map((_, i) => <SkeletonCard key={i} />)}</div>;
  if (q === false) return <p className="text-sm text-ink-4">Impossible de charger les statistiques.</p>;
  const fr = q.firstResponse;
  const maxN = Math.max(1, ...q.satisfaction.distribution.map(d => d.n));
  return (
    <div className="space-y-5">
      <h2 className="text-sm font-semibold text-ink-1">Temps de première réponse</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Metric label="Médiane" value={fr.medianMinutes != null ? fmtMinutes(fr.medianMinutes) : null} sub={fr.p90Minutes != null ? `90e centile ${fmtMinutes(fr.p90Minutes)} · moyenne ${fmtMinutes(fr.avgMinutes)}` : null} />
        <Metric label="Répondus en moins d'1 h" value={fr.within1h != null ? `${fr.within1h} %` : null} sub={fr.within4h != null ? `${fr.within4h} % en moins de 4 h` : null} />
        <Metric label="Répondus en moins de 24 h" value={fr.within24h != null ? `${fr.within24h} %` : null} />
        <Metric label="Sans réponse" value={fr.unanswered} sub={`sur ${fr.tickets} ticket(s) ouverts sur la période`} />
      </div>

      <div className={`${qcard} overflow-x-auto`} tabIndex={0} role="region" aria-label="Respect des délais par statut">
        <h2 className="text-sm font-semibold text-ink-1 mb-1">Respect des délais par statut</h2>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-[11px] text-ink-4 border-b border-overlay/6">
              {['Statut', 'Délai', 'Passages mesurés', 'Durée médiane', '90e centile', 'Hors délai', 'Respect'].map(h => <th key={h} className="py-2 pr-4 font-semibold">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-overlay/4">
            {q.stages.map(s => (
              <tr key={s.stage}>
                <td className="py-2.5 pr-4 text-ink-1 font-medium">{STAGE_NAME[s.stage] || s.label}</td>
                <td className="py-2.5 pr-4 text-ink-2">{s.slaHours ? `${s.slaHours} h` : 'aucun'}</td>
                <td className="py-2.5 pr-4 text-ink-2 tabular-nums">{s.measured}{s.ongoing ? <span className="text-ink-4"> (+{s.ongoing} en cours)</span> : null}</td>
                <td className="py-2.5 pr-4 text-ink-2 tabular-nums">{s.medianMinutes != null ? fmtMinutes(s.medianMinutes) : '—'}</td>
                <td className="py-2.5 pr-4 text-ink-2 tabular-nums">{s.p90Minutes != null ? fmtMinutes(s.p90Minutes) : '—'}</td>
                <td className="py-2.5 pr-4 tabular-nums text-ink-2">{s.slaHours ? s.breached : '—'}</td>
                <td className="py-2.5 pr-4">
                  {s.compliance == null ? <span className="text-ink-4">—</span> : (
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-24 rounded-full bg-overlay/6 overflow-hidden">
                        <span className="block h-full rounded-r-[4px] bg-[var(--viz-1)]" style={{ width: `${s.compliance}%` }} />
                      </span>
                      <span className="text-ink-1 tabular-nums">{s.compliance} %</span>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_2fr] gap-4">
        <div className={qcard}>
          <h2 className="text-sm font-semibold text-ink-1 mb-1">Satisfaction</h2>
          <p className="text-[11px] text-ink-4 mb-3">{q.satisfaction.total} note(s){q.satisfaction.average != null ? ` · moyenne ${q.satisfaction.average} / 5` : ''}</p>
          <ul className="space-y-2">
            {[...q.satisfaction.distribution].reverse().map(d => (
              <li key={d.rating} className="grid grid-cols-[3rem_1fr_2rem] items-center gap-2 text-xs">
                <span className="text-ink-2 flex items-center gap-0.5">{d.rating} <Star size={10} className="text-amber-400" fill="currentColor" /></span>
                <span className="h-2 rounded-r-[4px] bg-[var(--viz-1)]" style={{ width: `${Math.max(2, (d.n / maxN) * 100)}%` }} />
                <span className="text-ink-1 tabular-nums text-right">{d.n}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className={qcard}>
          <h2 className="text-sm font-semibold text-ink-1 mb-3">Commentaires des membres</h2>
          {q.satisfaction.comments.length === 0 ? (
            <p className="text-xs text-ink-4">Aucun commentaire sur la période.</p>
          ) : (
            <ul className="space-y-3 max-h-80 overflow-y-auto">
              {q.satisfaction.comments.map(c => (
                <li key={`${c.ticket_id}-${c.rated_at}`} className="text-xs">
                  <p className="text-ink-2 whitespace-pre-wrap break-words">« {c.comment} »</p>
                  <p className="text-[10px] text-ink-4 mt-0.5">
                    {'★'.repeat(c.rating)}{'☆'.repeat(5 - c.rating)} · {c.owner_tag} ·{' '}
                    <a href={`/tickets/${c.ticket_id}`} className="hover:text-primary-light">#{c.ticket_id}{c.subject ? ` — ${c.subject}` : ''}</a> · {fmtDate(c.rated_at)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

// Monthly PDF report (founders and view_audit)
// This period so far vs the same length of the previous one (stat tiles with the change)
const PREVIOUS_LABEL = { month: 'même période du mois dernier', week: 'même période de la semaine dernière', '30d': '30 jours précédents', '90d': '90 jours précédents', other: 'période précédente de même durée' };
// better: 'up' | 'down' | null (neutral, e.g. the number of tickets received)
const COMPARE_METRICS = [
  ['opened', 'Tickets reçus', null, v => v],
  ['closed', 'Tickets fermés', 'up', v => v],
  ['replies', 'Réponses envoyées', 'up', v => v],
  ['firstResponseMedianMin', 'Première réponse (médiane)', 'down', v => (v === null ? null : fmtMinutes(v))],
  ['firstResponseP90Min', 'Première réponse (90e centile)', 'down', v => (v === null ? null : fmtMinutes(v))],
  ['resolutionMedianHours', 'Résolution (médiane)', 'down', v => (v === null ? null : `${String(v).replace('.', ',')} h`)],
  ['resolutionP90Hours', 'Résolution (90e centile)', 'down', v => (v === null ? null : `${String(v).replace('.', ',')} h`)],
  ['satisfaction', 'Satisfaction', 'up', v => (v === null ? null : `${String(v).replace('.', ',')}/5`)],
  ['reopened', 'Tickets réouverts', 'down', v => v],
];

function TabCompare({ period: shared }) {
  const params = shared.compare, period = params.period || 'other';
  const [data, setData] = useState(null);
  useEffect(() => { setData(null); api.get('/analytics/compare', { params }).then(r => setData(r.data)).catch(() => setData(false)); }, [shared.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const range = r => `${fmtDay(r.from, { day: 'numeric', month: 'short' })} → ${fmtDay(r.to, { day: 'numeric', month: 'short' })}`;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-ink-2 flex-1">{data ? <>Du {range(data.current)}, comparé à la {PREVIOUS_LABEL[period]} ({range(data.previous)})</> : ' '}</p>
      </div>
      {data === false && <p className="text-sm text-red-400">Impossible de charger la comparaison.</p>}
      {data === null && <div className="grid grid-cols-2 md:grid-cols-4 gap-4">{[0, 1, 2, 3].map(i => <SkeletonCard key={i} />)}</div>}
      {data && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {COMPARE_METRICS.map(([key, label, better, fmt]) => {
            const cur = data.current[key], prev = data.previous[key];
            const delta = cur !== null && prev !== null && prev !== 0 ? Math.round(((cur - prev) / Math.abs(prev)) * 100) : null;
            const good = better && delta ? (better === 'up' ? delta > 0 : delta < 0) : null;
            return (
              <div key={key} className={qcard}>
                <p className="text-[11px] text-ink-4">{label}</p>
                <p className="text-2xl font-bold text-ink-1 tabular-nums mt-1"><Figure q={['opened', 'closed', 'reopened'].includes(key) && cur ? { kind: 'compare', ...params, event: key } : null} title={label}>{fmt(cur) ?? '—'}</Figure></p>
                <p className="text-[11px] mt-0.5 tabular-nums">
                  {delta === null || delta === 0
                    ? <span className="text-ink-3">{delta === 0 ? '= ' : ''}avant : {fmt(prev) ?? '—'}</span>
                    : <><span className={good === null ? 'text-ink-2' : good ? 'text-emerald-400' : 'text-red-400'}>{delta > 0 ? '▲' : '▼'} {Math.abs(delta)} %</span><span className="text-ink-3"> · avant : {fmt(prev) ?? '—'}</span></>}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Share of closures followed by a reopening, per subject and per agent
function TabReopens({ period }) {
  const [data, setData] = useState(null);
  useEffect(() => { setData(null); api.get('/analytics/reopens', { params: period.params }).then(r => setData(r.data)).catch(() => setData(false)); }, [period.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const pct = v => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')} %`);
  const Table = ({ title, rows, by }) => (
    <ChartCard title={title} icon={RefreshCw}>
      {!rows.length ? <p className="text-xs text-ink-4">Aucune fermeture sur la période</p> : (
        <table className="w-full text-xs">
          <thead><tr className="text-ink-4 text-left"><th className="font-medium pb-2">&nbsp;</th><th className="font-medium pb-2 text-right">Fermetures</th><th className="font-medium pb-2 text-right">Réouverts</th><th className="font-medium pb-2 text-right">Taux</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.key} className="border-t border-overlay/6">
                <td className="py-1.5 pr-2 text-ink-1 truncate max-w-[12rem]" translate="no">{r.label}</td>
                <td className="py-1.5 text-right tabular-nums text-ink-2"><Figure q={r.closures ? { kind: 'reopens', by, key: r.key, event: 'closures', ...period.params } : null} title={`${r.label} · Fermetures`}>{r.closures}</Figure></td>
                <td className="py-1.5 text-right tabular-nums text-ink-2"><Figure q={r.reopened ? { kind: 'reopens', by, key: r.key, event: 'reopened', ...period.params } : null} title={`${r.label} · Réouverts`}>{r.reopened}</Figure></td>
                <td className={`py-1.5 text-right tabular-nums font-semibold ${r.rate >= 20 ? 'text-red-400' : r.rate >= 10 ? 'text-amber-400' : 'text-ink-1'}`}>{pct(r.rate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </ChartCard>
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-ink-2 flex-1">{data ? <>Taux de réouverture : <strong className="text-ink-1">{pct(data.overall.rate)}</strong> ({data.overall.reopened} sur {data.overall.closures} fermetures)</> : ' '}</p>
      </div>
      {data === false && <p className="text-sm text-red-400">Impossible de charger les réouvertures.</p>}
      {data && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Table title="Par sujet" rows={data.bySubject} by="subject" />
          <Table title={data.scope === 'mine' ? 'Mes fermetures' : 'Par membre du staff'} rows={data.byAgent} by="agent" />
        </div>
      )}
    </div>
  );
}

function MonthlyReportDownload() {
  const { user } = useAuth();
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const [month, setMonth] = useState(`${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`);
  if (!(user?.role === 'fondateur' || user?.permissions?.includes('view_audit'))) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-ink-3">Rapport mensuel :</span>
      <input type="month" value={month} max={`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`} onChange={e => setMonth(e.target.value)}
        aria-label="Mois du rapport" className="bg-surface border border-overlay/[0.07] text-ink-1 rounded-lg px-2 py-1.5 text-xs" />
      <a href={`/api/reports/monthly?month=${month}`} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold text-primary-light bg-primary/10 border border-primary/20 hover:bg-primary/20">
        <Download size={12} /> Télécharger le PDF
      </a>
    </div>
  );
}

// CSV of the per-member figures (only one's own row without fondateur / view_audit)
function StatsCsvDownload({ period }) {
  return (
    <a href={`/api/analytics/export/stats.csv?${period.qs}`} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-primary-light bg-primary/10 border border-primary/20 hover:bg-primary/20">
      <Download size={12} aria-hidden="true" /> Statistiques par membre (CSV)
    </a>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────────

// Reports by team, category, subject or channel (utils/breakdownReport.js), exportable as CSV
const BREAKDOWN_BY = [['team', 'Par équipe'], ['category', 'Par catégorie'], ['subject', 'Par sujet'], ['channel', 'Par canal'], ['type', 'Par type'], ['organization', 'Par organisation'], ['assignee', 'Par personne'], ['priority', 'Par priorité']];
// Response rate of the satisfaction survey and its extra questions (v5.6, utils/surveys.js)
function SurveyStats({ period }) {
  const [d, setD] = useState(null);
  useEffect(() => { api.get('/surveys/stats', { params: period.params }).then(r => setD(Array.isArray(r.data?.questions) ? r.data : null)).catch(() => setD(null)); }, [period.key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return null;
  return (
    <section className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-1.5">
      <h2 className="text-sm font-semibold text-ink-2">Enquête de satisfaction</h2>
      <p className="text-xs text-ink-2">{`${d.answered} réponse(s) sur ${d.sent} enquête(s) envoyée(s) · taux de réponse ${d.ratePct ?? '—'} %`}</p>
      {d.questions.map(q => <p key={q.id} className="text-xs text-ink-3">{`${q.label} : ${q.type === 'rating' ? `${q.average ?? '—'} / 5` : q.type === 'yesno' ? `${q.yesPct ?? '—'} % de oui` : q.type === 'nps' ? `NPS ${q.score ?? '—'} (${q.promotersPct ?? '—'} % de promoteurs, ${q.detractorsPct ?? '—'} % de détracteurs, ${q.answers} réponse(s))` : q.type === 'ces' ? `CES ${q.average ?? '—'} / 7 (${q.answers} réponse(s))` : `${q.answers} réponse(s)`}`}</p>)}
    </section>
  );
}

// Reports sent by e-mail on a schedule (v5.6, utils/scheduledReports.js)
function ScheduledReports() {
  const [list, setList] = useState(null);
  const [form, setForm] = useState({ name: '', by: 'organization', days: 7, format: 'xlsx', frequency: 'weekly', weekday: 1, monthday: 1, time: '08:00', recipients: '' });
  useEffect(() => { api.get('/analytics/scheduled').then(r => setList(Array.isArray(r.data?.reports) ? r.data.reports : false)).catch(() => setList(false)); }, []);
  if (!list) return null;
  const I = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs';
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const add = async () => { try { setList((await api.post('/analytics/scheduled', form)).data.reports); setForm(f => ({ ...f, name: '', recipients: '' })); toast.success('Rapport programmé'); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  const del = async id => { try { setList((await api.delete(`/analytics/scheduled/${id}`)).data.reports); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  return (
    <section className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-2">
      <h2 className="text-sm font-semibold text-ink-2">Rapports programmés</h2>
      {list.map(r => <p key={r.id} className="text-xs text-ink-2 flex items-center gap-2"><span className="flex-1">{`${r.name} · ${r.format.toUpperCase()} · ${r.frequency === 'weekly' ? 'chaque semaine' : 'chaque mois'} · ${r.recipients.join(', ')}`}</span>
        <button type="button" onClick={() => del(r.id)} aria-label={`Supprimer le rapport ${r.name}`} className="text-ink-4 hover:text-red-400"><X size={12} /></button></p>)}
      <div className="flex flex-wrap gap-1.5 items-center">
        <input value={form.name} onChange={e => set('name', e.target.value)} maxLength={80} placeholder="Hebdo direction" aria-label="Nom du rapport" className={`${I} w-36`} />
        <select value={form.by} onChange={e => set('by', e.target.value)} aria-label="Regrouper par" className={I}>{BREAKDOWN_BY.map(([id, l]) => <option key={id} value={id}>{l}</option>)}</select>
        <select value={form.days} onChange={e => set('days', Number(e.target.value))} aria-label="Sur" className={I}>{[7, 30, 90].map(d => <option key={d} value={d}>{`${d} derniers jours`}</option>)}</select>
        <select value={form.format} onChange={e => set('format', e.target.value)} aria-label="Format" className={I}><option value="xlsx">XLSX</option><option value="pdf">PDF</option><option value="csv">CSV</option></select>
        <select value={form.frequency} onChange={e => set('frequency', e.target.value)} aria-label="Envoi" className={I}><option value="weekly">Chaque lundi</option><option value="monthly">Le 1er du mois</option></select>
        <input type="time" value={form.time} onChange={e => set('time', e.target.value)} aria-label="Heure d'envoi" className={I} />
        <input value={form.recipients} onChange={e => set('recipients', e.target.value)} placeholder="direction@exemple.fr, compta@exemple.fr" aria-label="Destinataires" className={`${I} flex-1 min-w-48`} />
        <button type="button" onClick={add} disabled={!form.name.trim() || !form.recipients.trim()} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Programmer</button>
      </div>
    </section>
  );
}

function TabReports({ period }) {
  const [by, setBy] = useState('team');
  const params = { by, ...period.params };
  const qs = new URLSearchParams(params).toString();
  const [data, setData] = useState(null);
  useEffect(() => { setData(null); api.get('/analytics/breakdown', { params }).then(r => setData(r.data)).catch(() => setData(false)); }, [by, period.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const num = v => (v == null ? '—' : v);
  const behind = (r, measure, v, shown) => <Figure q={v ? { ...params, by: undefined, kind: 'cell', rows: by, row: r.key, measure } : null} title={r.label}>{shown ?? v}</Figure>;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1 flex-1" role="tablist" aria-label="Regrouper">
          {BREAKDOWN_BY.map(([id, label]) => (
            <button key={id} role="tab" aria-selected={by === id} onClick={() => setBy(id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border ${by === id ? 'bg-primary/15 text-primary-light border-primary/40' : 'bg-surface border-overlay/[0.07] text-ink-3 hover:text-ink-1'}`}>{label}</button>
          ))}
        </div>
        {['csv', 'xlsx', 'pdf'].map(f => (
          <a key={f} href={`/api/analytics/export/breakdown.${f}?${qs}`} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-primary-light bg-primary/10 border border-primary/20 hover:bg-primary/20">
            <Download size={12} /> {f.toUpperCase()}
          </a>
        ))}
      </div>
      {data === false && <p className="text-sm text-red-400">Impossible de charger le rapport.</p>}
      {data === null && <SkeletonCard />}
      {data && (
        <ChartCard title={`${data.total} ticket(s) ouvert(s) sur la période`} icon={BarChart2}>
          {!data.rows.length ? <p className="text-xs text-ink-4">Aucun ticket sur la période</p> : (
            <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Tableau du rapport">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-ink-3 border-b border-overlay/6">
                    {['Groupe', 'Ouverts', 'Fermés', 'Encore ouverts', '1re réponse (médiane)', '1re réponse (90e centile)', 'Résolution (médiane)', 'Résolution (90e centile)', 'Note', 'Temps passé', 'Escaladés', '1er contact'].map(h => <th key={h} scope="col" className="py-2 pr-3 font-medium whitespace-nowrap">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map(r => (
                    <tr key={r.key} className="border-b border-overlay/4 text-ink-2">
                      <th scope="row" className="py-2 pr-3 text-left font-medium text-ink-1">{r.label}</th>
                      <td className="py-2 pr-3 tabular-nums">{behind(r, 'opened', r.opened)}</td>
                      <td className="py-2 pr-3 tabular-nums">{behind(r, 'closed', r.closed)}</td>
                      <td className="py-2 pr-3 tabular-nums">{behind(r, 'stillOpen', r.stillOpen)}</td>
                      <td className="py-2 pr-3 tabular-nums">{r.firstResponseMedianMin == null ? '—' : fmtMinutes(r.firstResponseMedianMin)}</td>
                      <td className="py-2 pr-3 tabular-nums">{r.firstResponseP90Min == null ? '—' : fmtMinutes(r.firstResponseP90Min)}</td>
                      <td className="py-2 pr-3 tabular-nums">{r.resolutionMedianHours == null ? '—' : `${r.resolutionMedianHours} h`}</td>
                      <td className="py-2 pr-3 tabular-nums">{r.resolutionP90Hours == null ? '—' : `${r.resolutionP90Hours} h`}</td>
                      <td className="py-2 pr-3 tabular-nums whitespace-nowrap">{r.avgRating == null ? '—' : behind(r, 'avgRating', r.ratings, `${num(r.avgRating)} / 5 (${r.ratings})`)}</td>
                      <td className="py-2 pr-3 tabular-nums">{behind(r, 'timeHours', r.timeHours, `${r.timeHours} h`)}</td>
                      <td className="py-2 pr-3 tabular-nums">{r.escalated ? `${r.escalated} (${r.escalatedPct ?? 0} %)` : '—'}</td>
                      <td className="py-2 pr-3 tabular-nums">{r.firstContactPct == null ? '—' : `${r.firstContactPct} %`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ChartCard>
      )}
    </div>
  );
}

// v16.0: the ten reports in four groups; every ?tab= of before still opens its report
const GROUPS = [
  { id: 'activite', label: 'Activité', icon: BarChart2, tabs: [['volume', 'Volume & Tendances'], ['compare', 'Comparaison'], ['forecast', 'Prévision']] },
  { id: 'qualite', label: 'Délais et qualité', icon: Shield, tabs: [['sla', 'Vue SLA'], ['quality', 'Qualité'], ['reopens', 'Réouvertures']] },
  { id: 'equipe', label: 'Équipe', icon: Users, tabs: [['staff', 'Comparatif Staff'], ['time', 'Temps passé']] },
  { id: 'rapports', label: 'Rapports', icon: Table2, tabs: [['reports', 'Rapports par groupe'], ['builder', 'Constructeur']] },
];
// What only the report builder keeps in the address
const BUILDER_KEYS = ['rows', 'cols', 'measures', 'compare'];

export default function Analytics() {
  const [query, setQuery] = useSearchParams();
  const asked = query.get('tab');
  const group = GROUPS.find(g => g.tabs.some(t => t[0] === asked)) || GROUPS[0];
  const tab = group.tabs.some(t => t[0] === asked) ? asked : 'volume';
  const base = readPeriod(query);
  const period = { ...base, key: `${base.id}:${base.from}:${base.to}`, qs: new URLSearchParams(base.params).toString() };
  const patch = changes => setQuery(prev => {
    const next = new URLSearchParams(prev);
    for (const [k, v] of Object.entries(changes)) { if (v === null) next.delete(k); else next.set(k, v); }
    return next;
  }, { replace: true });
  const to = id => { const next = new URLSearchParams(query); BUILDER_KEYS.forEach(k => next.delete(k)); next.set('tab', id); return `/analytics?${next}`; };

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-5xl">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold text-ink-1 flex-1">Analytiques</h1>
        <PeriodBar period={period} onChange={patch} disabled={tab === 'forecast'} />
        <Link to="/noc" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-ink-2 bg-surface border border-overlay/8 hover:text-ink-1">
          <MonitorPlay size={13} /> Mode NOC
        </Link>
      </div>

      <div className="bg-surface-card border border-overlay/6 rounded-2xl">
        <nav aria-label="Groupes d'analyses" className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1.5 border-b border-overlay/6">
          {GROUPS.map(({ id, label, icon: Icon, tabs }) => (
            <Link key={id} to={to(tabs[0][0])} aria-current={group.id === id ? 'true' : undefined}
              className={`flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-medium transition-colors ${group.id === id ? 'bg-primary/15 text-primary-light' : 'text-ink-3 hover:text-ink-1 hover:bg-overlay/4'}`}>
              <Icon size={14} aria-hidden="true" /><span>{label}</span>
            </Link>
          ))}
        </nav>
        <nav aria-label="Analyses" className="flex flex-wrap gap-x-5 gap-y-1 px-4">
          {group.tabs.map(([id, label]) => (
            <Link key={id} to={to(id)} aria-current={tab === id ? 'page' : undefined}
              className={`py-2.5 text-xs font-medium border-b-2 -mb-px ${tab === id ? 'border-primary text-ink-1' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>{label}</Link>
          ))}
        </nav>
      </div>

      {tab === 'forecast' && <p className="text-xs text-ink-3">La prévision regarde les semaines à venir : la période du haut ne s'y applique pas.</p>}

      {tab === 'volume' && <TabVolume period={period} />}
      {tab === 'sla'    && <TabSLA period={period} />}
      {tab === 'quality' && <TabQuality period={period} />}
      {tab === 'staff'  && <TabStaff period={period} />}
      {tab === 'time'   && <TabTime period={period} />}
      {tab === 'compare' && <TabCompare period={period} />}
      {tab === 'forecast' && <ForecastTab />}
      {tab === 'reopens' && <TabReopens period={period} />}
      {tab === 'reports' && <><MonthlyReportDownload /><TabReports period={period} /><SurveyStats period={period} /><ScheduledReports /><CalculationMethods /></>}
      {tab === 'builder' && <ReportBuilder period={period} query={query} onQuery={patch} />}
    </div>
  );
}
