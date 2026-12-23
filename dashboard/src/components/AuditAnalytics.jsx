import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts';
import toast from 'react-hot-toast';
import api from '../api';
import ChartData from './ChartData';

// Journal → Analytique: the same filters as the list
// Categorical slots in fixed order (CSS tokens, validated for both themes)
export const CATEGORY_ORDER = ['tickets', 'moderation', 'equipe', 'config', 'integrations'];
export const CATEGORY_COLOR = { tickets: 'var(--viz-1)', moderation: 'var(--viz-2)', equipe: 'var(--viz-3)', config: 'var(--viz-4)', integrations: 'var(--viz-5)' };

function ChartTooltip({ active, payload, label, meta }) {
  if (!active || !payload?.length) return null;
  const rows = payload.filter(p => p.value > 0);
  return (
    <div className="bg-surface-elevated border border-overlay/10 rounded-xl px-3 py-2 text-xs shadow-xl">
      <p className="text-ink-1 font-semibold mb-1">{label}</p>
      {rows.length === 0 && <p className="text-ink-4">Aucune action</p>}
      {rows.map(p => (
        <p key={p.dataKey} className="flex items-center gap-2 text-ink-2">
          <span className="w-2 h-2 rounded-xs" style={{ background: p.color }} />
          {meta.categories?.[p.dataKey] || p.name} <span className="ml-auto pl-3 text-ink-1 tabular-nums">{p.value}</span>
        </p>
      ))}
    </div>
  );
}

// Horizontal bar list: label · bar · value (values always visible — no reliance on color alone)
function RankList({ items, max }) {
  if (!items.length) return <p className="text-xs text-ink-4 py-4 text-center">Aucune donnée</p>;
  return (
    <ul className="space-y-2">
      {items.map(it => (
        <li key={it.key} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-xs">
          <span className="text-ink-2 truncate" title={it.label}>{it.label}</span>
          <span className="h-2 rounded-r-[4px] bg-(--viz-1)" style={{ width: `${Math.max(2, (it.n / max) * 100)}%` }} />
          <span className="text-ink-1 tabular-nums">{it.n}</span>
        </li>
      ))}
    </ul>
  );
}

export default function AuditAnalytics({ filters, meta }) {
  const [days, setDays] = useState(30);
  const [stats, setStats] = useState(null);

  const asked = JSON.stringify(filters);
  useEffect(() => {
    const params = { days, ...JSON.parse(asked) };
    api.get('/audit/stats', { params }).then(r => setStats(r.data)).catch(err => toast.error(err.response?.data?.error || 'Erreur chargement'));
  }, [days, asked]);

  const timeline = useMemo(() => (stats?.timeline || []).map(t => ({ ...t, label: t.day.slice(8, 10) + '/' + t.day.slice(5, 7) })), [stats]);
  const usedCategories = CATEGORY_ORDER.filter(c => timeline.some(t => t[c] > 0));
  const card = 'bg-overlay/2.5 rounded-2xl border border-overlay/6 p-5';

  if (!stats) return <div className="flex justify-center py-16"><RefreshCw size={18} className="animate-spin text-ink-4" /></div>;

  const actionItems = stats.actions.slice(0, 10).map(a => ({ key: a.action, label: meta.actions?.[a.action]?.label || a.action, n: a.n }));
  const actorItems = stats.actors.map(a => ({ key: `${a.actor_id}:${a.source}`, label: `${a.actor_tag}${a.source !== 'dashboard' ? ` (${meta.sources?.[a.source] || a.source})` : ''}`, n: a.n }));
  const sourceItems = stats.sources.map(s => ({ key: s.source, label: meta.sources?.[s.source] || s.source, n: s.n })).sort((a, b) => b.n - a.n);
  const busiest = stats.hours.reduce((m, h) => (h.n > m.n ? h : m), { hour: 0, n: 0 });

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        {[7, 30, 90].map(d => (
          <button key={d} onClick={() => setDays(d)}
            className={`px-3 py-1.5 rounded-xl text-xs font-medium border ${days === d ? 'bg-primary/15 text-primary-light border-primary/40' : 'bg-surface border-overlay/[0.07] text-ink-3 hover:text-ink-1'}`}>
            {d} jours
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          ['Actions', stats.total],
          ['Par jour (moy.)', (stats.total / stats.days).toFixed(1)],
          ['Acteurs distincts', new Set(stats.actors.map(a => a.actor_id)).size + (stats.actors.length === 10 ? '+' : '')],
          ['Heure la plus active', busiest.n ? `${busiest.hour} h` : '—'],
        ].map(([label, value]) => (
          <div key={label} className={card}>
            <p className="text-[11px] text-ink-4">{label}</p>
            <p className="text-2xl font-bold text-ink-1 tabular-nums mt-1">{value}</p>
          </div>
        ))}
      </div>

      <div className={card}>
        <h3 className="text-sm font-semibold text-ink-1 mb-3">Actions par jour et par catégorie</h3>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={timeline} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: 'var(--text-3)', fontSize: 10 }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
            <YAxis allowDecimals={false} tick={{ fill: 'var(--text-3)', fontSize: 10 }} axisLine={false} tickLine={false} />
            <Tooltip content={<ChartTooltip meta={meta} />} cursor={{ fill: 'rgba(255,255,255,0.04)' }} />
            <Legend formatter={v => <span className="text-xs text-ink-2">{meta.categories?.[v] || v}</span>} iconType="square" iconSize={9} />
            {usedCategories.map((c, i) => (
              <Bar key={c} dataKey={c} stackId="a" fill={CATEGORY_COLOR[c]} stroke="var(--color-surface-card)" strokeWidth={2}
                maxBarSize={28} radius={i === usedCategories.length - 1 ? [4, 4, 0, 0] : 0} />
            ))}
          </BarChart>
        </ResponsiveContainer>
<ChartData label="Actions par jour et par catégorie" data={timeline} x={['Jour', 'label']} series={usedCategories.map(c => [meta.categories?.[c] || c, d => d[c] || 0])} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className={card}>
          <h3 className="text-sm font-semibold text-ink-1 mb-3">Actions les plus fréquentes</h3>
          <RankList items={actionItems} max={actionItems[0]?.n || 1} />
        </div>
        <div className={card}>
          <h3 className="text-sm font-semibold text-ink-1 mb-3">Membres les plus actifs</h3>
          <RankList items={actorItems} max={actorItems[0]?.n || 1} />
        </div>
        <div className={card}>
          <h3 className="text-sm font-semibold text-ink-1 mb-3">Origine des actions</h3>
          <RankList items={sourceItems} max={sourceItems[0]?.n || 1} />
        </div>
        <div className={card}>
          <h3 className="text-sm font-semibold text-ink-1 mb-3">Activité par heure</h3>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={stats.hours} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="hour" tickFormatter={h => `${h}h`} tick={{ fill: 'var(--text-3)', fontSize: 10 }} axisLine={false} tickLine={false} interval={2} />
              <YAxis allowDecimals={false} tick={{ fill: 'var(--text-3)', fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip formatter={v => [v, 'Actions']} labelFormatter={h => `${h} h – ${h + 1} h`}
                contentStyle={{ background: 'var(--color-surface-elevated)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 12 }} />
              <Bar dataKey="n" fill="var(--viz-1)" radius={[4, 4, 0, 0]} maxBarSize={14} />
            </BarChart>
          </ResponsiveContainer>
<ChartData label="Activité par heure" data={stats.hours} x={['Heure', h => `${h.hour} h`]} series={[['Actions', 'n']]} />
        </div>
      </div>
    </div>
  );
}
