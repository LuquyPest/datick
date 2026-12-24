import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend } from 'recharts';
import api from '../../api';
import ChartData from '../ChartData';
import { Tickets } from '../Figure';
import { fmtDate } from '../../utils/format';
import { bare, ownTitle } from './blocks';

// The figures of one block. still: on a wall screen or while it is being written, nothing opens
const BIG = 'text-3xl font-bold text-ink-1 tabular-nums';
// The room its figures will take: the blocks do not jump under the mouse when they arrive
const ROOM = { count: 'h-9', chart: 'h-40', list: 'h-16', sla: 'h-20', satisfaction: 'h-26', fcr: 'h-13' };
export default function BlockView({ w, d, still = false, hideSubjects = false }) {
  const [open, setOpen] = useState(false);
  if (!d) return <div className={ROOM[w.kind]}><Loader2 size={14} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (d.error) return <p className="text-xs text-red-300">{d.error}</p>;
  const title = w.title || ownTitle(w);
  if (d.kind === 'count') return (
    <>
      <p className={BIG}>{d.count}</p>
      {!still && d.count > 0 && <button type="button" onClick={() => setOpen(true)} className="text-xs text-primary-light hover:underline py-1">Voir les tickets</button>}
      {open && createPortal(<Tickets title={title} load={() => api.post('/dashboards/tickets', { widget: bare(w) })} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
  if (d.kind === 'chart') return (
    <>
      <div className="h-40"><ResponsiveContainer width="100%" height="100%">
        <BarChart data={d.days.map(x => ({ ...x, day: x.day.slice(5) }))}><XAxis dataKey="day" tick={{ fontSize: 10 }} /><YAxis allowDecimals={false} tick={{ fontSize: 10 }} width={24} /><Tooltip /><Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="created" name="Créés" fill="#8b5cf6" /><Bar dataKey="closed" name="Fermés" fill="#10b981" /></BarChart>
      </ResponsiveContainer></div>
      <ChartData label={title} data={d.days} x={['Jour', x => x.day.slice(5)]} series={[['Créés', 'created'], ['Fermés', 'closed']]} />
    </>
  );
  if (d.kind === 'list') return d.tickets.length ? (
    <ul className="text-xs divide-y divide-overlay/5">{d.tickets.map(t => (
      <li key={t.id} className="flex flex-wrap items-baseline gap-x-2 py-1.5">
        <span className="min-w-0 flex-1 basis-32 text-ink-1 wrap-anywhere" translate="no">{still ? `#${t.id} ${hideSubjects ? '' : t.subject || ''}` : <Link to={`/tickets/${t.id}`} className="hover:underline">{`#${t.id} ${t.subject || ''}`}</Link>}</span>
        {t.priority === 'urgent' && <span className="text-red-300">urgent</span>}
        <time className="text-ink-3">{fmtDate(t.created_at, { dateStyle: 'short' })}</time>
      </li>))}</ul>
  ) : <p className="text-xs text-ink-3">Aucun ticket.</p>;
  if (d.kind === 'fcr') return <p className="text-sm text-ink-2"><span className={`block ${BIG}`}>{d.pct == null ? '—' : `${d.pct} %`}</span><span className="block text-xs text-ink-3">{`${d.first} sur ${d.answered} ticket(s) fermé(s) avec une seule réponse`}</span></p>;
  if (d.kind === 'sla') return (
    <><dl className="grid grid-cols-2 gap-2 text-xs text-ink-3">
      <div><dt>Prise en charge</dt><dd className={BIG}>{d.ttoPct == null ? '—' : `${d.ttoPct} %`}</dd></div>
      <div><dt>Résolution</dt><dd className={BIG}>{d.ttrPct == null ? '—' : `${d.ttrPct} %`}</dd></div>
    </dl>
    <p className="text-xs text-ink-3">{`${d.tickets} ticket(s) avec un objectif`}</p></>
  );
  return (
    <div className="text-xs text-ink-2 space-y-1">
      <p className={BIG}>{d.average ?? '—'}<span className="text-sm text-ink-3"> / 5</span></p>
      <p>{`${d.count} note(s) · ${d.goodPct ?? '—'} % de 4 ou 5`}</p>
      <div className="flex items-end gap-1 h-10" aria-label={`Répartition des notes, de 1 à 5 : ${d.distribution.join(', ')}`} role="img">{d.distribution.map((n, i) => <div key={i} title={`${i + 1} : ${n}`} className="flex-1 bg-amber-400/70 rounded-sm" style={{ height: `${Math.max(4, (n / Math.max(...d.distribution, 1)) * 100)}%` }} />)}</div>
    </div>
  );
}
