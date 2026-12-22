import React, { useState } from 'react';
import { BookmarkPlus, Columns3, Keyboard, Pin, Star, Users, X } from 'lucide-react';
import { BUILTIN_VIEWS } from './shared';

// The views of the ticket list: built-in, saved ones (share, pin, default), and the columns shown (pages/Tickets.jsx)
export default function Views({ activeView, applyView, countChip, deleteView, on, saveCurrentView, savedViews, setShowKeys, shareOpts, shareValue, shareView, sharedLabel, toggleCol, toggleDefaultView, toggleViewPin }) {
  const [shareFor, setShareFor] = useState(null);
  return (
    <>
      {/* Views: built-in + saved (per user) */}
      <div className="flex items-center gap-2 flex-wrap">
        {BUILTIN_VIEWS.map(v => {
          const isActive = activeView === v.id;
          return (
            <button key={v.id} onClick={() => applyView(v.id, v.filters)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all duration-150 select-none
                          ${isActive
                            ? 'bg-primary/15 text-primary-light border-primary/40 shadow-[0_0_12px_rgba(124,110,243,0.15)]'
                            : 'bg-surface border-overlay/[0.07] text-ink-3 hover:text-ink-1 hover:border-overlay/12'}`}>
              {v.dot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${v.dot}`} />}
              {v.label}
              {countChip(v.id)}
            </button>
          );
        })}
        {savedViews.length > 0 && <span className="w-px h-5 bg-overlay/8 mx-1" />}
        {savedViews.map(v => {
          const isActive = activeView === `saved:${v.id}`;
          return (
            <span key={v.id}
              className={`group flex items-center gap-1 pl-3 pr-1.5 py-1 rounded-xl text-xs font-medium border transition-all
                          ${isActive ? 'bg-violet-500/15 text-violet-200 border-violet-400/40' : 'bg-surface border-overlay/[0.07] text-ink-3 hover:text-ink-1'}`}>
              <button onClick={() => applyView(`saved:${v.id}`, v.filters)} className="py-0.5" title={v.shared ? `Partagée par ${v.author} avec ${sharedLabel(v)}` : undefined}>{v.name}{countChip(`saved:${v.id}`)}</button>
              <button onClick={() => toggleViewPin(v)} title={v.pinned ? 'Retirer de la barre latérale' : 'Épingler dans la barre latérale'} aria-label={v.pinned ? `Retirer la vue « ${v.name} » de la barre latérale` : `Épingler la vue « ${v.name} » dans la barre latérale`} aria-pressed={!!v.pinned}
                className={`p-0.5 rounded-sm ${v.pinned ? 'text-primary-light' : 'text-ink-4 opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-primary-light'}`}><Pin size={11} /></button>
              {v.shared ? <Users size={11} className="text-ink-4" aria-label={`Vue partagée par ${v.author} (${sharedLabel(v)})`} /> : <>
              {(shareOpts.teams.length > 0 || shareOpts.roles.length > 0 || shareOpts.all) && (shareFor === v.id ? (
                <select autoFocus value={shareValue(v)} onBlur={() => setShareFor(null)} aria-label={`Partager la vue « ${v.name} »`}
                  onChange={e => shareView(v, e.target.value).then(() => setShareFor(null))}
                  className="bg-surface border border-overlay/8 rounded-md text-[11px] px-1 py-0.5">
                  <option value="">Pour moi seul</option>
                  {shareOpts.teams.map(t => <option key={`t${t.id}`} value={`t:${t.id}`}>{`Avec l'équipe ${t.name}`}</option>)}
                  {shareOpts.roles.map(r => <option key={`r${r.id}`} value={`r:${r.id}`}>{`Avec le rôle ${r.name}`}</option>)}
                  {shareOpts.all && <option value="all">Avec tout le staff</option>}
                </select>
              ) : (
                <button onClick={() => setShareFor(v.id)} title={shareValue(v) ? 'Vue partagée' : 'Partager la vue'} aria-label={`Partager la vue « ${v.name} »`}
                  className={`p-0.5 rounded-sm ${shareValue(v) ? 'text-sky-300' : 'text-ink-4 opacity-0 group-hover:opacity-100 hover:text-sky-300'}`}><Users size={11} /></button>
              ))}
              <button onClick={() => toggleDefaultView(v)} title={v.is_default ? 'Vue par défaut' : 'Définir comme vue par défaut'}
                className={`p-0.5 rounded-sm ${v.is_default ? 'text-amber-400' : 'text-ink-4 opacity-0 group-hover:opacity-100 hover:text-amber-400'}`}>
                <Star size={11} fill={v.is_default ? 'currentColor' : 'none'} />
              </button>
              <button onClick={() => deleteView(v)} title="Supprimer la vue"
                className="p-0.5 rounded-sm text-ink-4 opacity-0 group-hover:opacity-100 hover:text-red-400">
                <X size={11} />
              </button>
              </>}
            </span>
          );
        })}
        <button onClick={saveCurrentView} title="Enregistrer les filtres actuels comme vue"
          className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium border border-dashed border-overlay/12
                     text-ink-3 hover:text-ink-1 hover:border-overlay/20 transition-all">
          <BookmarkPlus size={12} /> Enregistrer la vue
        </button>
        <details className="relative">
          <summary className="list-none cursor-pointer flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium border border-overlay/[0.07] text-ink-3 hover:text-ink-1"><Columns3 size={12} aria-hidden="true" /> Colonnes</summary>
          <div className="absolute z-30 mt-1 w-48 bg-surface-elevated border border-overlay/10 rounded-xl p-2 space-y-1 shadow-card" role="group" aria-label="Colonnes de la liste">
            {[['user', 'Utilisateur'], ['type', 'Type'], ['status', 'Statut'], ['priority', 'Priorité'], ['assignee', 'Attribué à'], ['team', 'Équipe'], ['organization', 'Organisation'], ['created', 'Créé le'], ['last', 'Dernier message'], ['closedBy', 'Fermé par']].map(([k, l]) => (
              <label key={k} className="flex items-center gap-2 text-xs text-ink-2"><input type="checkbox" checked={on(k)} onChange={() => toggleCol(k)} className="accent-primary" />{l}</label>
            ))}
          </div>
        </details>
        <button type="button" onClick={() => setShowKeys(true)} aria-label="Raccourcis clavier" title="Raccourcis clavier (?)" className="px-2 py-1.5 rounded-xl text-xs border border-overlay/[0.07] text-ink-3 hover:text-ink-1"><Keyboard size={12} /></button>
      </div>

    </>
  );
}
