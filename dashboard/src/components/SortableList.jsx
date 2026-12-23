import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';

// v16.4: a list put in order with the mouse (the handle) or with the arrows of each line, which also
// work with the keyboard and a finger. onMove(from, to); children(item, i) draws a line
const ARROW = 'tap p-1.5 rounded text-ink-3 hover:text-ink-1 disabled:opacity-30';
export default function SortableList({ items, keyOf, nameOf, onMove, label, line = 'rounded-xl border bg-surface-card', children }) {
  const [drag, setDrag] = useState(null), [over, setOver] = useState(null), [said, setSaid] = useState('');
  const list = useRef(null);
  const move = (from, to, dir) => {
    if (to < 0 || to >= items.length || from === to) return;
    setSaid(`${nameOf(items[from], from)} : place ${to + 1} sur ${items.length}`);
    onMove(from, to);
    // The arrow stays under the finger or the focus: it follows its line
    if (dir) requestAnimationFrame(() => { const b = list.current?.querySelectorAll(`[data-line="${to}"] [data-arrow]`); const own = b?.[dir < 0 ? 0 : 1]; (own?.disabled ? b[dir < 0 ? 1 : 0] : own)?.focus(); });
  };
  const end = () => { setDrag(null); setOver(null); };
  return (
    <>
      <ol ref={list} aria-label={label} className="space-y-1.5">
        {items.map((x, i) => (
          <li key={keyOf(x, i)} data-line={i} onDragOver={e => { if (drag !== null) { e.preventDefault(); setOver(i); } }} onDrop={e => { if (drag === null) return; e.preventDefault(); move(drag, i); end(); }}
            className={`${line} flex items-center gap-1 px-1.5 py-1 ${over === i && drag !== null && drag !== i ? 'border-primary' : 'border-overlay/8'} ${drag === i ? 'opacity-50' : ''}`}>
            <span draggable aria-hidden="true" title="Glisser pour déplacer" onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); setDrag(i); }} onDragEnd={end} className="p-1 text-ink-4 cursor-grab"><GripVertical size={14} /></span>
            <div className="flex-1 min-w-0">{children(x, i)}</div>
            <span className="inline-flex shrink-0">
              <button type="button" data-arrow onClick={() => move(i, i - 1, -1)} disabled={i === 0} aria-label={`Monter : ${nameOf(x, i)}`} className={ARROW}><ArrowUp size={13} /></button>
              <button type="button" data-arrow onClick={() => move(i, i + 1, 1)} disabled={i === items.length - 1} aria-label={`Descendre : ${nameOf(x, i)}`} className={ARROW}><ArrowDown size={13} /></button>
            </span>
          </li>
        ))}
      </ol>
      <p role="status" className="sr-only">{said}</p>
    </>
  );
}
export const moved = (list, from, to) => { const l = [...list]; l.splice(to, 0, ...l.splice(from, 1)); return l; };
