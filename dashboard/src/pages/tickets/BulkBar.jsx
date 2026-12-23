import React, { useState } from 'react';
import { ChevronDown, FileText, FolderOpen, GitMerge, Lock, X } from 'lucide-react';
import { confirmToast } from '../../utils/confirmToast';
import { STAGE_CLS, STAGE_LABELS } from './shared';

// What is done to the tickets ticked in the list (pages/Tickets.jsx)
export default function BulkBar({ bulkAction, bulkLoading, can, canBulk, selected, setSelected, someSelected, staffList, tagList, templates }) {
  const [showBulkPriority, setShowBulkPriority] = useState(false);
  const [showBulkStaff,    setShowBulkStaff]    = useState(false);
  const [showBulkTag,      setShowBulkTag]       = useState(false);
  const [showBulkTemplate, setShowBulkTemplate] = useState(false);
  const [showBulkStage, setShowBulkStage] = useState(false);
  const [bulkTagMode, setBulkTagMode] = useState('add_tag');
  return (
    <>
      {/* Bulk action bar */}
      {someSelected && canBulk && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 animate-slide-up
                        flex items-center gap-3 bg-surface-elevated border border-overlay/10
                        rounded-2xl shadow-[0_8px_40px_rgba(0,0,0,0.7)] px-4 py-3">
          <span className="text-sm font-semibold text-ink-1 tabular-nums">
            {selected.size} sélectionné(s)
          </span>
          <div className="w-px h-4 bg-overlay/8" />

          {/* Priority */}
          <div className="relative">
            <button
              onClick={() => { setShowBulkPriority(p => !p); setShowBulkStaff(false); setShowBulkTag(false); }}
              disabled={bulkLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface border border-overlay/8
                         text-ink-2 text-xs font-medium hover:bg-surface-hover hover:text-ink-1
                         transition-all disabled:opacity-50"
            >
              Priorité
              <ChevronDown size={11} className={showBulkPriority ? 'rotate-180 transition-transform' : 'transition-transform'} />
            </button>
            {showBulkPriority && (
              <div className="absolute bottom-full mb-2 left-0 bg-surface-elevated border border-overlay/10
                              rounded-xl shadow-[0_8px_32px_rgba(0,0,0,0.6)] overflow-hidden min-w-36 animate-in">
                {[['low','Faible','text-sky-400'],['normal','Normal','text-amber-400'],['urgent','Urgent','text-red-400']].map(([val, label, cls]) => (
                  <button
                    key={val}
                    onClick={() => { bulkAction('priority', val); setShowBulkPriority(false); }}
                    className={`w-full flex items-center gap-2 px-3.5 py-2.5 text-xs
                                hover:bg-overlay/5 transition-colors ${cls}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Stage */}
          {can('reply_ticket') && (
            <div className="relative">
              <button
                onClick={() => { setShowBulkStage(p => !p); setShowBulkPriority(false); setShowBulkStaff(false); setShowBulkTag(false); }}
                disabled={bulkLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface border border-overlay/8
                           text-ink-2 text-xs font-medium hover:bg-surface-hover hover:text-ink-1
                           transition-all disabled:opacity-50"
              >
                Statut
                <ChevronDown size={11} className={showBulkStage ? 'rotate-180 transition-transform' : 'transition-transform'} />
              </button>
              {showBulkStage && (
                <div className="absolute bottom-full mb-2 left-0 bg-surface-elevated border border-overlay/10
                                rounded-xl shadow-[0_8px_32px_rgba(0,0,0,0.6)] overflow-hidden min-w-36 animate-in">
                  {Object.entries(STAGE_LABELS).map(([val, label]) => (
                    <button key={val} onClick={() => { bulkAction('stage', val); setShowBulkStage(false); }}
                      className={`w-full flex items-center gap-2 px-3.5 py-2.5 text-xs hover:bg-overlay/5 transition-colors ${STAGE_CLS[val]}`}>
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Assign staff */}
          {staffList.length > 0 && can('claim_ticket') && (
            <div className="relative">
              <button
                onClick={() => { setShowBulkStaff(p => !p); setShowBulkPriority(false); setShowBulkTag(false); }}
                disabled={bulkLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface border border-overlay/8
                           text-ink-2 text-xs font-medium hover:bg-surface-hover hover:text-ink-1
                           transition-all disabled:opacity-50"
              >
                Assigner
                <ChevronDown size={11} className={showBulkStaff ? 'rotate-180 transition-transform' : 'transition-transform'} />
              </button>
              {showBulkStaff && (
                <div className="absolute bottom-full mb-2 left-0 bg-surface-elevated border border-overlay/10
                                rounded-xl shadow-[0_8px_32px_rgba(0,0,0,0.6)] overflow-hidden min-w-44
                                max-h-48 overflow-y-auto animate-in">
                  {staffList.map(s => (
                    <button
                      key={s.user_id}
                      onClick={() => { bulkAction('assign', s.user_id); setShowBulkStaff(false); }}
                      className="w-full flex items-center gap-2 px-3.5 py-2.5 text-xs text-ink-2
                                 hover:bg-overlay/5 hover:text-ink-1 transition-colors"
                    >
                      {s.username}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Add or remove a tag */}
          {tagList.length > 0 && can('reply_ticket') && (
            <div className="relative">
              <button
                onClick={() => { setShowBulkTag(p => !p); setShowBulkPriority(false); setShowBulkStaff(false); }}
                disabled={bulkLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface border border-overlay/8
                           text-ink-2 text-xs font-medium hover:bg-surface-hover hover:text-ink-1
                           transition-all disabled:opacity-50"
              >
                Tag
                <ChevronDown size={11} className={showBulkTag ? 'rotate-180 transition-transform' : 'transition-transform'} />
              </button>
              {showBulkTag && (
                <div className="absolute bottom-full mb-2 left-0 bg-surface-elevated border border-overlay/10
                                rounded-xl shadow-[0_8px_32px_rgba(0,0,0,0.6)] overflow-hidden min-w-40
                                max-h-56 overflow-y-auto animate-in">
                  <div className="flex m-1.5 rounded-lg bg-overlay/4 p-0.5" role="group" aria-label="Ajouter ou retirer">
                    {[['add_tag', 'Ajouter'], ['remove_tag', 'Retirer']].map(([m, l]) => (
                      <button key={m} onClick={() => setBulkTagMode(m)} aria-pressed={bulkTagMode === m}
                        className={`flex-1 px-2 py-1 rounded-md text-[11px] font-medium ${bulkTagMode === m ? 'bg-surface-elevated text-ink-1 shadow-card' : 'text-ink-3'}`}>{l}</button>
                    ))}
                  </div>
                  {tagList.map(t => (
                    <button
                      key={t.id}
                      onClick={() => { bulkAction(bulkTagMode, t.id); setShowBulkTag(false); }}
                      className="w-full flex items-center gap-2 px-3.5 py-2.5 text-xs hover:bg-overlay/5 transition-colors"
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ background: t.color || '#7c6ef3' }}
                      />
                      <span className="text-ink-2 hover:text-ink-1">{t.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}


          {/* Send template */}
          {templates.length > 0 && can('reply_ticket') && (
            <div className="relative">
              <button
                onClick={() => { setShowBulkTemplate(p => !p); setShowBulkPriority(false); setShowBulkStaff(false); setShowBulkTag(false); }}
                disabled={bulkLoading}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface border border-overlay/8
                           text-ink-2 text-xs font-medium hover:bg-surface-hover hover:text-ink-1
                           transition-all disabled:opacity-50"
              >
                <FileText size={11} /> Réponse
                <ChevronDown size={11} className={showBulkTemplate ? 'rotate-180 transition-transform' : 'transition-transform'} />
              </button>
              {showBulkTemplate && (
                <div className="absolute bottom-full mb-2 left-0 bg-surface-elevated border border-overlay/10
                                rounded-xl shadow-[0_8px_32px_rgba(0,0,0,0.6)] overflow-hidden min-w-48
                                max-h-56 overflow-y-auto animate-in">
                  <p className="px-3.5 pt-2.5 pb-1 text-[10px] text-ink-4 uppercase tracking-wider font-semibold">
                    Envoyer un template
                  </p>
                  {templates.map(tpl => (
                    <button
                      key={tpl.id}
                      onClick={async () => {
                        const ok = await confirmToast(`Envoyer "${tpl.name}" à ${selected.size} ticket(s) ?`);
                        if (ok) { bulkAction('send_template', tpl.id); setShowBulkTemplate(false); }
                      }}
                      className="w-full flex items-start gap-2 px-3.5 py-2.5 text-xs
                                 hover:bg-overlay/5 transition-colors text-left"
                    >
                      <FileText size={11} className="text-primary-light mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-ink-2 font-medium truncate">{tpl.name}</p>
                        <p className="text-ink-4 truncate mt-0.5">{tpl.content?.slice(0, 40)}…</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {can('close_ticket') && (<>
          {/* Reopen */}
          <button
            onClick={async () => {
              const ok = await confirmToast(`Réouvrir ${selected.size} ticket(s) ?`);
              if (ok) bulkAction('reopen');
            }}
            disabled={bulkLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20
                       text-emerald-400 text-xs font-medium hover:bg-emerald-500/20 transition-all disabled:opacity-50"
          >
            <FolderOpen size={11} /> Réouvrir
          </button>

          {/* v11: merge into the most recent one (same requester) */}
          {can('reply_ticket') && selected.size > 1 && (
            <button
              onClick={async () => {
                const ok = await confirmToast(`Fusionner ces ${selected.size} tickets dans le plus récent ? Ils doivent appartenir au même demandeur.`);
                if (ok) bulkAction('merge');
              }}
              disabled={bulkLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-primary/10 border border-primary/20 text-primary-light text-xs font-medium hover:bg-primary/20 transition-all disabled:opacity-50"
            >
              <GitMerge size={11} /> Fusionner
            </button>
          )}

          {/* Close */}
          <button
            onClick={async () => {
              const ok = await confirmToast(`Fermer ${selected.size} ticket(s) ?`);
              if (ok) bulkAction('close');
            }}
            disabled={bulkLoading}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-500/10 border border-red-500/20
                       text-red-400 text-xs font-medium hover:bg-red-500/20 transition-all disabled:opacity-50"
          >
            <Lock size={11} /> Fermer
          </button>
          </>)}

          {/* Clear */}
          <button aria-label="Tout désélectionner"
            onClick={() => { setSelected(new Set()); setShowBulkPriority(false); }}
            className="text-ink-4 hover:text-ink-2 transition-colors p-1"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </>
  );
}
