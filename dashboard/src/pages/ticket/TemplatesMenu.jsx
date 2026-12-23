import React from 'react';
import { X, Layers, ChevronDown } from 'lucide-react';
import { hasVars, resolveVars } from './parts';

// Reply templates, in the reply box
export default function TemplatesMenu({ properties, templating, composer, STAGES, user, ticket }) {
  const { allTags } = properties;
  const {
    templates, showTemplates, setShowTemplates, newTemplateName, setNewTemplateName, newTemplateScope, setNewTemplateScope, newTemplateActions,
    setNewTemplateActions, linkTemplateSubject, setLinkTemplateSubject, linkTemplateOrg, setLinkTemplateOrg, savingTemplate, templatesRef,
    saveTemplate, applyTemplate, deleteTemplate,
  } = templating;
  const { composeText } = composer;

  return (
    <div className="relative" ref={templatesRef}>
      <button onClick={() => setShowTemplates(t => !t)}
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium
                   border bg-surface text-ink-3 border-overlay/[0.07]
                   hover:text-ink-1 hover:border-overlay/12 transition-all">
        <Layers size={11} />
        Modèles
        <ChevronDown size={10} className={`transition-transform duration-200 ${showTemplates ? 'rotate-180' : ''}`} />
      </button>
      {showTemplates && (
        <div className="absolute bottom-full mb-2 left-0 z-20 w-72 bg-surface-elevated
                        border border-overlay/10 rounded-xl shadow-[0_8px_40px_rgba(0,0,0,0.7)]
                        overflow-hidden animate-in">
          <div className="max-h-52 overflow-y-auto">
            {templates.length === 0 ? (
              <p className="text-xs text-ink-4 p-4 text-center">Aucun modèle enregistré</p>
            ) : [
              ['Suggérés pour ce sujet', t => t.suggested],
              ['Mes modèles', t => !t.suggested && t.scope === 'personal'],
              ['Partagés avec le staff', t => !t.suggested && t.scope === 'shared'],
              ['Tous les espaces', t => !t.suggested && t.scope === 'instance'],
            ].map(([label, inGroup]) => {
              const group = templates.filter(inGroup);
              if (!group.length) return null;
              return (
                <div key={label}>
                  <p className="px-3.5 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-ink-4">{label}</p>
                  {group.map(tpl => (
                    <div key={tpl.id}
                      className="group/tpl flex items-start gap-2 px-3.5 py-2.5
                                 hover:bg-overlay/4 border-b border-overlay/5 last:border-0
                                 transition-colors cursor-pointer"
                      onClick={() => applyTemplate(tpl)}>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <button type="button" className="text-xs font-semibold text-ink-1 truncate text-left">{tpl.name}</button>
                          {tpl.scope === 'personal' && tpl.suggested && (
                            <span className="text-[9px] font-bold px-1 py-0.5 rounded-sm bg-overlay/6 text-ink-3 border border-overlay/8 shrink-0">perso</span>
                          )}
                          {tpl.actions && (
                            <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/20 shrink-0">macro</span>
                          )}
                          {hasVars(tpl.content) && (
                            <span className="text-[9px] font-bold px-1 py-0.5 rounded bg-violet-500/20
                                             text-violet-300 border border-violet-500/20 shrink-0">
                              vars
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-ink-3 truncate mt-0.5">
                          {resolveVars(tpl.content, ticket, user?.username)}
                        </p>
                        {tpl.scope !== 'personal' && !tpl.mine && (
                          <p className="text-[9px] text-ink-4 mt-0.5">par {tpl.created_by_tag}</p>
                        )}
                      </div>
                      {(tpl.editable ?? (user?.role === 'fondateur' || tpl.created_by_id === user?.id)) && (
                        <button onClick={(e) => deleteTemplate(tpl.id, e)} title="Supprimer le modèle"
                          className="opacity-0 group-hover/tpl:opacity-100 text-ink-4
                                     hover:text-red-400 transition-all shrink-0 mt-0.5">
                          <X size={11} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
            <div className="border-t border-overlay/[0.07] px-3.5 py-2.5 space-y-2 bg-overlay/2">
              <input type="text" placeholder="Nom du modèle..." maxLength={100}
                value={newTemplateName} onChange={e => setNewTemplateName(e.target.value)}
                className="w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4
                           rounded-lg px-3 py-2 text-xs focus:outline-hidden focus:border-primary/50
                           transition-all" />
              <div className="flex gap-1 p-0.5 rounded-lg bg-surface border border-overlay/6" role="radiogroup" aria-label="Portée du modèle">
                {[['personal', 'Pour moi'], ['shared', 'Pour tout le staff'], ...(user?.isOwner && user?.spaceMode !== 'single' ? [['instance', 'Tous les espaces']] : [])].map(([v, label]) => (
                  <button key={v} type="button" role="radio" aria-checked={newTemplateScope === v} onClick={() => setNewTemplateScope(v)}
                    className={`flex-1 py-1 rounded-md text-[11px] font-medium ${newTemplateScope === v ? 'bg-primary/15 text-ink-1' : 'text-ink-4 hover:text-ink-2'}`}>
                    {label}
                  </button>
                ))}
              </div>
              <details className="text-[11px] text-ink-3">
                <summary className="cursor-pointer select-none">Actions à l'envoi (macro)</summary>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <select value={newTemplateActions.stage || ''} onChange={e => setNewTemplateActions(a => ({ ...a, stage: e.target.value || undefined }))}
                    className="bg-surface border border-overlay/8 rounded-lg px-2 py-1.5 text-[11px] text-ink-1" aria-label="Statut">
                    <option value="">Statut inchangé</option>
                    {STAGES.map(st => <option key={st.value} value={st.value}>{st.label}</option>)}
                  </select>
                  <select value={newTemplateActions.priority || ''} onChange={e => setNewTemplateActions(a => ({ ...a, priority: e.target.value || undefined }))}
                    className="bg-surface border border-overlay/8 rounded-lg px-2 py-1.5 text-[11px] text-ink-1" aria-label="Priorité">
                    <option value="">Priorité inchangée</option>
                    <option value="low">Faible</option><option value="normal">Normal</option><option value="urgent">Urgent</option>
                  </select>
                  <select value={newTemplateActions.tagId || ''} onChange={e => setNewTemplateActions(a => ({ ...a, tagId: e.target.value ? parseInt(e.target.value) : undefined }))}
                    className="bg-surface border border-overlay/8 rounded-lg px-2 py-1.5 text-[11px] text-ink-1 col-span-2" aria-label="Tag">
                    <option value="">Aucun tag</option>
                    {allTags.map(tg => <option key={tg.id} value={tg.id}>{tg.name}</option>)}
                  </select>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!newTemplateActions.assignSelf} onChange={e => setNewTemplateActions(a => ({ ...a, assignSelf: e.target.checked || undefined }))} /> M'attribuer</label>
                  <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!newTemplateActions.close} onChange={e => setNewTemplateActions(a => ({ ...a, close: e.target.checked || undefined }))} /> Fermer le ticket</label>
                </div>
              </details>
              {ticket?.subject && (
                <label className="flex items-center gap-2 text-[11px] text-ink-3 cursor-pointer">
                  <input type="checkbox" checked={linkTemplateSubject} onChange={e => setLinkTemplateSubject(e.target.checked)} className="accent-primary" />
                  <span className="truncate">Suggérer sur les tickets « {ticket.subject} »</span>
                </label>
              )}
              {ticket?.organization_id && newTemplateScope !== 'instance' && (
                <label className="flex items-center gap-2 text-[11px] text-ink-3 cursor-pointer">
                  <input type="checkbox" checked={linkTemplateOrg} onChange={e => setLinkTemplateOrg(e.target.checked)} className="accent-primary" />
                  <span className="truncate">Réservé aux tickets de {ticket.organization?.name || 'cette organisation'}</span>
                </label>
              )}
              <button onClick={saveTemplate}
                disabled={!composeText.trim() || !newTemplateName.trim() || savingTemplate}
                className="w-full py-2 text-xs rounded-lg bg-primary/10 text-primary-light
                           border border-primary/20 hover:bg-primary/20
                           disabled:opacity-40 transition-all font-semibold">
                {savingTemplate ? 'Enregistrement...' : 'Enregistrer ce texte comme modèle'}
              </button>
            </div>
        </div>
      )}
    </div>
  );
}
