import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Loader2, X } from 'lucide-react';
import api from '../api';
import { fmtDate } from '../utils/format';
import useDialog from '../hooks/useDialog';

// A figure of the reports that opens the tickets behind it (v14.5, utils/drill.js)
//   <Figure q={{ kind: 'day', day: '2026-12-01', event: 'opened' }} title="Ouverts · 1 déc.">12</Figure>
// Without q (nothing behind it, or a figure that is not a count of tickets), it is plain text.
// load (v21.4): another way to read them, answering the same { total, tickets }
export function Tickets({ q, title, hint, onClose, load = () => api.get('/analytics/tickets', { params: q }) }) {
  const [data, setData] = useState(null);
  const ref = useDialog(onClose);
  useEffect(() => { load().then(r => setData(r.data)).catch(() => setData(false)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={ref} className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 text-left font-normal" role="dialog" aria-modal="true" aria-label="Les tickets de ce chiffre">
      <div className="w-full max-w-2xl max-h-[85vh] flex flex-col bg-surface-card border border-overlay/8 rounded-2xl p-5 gap-3">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-semibold text-ink-1 truncate">{String(title).split(' · ').map((part, i) => <React.Fragment key={i}>{i > 0 && ' · '}<span>{part}</span></React.Fragment>)}</h2>
            <p className="text-xs text-ink-3" aria-live="polite">{data ? <><span>{`${data.total} ticket(s)`}</span>{hint && <> · <span>{hint}</span></>}</> : ' '}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1.5 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6"><X size={16} /></button>
        </div>
        {data === null && <Loader2 size={16} className="animate-spin text-ink-4" />}
        {data === false && <p className="text-sm text-red-400">Impossible de charger ces tickets.</p>}
        {data && (
          <ul className="overflow-y-auto divide-y divide-overlay/6 -mx-2" tabIndex={0} aria-label="Tickets">
            {data.tickets.map(t => (
              <li key={t.id}>
                <Link to={`/tickets/${t.id}`} className="flex items-center gap-3 px-2 py-2.5 rounded-lg text-sm hover:bg-overlay/4">
                  <span className="shrink-0 tabular-nums text-ink-3">#{t.id}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-ink-1" translate="no">{t.subject || t.owner_tag}</span>
                    <span className="block truncate text-xs text-ink-3"><span translate="no">{t.assignees || t.owner_tag}</span> · <span>{fmtDate(t.created_at, { dateStyle: 'short', timeStyle: 'short' })}</span></span>
                  </span>
                  <span className={`shrink-0 px-2 py-0.5 rounded-full text-[11px] ${t.status === 'closed' ? 'bg-overlay/6 text-ink-3' : 'bg-emerald-500/10 text-emerald-400'}`}>{t.status === 'closed' ? 'Fermé' : 'Ouvert'}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {data && data.total > data.tickets.length && <p className="text-xs text-ink-3">{`Les ${data.tickets.length} plus récents sont affichés.`}</p>}
      </div>
    </div>
  );
}

export default function Figure({ q, title, hint, children }) {
  const [open, setOpen] = useState(false);
  if (!q) return children;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} title="Voir les tickets" className="inline-flex min-h-6 min-w-6 items-center underline decoration-dotted decoration-overlay/40 underline-offset-4 hover:text-primary-light hover:decoration-solid">{children}</button>
      {open && createPortal(<Tickets q={q} title={title} hint={hint} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
