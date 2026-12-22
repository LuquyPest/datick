import React, { useRef } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';

// A column title of the ticket list (v12.3). A click sorts by it (then the other way, then no more);
// with Shift, it is added to the columns already sorted, three at most. The right edge changes the width:
// dragged, or with the arrow keys once focused; a double click gives every column its own width back.
export const MAX_SORT = 3;
export const parseSort = s => String(s || '').split(',').filter(Boolean).map(p => { const [col, dir] = p.split(':'); return { col, dir: dir === 'desc' ? 'desc' : 'asc' }; });
export const sortText = keys => keys.map(k => `${k.col}:${k.dir}`).join(',');
const FIRST = { created: 'desc', last: 'desc', priority: 'desc', id: 'desc' };

export function nextSort(keys, col, add) {
  const cur = keys.find(k => k.col === col), first = FIRST[col] || 'asc';
  const next = !cur ? { col, dir: first } : cur.dir === first ? { col, dir: first === 'asc' ? 'desc' : 'asc' } : null;
  if (!add) return next ? [next] : [];
  if (cur) return keys.flatMap(k => (k.col === col ? (next ? [next] : []) : [k]));
  return [...keys.slice(0, MAX_SORT - 1), next];
}

export default function ListHeader({ col, label, sort, onSort, onWidth, onReset }) {
  const cell = useRef(null);
  const at = sort.findIndex(k => k.col === col), key = sort[at];
  const drag = e => {
    e.preventDefault();
    const from = e.clientX, width = cell.current.offsetWidth;
    const move = ev => onWidth(col, width + ev.clientX - from, false);
    const up = ev => { window.removeEventListener('pointermove', move); onWidth(col, width + ev.clientX - from, true); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
  };
  const keys = e => {
    const step = { ArrowLeft: -20, ArrowRight: 20 }[e.key];
    if (!step) return;
    e.preventDefault(); e.stopPropagation();
    onWidth(col, cell.current.offsetWidth + step, true);
  };
  return (
    <th ref={cell} data-col={col} aria-sort={key ? (key.dir === 'asc' ? 'ascending' : 'descending') : undefined} className="relative text-left px-4 py-2 text-[10px] font-semibold text-ink-4 uppercase tracking-wider">
      <button type="button" onClick={e => onSort(col, e.shiftKey)} title="Trier (Maj + clic : ajouter au tri)"
        className={`inline-flex items-center gap-1 py-1.5 uppercase tracking-wider hover:text-ink-1 ${key ? 'text-ink-1' : ''}`}>
        <span>{label}</span>
        {key && (key.dir === 'asc' ? <ArrowUp size={11} aria-hidden="true" /> : <ArrowDown size={11} aria-hidden="true" />)}
        {key && sort.length > 1 && <span className="tabular-nums">{at + 1}</span>}
      </button>
      <span role="separator" aria-orientation="vertical" tabIndex={0} aria-label={`Largeur de la colonne ${label}`} aria-valuenow={cell.current?.offsetWidth || 150} aria-valuemin={60} aria-valuemax={900}
        title="Glisser pour changer la largeur ; double clic : largeurs d'origine" onPointerDown={drag} onKeyDown={keys} onDoubleClick={onReset}
        className="absolute right-0 top-1.5 bottom-1.5 w-2 cursor-col-resize touch-none border-r border-overlay/8 hover:border-primary focus-visible:border-primary focus:outline-hidden" />
    </th>
  );
}
