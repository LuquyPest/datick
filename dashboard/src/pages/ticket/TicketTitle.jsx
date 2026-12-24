import React from 'react';
import { X, Pencil, Check, AlertTriangle, Ticket as TicketIcon } from 'lucide-react';
import { fmtDate } from '../../utils/format';
import NextStep from '../../components/NextStep';
import { DETAIL_TABS } from './parts';

// Title, requester and tabs
export default function TicketTitle({ properties, can, ticket, tab, chooseTab, loadUserHistory, isIncident, channel, next, onTake }) {
  const { editingTitle, setEditingTitle, subjectInput, setSubjectInput, savingSubject, saveSubject } = properties;

  return (
    <div className="shrink-0 px-3 sm:px-6 pt-4 space-y-3">
      {/* Title and requester (v12.1): what the ticket is about, who asked, when and by which channel */}
      <div className="flex items-start gap-3.5">
        <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${isIncident ? 'bg-red-500/12 text-red-400' : 'bg-primary/12 text-primary-light'}`} aria-hidden="true">
          {isIncident ? <AlertTriangle size={20} /> : <TicketIcon size={20} />}
        </span>
        <div className="min-w-0 flex-1">
          {editingTitle ? (
            <div className="flex items-center gap-1.5 max-w-xl">
              <input type="text" value={subjectInput} autoFocus maxLength={100} aria-label="Titre du ticket"
                onChange={e => setSubjectInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') saveSubject().then(ok => ok && setEditingTitle(false));
                  if (e.key === 'Escape') setEditingTitle(false);
                }}
                placeholder="Titre du ticket…"
                className="flex-1 min-w-0 bg-surface border border-primary/40 text-ink-1 placeholder-ink-4
                           rounded-lg px-2.5 py-1.5 text-base focus:outline-hidden" />
              <button onClick={() => saveSubject().then(ok => ok && setEditingTitle(false))} disabled={savingSubject}
                className="p-1.5 text-emerald-400 hover:text-emerald-300 disabled:opacity-50 shrink-0" title="Enregistrer" aria-label="Enregistrer"><Check size={16} /></button>
              <button onClick={() => setEditingTitle(false)} className="p-1.5 text-ink-4 hover:text-ink-2 shrink-0" title="Annuler" aria-label="Annuler"><X size={16} /></button>
            </div>
          ) : (
            <h1 className="text-lg font-semibold text-ink-1 leading-snug wrap-break-word">
              {can('reply_ticket') ? (
                <button onClick={() => { setSubjectInput(ticket.subject || ''); setEditingTitle(true); }} title="Modifier le titre"
                  className="group inline-flex items-start gap-2 text-left hover:text-primary-light">
                  {ticket.subject ? <span translate="no">{ticket.subject}</span> : <span className="italic text-ink-4">Ajouter un titre</span>}
                  <Pencil size={14} className="mt-1.5 text-ink-4 group-hover:text-primary-light shrink-0" aria-hidden="true" />
                </button>
              ) : ticket.subject ? <span translate="no">{ticket.subject}</span> : 'Sans sujet'}
            </h1>
          )}
          <p className="mt-1 text-sm text-ink-3 flex flex-wrap items-center gap-x-1.5">
            {ticket.owner_tag && <button onClick={loadUserHistory} title="Historique du membre" className="font-medium text-primary-light hover:underline">{ticket.owner_tag}</button>}
            {ticket.created_at && <span>{`a ouvert ce ticket le ${fmtDate(ticket.created_at, { dateStyle: 'medium', timeStyle: 'short' })}`}</span>}
            <span>{`· via ${channel}`}</span>
          </p>
          {/* v20: what is expected now, and nobody on it: one click to take it */}
          {(next || onTake) && (
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <NextStep next={next} className="text-xs" />
              {onTake && <span className="inline-flex items-center gap-2 text-ink-3"><span>Personne ne s'en occupe</span><button type="button" onClick={onTake} className="tap px-2 py-1 rounded-lg border border-primary/20 bg-primary/10 text-primary-light font-semibold hover:bg-primary/20">Prendre</button></span>}
            </p>
          )}
        </div>
      </div>

      {/* What the ticket holds, in tabs (v12.1): the conversation, the work on it, what it is linked to */}
      <div role="tablist" aria-label="Contenu du ticket" className="flex gap-1 border-b border-overlay/8 overflow-x-auto">
        {DETAIL_TABS.map(([key, label, Icon]) => (
          <button key={key} role="tab" id={`tab-${key}`} aria-selected={tab === key} aria-controls={`panel-${key}`} tabIndex={tab === key ? 0 : -1}
            onClick={() => chooseTab(key)}
            onKeyDown={e => {
              const i = DETAIL_TABS.findIndex(t => t[0] === key), n = DETAIL_TABS.length;
              const next = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
              if (next < 0) return;
              e.preventDefault(); chooseTab(DETAIL_TABS[next][0]); document.getElementById(`tab-${DETAIL_TABS[next][0]}`)?.focus();
            }}
            className={`-mb-px flex items-center gap-1.5 px-3 py-2.5 text-sm whitespace-nowrap border-b-2 transition-colors
                        ${tab === key ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>
            <Icon size={14} aria-hidden="true" /> {label}
            {key === 'tiers' && ticket.side?.unread > 0 && (
              <span className="min-w-5 px-1.5 py-0.5 rounded-full bg-primary text-white text-[10px] font-bold leading-none text-center" aria-label={`${ticket.side.unread} réponse(s) non lue(s)`}>{ticket.side.unread}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
