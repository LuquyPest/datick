import React from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Badge from '../Badge';
import ChartData from '../ChartData';
import { fmtDate, fmtDay } from '../../utils/format';

// The parts of « Mon activité », one open at a time (pages/Activity.jsx)
const BAR = '#6c5ce7', LINE = '#f59e0b';
const axis = { fontSize: 10, fill: 'var(--color-ink-3)' };
const weekLabel = d => fmtDay(d, { day: '2-digit', month: '2-digit' });
const LEVELS = ['bg-overlay/4 border-overlay/10', 'bg-primary/25 border-primary/20', 'bg-primary/45 border-primary/30', 'bg-primary/70 border-primary/50', 'bg-primary border-primary/80'];
const levelOf = n => (n === 0 ? 0 : n <= 2 ? 1 : n <= 5 ? 2 : n <= 10 ? 3 : 4);

function Tip({ active, payload, label, unit }) {
  if (!active || !payload?.length || payload[0].value == null) return null;
  return (
    <div className="bg-surface-elevated border border-overlay/10 rounded-lg px-3 py-2 text-xs shadow-card">
      <p className="text-ink-3">{`Semaine du ${weekLabel(label)}`}</p>
      <p className="text-ink-1 font-semibold">{`${payload[0].value}${unit}`}</p>
    </div>
  );
}

export function Trend({ weekly }) {
  const rated = weekly.some(w => w.rating != null);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <section className="min-w-0"><h3 className="mb-3 text-xs font-semibold text-ink-2">Réponses envoyées par semaine (12 semaines)</h3>
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={weekly} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
            <CartesianGrid stroke="var(--color-overlay)" strokeOpacity={0.06} vertical={false} />
            <XAxis dataKey="week" tickFormatter={weekLabel} tick={axis} axisLine={false} tickLine={false} interval={1} /><YAxis allowDecimals={false} tick={axis} axisLine={false} tickLine={false} />
            <Tooltip content={<Tip unit=" réponse(s)" />} cursor={{ fill: 'var(--color-overlay)', fillOpacity: 0.04 }} />
            <Bar dataKey="replies" fill={BAR} radius={[4, 4, 0, 0]} maxBarSize={18} />
          </BarChart>
        </ResponsiveContainer>
        <ChartData label="Réponses envoyées par semaine (12 semaines)" data={weekly} x={['Semaine', w => weekLabel(w.week)]} series={[['Réponses', 'replies'], ['Tickets fermés', 'closed']]} />
      </section>
      <section className="min-w-0"><h3 className="mb-3 text-xs font-semibold text-ink-2">Note moyenne reçue par semaine</h3>
        {rated ? (
          <>
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={weekly} margin={{ top: 4, right: 8, bottom: 0, left: -24 }}>
                <CartesianGrid stroke="var(--color-overlay)" strokeOpacity={0.06} vertical={false} />
                <XAxis dataKey="week" tickFormatter={weekLabel} tick={axis} axisLine={false} tickLine={false} interval={1} /><YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={axis} axisLine={false} tickLine={false} />
                <Tooltip content={<Tip unit="/5" />} />
                <Line dataKey="rating" stroke={LINE} strokeWidth={2} connectNulls dot={{ r: 4, fill: LINE, stroke: 'var(--color-surface-card)', strokeWidth: 2 }} />
              </LineChart>
            </ResponsiveContainer>
            <ChartData label="Note moyenne reçue par semaine" data={weekly} x={['Semaine', w => weekLabel(w.week)]} series={[['Note moyenne', 'rating']]} />
          </>
        ) : <p className="py-10 text-center text-xs text-ink-3">Pas encore de note sur ces 12 semaines.</p>}
      </section>
    </div>
  );
}

// Eight weeks of messages, a column a week; the exact values are in the table under it
export function DayByDay({ days }) {
  const weeks = Array.from({ length: Math.ceil(days.length / 7) }, (_, i) => days.slice(i * 7, i * 7 + 7));
  return (
    <>
      <p className="mb-3 text-xs text-ink-3">Réponses et notes internes écrites chaque jour, sur 8 semaines.</p>
      <div className="flex gap-1 max-w-xl" aria-hidden="true">
        {weeks.map(w => <div key={w[0].day} className="flex flex-1 flex-col gap-1">{w.map(d => <div key={d.day} title={`${fmtDay(d.day)} : ${d.count}`} className={`h-4 rounded-xs border ${LEVELS[levelOf(d.count)]}`} />)}</div>)}
      </div>
      <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-3" aria-hidden="true"><span>Moins</span>{LEVELS.map(l => <span key={l} className={`w-3 h-3 rounded-xs border ${l}`} />)}<span>Plus</span></p>
      <ChartData label="Jour par jour" data={[...days].reverse().filter(d => d.count > 0)} x={['Jour', d => fmtDay(d.day)]} series={[['Messages', 'count']]} />
    </>
  );
}

export function Reviews({ distribution, total, comments }) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <section className="min-w-0"><h3 className="mb-3 text-xs font-semibold text-ink-2">Répartition des notes de la période</h3>
        <ul className="space-y-2">
          {[...distribution].reverse().map(d => {
            const pct = total ? Math.round((d.count / total) * 100) : 0;
            return (
              <li key={d.rating} className="flex items-center gap-3 text-xs">
                <span className="w-10 text-ink-2 tabular-nums">{`${d.rating} ★`}</span>
                <span className="flex-1 h-2 rounded-full bg-overlay/6 overflow-hidden" aria-hidden="true"><span className="block h-full rounded-full" style={{ width: `${pct}%`, background: LINE }} /></span>
                <span className="w-16 text-right text-ink-3 tabular-nums">{`${d.count} · ${pct} %`}</span>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="min-w-0"><h3 className="mb-3 text-xs font-semibold text-ink-2">Derniers commentaires des membres</h3>
        {comments.length ? (
          <ul className="space-y-3">
            {comments.map(c => (
              <li key={`${c.ticketId}-${c.at}`} className="text-xs">
                <p className="flex flex-wrap gap-x-2 text-ink-3"><span className="text-amber-400"><span aria-hidden="true">{'★'.repeat(c.rating)}</span><span className="sr-only">{`${c.rating}/5`}</span></span>{c.readable ? <Link to={`/tickets/${c.ticketId}`} className="text-primary-light hover:underline">{`Ticket #${c.ticketId}`}</Link> : <span>{`Ticket #${c.ticketId}`}</span>}<time>{fmtDate(c.at, { dateStyle: 'short' })}</time></p>
                <p className="mt-0.5 text-ink-1 wrap-anywhere" translate="no">{c.comment}</p>
              </li>
            ))}
          </ul>
        ) : <p className="text-xs text-ink-3">Aucun commentaire pour l'instant</p>}
      </section>
    </div>
  );
}

export function LastTickets({ tickets }) {
  if (!tickets.length) return <p className="text-xs text-ink-3">Aucun ticket traité</p>;
  return (
    <ul>
      {tickets.map(t => (
        <li key={t.id}>
          <Link to={`/tickets/${t.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2 hover:bg-overlay/4">
            <span className="min-w-40 flex-1"><span className="block text-sm text-ink-1 wrap-anywhere"><span className="text-ink-3 tabular-nums">{`#${t.id}`}</span> {t.subject ? <span translate="no">{t.subject}</span> : <span>Sans sujet</span>}</span><span className="block text-[11px] text-ink-3 wrap-anywhere" translate="no">{t.owner}</span></span>
            {t.priority !== 'normal' && <Badge label={t.priority} variant={t.priority} />}<Badge label={t.status} variant={t.status} />
            <time className="text-[11px] text-ink-3 tabular-nums">{fmtDate(t.at, { dateStyle: 'short', timeStyle: 'short' })}</time>
          </Link>
        </li>
      ))}
    </ul>
  );
}
