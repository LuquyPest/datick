import React, { Suspense } from 'react';
import { X, Send, Reply, Lock, CheckCircle2, Eye, EyeOff, ChevronDown, Sparkles, Paperclip, ImagePlus } from 'lucide-react';
import { AiCompose } from '../../components/AiAssist';
import Recorder from '../../components/Recorder';
import FormatBar, { formatKeys } from '../../components/FormatBar';
import toast from 'react-hot-toast';
import DiscordPreview from '../../components/DiscordPreview';
import { resolveVars, VisualEditor } from './parts';
import TemplatesMenu from './TemplatesMenu';
import useInsertMenu from '../../components/InsertMenu';

// The reply box
export default function Composer({ composer, properties, templating, presence, STAGES, id, user, can, ticket, actionLoading, ai, changeStatus, editorSwitch, onHandled }) {
  const {
    noteRestored, replyRestored, anonymous, setAnonymous, composeMode, setComposeMode, setComposerOpen, replyRef, mentionQuery, mentionMatches,
    insertMention, replyFile, setReplyFile, macroTpl, setMacroTpl, fileInputRef, acceptFile, pickFile, pasteFile, dragOver, setDragOver, dropFile,
    preview, setPreview, heldFor, held, visual, sendReply, composeText, setComposeText, composeSending, handleSend,
  } = composer;
  const { allTags } = properties;
  const { templates, applyTemplate, insertTemplate } = templating;
  const { typers } = presence;
  // v15.2: « :: » and « ?? » in the text. n: the signs and the words typed before the cursor
  const insertAt = n => text => {
    if (composeText.length - n + text.length > 2000) { toast.error('Trop long : un message fait 2000 caractères au plus'); return false; }
    const el = replyRef.current;
    if (el?.replaceBefore) { el.replaceBefore(n, text); return true; }
    const end = el?.selectionStart ?? composeText.length, from = end - n;
    setComposeText(composeText.slice(0, from) + text + composeText.slice(end));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(from + text.length, from + text.length); });
    return true;
  };
  const insertMenu = useInsertMenu({
    ticketId: id, mode: composeMode, templates,
    onTemplate: (tpl, n) => insertTemplate(tpl, insertAt(n)),
    // A note links to the article in Datick; a reply to its public page, or else holds its text (pictures need the page)
    onArticle: (a, n) => {
      const url = composeMode === 'note' ? `${window.location.origin}/faq?article=${a.id}` : a.url;
      insertAt(n)(url ? `[${a.question.replace(/[[\]]/g, '')}](${url})` : a.answer.replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim());
    },
  });
  const caretOf = el => insertMenu.watch(el.selectionStart === el.selectionEnd ? el.value.slice(0, el.selectionStart).split('\n').pop() : null);
  // An answer that left (or a ticket closed): the next one, when a list is handled one after the other
  const send = async () => { const sent = await handleSend(); if (sent === true && composeMode === 'reply') onHandled(); };

  return (
    <div className="border-t border-overlay/6 glass-dark px-3 py-3 sm:px-5 sm:py-4 shrink-0">
      {/* Mode toggle, and (v12.2) « Réduire » to give the room back to the conversation while nothing is written */}
      <div className="flex flex-wrap items-start gap-2 mb-3">
      <div className="flex flex-wrap gap-0.5 bg-surface rounded-xl p-1 w-fit border border-overlay/6">
        <button onClick={() => setComposeMode('reply')}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold
                      transition-all ${composeMode === 'reply'
                        ? 'bg-primary text-white shadow-lg shadow-primary/30'
                        : 'text-ink-3 hover:text-ink-2'}`}>
          <Reply size={11} />
          Répondre
        </button>
        <button onClick={() => setComposeMode('note')}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold
                      transition-all ${composeMode === 'note'
                        ? 'bg-surface-elevated text-ink-1 shadow-xs'
                        : 'text-ink-3 hover:text-ink-2'}`}>
          <Lock size={11} />
          Note interne
        </button>
      </div>
      {!composeText && !(composeMode === 'reply' && replyFile) && (
        <button type="button" onClick={() => setComposerOpen(false)} title="Replier la zone de réponse"
          className="ml-auto flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-ink-3 hover:text-ink-1 hover:bg-overlay/6">
          <ChevronDown size={13} aria-hidden="true" /> Réduire
        </button>
      )}
      </div>

      {/* Suggested replies for this subject */}
      {!composeText && templates.some(t => t.suggested) && (
        <div className="flex items-center gap-1.5 mb-2 flex-wrap">
          <span className="flex items-center gap-1 text-[10px] text-ink-4"><Sparkles size={10} /> Suggestions</span>
          {templates.filter(t => t.suggested).slice(0, 4).map(tpl => (
            <button key={tpl.id} onClick={() => applyTemplate(tpl)} title={resolveVars(tpl.content, ticket, user?.username)}
              className="px-2 py-1 rounded-lg text-[11px] text-ink-2 bg-surface border border-overlay/[0.07] hover:text-ink-1 hover:border-primary/40 max-w-48 truncate">
              {tpl.name}
            </button>
          ))}
        </div>
      )}

      {macroTpl && composeMode === 'reply' && (
        <div className="flex items-center gap-2 mb-2 px-2.5 py-1.5 rounded-lg text-[11px] bg-amber-500/10 border border-amber-500/20 text-amber-200">
          <span className="font-semibold">Macro « {macroTpl.name} »</span>
          <span className="text-amber-200 truncate">
            à l'envoi : {[
              macroTpl.actions.assignSelf && 'm\'attribuer',
              macroTpl.actions.priority && `priorité ${({ low: 'faible', normal: 'normale', urgent: 'urgente' })[macroTpl.actions.priority]}`,
              macroTpl.actions.tagId && `tag ${allTags.find(tg => tg.id === macroTpl.actions.tagId)?.name || ''}`,
              macroTpl.actions.stage && !macroTpl.actions.close && `statut ${STAGES.find(st => st.value === macroTpl.actions.stage)?.label}`,
              macroTpl.actions.close && 'fermer le ticket',
            ].filter(Boolean).join(', ')}
          </span>
          <button onClick={() => setMacroTpl(null)} className="ml-auto hover:text-ink-1" aria-label="Envoyer sans les actions"><X size={11} /></button>
        </div>
      )}

      {Object.keys(typers).length > 0 && (
        <p className="mb-2 text-[11px] text-amber-300 flex items-center gap-1.5" role="status" aria-live="polite">
          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
          {Object.values(typers).map(t => t.username).join(', ')}{' '}
          {Object.keys(typers).length > 1 ? 'sont' : 'est'} en train d'écrire
          {Object.values(typers).every(t => t.mode === 'note') ? ' une note' : ' une réponse'} sur ce ticket
        </p>
      )}

      {/* @mention suggestions (internal notes) */}
      {mentionQuery !== null && mentionMatches.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5" role="listbox" aria-label="Mentionner un membre du staff, un grade ou une équipe">
          {mentionMatches.map(m => (
            <button key={m.key} role="option" aria-selected="false" onClick={() => insertMention(m.label)}
              title={m.grade ? 'Grade : prévient tous ses membres' : m.team ? 'Équipe : prévient tous ses membres' : undefined}
              className={`px-2 py-1 rounded-lg text-[11px] bg-surface border hover:text-ink-1 hover:border-primary/40
                          ${m.grade ? 'border-violet-500/30 text-violet-300' : m.team ? 'border-sky-500/30 text-sky-300' : 'border-overlay/8 text-ink-2'}`}>
              @{m.label}{m.grade && <span className="ml-1 text-[9px] uppercase opacity-70">grade</span>}{m.team && <span className="ml-1 text-[9px] uppercase opacity-70">équipe</span>}
            </button>
          ))}
        </div>
      )}

      {/* Textarea (drop a file, or paste a screenshot, to attach it) */}
      <div className="relative" onDragOver={e => { if (e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); setDragOver(true); } }}
        onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false); }} onDrop={dropFile}>
      {!preview && insertMenu.menu}
      {dragOver && (
        <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/60 bg-primary/10 text-sm text-primary-light pointer-events-none">
          <ImagePlus size={16} /> Dépose le fichier pour le joindre à la réponse
        </div>
      )}
      {!preview && !visual && <FormatBar textareaRef={replyRef} value={composeText} setValue={setComposeText} disabled={heldFor > 0} extra={editorSwitch} />}
      {preview ? (
        <div className="min-h-[5.5rem] max-h-72 overflow-y-auto rounded-xl border border-overlay/8 bg-[#313338]/40 px-4 py-3" aria-label="Aperçu du message sur Discord">
          {composeText.trim() ? <DiscordPreview text={composeMode === 'reply' ? resolveVars(composeText, ticket, user?.username) : composeText} />
            : <p className="text-sm text-ink-4">Rien à prévisualiser</p>}
        </div>
      ) : visual ? (
        <Suspense fallback={<div className="min-h-[7rem]" />}>
          <VisualEditor key={`${id}:${composeMode}`} handle={replyRef} value={composeText} onChange={setComposeText} onSend={send} onCaret={insertMenu.watch} onKey={insertMenu.onKey} aria={insertMenu.aria} onPasteFile={pasteFile} readOnly={heldFor > 0} extra={editorSwitch}
            label={composeMode === 'reply' ? 'Répondre au demandeur' : 'Note interne'}
            placeholder={composeMode === 'reply' ? 'Répondre à l\'utilisateur... (Ctrl+Entrée)' : 'Note interne (non visible par l\'utilisateur)...'}
            className={`w-full min-h-[5.5rem] max-h-[360px] overflow-y-auto bg-surface border text-ink-1 rounded-xl px-4 py-3 text-sm focus:outline-hidden ${composeMode === 'reply' ? 'border-primary/30 focus:border-primary/60' : 'border-overlay/[0.07] focus:border-overlay/12'}`} />
        </Suspense>
      ) : (
      <textarea
        ref={replyRef}
        readOnly={heldFor > 0}
        value={composeText}
        onChange={e => { setComposeText(e.target.value); caretOf(e.target); }}
        onSelect={e => caretOf(e.target)}
        onBlur={() => insertMenu.watch(null)}
        onPaste={pasteFile}
        aria-label={composeMode === 'reply' ? 'Répondre au demandeur' : 'Note interne'}
        {...insertMenu.aria}
        onKeyDown={e => { if (insertMenu.onKey(e) || formatKeys(e, composeText, setComposeText)) return; if (e.key === 'Enter' && e.ctrlKey) send(); }}
        placeholder={composeMode === 'reply'
          ? 'Répondre à l\'utilisateur... (Ctrl+Entrée)'
          : 'Note interne (non visible par l\'utilisateur)...'}
        rows={3}
        maxLength={2000}
        className={`w-full bg-surface border text-ink-1 placeholder-ink-4 rounded-xl px-4 py-3
                    text-sm focus:outline-hidden resize-none transition-all
                    ${composeMode === 'reply'
                      ? 'border-primary/30 focus:border-primary/60 focus:ring-1 focus:ring-primary/20'
                      : 'border-overlay/[0.07] focus:border-overlay/12'}`}
      />
      )}
      </div>

      {heldFor > 0 && (
        <div role="status" data-undo-send className="flex flex-wrap items-center gap-3 mt-2.5 px-3 py-2 rounded-xl border border-primary/30 bg-primary/10 text-sm text-ink-1">
          <span>{`Envoi dans ${heldFor} s`}</span>
          <button type="button" onClick={() => held.current?.done(false)} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-overlay/15 hover:bg-overlay/5">Annuler l'envoi</button>
          <button type="button" onClick={() => held.current?.done(true)} className="px-3 py-1.5 rounded-lg text-xs text-ink-2 hover:text-ink-1 hover:bg-overlay/5">Envoyer maintenant</button>
        </div>
      )}

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] text-ink-4 tabular-nums">{composeText.length}/2000</span>
          <span className="hidden sm:inline text-[11px] text-ink-3"><kbd className="font-mono text-ink-2">::</kbd> <span>modèles</span> · <kbd className="font-mono text-ink-2">??</kbd> <span>articles</span></span>
          <button onClick={() => setPreview(p => !p)} aria-pressed={preview} title="Voir le rendu sur Discord (gras, liens, listes…)"
            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border transition-all
                        ${preview ? 'bg-primary/10 text-primary-light border-primary/30' : 'bg-surface text-ink-3 border-overlay/[0.07] hover:text-ink-1'}`}>
            <Eye size={11} /> {preview ? 'Modifier' : 'Aperçu'}
          </button>
          {(composeMode === 'note' ? noteRestored : replyRestored) && (
            <span className="text-[10px] text-amber-400 font-medium">
              Brouillon restauré ·{' '}
              <button onClick={() => setComposeText('')} className="underline hover:text-amber-300">effacer</button>
            </span>
          )}

          {/* Templates */}
          <TemplatesMenu properties={properties} templating={templating} composer={composer} STAGES={STAGES} user={user} ticket={ticket} />

          {ai && ticket.visibility_grade_id !== -1 && <AiCompose ai={ai} ticketId={ticket.id} mode={composeMode} text={composeText} setText={setComposeText} />}

          {composeMode === 'reply' && (
            <button onClick={() => setAnonymous(a => !a)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold
                          transition-all border ${anonymous
                            ? 'bg-primary/10 text-primary-light border-primary/20'
                            : 'bg-surface text-ink-3 border-overlay/[0.07] hover:text-ink-1 hover:border-overlay/12'}`}>
              {anonymous ? <EyeOff size={11} /> : <Eye size={11} />}
              {anonymous ? 'Anonyme' : 'Identifié'}
            </button>
          )}
          {composeMode === 'reply' && (
            <>
              <input ref={fileInputRef} type="file" className="hidden" onChange={pickFile} />
              {replyFile ? (
                <span className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border bg-primary/10 text-primary-light border-primary/20 max-w-[14rem]">
                  <Paperclip size={11} className="shrink-0" />
                  <span className="truncate" title={replyFile.name}>{replyFile.name}</span>
                  <button onClick={() => setReplyFile(null)} aria-label="Retirer le fichier" className="hover:text-ink-1"><X size={11} /></button>
                </span>
              ) : (
                <button onClick={() => fileInputRef.current?.click()} title="Joindre un fichier (8 Mo max) — ou colle une capture, ou glisse un fichier sur la zone de texte"
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border bg-surface text-ink-3 border-overlay/[0.07] hover:text-ink-1 hover:border-overlay/12">
                  <Paperclip size={11} /> Fichier
                </button>
              )}
              {!replyFile && <Recorder onFile={acceptFile} onError={msg => toast.error(msg)} />}
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
        {composeMode === 'reply' && ticket.status === 'open' && can('close_ticket') && (
          <button onClick={async () => { if (await sendReply()) await changeStatus('closed'); }}
            disabled={(!composeText.trim() && !replyFile) || composeSending || actionLoading} title="Envoyer la réponse puis fermer le ticket"
            className="flex items-center gap-1.5 py-2 px-3 text-xs rounded-xl font-semibold border border-overlay/10 text-ink-2 hover:text-ink-1 hover:bg-overlay/5 transition-all disabled:opacity-40">
            <CheckCircle2 size={12} aria-hidden="true" /> Envoyer et fermer
          </button>
        )}
        <button onClick={send} disabled={(!composeText.trim() && !(composeMode === 'reply' && replyFile)) || composeSending}
          className={`flex items-center gap-2 py-2 px-4 text-xs rounded-xl text-white font-semibold
                      transition-all disabled:opacity-40 ${composeMode === 'reply'
                        ? 'bg-primary hover:bg-primary-light shadow-lg shadow-primary/25'
                        : 'bg-surface-elevated hover:bg-surface-hover border border-overlay/10'}`}>
          <Send size={12} />
          {composeSending ? 'Envoi...' : composeMode === 'reply' ? 'Envoyer' : 'Ajouter'}
        </button>
        </div>
      </div>
    </div>
  );
}
