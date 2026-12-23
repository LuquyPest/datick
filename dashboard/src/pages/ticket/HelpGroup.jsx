import React from 'react';
import { Lightbulb } from 'lucide-react';
import api from '../../api';
import { AiSummary } from '../../components/AiAssist';
import ExtensionPanels from '../../components/ExtensionPanels';
import toast from 'react-hot-toast';
import { fmtDate } from '../../utils/format';
import KbSuggestions from '../../components/KbSuggestions';
import { SectionTitle, SideGroup } from './parts';

// Right column: help to handle the ticket
export default function HelpGroup({ composer, help, navigate, can, ticket, closedGroups, toggleGroup, ai, insertFromExtension, panelCard }) {
  const { setNewNote, setReplyText, setComposeMode, replyRef } = composer;
  const { similar, reuseReply } = help;

  return (
    <SideGroup id="aide" icon={Lightbulb} title="Aide" open={!closedGroups.includes('aide')} onToggle={() => toggleGroup('aide')}>
      {/* v12 (ROADMAP 5.1): summary by the AI, when the space allows it */}
      {ai && can('reply_ticket') && ticket.visibility_grade_id !== -1 && !ticket.anonymized_at && (
        <AiSummary ai={ai} ticketId={ticket.id} panelCard={panelCard} onNote={ticket.status === 'open' ? text => { setComposeMode('note'); setNewNote(n => (n?.trim() ? `${n}\n\n${text}` : text)); setTimeout(() => replyRef.current?.focus(), 30); } : null} />
      )}
      {/* v11: suggested articles */}
      {ticket.status === 'open' && <KbSuggestions ticketId={ticket.id} panelClass={panelCard} onInsert={url => setReplyText(t => (t ? `${t}\n` : '') + url)} />}
      {/* TICKETS SIMILAIRES */}
      {similar?.tickets?.length > 0 && (
        <div className={panelCard}>
          <SectionTitle>Tickets similaires</SectionTitle>
          <ul className="space-y-3">
            {similar.tickets.map(s => (
              <li key={s.id} className="rounded-lg border border-overlay/6 bg-overlay/2 p-2.5 space-y-1.5">
                <button onClick={() => navigate(`/tickets/${s.id}`)} className="text-left w-full">
                  <p className="text-xs font-medium text-ink-1 truncate"><span className="font-mono text-ink-4">#{s.id}</span> {s.subject || '—'}</p>
                  <p className="text-[10px] text-ink-4">
                    Résolu {s.closed_at ? `le ${fmtDate(s.closed_at, { dateStyle: 'short' })}` : ''}{s.closed_by_tag ? ` par ${s.closed_by_tag}` : ''}
                    {s.rating ? ` · ${'★'.repeat(s.rating)}` : ''}
                  </p>
                </button>
                {s.reply && (
                  <>
                    <p className="text-[11px] text-ink-2 line-clamp-3 whitespace-pre-wrap border-l-2 border-primary/40 pl-2">{s.reply.content}</p>
                    {ticket.status === 'open' && can('reply_ticket') && (
                      <button onClick={() => reuseReply(s.reply.content)}
                        className="text-[11px] font-medium text-primary-light hover:underline">Reprendre cette réponse</button>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <ExtensionPanels ticket={ticket} panelCard={panelCard} onInsert={can('reply_ticket') ? insertFromExtension : null} />
      {/* v12 (ROADMAP 3.1): a knowledge base article from a resolved or closed ticket (a draft for the staff) */}
      {(ticket.status === 'closed' || ticket.resolved_at) && ticket.visibility_grade_id !== -1 && can('manage_settings') && (
        <div className={panelCard}>
          <SectionTitle>Base de connaissances</SectionTitle>
          <p className="text-[11px] text-ink-3 mb-2">Un brouillon visible du staff seulement, avec le sujet et la résolution (ou les dernières réponses). Relis-le et retire ce qui est personnel avant de le publier.</p>
          <button type="button" onClick={async () => {
            try { const { data } = await api.post('/faq/from-ticket', { ticketId: ticket.id }); toast.success('Brouillon d\'article créé'); navigate(`/faq/${data.id}/modifier`); }
            catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
          }} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/10 text-ink-2 hover:text-ink-1 hover:bg-overlay/5">Créer un article depuis ce ticket</button>
        </div>
      )}
    </SideGroup>
  );
}
