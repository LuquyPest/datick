import React from 'react';
import { FileText, X, Reply, Lock, CheckCircle2, History, PanelRight, Pin, PinOff, Volume2, Bell, BellRing, ChevronRight, ChevronsRight, Maximize2 } from 'lucide-react';
import api from '../../api';
import { LEVEL_LABELS } from '../../utils/priorityLevels';
import Badge from '../../components/Badge';
import toast from 'react-hot-toast';
import SlaBadge from '../../components/SlaBadge';
import { PRIORITY_LABELS, Viewers } from './parts';

// Top of the page: where the ticket is, its state, and what can be done with it
export default function TicketHeader({
  presence, more, pane, onMaximize, id, embedded, goBack, can, ticket, setTicket, infoOpen, setInfoOpen, actionLoading, setShowReopenModal,
  fieldConflict, changeStatus, neighbour, loadUserHistory, headerIcon, headerBtn, openComposer,
}) {
  const { otherViewers } = presence;
  const { toggleFollow, toggleTicketPin, voiceBusy, openVoice, closeVoice, joinVoice } = more;

  return (
    <div className={`sticky top-0 z-10 glass-dark border-b border-overlay/6 ${embedded ? 'pl-3' : 'pl-3 sm:pl-6'} pr-3 sm:pr-6 py-2.5
                    flex flex-wrap items-center gap-x-3 gap-y-2 shrink-0`}>
      {embedded && (
        <button onClick={goBack} aria-label={pane ? 'Fermer la fenêtre' : 'Fermer l\'aperçu'} title={pane ? 'Fermer la fenêtre' : undefined}
          className="p-1.5 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6 transition-all shrink-0">
          <X size={16} />
        </button>
      )}
      {onMaximize && (
        <button onClick={onMaximize} aria-label="Afficher seul" title="Afficher seul"
          className="p-1.5 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6 transition-all shrink-0">
          <Maximize2 size={15} />
        </button>
      )}
      <nav aria-label="Fil d'Ariane" className="flex items-center gap-1.5 text-sm shrink-0">
        {!embedded && (
          <>
            <button onClick={goBack} className="font-medium text-primary-light hover:underline">Tickets</button>
            <ChevronRight size={14} className="text-ink-4" aria-hidden="true" />
          </>
        )}
        <span aria-current="page" className="font-semibold text-ink-1 tabular-nums">#{ticket.id}</span>
      </nav>
      <Badge label={ticket.status} variant={ticket.status} />
      {ticket.spam_at && <span className="text-[11px] font-semibold rounded-md border border-red-400/30 text-red-300 px-1.5 py-0.5">Spam</span>}
      <Badge label={ticket.priorityMatrix?.enabled ? LEVEL_LABELS[ticket.priority_level] || PRIORITY_LABELS[ticket.priority] : PRIORITY_LABELS[ticket.priority] || ticket.priority} variant={ticket.priority} />
      {/* Incident or request (v5.1), when the space uses types */}
      {ticket.types?.enabled && (
        <select value={ticket.ticket_type || 'request'} aria-label="Type du ticket" disabled={!can('reply_ticket')}
          onChange={async e => {
            const type = e.target.value;
            try { await api.patch(`/tickets/${ticket.id}/type`, { type, expected: ticket.ticket_type ?? null }); setTicket(x => ({ ...x, ticket_type: type })); toast.success('Type changé'); }
            catch (err) { if (!fieldConflict(err)) toast.error(err.response?.data?.error || 'Erreur'); }
          }}
          className={`text-[11px] font-semibold rounded-md border px-1.5 py-0.5 bg-surface ${ticket.ticket_type === 'incident' ? 'text-red-300 border-red-400/30' : 'text-ink-2 border-overlay/10'}`}>
          <option value="incident">{ticket.types.labels.incident}</option>
          <option value="request">{ticket.types.labels.request}</option>
        </select>
      )}
      {ticket.status === 'open' && ticket.sla && <SlaBadge sla={ticket.sla} />}

      <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
        <Viewers viewers={otherViewers} />
        <button onClick={toggleTicketPin} aria-pressed={!!ticket.pinned} aria-label={ticket.pinned ? 'Désépingler' : 'Épingler'}
          title={ticket.pinned ? 'Désépingler' : 'Épingler en haut de ma liste de tickets'}
          className={`${headerIcon} ${ticket.pinned ? 'bg-primary/10 text-primary-light border-primary/30' : ''}`}>
          {ticket.pinned ? <PinOff size={14} /> : <Pin size={14} />}
        </button>
        <button onClick={toggleFollow} aria-pressed={!!ticket.following} aria-label={ticket.following ? 'Ticket suivi' : 'Suivre'}
          title={ticket.following ? 'Ne plus suivre ce ticket' : 'Suivre : être prévenu des nouveaux messages sans en être responsable'}
          className={`${headerIcon} ${ticket.following ? 'bg-primary/10 text-primary-light border-primary/30' : ''}`}>
          {ticket.following ? <BellRing size={14} /> : <Bell size={14} />}
        </button>
        <button onClick={loadUserHistory} aria-label="Historique du membre" title="Historique du membre" className={headerIcon}>
          <History size={14} />
        </button>
        {ticket.status === 'open' && can('reply_ticket') && (ticket.voiceUrl ? (
          <span className="flex items-center rounded-lg border border-emerald-500/30 bg-emerald-500/8 text-xs font-medium">
            <a href={ticket.voiceUrl} onClick={joinVoice} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 px-2.5 py-2 text-emerald-300 hover:text-ink-1">
              <Volume2 size={14} /> <span className="hidden xl:inline">Rejoindre le vocal</span>
            </a>
            <button onClick={closeVoice} disabled={voiceBusy} aria-label="Fermer le salon vocal" title="Fermer le salon vocal"
              className="px-2 py-2 border-l border-emerald-500/30 text-ink-3 hover:text-red-400 disabled:opacity-50"><X size={12} /></button>
          </span>
        ) : (
          <button onClick={openVoice} disabled={voiceBusy} aria-label="Ouvrir un salon vocal" title="Salon vocal temporaire avec le membre (supprimé à la fermeture du ticket)"
            className={`${headerIcon} disabled:opacity-50`}>
            <Volume2 size={14} />
          </button>
        ))}
        <a href={`/api/tickets/${id}/pdf`} target="_blank" rel="noopener noreferrer" aria-label="PDF" title="PDF" className={headerIcon}>
          <FileText size={14} />
        </a>
        <span className="w-px h-6 bg-overlay/8 mx-1 hidden sm:block" aria-hidden="true" />
        {ticket.status === 'open' && can('reply_ticket') && (
          <>
            <button onClick={() => openComposer('reply')}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-primary text-white hover:bg-primary-light transition-colors">
              <Reply size={14} /> Répondre
            </button>
            <button onClick={() => openComposer('note')} className={headerBtn}>
              <Lock size={13} /> <span className={pane ? 'sr-only' : 'sr-only sm:not-sr-only'}>Ajouter une note</span>
            </button>
          </>
        )}
        {ticket.status === 'open' && can('close_ticket') && (
          <button onClick={() => changeStatus('closed')} disabled={actionLoading} className={`${headerBtn} hover:text-red-400 disabled:opacity-50`}>
            <CheckCircle2 size={13} /> <span className={pane ? 'sr-only' : 'sr-only sm:not-sr-only'}>{actionLoading ? 'En cours...' : 'Fermer le ticket'}</span>
          </button>
        )}
        {ticket.status === 'closed' && can('close_ticket') && (
          <button onClick={() => setShowReopenModal(true)} disabled={actionLoading} className={`${headerBtn} text-emerald-400 disabled:opacity-50`}>
            {actionLoading ? 'En cours...' : 'Réouvrir le ticket'}
          </button>
        )}
        <button onClick={() => setInfoOpen(true)} aria-label="Infos du ticket" aria-expanded={infoOpen}
          className={`${embedded ? '' : 'lg:hidden '}${headerBtn}`}>
          <PanelRight size={13} /> <span className={pane ? 'sr-only' : 'sr-only sm:not-sr-only'}>Infos</span>
        </button>
        {/* v15.2: while a list is handled, its bar has the same button */}
        {!embedded && neighbour && (
          <button onClick={() => neighbour(1)} title="Ticket ouvert suivant (touche .)" className={headerBtn}>
            <span className="sr-only xl:not-sr-only">Ticket suivant</span> <ChevronsRight size={14} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
