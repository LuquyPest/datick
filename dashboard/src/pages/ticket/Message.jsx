import React from 'react';
import { X, Pencil, Lock, Eye, Paperclip, Pin } from 'lucide-react';
import { MessageTranslation } from '../../components/AiAssist';
import { NoteSecrets } from '../../components/TicketSecrets';
import { fmtDate } from '../../utils/format';
import MessageContent from '../../components/MessageContent';
import AccessPicker, { accessSummary, FILE_ALL_LABEL } from '../../components/AccessPicker';
import { cardClass } from '../../utils/messageColors';
import { DiscordAvatar } from './parts';

// One message of the conversation
export default function Message({
  noteActions, id, can, dense, flashNote, grades, loadNotes, translated, noteEditor, tones, note, isNote, kind, iconBtn, onHover,
}) {
  const { emailFiles, fileAccess, setFileAccess, saveFileAccess, togglePin, deleteNote, editingNote, setEditingNote, canEditNote, canDeleteNote } = noteActions;

  return (
    <article id={`note-${note.id}`}
      className={`group rounded-xl border ${dense ? 'px-3 py-2' : 'px-4 py-3.5'} animate-fade-in transition-shadow ${cardClass(tones[isNote ? 'note' : note.source === 'user' ? 'user' : 'reply'])} ${isNote ? 'border-dashed' : ''}
                  ${note.deleted_at ? 'opacity-70 border-dashed' : ''}
                  ${flashNote === note.id ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-base' : ''}`}>
      <header className="flex items-start gap-3">
        {isNote ? (
          <span className="w-8 h-8 rounded-full bg-amber-500/15 flex items-center justify-center shrink-0" aria-hidden="true">
            <Lock size={14} className="text-amber-400" />
          </span>
        ) : (
          <DiscordAvatar authorId={note.author_id} authorAvatar={note.author_avatar} authorTag={note.author_tag} gradient={kind.avatar} />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm leading-snug">
            <span className="font-semibold text-ink-1">{note.author_tag}</span>{' '}
            <span className="text-ink-3">{kind.verb}</span>
          </p>
          <p className="text-xs text-ink-4 mt-0.5 tabular-nums">
            <span>{fmtDate(note.created_at)}</span>
            {isNote && note.edited_at && <span>{` · modifiée ${fmtDate(note.edited_at)}`}</span>}
          </p>
        </div>
        <div className="flex items-center gap-0.5 shrink-0 -mr-1">
          {canEditNote(note) && editingNote?.id !== note.id && (
            <button onClick={() => setEditingNote({ id: note.id, text: note.edit_text ?? note.content })}
              aria-label={note.source === 'reply' ? 'Corriger la réponse' : isNote ? 'Modifier la note' : 'Modifier'}
              title={note.source === 'reply' ? 'Corriger (le MP du membre est modifié aussi)' : 'Modifier'}
              className={`${iconBtn} ${onHover} text-ink-4 hover:text-ink-1 hover:bg-overlay/5`}>
              <Pencil size={13} />
            </button>
          )}
          {isNote && can('reply_ticket') && (
            <button onClick={() => togglePin(note)} aria-label={note.pinned_at ? 'Désépingler la note' : 'Épingler la note'}
              title={note.pinned_at ? 'Désépingler' : 'Épingler en haut du ticket'}
              className={`${iconBtn} ${note.pinned_at ? 'text-amber-400' : `${onHover} text-ink-4 hover:text-ink-1 hover:bg-overlay/5`}`}>
              <Pin size={13} />
            </button>
          )}
          {canDeleteNote(note) && !(note.source === 'reply' && note.deleted_at) && (
            <button onClick={() => deleteNote(note.id)} aria-label={!isNote && note.editable ? 'Retirer la réponse' : 'Supprimer la note'}
              title={!isNote && note.editable ? 'Retirer (le MP du membre est supprimé)' : 'Supprimer'}
              className={`${iconBtn} ${onHover} text-ink-4 hover:text-red-400 hover:bg-overlay/5`}>
              <X size={13} />
            </button>
          )}
        </div>
      </header>

      <div className="mt-2.5 sm:pl-11 space-y-2.5 min-w-0">
        {editingNote?.id === note.id ? noteEditor(note) : (
          <div className="text-sm text-ink-1 leading-relaxed whitespace-pre-wrap wrap-break-word">
            <MessageContent text={note.content} />
            {note.source === 'user' && !note.deleted_at && translated.byNote[note.id] && <MessageTranslation t={translated.byNote[note.id]} />}
          </div>
        )}
          {emailFiles.some(f => f.note_id === note.id) && (
            <ul className={`flex flex-wrap gap-2 `} aria-label="Pièces jointes du message">
              {emailFiles.filter(f => f.note_id === note.id).map(f => {
                // v12: a file restricted to others is only marked as such
                if (f.restricted) return (
                  <li key={f.id} className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-overlay/8 bg-surface text-xs text-ink-3">
                    <Lock size={12} aria-hidden="true" /> Pièce jointe restreinte
                  </li>
                );
                const url = `/api/tickets/${id}/attachments/${f.id}`;
                const image = /^image\/(png|jpeg|gif|webp)$/.test(f.content_type);
                // v12.3: an image pasted in the message is shown as the person sent it
                if (image && Number(f.in_body)) return (
                  <li key={f.id} className="w-full">
                    <a href={`${url}?inline=1`} target="_blank" rel="noopener noreferrer" className="inline-block"><img src={`${url}?inline=1`} alt={f.filename} loading="lazy" className="max-h-80 max-w-full rounded-lg border border-overlay/10 object-contain bg-overlay/4" /></a>
                  </li>
                );
                return (
                  <li key={f.id} className="flex items-center gap-1">
                    <a href={url} download className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-overlay/8 bg-surface text-xs text-ink-2 hover:text-ink-1 hover:border-overlay/15" translate="no">
                      {image ? <img src={`${url}?inline=1`} alt="" className="w-10 h-10 object-cover rounded" loading="lazy" /> : <Paperclip size={12} aria-hidden="true" />}
                      <span className="truncate max-w-[10rem]">{f.filename}</span>
                      <span className="text-ink-4">{f.size >= 1048576 ? `${(f.size / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(f.size / 1024))} Ko`}</span>
                    </a>
                    {f.can_restrict && (
                      <button type="button" onClick={() => setFileAccess(a => (a?.id === f.id ? null : { id: f.id, mode: f.access || 'all', gradeIds: f.access_grade_ids || [] }))}
                        aria-label={`Accès à la pièce jointe : ${accessSummary(f.access, f.access_grade_ids, grades, FILE_ALL_LABEL)}`} title={accessSummary(f.access, f.access_grade_ids, grades, FILE_ALL_LABEL)}
                        aria-expanded={fileAccess?.id === f.id}
                        className={`p-1.5 rounded-lg hover:bg-overlay/5 ${f.access && f.access !== 'all' ? 'text-amber-400' : 'text-ink-3 hover:text-ink-1'}`}>
                        {f.access && f.access !== 'all' ? <Lock size={12} aria-hidden="true" /> : <Eye size={12} aria-hidden="true" />}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {fileAccess && emailFiles.some(f => f.id === fileAccess.id && f.note_id === note.id) && (
            <div className="max-w-md w-full rounded-xl border border-overlay/8 bg-surface p-3 space-y-2">
              <AccessPicker legend="Qui peut ouvrir cette pièce jointe" mode={fileAccess.mode} gradeIds={fileAccess.gradeIds} grades={grades}
                modes={['all', 'staff', 'grades', 'founders']} allLabel={FILE_ALL_LABEL} onChange={v => setFileAccess(a => ({ ...a, ...v }))} />
              <p className="text-[11px] text-ink-3">Le téléchargement et l'aperçu sont refusés aux autres ; le demandeur ne la voit plus dans son espace dès qu'elle est restreinte.</p>
              <div className="flex gap-2">
                <button type="button" onClick={saveFileAccess} className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-primary hover:bg-primary-light">Enregistrer</button>
                <button type="button" onClick={() => setFileAccess(null)} className="px-3 py-1.5 rounded-lg text-xs text-ink-2 hover:text-ink-1 hover:bg-overlay/5">Annuler</button>
              </div>
            </div>
          )}

          <NoteSecrets ticketId={id} note={note} canRead={can('reply_ticket')} onMasked={loadNotes} />

          {/* Edited / deleted by the member in their DMs (previous versions kept for the staff) */}
          {(note.edited_at || note.deleted_at) && (
            <details className={`text-[10px] px-0.5 `}>
              <summary className={`cursor-pointer select-none font-medium ${note.deleted_at ? 'text-red-400' : 'text-amber-400'}`}>
                {note.deleted_at
                  ? (note.source === 'reply' ? `Réponse retirée · ${fmtDate(note.deleted_at)}` : `Supprimé par le membre · ${fmtDate(note.deleted_at)}`)
                  : `Modifié · ${fmtDate(note.edited_at)}`}
                {note.edit_history?.length ? ` · ${note.edit_history.length} version(s) précédente(s)` : ''}
              </summary>
              {note.edit_history?.length > 0 && (
                <ol className="mt-1.5 space-y-1.5">
                  {[...note.edit_history].reverse().map((h, i) => (
                    <li key={i} className="rounded-lg border border-overlay/8 bg-overlay/2.5 px-2.5 py-1.5 text-left">
                      <p className="text-ink-4">Avant {fmtDate(h.at)}</p>
                      <p className="text-ink-2 whitespace-pre-wrap wrap-break-word">{h.content}</p>
                    </li>
                  ))}
                </ol>
              )}
            </details>
          )}
      </div>
    </article>
  );
}
