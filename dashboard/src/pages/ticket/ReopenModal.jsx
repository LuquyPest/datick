import React from 'react';
import { X } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';

// Reopening the ticket, with a reason
export default function ReopenModal({ id, setTicket, actionLoading, setActionLoading, setShowReopenModal, reopenRef, reopenReason, setReopenReason }) {
  return (
    <div ref={reopenRef} className="bg-surface-card border border-overlay/10 rounded-2xl p-6 w-full max-w-sm
                    shadow-[0_24px_80px_rgba(0,0,0,0.8)] animate-scale-in">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-sm font-semibold text-ink-1">Réouvrir le ticket</h2>
        <button aria-label="Fermer" onClick={() => setShowReopenModal(false)}
          className="text-ink-4 hover:text-ink-2 transition-colors">
          <X size={16} />
        </button>
      </div>
      <div className="space-y-3">
        <div>
          <label htmlFor="ticketdetail-1" className="text-xs text-ink-3 mb-1.5 block">Raison (optionnel)</label>
          <textarea id="ticketdetail-1" rows={3} value={reopenReason} onChange={e => setReopenReason(e.target.value)}
            placeholder="Raison de la réouverture..."
            className="w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4
                       rounded-xl px-3.5 py-2.5 text-sm focus:outline-hidden focus:border-primary/50
                       resize-none transition-all" />
        </div>
        <div className="flex gap-2">
          <button onClick={() => setShowReopenModal(false)}
            className="flex-1 py-2.5 rounded-xl bg-surface text-ink-2 text-sm
                       hover:bg-surface-hover transition-colors">
            Annuler
          </button>
          <button
            onClick={async () => {
              setShowReopenModal(false);
              setActionLoading(true);
              try {
                await api.patch(`/tickets/${id}/status`, { status: 'open' });
                if (reopenReason.trim()) {
                  await api.post(`/tickets/${id}/notes`, { content: `Réouverture : ${reopenReason.trim()}` });
                }
                setTicket(t => ({ ...t, status: 'open' }));
                setReopenReason('');
                toast.success('Ticket réouvert');
              } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
              finally { setActionLoading(false); }
            }}
            disabled={actionLoading}
            className="flex-1 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold
                       hover:bg-emerald-500 transition-colors disabled:opacity-50">
            Réouvrir
          </button>
        </div>
      </div>
    </div>
  );
}
