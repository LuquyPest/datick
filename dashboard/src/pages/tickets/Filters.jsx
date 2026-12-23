import React, { useState } from 'react';
import { Columns3, Keyboard, Search } from 'lucide-react';
import FilterChips from '../../components/FilterChips';
import { valuesOf } from '../../components/TicketField';
import { SEARCH_HELP, STAGE_LABELS } from './shared';

const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary/50';

// Dates and custom field: typed, so applied with a button (or Enter), not at each key
function Typed({ start, onApply, close, children }) {
  const [v, setV] = useState(start);
  return (
    <form className="space-y-2" onSubmit={e => { e.preventDefault(); onApply(v); close(); }}>
      {children(v, (k, x) => setV(s => ({ ...s, [k]: x })))}
      <button type="submit" className="w-full px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold">Appliquer</button>
    </form>
  );
}

// The search box and the filters of the ticket list (pages/Tickets.jsx).
// v15.1: one line; the filters in use are chips, the others wait behind « Filtrer » (components/FilterChips.jsx)
// v17: also above the Kanban board, without what only the list has (columns, search in the messages, shortcuts);
// « without »: the filters that make no sense there
export default function Filters({ without = [], customFields, data, filters, on, orgList, searchError, searchMode = 'subject', searchRef, setActiveView, setFilters, setSearchMode, setShowKeys, staffList, tagList, teamList, toggleCol }) {
  const [showSearchHelp, setShowSearchHelp] = useState(false);
  const operatorCount = (filters.subject.match(/(^|\s)-?[^\s:"]+:/g) || []).length;
  const put = patch => { setFilters(patch); setActiveView(''); };
  const choice = (id, label, options, more) => ({ id, label, value: filters[id], options, onChange: v => put({ [id]: v }), clear: () => put({ [id]: '' }), ...more });
  const day = d => d.split('-').reverse().join('/');
  const { dateFrom, dateTo } = filters;
  const field = customFields.find(f => String(f.id) === String(filters.field));
  const list = [
    choice('status', 'Ouvert ou fermé', [{ value: 'open', label: 'Ouvert' }, { value: 'closed', label: 'Fermé' }]),
    choice('priority', 'Priorité', [{ value: 'urgent', label: 'Urgent' }, { value: 'normal', label: 'Normal' }, { value: 'low', label: 'Faible' }]),
    choice('stage', 'Statut', Object.entries(STAGE_LABELS).map(([value, label]) => ({ value, label }))),
    choice('assignee', 'Attribué à', [{ value: 'me', label: 'Moi' }, ...staffList.map(s => ({ value: s.user_id, label: s.username }))]),
    choice('claimed', 'Attribution', [{ value: 'false', label: 'Non attribués' }, { value: 'true', label: 'Attribués' }]),
    choice('team', 'Équipe', [{ value: 'none', label: 'Sans équipe' }, ...teamList.map(t => ({ value: String(t.id), label: t.name }))], { hidden: !teamList.length }),
    choice('organization', 'Organisation', [{ value: 'none', label: 'Sans organisation' }, ...orgList.map(o => ({ value: String(o.id), label: `${o.parentId ? '— ' : ''}${o.name}` }))], { hidden: !orgList.length }),
    choice('type', 'Type', data?.types ? [{ value: 'incident', label: data.types.labels.incident }, { value: 'request', label: data.types.labels.request }] : [], { hidden: !data?.types?.enabled }),
    choice('tag', 'Tag', tagList.map(t => ({ value: String(t.id), label: t.name })), { hidden: !tagList.length }),
    choice('waiting', 'Réponse', [{ value: 'staff', label: 'Attendue de nous' }, { value: 'requester', label: 'Attendue du demandeur' }]), // v20
    choice('sla', 'Délai', [{ value: 'breached', label: 'Hors délai' }]),
    choice('following', 'Suivis', [{ value: 'me', label: 'Ceux que je suis' }]),
    {
      id: 'dates', label: 'Créé', value: dateFrom || dateTo, clear: () => put({ dateFrom: '', dateTo: '' }),
      text: `${dateFrom ? day(dateFrom) : '…'} → ${dateTo ? day(dateTo) : '…'}`,
      render: close => (
        <Typed start={{ dateFrom, dateTo }} onApply={put} close={close}>{(v, set) => [['dateFrom', 'Du'], ['dateTo', 'Au']].map(([k, l]) => (
          <label key={k} className="flex items-center gap-2 text-xs text-ink-3"><span className="w-6">{l}</span><input type="date" value={v[k]} onChange={e => set(k, e.target.value)} className={`${INPUT} scheme-dark`} /></label>
        ))}</Typed>
      ),
    },
    {
      id: 'field', label: field?.label || 'Champ personnalisé', value: filters.field && filters.fieldValue, hidden: !customFields.length, clear: () => put({ field: '', fieldValue: '' }),
      render: close => (
        <Typed start={{ field: filters.field, fieldValue: filters.fieldValue }} onApply={put} close={close}>{(v, set) => { const values = valuesOf(customFields.find(f => String(f.id) === String(v.field))); return (<>
          <select value={v.field} onChange={e => { set('field', e.target.value); set('fieldValue', ''); }} aria-label="Champ personnalisé" className={INPUT}>
            <option value="">Champ…</option>{customFields.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
          {values ? <select value={v.fieldValue} onChange={e => set('fieldValue', e.target.value)} aria-label="Valeur du champ" className={INPUT}><option value="">Valeur…</option>{values.map(([x, l]) => <option key={x} value={x}>{l}</option>)}</select>
            : <input value={v.fieldValue} onChange={e => set('fieldValue', e.target.value)} placeholder="Valeur" aria-label="Valeur du champ" className={INPUT} />}
        </>); }}</Typed>
      ),
    },
    // Archives (Paramètres → Tickets → Rétention): out of the default list
    choice('archived', 'Archives', [{ value: 'all', label: 'Avec les archives' }, { value: 'only', label: 'Archives seules' }]),
    choice('match', 'Conditions', [{ value: 'any', label: 'Au moins une condition' }], { hidden: searchMode !== 'subject' || operatorCount < 2 }),
  ];
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-64 max-w-xl">
          <Search size={13} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-4 pointer-events-none" />
          <input
            ref={searchRef}
            type="text"
            aria-label={searchMode === 'messages' ? 'Rechercher dans les messages' : 'Rechercher par sujet'}
            placeholder={searchMode === 'messages' ? 'Rechercher dans les messages' : 'Rechercher'}
            aria-invalid={!!searchError} aria-describedby={searchError ? 'search-error' : undefined}
            value={filters.subject}
            onChange={e => setFilters({ subject: e.target.value })}
            className="w-full bg-surface border border-overlay/[0.07] text-ink-1 placeholder-ink-4
                       rounded-xl pl-9 pr-44 py-2 text-sm
                       focus:outline-hidden focus:border-primary/50 focus:ring-1 focus:ring-primary/20
                       hover:border-overlay/12 transition-all duration-150"
          />
          {searchMode === 'subject' && (
            <button type="button" onClick={() => setShowSearchHelp(v => !v)} aria-expanded={showSearchHelp} aria-label="Opérateurs de recherche"
              title="Opérateurs de recherche (tag:, de:, avant:…)"
              className={`absolute ${setSearchMode ? 'right-[10.5rem]' : 'right-2'} top-1/2 -translate-y-1/2 min-h-6 px-1.5 py-0.5 rounded-md text-[11px] font-mono text-ink-4 hover:text-ink-1 hover:bg-overlay/6`}>?:</button>
          )}
          {setSearchMode && <div className="absolute right-1 top-1/2 -translate-y-1/2 flex rounded-lg bg-overlay/4 p-0.5" role="group" aria-label="Où chercher">
            {[['subject', 'Sujets'], ['messages', 'Messages']].map(([m, label]) => (
              <button key={m} onClick={() => setSearchMode(m)} aria-pressed={searchMode === m}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all
                            ${searchMode === m ? 'bg-surface-elevated text-ink-1 shadow-card' : 'text-ink-3 hover:text-ink-1'}`}>
                {label}
              </button>
            ))}
          </div>}
        </div>
        <FilterChips filters={list.filter(f => !without.includes(f.id))} onClear={() => put(Object.fromEntries(Object.keys(filters).filter(k => k !== 'subject').map(k => [k, ''])))} />
        <div className="ml-auto flex items-center gap-2">
          {toggleCol && <details className="relative">
            <summary className="list-none cursor-pointer flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium border border-overlay/[0.07] text-ink-3 hover:text-ink-1"><Columns3 size={12} aria-hidden="true" /> Colonnes</summary>
            <div className="absolute right-0 z-30 mt-1 w-48 bg-surface-elevated border border-overlay/10 rounded-xl p-2 space-y-1 shadow-card" role="group" aria-label="Colonnes de la liste">
              {[['user', 'Utilisateur'], ['type', 'Type'], ['status', 'Statut'], ['priority', 'Priorité'], ['assignee', 'Attribué à'], ['team', 'Équipe'], ['organization', 'Organisation'], ['created', 'Créé le'], ['last', 'Dernier message'], ['closedBy', 'Fermé par']].map(([k, l]) => (
                <label key={k} className="flex items-center gap-2 text-xs text-ink-2"><input type="checkbox" checked={on(k)} onChange={() => toggleCol(k)} className="accent-primary" />{l}</label>
              ))}
            </div>
          </details>}
          {setShowKeys && <button type="button" onClick={() => setShowKeys(true)} aria-label="Raccourcis clavier" title="Raccourcis clavier (?)" className="px-2 py-1.5 rounded-xl text-xs border border-overlay/[0.07] text-ink-3 hover:text-ink-1"><Keyboard size={12} /></button>}
        </div>
      </div>

      {searchError && <p id="search-error" role="alert" className="text-xs text-red-400 -mt-2">{searchError}</p>}
      {showSearchHelp && searchMode === 'subject' && (
        <div className="rounded-2xl border border-overlay/8 bg-surface-card p-4 text-xs animate-fade-in">
          <p className="text-ink-2 font-medium mb-2">Opérateurs à combiner dans la recherche (les autres mots cherchent dans le sujet) :</p>
          <dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1.5">
            {SEARCH_HELP.map(([op, desc]) => (
              <div key={op} className="flex gap-2">
                <dt><button type="button" onClick={() => { setFilters({ subject: `${filters.subject} ${op}`.trim() }); searchRef.current?.focus(); }}
                  className="font-mono text-primary-light hover:underline">{op}</button></dt>
                <dd className="text-ink-3">{desc}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </>
  );
}
