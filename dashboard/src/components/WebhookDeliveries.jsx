import React, { useCallback, useEffect, useState } from 'react';
import { Send, Clock, CheckCircle2, XCircle, Ban, Loader2, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../api';
import toast from 'react-hot-toast';
import { uiLocale } from '../i18n';

// Réglages → Intégrations → Livraisons des webhooks (v12, utils/webhookDeliveries.js): each call of
// the space's webhook and of the extensions', its outcome, « Renvoyer » (same delivery id) and « Annuler ».
const STATUS = {
  pending: { label: 'En attente', icon: Clock, cls: 'text-amber-300' },
  sending: { label: 'Envoi en cours', icon: Loader2, cls: 'text-ink-3' },
  delivered: { label: 'Livré', icon: CheckCircle2, cls: 'text-emerald-400' },
  failed: { label: 'Abandonné', icon: XCircle, cls: 'text-red-400' },
  cancelled: { label: 'Annulé', icon: Ban, cls: 'text-ink-4' },
};
const FILTERS = [['', 'Tous'], ['pending', 'En attente'], ['failed', 'Abandonnés'], ['delivered', 'Livrés']];
const when = d => new Date(d).toLocaleString(uiLocale(), { dateStyle: 'short', timeStyle: 'short' });

export default function WebhookDeliveries() {
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(f => api.get('/webhook-deliveries', { params: { status: f } }).then(r => setData(r.data)).catch(() => setData({ items: [], counts: {} })), []);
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
      <div className="flex flex-wrap items-center gap-1.5 text-xs" role="group" aria-label="Filtrer les livraisons">
        {FILTERS.map(([v, label]) => (
          <button key={v || 'all'} type="button" aria-pressed={filter === v} onClick={() => setFilter(v)}
            className={`px-2.5 py-1 rounded-md border ${filter === v ? 'border-primary/40 text-ink-1 bg-primary/10' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{label}</button>
        ))}
        <button type="button" disabled={busy} onClick={() => act(() => api.post('/webhook-deliveries/test'), d => (d.ok ? 'Webhook joignable' : 'Le webhook n\'a pas répondu 2xx'))}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-overlay/8 text-ink-2 hover:text-ink-1 disabled:opacity-50"><Zap size={12} aria-hidden="true" />Tester le webhook</button>
        <span className="text-ink-4 ml-auto">{`${c.pending || 0} en attente · ${c.failed || 0} abandonnée(s) · ${c.delivered || 0} livrée(s) sur 30 jours`}</span>
      </div>
      {!items.length ? <p className="text-xs text-ink-4">Aucune livraison de webhook.</p> : (
        <ul className="divide-y divide-overlay/5 rounded-xl border border-overlay/8">
          {items.map(d => {
            const st = STATUS[d.status] || STATUS.pending;
            const Icon = st.icon;
            return (
              <li key={d.id} className="px-3 py-2.5 flex flex-wrap items-start gap-3 text-xs">
                <Icon size={14} className={`${st.cls} mt-0.5 shrink-0`} aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <p className="text-ink-1 font-medium truncate">
                    <code translate="no">{d.event}</code>
                    {' · '}{d.target === 'space' ? <span>Webhook de l'espace</span> : <span>{`Extension ${d.target.slice(4)}`}</span>}
                    {d.ticket_id ? <>{' · '}<Link to={`/tickets/${d.ticket_id}`} className="text-primary-light hover:underline">{`#${d.ticket_id}`}</Link></> : null}
                  </p>
                  <p className="text-ink-3 truncate"><span translate="no">{d.url}</span>{' · '}{when(d.created_at)}</p>
                  <p className={`${st.cls} mt-0.5 flex flex-wrap gap-x-1.5`}>
                    <span>{st.label}</span>
                    {d.attempts > 1 && <span>{`${d.attempts} essais`}</span>}
                    {d.status === 'pending' && d.next_attempt_at && <span>{`prochain essai ${when(d.next_attempt_at)}`}</span>}
                    {d.status === 'delivered' && d.delivered_at && <span>{when(d.delivered_at)}</span>}
                  </p>
                  {d.last_error && d.status !== 'delivered' && <p className="text-ink-4 mt-0.5" translate="no">{d.last_error}</p>}
                  <p className="text-ink-4 mt-0.5 font-mono truncate" translate="no" title="X-Datick-Delivery">{d.delivery_id}</p>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  {d.status !== 'sending' && (
                    <button type="button" disabled={busy} onClick={() => act(() => api.post(`/webhook-deliveries/${d.id}/retry`), r => (r.status === 'delivered' ? 'Livré' : 'Toujours en échec'))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-overlay/8 text-ink-2 hover:text-ink-1 disabled:opacity-50"><Send size={12} aria-hidden="true" />Renvoyer</button>
                  )}
                  {d.status === 'pending' && (
                    <button type="button" disabled={busy} onClick={() => act(() => api.delete(`/webhook-deliveries/${d.id}`), 'Annulé')}
                      className="px-2.5 py-1 rounded-md border border-overlay/8 text-ink-3 hover:text-red-400 disabled:opacity-50">Annuler</button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
