import React from 'react';
import { X } from 'lucide-react';
import { fmtDate } from '../../utils/format';

// The other tickets of the member
export default function HistoryModal({ navigate, ticket, userHistory, setShowHistory, historyRef }) {
  return (
    <div ref={historyRef} className="bg-surface-card border border-overlay/10 rounded-2xl p-6 w-full max-w-lg
                    shadow-[0_24px_80px_rgba(0,0,0,0.8)] animate-scale-in">
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-sm font-semibold text-ink-1">Historique de {ticket.owner_tag}</h2>
        <button aria-label="Fermer" onClick={() => setShowHistory(false)}
          className="text-ink-4 hover:text-ink-2 transition-colors">
          <X size={16} />
        </button>
      </div>
      <div className="space-y-1 max-h-80 overflow-y-auto">
        {userHistory.map(t => (
          <button key={t.id}
            onClick={() => { setShowHistory(false); navigate(`/tickets/${t.id}`); }}
            className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl
                       hover:bg-overlay/4 text-left transition-colors">
            <div className="min-w-0">
              <span className="text-xs text-ink-4 font-mono mr-2 tabular-nums">#{t.id}</span>
              <span className="text-sm text-ink-2">{t.subject || 'Sans sujet'}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0 ml-3">
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md border
                               ${t.status === 'open'
                                 ? 'bg-primary/10 text-primary-light border-primary/20'
                                 : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'}`}>
                {t.status === 'open' ? 'ouvert' : 'fermé'}
              </span>
              <span className="text-[10px] text-ink-4">{fmtDate(t.created_at)}</span>
            </div>
          </button>
        ))}
        {userHistory.length === 0 && (
          <p className="text-sm text-ink-4 text-center py-6">Aucun ticket trouvé</p>
        )}
      </div>
    </div>
  );
}
