import React from 'react';
import { BookmarkPlus, ChevronDown, MoreHorizontal, Pin, RefreshCw, Star, Users } from 'lucide-react';
import { Popover } from '../../components/FilterChips';
import { BUILTIN_VIEWS } from './shared';

// The views of the ticket list and of the Kanban board (pages/tickets/useViews.jsx). v20: the main ones
// in sight, the others behind « Plus de vues » (the one in use is always shown); a saved view keeps its
// actions in one menu, reached by keyboard and by touch, and can be renamed or brought up to date
const PILL = 'flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all duration-150 select-none';
const ON = 'bg-primary/15 text-primary-light border-primary/40 shadow-[0_0_12px_rgba(124,110,243,0.15)]';
const OFF = 'bg-surface border-overlay/[0.07] text-ink-3 hover:text-ink-1 hover:border-overlay/12';
const ITEM = 'w-full flex items-center gap-2 text-left px-2.5 py-2 rounded-lg text-xs text-ink-2 hover:bg-overlay/6 hover:text-ink-1';

function SavedMenu({ v, close, act, shareOpts, shareValue, changed }) {
  const go = fn => () => { close(); fn(v); };
  const canShare = shareOpts.teams.length > 0 || shareOpts.roles.length > 0 || shareOpts.all;
  return (
    <>
      <button type="button" onClick={go(act.toggleViewPin)} aria-pressed={!!v.pinned} className={ITEM}><Pin size={12} aria-hidden="true" />{v.pinned ? 'Retirer de la barre latérale' : 'Épingler dans la barre latérale'}</button>
      {v.shared ? <p className="flex items-center gap-2 px-2.5 py-2 text-xs text-ink-3"><Users size={12} className="shrink-0" aria-hidden="true" />{`Partagée par ${v.author} avec ${act.sharedLabel(v)}`}</p> : (<>
        <button type="button" onClick={go(act.toggleDefaultView)} aria-pressed={!!v.is_default} className={ITEM}><Star size={12} fill={v.is_default ? 'currentColor' : 'none'} aria-hidden="true" />{v.is_default ? 'Ne plus ouvrir par défaut' : 'Définir comme vue par défaut'}</button>
        <button type="button" onClick={go(act.renameView)} className={ITEM}>Renommer</button>
        {changed && <button type="button" onClick={go(act.updateView)} className={ITEM}>Remplacer ses filtres par ceux affichés</button>}
        {canShare && (
          <label className="block px-2.5 py-2 space-y-1 text-xs text-ink-3"><span className="block">Partager la vue</span>
            <select value={shareValue(v)} onChange={e => act.shareView(v, e.target.value)} className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs">
              <option value="">Pour moi seul</option>
              {shareOpts.teams.map(t => <option key={`t${t.id}`} value={`t:${t.id}`}>{`Avec l'équipe ${t.name}`}</option>)}
              {shareOpts.roles.map(r => <option key={`r${r.id}`} value={`r:${r.id}`}>{`Avec le rôle ${r.name}`}</option>)}
              {shareOpts.all && <option value="all">Avec tout le staff</option>}
            </select>
          </label>
        )}
        <button type="button" onClick={go(act.deleteView)} className={`${ITEM} hover:text-red-400`}>Supprimer la vue</button>
      </>)}
    </>
  );
}

export default function Views({ builtin = BUILTIN_VIEWS, activeView, applyView, countChip, changedView, savedViews, saveCurrentView, shareOpts, shareValue, sameFilters, ...act }) {
  const main = builtin.filter(v => !v.more || v.id === activeView), more = builtin.filter(v => v.more && v.id !== activeView);
  return (
    <div role="group" aria-label="Vues" className="flex items-center gap-2 flex-wrap">
      {main.map(v => (
        <button key={v.id} type="button" onClick={() => applyView(v.id, v.filters)} aria-pressed={activeView === v.id} className={`${PILL} ${activeView === v.id ? ON : OFF}`}>
          {v.dot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${v.dot}`} aria-hidden="true" />}
          {v.label}
          {countChip(v.id)}
        </button>
      ))}
      {more.length > 0 && (
        <Popover label="Plus de vues" className={`${PILL} ${OFF}`} button={<>Plus de vues<ChevronDown size={11} aria-hidden="true" /></>}>
          {close => more.map(v => <button key={v.id} type="button" onClick={() => { applyView(v.id, v.filters); close(); }} className={`${ITEM} justify-between`}><span>{v.label}</span>{countChip(v.id)}</button>)}
        </Popover>
      )}
      {savedViews.length > 0 && <span className="w-px h-5 bg-overlay/8 mx-1" aria-hidden="true" />}
      {savedViews.map(v => {
        const on = activeView === `saved:${v.id}`;
        return (
          <span key={v.id} className={`flex items-center pl-3 pr-0.5 rounded-xl text-xs font-medium border transition-all ${on ? 'bg-violet-500/15 text-violet-200 border-violet-400/40' : 'bg-surface border-overlay/[0.07] text-ink-3 hover:text-ink-1'}`}>
            <button type="button" onClick={() => applyView(`saved:${v.id}`, v.filters)} aria-pressed={on} className="py-1.5 inline-flex items-center gap-1" title={v.shared ? `Partagée par ${v.author} avec ${act.sharedLabel(v)}` : undefined}>
              {v.is_default && <Star size={10} fill="currentColor" className="text-amber-400" aria-hidden="true" />}<span translate="no">{v.name}</span>{countChip(`saved:${v.id}`)}
            </button>
            <Popover label={`Vue « ${v.name} »`} buttonLabel={`Options de la vue « ${v.name} »`} className="p-1.5 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6" button={<MoreHorizontal size={13} aria-hidden="true" />}>
              {close => <SavedMenu v={v} close={close} act={act} shareOpts={shareOpts} shareValue={shareValue} changed={!sameFilters(v)} />}
            </Popover>
          </span>
        );
      })}
      {changedView && <button type="button" onClick={() => act.updateView(changedView)} className={`${PILL} border-violet-400/40 text-violet-200`}><RefreshCw size={12} aria-hidden="true" />{`Mettre à jour « ${changedView.name} »`}</button>}
      <button type="button" onClick={saveCurrentView} title="Enregistrer les filtres actuels comme vue"
        className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium border border-dashed border-overlay/12 text-ink-3 hover:text-ink-1 hover:border-overlay/20 transition-all">
        <BookmarkPlus size={12} aria-hidden="true" /> Enregistrer la vue
      </button>
    </div>
  );
}
