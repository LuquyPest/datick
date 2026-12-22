import React, { useCallback, useEffect, useState } from 'react';
import { Send, Clock, CheckCircle2, XCircle, Ban, Loader2, MailWarning } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';

// Tickets par e-mail → File d'envoi (v12, utils/emailOutbox.js): the messages to requesters that
// wait for a new try, the ones given up, and the delivery history of the last 30 days.
const STATUS = {
  pending: { label: 'En attente', icon: Clock, cls: 'text-amber-300' },
  sending: { label: 'Envoi en cours', icon: Loader2, cls: 'text-ink-3' },
  sent: { label: 'Envoyé', icon: CheckCircle2, cls: 'text-emerald-400' },
  failed: { label: 'Abandonné', icon: XCircle, cls: 'text-red-400' },
  bounced: { label: 'Non remis', icon: MailWarning, cls: 'text-red-400' }, // v12.3: refused later by the recipient's server
  cancelled: { label: 'Annulé', icon: Ban, cls: 'text-ink-4' },
};
const FILTERS = [['', 'Tous'], ['pending', 'En attente'], ['failed', 'Abandonnés'], ['bounced', 'Non remis'], ['sent', 'Envoyés']];
const when = d => fmtDate(d, { dateStyle: 'short', timeStyle: 'short' });

export default function EmailOutbox() {
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(f => api.get('/email/outbox', { params: { status: f } }).then(r => setData(r.data)).catch(() => setData({ items: [], counts: {} })), []);
  useEffect(() => { load(filter); }, [load, filter]);
  if (data === null) return <Loader2 size={14} className="animate-spin text-ink-4" />;
  const act = async (fn, ok) => {
    setBusy(true);
    try { const r = await fn(); toast.success(typeof ok === 'function' ? ok(r.data) : ok); await load(filter); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const c = data.counts || {};
  const items = Array.isArray(data.items) ? data.items : [];
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5 text-xs" role="group" aria-label="Filtrer la file d'envoi">
        {FILTERS.map(([v, label]) => (
          <button key={v || 'all'} type="button" aria-pressed={filter === v} onClick={() => setFilter(v)}
            className={`px-2.5 py-1 rounded-md border ${filter === v ? 'border-primary/40 text-ink-1 bg-primary/10' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{label}</button>
        ))}
        <span className="text-ink-4 ml-auto">{`${c.pending || 0} en attente · ${c.failed || 0} abandonné(s) · ${c.bounced || 0} non remis · ${c.sent || 0} envoyé(s) sur 30 jours`}</span>
      </div>
      {!items.length ? <p className="text-xs text-ink-4">Aucun message dans la file d'envoi.</p> : (
        <ul className="divide-y divide-overlay/5 rounded-xl border border-overlay/8">
          {items.map(m => {
            const st = STATUS[m.status] || STATUS.pending;
            const Icon = st.icon;
            return (
              <li key={m.id} className="px-3 py-2.5 flex flex-wrap items-start gap-3 text-xs">
                <Icon size={14} className={`${st.cls} mt-0.5 shrink-0`} aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <p className="text-ink-1 font-medium truncate" translate="no">{m.subject || '(sans objet)'}</p>
                  <p className="text-ink-3 truncate">
                    <span translate="no">{m.to_address}</span>{' · '}{when(m.created_at)}
                    {m.ticket_id ? <>{' · '}<Link to={`/tickets/${m.ticket_id}`} className="text-primary-light hover:underline">{`#${m.ticket_id}`}</Link></> : null}
                  </p>
                  <p className={`${st.cls} mt-0.5 flex flex-wrap gap-x-1.5`}>
                    <span>{st.label}</span>
                    {m.attempts > 1 && <span>{`${m.attempts} essais`}</span>}
                    {m.status === 'pending' && m.next_attempt_at && <span>{`prochain essai ${when(m.next_attempt_at)}`}</span>}
                    {m.status === 'sent' && m.sent_at && <span>{when(m.sent_at)}</span>}
                  </p>
                  {m.last_error && m.status !== 'sent' && <p className="text-ink-4 mt-0.5 line-clamp-2" translate="no">{m.last_error}</p>}
                </div>
                {['pending', 'failed'].includes(m.status) && (
                  <div className="flex gap-1.5 shrink-0">
                    <button type="button" disabled={busy} onClick={() => act(() => api.post(`/email/outbox/${m.id}/retry`), d => (d.status === 'sent' ? 'Envoyé' : 'Toujours en échec'))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-overlay/8 text-ink-2 hover:text-ink-1 disabled:opacity-50"><Send size={12} aria-hidden="true" />Renvoyer</button>
                    <button type="button" disabled={busy} onClick={() => act(() => api.delete(`/email/outbox/${m.id}`), 'Annulé')}
                      className="px-2.5 py-1 rounded-md border border-overlay/8 text-ink-3 hover:text-red-400 disabled:opacity-50">Annuler</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
