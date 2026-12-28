import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { fmtDate } from '../utils/format';
import { SECONDARY } from './RecordPage';

// What waits for somebody, worst first (v20.4): what happened, what to do, and the way there.
//   items [{ id, level: error | warn | info, at?, n?, error?, detail? (a node) }], words { id: [title, what to do, address, action] }
const TONE = { error: ['text-red-400', 'Urgent'], warn: ['text-amber-400', 'À regarder'], info: ['text-primary-light', 'Conseil'] };
export default function Waiting({ items, words, calm }) {
  const known = (items || []).filter(x => words[x.id]);
  if (!known.length) return <p role="status" className="flex items-center gap-2 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 text-sm text-ink-1"><CheckCircle2 size={17} className="shrink-0 text-emerald-400" aria-hidden="true" /><span>{calm}</span></p>;
  return (
    <section aria-label="Ce qui attend une action"><ul className="space-y-2">
      {known.map(x => {
        const [title, fix, to, action] = words[x.id], Icon = x.level === 'info' ? Info : AlertTriangle;
        return (
          <li key={x.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3">
            <Icon size={18} className={`shrink-0 ${TONE[x.level][0]}`} aria-label={TONE[x.level][1]} role="img" />
            <div className="flex-1 min-w-48 text-xs text-ink-3">
              <p className="text-sm font-semibold text-ink-1"><span>{title}</span>{x.n > 0 && <span className="font-normal text-ink-3 tabular-nums">{` (${x.n}${x.id === 'files-full' ? ' %' : ''})`}</span>}</p>
              <p>{fix}</p>
              {x.detail && <p className="mt-0.5 text-ink-2 wrap-anywhere">{x.detail}</p>}
              {(x.at || x.error) && <p className="mt-0.5 wrap-anywhere">{x.at && <time>{fmtDate(x.at)}</time>}{x.at && x.error && ' · '}{x.error && <span className="text-red-400">{x.error}</span>}</p>}
            </div>
            <Link to={to} className={SECONDARY}>{action}</Link>
          </li>
        );
      })}
    </ul></section>
  );
}
