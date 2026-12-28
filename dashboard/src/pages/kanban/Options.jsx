import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Popover } from '../../components/FilterChips';
import { CARDS, DEFAULT_CARDS, GROUPS, ROWS } from './display';

const SELECT = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs';
// Columns, lines and what the cards say. A line and a column never say the same thing.
export default function Options({ display, set }) {
  const { group, rows, cards } = display;
  return (
    <>
      <label className="flex items-center gap-2 text-xs text-ink-3"><span>Regrouper par</span>
        <select value={group} onChange={e => set({ group: e.target.value, folded: [], ...(rows === e.target.value ? { rows: '', closed: [] } : {}) })} className={SELECT}>{GROUPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="flex items-center gap-2 text-xs text-ink-3"><span>Lignes</span>
        <select value={rows} onChange={e => set({ rows: e.target.value, closed: [] })} className={SELECT}><option value="">Aucune</option>{ROWS.filter(([k]) => k !== group).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <Popover label="Ce que montrent les cartes" button={<><SlidersHorizontal size={13} aria-hidden="true" />Cartes</>} className="inline-flex items-center gap-1.5 rounded-lg border border-overlay/8 bg-surface px-2.5 py-1.5 text-xs text-ink-1 hover:border-overlay/20">
        {() => (
          <fieldset className="p-1.5">
            <legend className="mb-1 text-xs text-ink-3">En plus du numéro et du demandeur</legend>
            {CARDS.map(([k, l]) => <label key={k} className="flex min-h-7 items-center gap-2 text-xs text-ink-1"><input type="checkbox" checked={cards.includes(k)} onChange={e => set({ cards: e.target.checked ? [...cards, k] : cards.filter(x => x !== k) })} className="accent-primary" /><span>{l}</span></label>)}
            <button type="button" onClick={() => set({ cards: DEFAULT_CARDS })} className="mt-1 text-xs text-primary-light hover:underline">Revenir à l'affichage de départ</button>
          </fieldset>
        )}
      </Popover>
    </>
  );
}
