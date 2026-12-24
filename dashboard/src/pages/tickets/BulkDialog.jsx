import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Loader2, X } from 'lucide-react';
import api from '../../api';
import DiscordPreview from '../../components/DiscordPreview';
import MacroPlan from '../../components/MacroPlan';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import useDialog from '../../hooks/useDialog';

// v20: what an action on several tickets would do, before it is done (utils/bulkPreview.js): the tickets
// that change, those left aside and why, and for a reply the text each requester would get.
//   ask: { action, value, label, detail?, own? } — « own »: the detail was typed by someone, not translated
const VERB = { close: 'Fermer', reopen: 'Réouvrir', send_template: 'Envoyer', merge: 'Fusionner' };

export default function BulkDialog({ ask, ids, onApply, onClose }) {
  const [plan, setPlan] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [at, setAt] = useState(0);
  const ref = useDialog(onClose, { busy });
  useEffect(() => {
    let live = true;
    api.post('/tickets/bulk/preview', { ids, action: ask.action, value: ask.value })
      .then(r => { if (live) setPlan(r.data); }).catch(err => { if (live) setError(err.response?.data?.error || 'Erreur'); });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const reasons = useMemo(() => {
    const by = new Map();
    for (const t of plan?.ignored || []) by.set(t.reason, [...(by.get(t.reason) || []), t]);
    return [...by];
  }, [plan]);
  const ready = plan?.ready || [], shown = ready[at];
  const apply = async () => { setBusy(true); if (await onApply(ready.map(t => t.id), ask.action, ask.value)) onClose(); else setBusy(false); };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div ref={ref} aria-labelledby="bulk-title" className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl border border-overlay/10 bg-surface-card shadow-2xl p-5 space-y-4">
        <div className="flex items-start gap-3">
          <h2 id="bulk-title" className="flex-1 text-base font-semibold text-ink-1 wrap-anywhere"><span>{ask.label}</span>{ask.detail && <>{' '}<span translate={ask.own ? 'no' : undefined}>{ask.detail}</span></>}</h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="tap text-ink-3 hover:text-ink-1"><X size={16} /></button>
        </div>
        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        {!plan && !error && <Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" />}
        {plan && (<>
          <p className="text-sm text-ink-1" role="status">{ready.length ? `${ready.length} ticket(s) vont changer` : 'Aucun ticket ne changerait'}</p>
          {plan.into && <p className="text-xs text-ink-3">{`Tout est réuni dans le ticket #${plan.into}, le plus récent.`}</p>}
          {ask.action === 'send_template' && shown && (
            <section aria-label="Ce que chaque demandeur recevra" className="rounded-xl border border-overlay/8 p-3 space-y-2">
              <div className="flex items-center gap-2 text-xs text-ink-3">
                <span translate="no" className="flex-1 min-w-0 truncate">{`#${shown.id} · ${shown.owner}`}</span>
                {ready.length > 1 && <>
                  <button type="button" onClick={() => setAt(at - 1)} disabled={at === 0} aria-label="Ticket précédent" className="tap p-1 disabled:opacity-30"><ChevronLeft size={14} /></button>
                  <span className="tabular-nums">{`${at + 1}/${ready.length}`}</span>
                  <button type="button" onClick={() => setAt(at + 1)} disabled={at === ready.length - 1} aria-label="Ticket suivant" className="tap p-1 disabled:opacity-30"><ChevronRight size={14} /></button>
                </>}
              </div>
              <div translate="no" className="max-h-48 overflow-y-auto rounded-lg border border-overlay/8 bg-[#313338]/40 px-3 py-2"><DiscordPreview text={shown.text} /></div>
              <MacroPlan actions={shown.actions} />
            </section>
          )}
          {ask.action !== 'send_template' && ready.length > 0 && (
            <ul aria-label="Tickets qui changent" className="max-h-40 overflow-y-auto rounded-xl border border-overlay/8 divide-y divide-overlay/5">
              {ready.map(t => <li key={t.id} translate="no" className="px-3 py-1.5 text-xs text-ink-2 truncate">{`#${t.id} · ${t.subject || t.owner}`}</li>)}
            </ul>
          )}
          {(reasons.length > 0 || plan.hidden > 0) && (
            <section aria-label="Laissés de côté" className="space-y-1.5">
              <h3 className="text-xs font-semibold text-ink-2">Laissés de côté</h3>
              <ul className="space-y-1 text-xs text-ink-3">
                {reasons.map(([reason, list]) => <li key={reason}><span className="text-amber-300">{reason}</span>{' : '}<span translate="no">{list.map(t => `#${t.id}`).join(', ')}</span></li>)}
                {plan.hidden > 0 && <li>{`${plan.hidden} ticket(s) que tu ne peux plus voir`}</li>}
              </ul>
            </section>
          )}
        </>)}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>Annuler</button>
          <button type="button" onClick={apply} disabled={busy || !ready.length} className={ask.action === 'close' ? PRIMARY.replace('bg-primary', 'bg-red-600') : PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{VERB[ask.action] || 'Appliquer'}</button>
        </div>
      </div>
    </div>
  );
}
