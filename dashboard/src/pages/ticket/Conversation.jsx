import React from 'react';
import { MessageSquare, Lock, Layers, Pin, PinOff } from 'lucide-react';
import { fmtDate } from '../../utils/format';
import { getBubbleAlign, MESSAGE_KIND } from './parts';
import Message from './Message';

// « Conversation » tab: the messages of the ticket
export default function Conversation({
  noteActions, relations, id, navigate, can, ticket, dense, tab, flashNote, notes, grades, bottomRef, loadNotes, translated, noteEditor, tones,
  conversationMarks,
}) {
  const { togglePin, pinnedNotes } = noteActions;
  const { duplicates, markDuplicate, mergeDuplicate, dismissDuplicates } = relations;

  return (
    <div role="tabpanel" id="panel-conversation" aria-labelledby="tab-conversation" hidden={tab !== 'conversation'} className={dense ? 'space-y-2' : 'space-y-4'}>
    {notes.length === 0 && (
      <div className="flex flex-col items-center justify-center h-full gap-3 text-center py-20">
        <div className="w-14 h-14 rounded-2xl bg-surface-card border border-overlay/[0.07]
                        flex items-center justify-center">
          <MessageSquare size={22} className="text-ink-4" />
        </div>
        <p className="text-sm font-semibold text-ink-3">Aucun message</p>
        <p className="text-xs text-ink-4">Les messages apparaîtront ici.</p>
      </div>
    )}

    {ticket.liveChat && ticket.status === 'open' && (
      <div role="status" data-live-chat className={`flex items-center gap-2 rounded-xl border px-4 py-2 text-xs ${ticket.liveChat.online ? 'border-emerald-500/30 bg-emerald-500/8 text-ink-1' : 'border-overlay/8 text-ink-3'}`}>
        <span className={`w-2 h-2 rounded-full ${ticket.liveChat.online ? 'bg-emerald-400' : 'bg-ink-4'}`} aria-hidden="true" />
        <span className="min-w-0 wrap-anywhere">{ticket.liveChat.online ? 'Chat en direct : le visiteur est là, il lit tes réponses dans le widget' : ticket.liveChat.ended ? 'Chat en direct terminé : tes réponses partent par e-mail' : 'Le visiteur a quitté la page : tes réponses partent par e-mail, et il les retrouve s\'il revient'}</span>
        {ticket.liveChat.read !== null && ticket.liveChat.read !== undefined && !ticket.liveChat.ended && <span className="ml-auto shrink-0 text-ink-3">{ticket.liveChat.read ? 'Réponse lue' : 'Réponse pas encore lue'}</span>}
      </div>
    )}

    {ticket.visibility_grade_id === -1 && (
      <div role="status" className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/8 px-4 py-2.5 text-xs text-ink-1">
        <Lock size={13} className="text-red-400 mt-0.5 shrink-0" />
        <span><strong>Ticket confidentiel</strong> — fondateurs uniquement</span>
      </div>
    )}

    {/* Possible open duplicates of the same requester (v7, utils/openDuplicates.js) */}
    {duplicates.length > 0 && ticket.status === 'open' && (
      <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/8 px-4 py-2.5 text-xs text-ink-1 space-y-1.5">
        <p className="flex items-center gap-1.5 font-semibold"><Layers size={13} className="text-amber-400" aria-hidden="true" />Doublon possible : le demandeur a d'autres tickets ouverts sur le même sujet</p>
        {duplicates.map(d => (
          <div key={d.id} className="flex flex-wrap items-center gap-2">
            <button onClick={() => navigate(`/tickets/${d.id}`)} className="text-primary-light hover:underline">{`#${d.id} — ${d.subject || 'Sans sujet'}`}</button>
            <span className="text-ink-4">{d.reason === 'subject' ? 'même sujet' : `mots communs : ${d.common.join(', ')}`}</span>
            {can('close_ticket') && can('reply_ticket') && d.canMerge && <button onClick={() => mergeDuplicate(d)} className="px-2 py-0.5 rounded-lg border border-overlay/10 hover:bg-overlay/5">{`Fusionner dans #${d.id}`}</button>}
            {can('reply_ticket') && <button onClick={() => markDuplicate(d)} className="px-2 py-0.5 rounded-lg border border-overlay/10 hover:bg-overlay/5">{`Marquer doublon de #${d.id}`}</button>}
          </div>
        ))}
        {can('reply_ticket') && <button onClick={dismissDuplicates} className="text-ink-3 hover:text-ink-1 underline">Ce n'est pas un doublon</button>}
      </div>
    )}

    {/* Pinned internal notes: always visible at the top of the conversation */}
    {pinnedNotes.length > 0 && (
      <div className="sm:sticky top-0 z-[5] -mt-2 rounded-xl border border-amber-500/25 bg-surface-elevated/95 backdrop-blur-xs p-3 space-y-2 shadow-card">
        {pinnedNotes.map(n => (
          <div key={n.id} className="flex items-start gap-2">
            <Pin size={12} className="text-amber-400 mt-0.5 shrink-0" />
            <button onClick={() => document.getElementById(`note-${n.id}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })}
              className="min-w-0 flex-1 text-left">
              <p translate="no" className="text-xs text-ink-1 whitespace-pre-wrap wrap-break-word line-clamp-3">{n.content}</p>
              <p className="text-[10px] text-ink-4 mt-0.5">{n.author_tag} · épinglée par {n.pinned_by_tag}</p>
            </button>
            {can('reply_ticket') && (
              <button onClick={() => togglePin(n)} aria-label="Désépingler" title="Désépingler"
                className="text-ink-4 hover:text-ink-1 shrink-0"><PinOff size={12} /></button>
            )}
          </div>
        ))}
      </div>
    )}

    {translated.error && <p role="status" className="text-xs text-amber-400">{`Traduction automatique impossible : ${translated.error}`}</p>}
    {notes.map((note, i) => [...conversationMarks(note, i), (() => {
      const align = getBubbleAlign(note.source);
      if (align === 'event') {
        return (
          <div key={note.id} id={`note-${note.id}`} className="flex items-center gap-3 animate-fade-in" role="note">
            <span className="h-px flex-1 bg-overlay/8" />
            <p className="text-[11px] text-ink-3 text-center max-w-md">
              {note.content} <span className="text-ink-4">· {fmtDate(note.created_at)}</span>
            </p>
            <span className="h-px flex-1 bg-overlay/8" />
          </div>
        );
      }

      // A message is a card: who, what they did and when, then the text (v12.1)
      const isNote = align === 'center';
      const kind = MESSAGE_KIND[note.source] || MESSAGE_KIND.reply;
      const iconBtn = 'min-w-6 min-h-6 inline-flex items-center justify-center rounded-md transition-all';
      const onHover = 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100';
      return (
        <Message key={note.id} noteActions={noteActions} id={id} can={can} dense={dense} flashNote={flashNote} grades={grades}
          loadNotes={loadNotes} translated={translated} noteEditor={noteEditor} tones={tones} note={note} isNote={isNote}
          kind={kind} iconBtn={iconBtn} onHover={onHover} />
      );
    })()])}
    <div ref={bottomRef} />
    </div>
  );
}
