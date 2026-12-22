import React, { useState } from 'react';
import { Calendar, ChevronDown, Search, User, X } from 'lucide-react';
import Select from '../../components/Select';
import { SEARCH_HELP, STAGE_LABELS } from './shared';

// The search box and the filters of the ticket list (pages/Tickets.jsx)
export default function Filters({ customFields, data, filters, orgList, searchError, searchMode, searchRef, setActiveView, setFilter, setSearchMode, staffList, teamList }) {
  const [showDateFilter,   setShowDateFilter]   = useState(false);
  const [showStaffFilter,  setShowStaffFilter]  = useState(false);
  const [showSearchHelp, setShowSearchHelp] = useState(false);
  const operatorCount = (filters.subject.match(/(^|\s)-?[^\s:"]+:/g) || []).length;
  const hasDateFilter = filters.dateFrom || filters.dateTo;
  return (
    <>
      {/* Filters row 1 */}
      <div className="flex flex-wrap gap-2.5">
        <div className="relative flex-1 min-w-48">
          <Search size={13} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-4 pointer-events-none" />
          <input
            ref={searchRef}
            type="text"
            aria-label={searchMode === 'messages' ? 'Rechercher dans les messages' : 'Rechercher par sujet'}
            placeholder={searchMode === 'messages' ? 'Rechercher dans les messages' : 'Rechercher'}
            aria-invalid={!!searchError} aria-describedby={searchError ? 'search-error' : undefined}
            value={filters.subject}
            onChange={e => setFilter('subject', e.target.value)}
            className="w-full bg-surface border border-overlay/[0.07] text-ink-1 placeholder-ink-4
                       rounded-xl pl-9 pr-44 py-2 text-sm
                       focus:outline-hidden focus:border-primary/50 focus:ring-1 focus:ring-primary/20
                       hover:border-overlay/12 transition-all duration-150"
          />
          {searchMode === 'subject' && (
            <button type="button" onClick={() => setShowSearchHelp(v => !v)} aria-expanded={showSearchHelp} aria-label="Opérateurs de recherche"
              title="Opérateurs de recherche (tag:, de:, avant:…)"
              className="absolute right-[10.5rem] top-1/2 -translate-y-1/2 min-h-6 px-1.5 py-0.5 rounded-md text-[11px] font-mono text-ink-4 hover:text-ink-1 hover:bg-overlay/6">?:</button>
          )}
          <div className="absolute right-1 top-1/2 -translate-y-1/2 flex rounded-lg bg-overlay/4 p-0.5" role="group" aria-label="Où chercher">
            {[['subject', 'Sujets'], ['messages', 'Messages']].map(([m, label]) => (
              <button key={m} onClick={() => setSearchMode(m)} aria-pressed={searchMode === m}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all
                            ${searchMode === m ? 'bg-surface-elevated text-ink-1 shadow-card' : 'text-ink-3 hover:text-ink-1'}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
        {searchMode === 'subject' && operatorCount > 1 && (
          <Select
            className="w-44"
            value={filters.match}
            onChange={v => { setFilter('match', v); setActiveView(''); }}
            options={[
              { value: '', label: 'Toutes les conditions' },
              { value: 'any', label: 'Au moins une condition' },
            ]}
          />
        )}
        <Select
          className="w-40"
          value={filters.status}
          onChange={v => { setFilter('status', v); setActiveView(''); }}
          placeholder="Tous statuts"
          options={[
            { value: '', label: 'Tous statuts' },
            { value: 'open',   label: 'Ouvert' },
            { value: 'closed', label: 'Fermé' },
          ]}
        />
        <Select
          className="w-44"
          value={filters.priority}
          onChange={v => { setFilter('priority', v); setActiveView(''); }}
          placeholder="Toutes priorités"
          options={[
            { value: '',       label: 'Toutes priorités' },
            { value: 'low',    label: 'Faible' },
            { value: 'normal', label: 'Normal' },
            { value: 'urgent', label: 'Urgent' },
          ]}
        />
        <Select
          className="w-40"
          value={filters.stage}
          onChange={v => { setFilter('stage', v); setActiveView(''); }}
          placeholder="Toutes étapes"
          options={[
            { value: '', label: 'Toutes étapes' },
            ...Object.entries(STAGE_LABELS).map(([value, label]) => ({ value, label })),
          ]}
        />
        {data?.types?.enabled && (
          <Select
            className="w-36"
            value={filters.type}
            onChange={v => { setFilter('type', v); setActiveView(''); }}
            placeholder="Tous types"
            options={[{ value: '', label: 'Tous types' }, { value: 'incident', label: data.types.labels.incident }, { value: 'request', label: data.types.labels.request }]}
          />
        )}
        {teamList.length > 0 && (
          <Select
            className="w-40"
            value={filters.team}
            onChange={v => { setFilter('team', v); setActiveView(''); }}
            placeholder="Toutes équipes"
            options={[{ value: '', label: 'Toutes équipes' }, { value: 'none', label: 'Sans équipe' }, ...teamList.map(t => ({ value: String(t.id), label: t.name }))]}
          />
        )}
        {orgList.length > 0 && (
          <Select
            className="w-44"
            value={filters.organization}
            onChange={v => { setFilter('organization', v); setActiveView(''); }}
            placeholder="Toutes organisations"
            options={[{ value: '', label: 'Toutes organisations' }, { value: 'none', label: 'Sans organisation' }, ...orgList.map(o => ({ value: String(o.id), label: `${o.parentId ? '— ' : ''}${o.name}` }))]}
          />
        )}
        {/* Archives (Paramètres → Tickets → Rétention): out of the default list */}
        <Select
          className="w-40"
          value={filters.archived}
          onChange={v => { setFilter('archived', v); setActiveView(''); }}
          placeholder="Sans les archives"
          options={[{ value: '', label: 'Sans les archives' }, { value: 'all', label: 'Avec les archives' }, { value: 'only', label: 'Archives seules' }]}
        />
        {/* Custom field filter */}
        {customFields.length > 0 && (
          <div className="flex items-center gap-1.5">
            <select value={filters.field} onChange={e => { setFilter('field', e.target.value); setActiveView(''); }} aria-label="Champ personnalisé"
              className="bg-surface border border-overlay/[0.07] text-ink-2 rounded-xl px-2.5 py-2 text-xs focus:outline-hidden">
              <option value="">Champ…</option>
              {customFields.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select>
            {filters.field && (
              <input value={filters.fieldValue} onChange={e => { setFilter('fieldValue', e.target.value); setActiveView(''); }} placeholder="Valeur" aria-label="Valeur du champ"
                className="w-28 bg-surface border border-overlay/[0.07] text-ink-1 placeholder-ink-4 rounded-xl px-2.5 py-2 text-xs focus:outline-hidden focus:border-primary/50" />
            )}
          </div>
        )}
        {/* Staff filter */}
        {staffList.length > 0 && (
          <div className="relative">
            <button
              onClick={() => setShowStaffFilter(o => !o)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium
                          border transition-all duration-150
                          ${filters.assignee
                            ? 'bg-primary/10 text-primary-light border-primary/30'
                            : 'bg-surface border-overlay/[0.07] text-ink-3 hover:text-ink-1 hover:border-overlay/12'}`}
            >
              <User size={13} />
              {filters.assignee
                ? (filters.assignee === 'me' ? 'Moi' : (staffList.find(s => s.user_id === filters.assignee)?.username || 'Staff'))
                : 'Attribué à'}
              {filters.assignee ? (
                <span onClick={e => { e.stopPropagation(); setFilter('assignee', ''); setActiveView(''); setShowStaffFilter(false); }}
                  className="ml-1 hover:text-ink-1 cursor-pointer">
                  <X size={11} />
                </span>
              ) : (
                <ChevronDown size={11} className={showStaffFilter ? 'rotate-180 transition-transform' : 'transition-transform'} />
              )}
            </button>
            {showStaffFilter && (
              <div className="absolute top-full mt-1 left-0 bg-surface-elevated border border-overlay/10
                              rounded-xl shadow-[0_8px_32px_rgba(0,0,0,0.6)] overflow-hidden min-w-44
                              max-h-52 overflow-y-auto z-20">
                <button
                  onClick={() => { setFilter('assignee', ''); setActiveView(''); setShowStaffFilter(false); }}
                  className="w-full flex items-center px-3.5 py-2.5 text-xs text-ink-3 hover:bg-overlay/5 transition-colors"
                >
                  Tout le monde
                </button>
                {staffList.map(s => (
                  <button
                    key={s.user_id}
                    onClick={() => { setFilter('assignee', s.user_id); setActiveView(''); setShowStaffFilter(false); }}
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

        {/* Date filter toggle */}
        <button
          onClick={() => setShowDateFilter(o => !o)}
          className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium
                      border transition-all duration-150
                      ${(showDateFilter || hasDateFilter)
                        ? 'bg-primary/10 text-primary-light border-primary/30'
                        : 'bg-surface border-overlay/[0.07] text-ink-3 hover:text-ink-1 hover:border-overlay/12'}`}
        >
          <Calendar size={13} />
          Date
          {hasDateFilter && (
            <span className="w-1.5 h-1.5 rounded-full bg-primary-light ml-0.5" />
          )}
        </button>
      </div>

      {searchError && <p id="search-error" role="alert" className="text-xs text-red-400 -mt-2">{searchError}</p>}
      {showSearchHelp && searchMode === 'subject' && (
        <div className="rounded-2xl border border-overlay/8 bg-surface-card p-4 text-xs animate-fade-in">
          <p className="text-ink-2 font-medium mb-2">Opérateurs à combiner dans la recherche (les autres mots cherchent dans le sujet) :</p>
          <dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1.5">
            {SEARCH_HELP.map(([op, desc]) => (
              <div key={op} className="flex gap-2">
                <dt><button type="button" onClick={() => { setFilter('subject', `${filters.subject} ${op}`.trim()); searchRef.current?.focus(); }}
                  className="font-mono text-primary-light hover:underline">{op}</button></dt>
                <dd className="text-ink-3">{desc}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {/* Date range row */}
      {showDateFilter && (
        <div className="flex items-center gap-3 animate-fade-in">
          <div className="flex items-center gap-2">
            <label htmlFor="tickets-1" className="text-xs text-ink-3 shrink-0">Du</label>
            <input id="tickets-1"
              type="date"
              value={filters.dateFrom}
              onChange={e => setFilter('dateFrom', e.target.value)}
              className="bg-surface border border-overlay/[0.07] text-ink-1 rounded-xl px-3 py-2 text-xs
                         focus:outline-hidden focus:border-primary/50 transition-all
                         scheme-dark"
            />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="tickets-2" className="text-xs text-ink-3 shrink-0">Au</label>
            <input id="tickets-2"
              type="date"
              value={filters.dateTo}
              onChange={e => setFilter('dateTo', e.target.value)}
              className="bg-surface border border-overlay/[0.07] text-ink-1 rounded-xl px-3 py-2 text-xs
                         focus:outline-hidden focus:border-primary/50 transition-all
                         scheme-dark"
            />
          </div>
          {hasDateFilter && (
            <button
              onClick={() => { setFilter('dateFrom', ''); setFilter('dateTo', ''); }}
              className="flex items-center gap-1 text-xs text-ink-4 hover:text-ink-2 transition-colors"
            >
              <X size={12} /> Effacer
            </button>
          )}
        </div>
      )}

    </>
  );
}
