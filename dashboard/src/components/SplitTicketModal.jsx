import React, { useEffect, useState } from 'react';
import { Loader2, Scissors, X } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';

// Split a ticket (v9): the ticked messages become a new ticket of the same requester; they are
// copied and stay in this ticket (utils/ticketSplit.js)
const COPIED = ['user', 'reply', 'discord', 'web', 'scheduled'];
const MAX = 50;
const input = 'w-full bg-surface border border-overlay/[0.07] text-ink-1 rounded-xl px-3 py-2 text-sm focus:outline-hidden focus:border-primary/50';

export default function SplitTicketModal({ ticket, notes, onClose, onDone }) {
  const [subject, setSubject] = useState('');
  const [picked, setPicked] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const messages = (notes || []).filter(n => COPIED.includes(n.source) && !n.deleted_at);

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const toggle = id => setPicked(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else if (next.size < MAX) next.add(id);
    return next;
  });

  const split = async () => {
    setBusy(true);
    try {
      const { data } = await api.post(`/tickets/${ticket.id}/split`, { subject, noteIds: [...picked] });
      toast.success(`Ticket #${data.id} créé`);
      onDone(data.id);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Découper le ticket">
      <div className="w-full max-w-xl max-h-[90vh] flex flex-col bg-surface-card border border-overlay/8 rounded-2xl p-5 gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink-1">{`Découper le ticket #${ticket.id}`}</h2>
          <button onClick={onClose} aria-label="Fermer" className="p-1 text-ink-3 hover:text-ink-1"><X size={14} /></button>
        </div>
        <p className="text-xs text-ink-3">Les messages cochés sont copiés dans un nouveau ticket du même demandeur ; ils restent aussi dans celui-ci. Les deux tickets sont liés et le demandeur est prévenu.</p>
        <label className="block text-xs text-ink-3">Sujet du nouveau ticket
          <input value={subject} onChange={e => setSubject(e.target.value)} maxLength={100} className={`${input} mt-1`} />
        </label>
        <fieldset className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
          <legend className="text-xs text-ink-3 mb-1.5">{`Messages à reprendre (${picked.size}/${MAX} au plus)`}</legend>
          {messages.length === 0 && <p className="text-xs text-ink-4">Aucun message à reprendre.</p>}
          {messages.map(n => (
            <label key={n.id} className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 cursor-pointer ${picked.has(n.id) ? 'border-primary/40 bg-primary/5' : 'border-overlay/6 hover:bg-overlay/3'}`}>
              <input type="checkbox" checked={picked.has(n.id)} onChange={() => toggle(n.id)} className="mt-0.5 accent-primary" />
              <span className="min-w-0">
                <span className="block text-[11px] text-ink-4"><span translate="no">{n.author_tag}</span> · {fmtDate(n.created_at)}{n.source === 'web' && <> · <span>Note interne</span></>}</span>
                <span className="block text-xs text-ink-2 whitespace-pre-wrap wrap-break-word line-clamp-4">{n.content}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} disabled={busy} className="px-4 py-2 rounded-xl border border-overlay/8 text-sm text-ink-2 hover:bg-overlay/4">Annuler</button>
          <button onClick={split} disabled={busy || !subject.trim() || picked.size === 0}
            className="px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50 inline-flex items-center gap-2">
            {busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Scissors size={14} aria-hidden="true" />}Créer le ticket
          </button>
        </div>
      </div>
    </div>
  );
}
