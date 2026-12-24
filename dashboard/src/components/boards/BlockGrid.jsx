import React, { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, GripVertical, Trash2 } from 'lucide-react';
import BlockView from './BlockView';
import { ownTitle, sizeOf } from './blocks';

// The blocks of a board on the page: read, or written (edit: { open, onOpen, onMove(from, to), onRemove(i) }).
// They are moved with the mouse by the handle, or with the two arrows, which also work with a finger and
// the keyboard; on the handle itself, the arrow keys do the same. The width follows the place given to
// the board, not the window: the same one in the editor and on a wall.
const SPAN = { 1: '', 2: '@xl:col-span-2', 3: '@xl:col-span-2 @4xl:col-span-3' };
const TOOL = 'tap p-1.5 rounded text-ink-3 hover:text-ink-1 disabled:opacity-30';
export const Title = ({ w }) => (w.title ? <span translate="no">{w.title}</span> : <span>{ownTitle(w)}</span>);

export default function BlockGrid({ widgets, data, edit = null, still = false, hideSubjects = false }) {
  const [drag, setDrag] = useState(null), [over, setOver] = useState(null), [said, setSaid] = useState('');
  const box = useRef(null);
  const name = w => w.title || ownTitle(w);
  const move = (from, to, focus) => {
    if (to < 0 || to >= widgets.length || from === to) return;
    setSaid(`${name(widgets[from])} : place ${to + 1} sur ${widgets.length}`);
    edit.onMove(from, to);
    // The button pressed follows its block
    if (focus) requestAnimationFrame(() => { const all = box.current?.querySelectorAll(`[data-block="${to}"] [data-move]`) || [], own = [...all].find(b => b.dataset.move === focus); (own?.disabled ? [...all].find(b => b.dataset.move === 'grip') : own)?.focus(); });
  };
  const end = () => { setDrag(null); setOver(null); };
  const keys = i => e => { const to = { ArrowLeft: i - 1, ArrowUp: i - 1, ArrowRight: i + 1, ArrowDown: i + 1, Home: 0, End: widgets.length - 1 }[e.key]; if (to !== undefined) { e.preventDefault(); move(i, to, 'grip'); } };
  return (
    <div className="@container" ref={box}>
      <ol className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">
        {widgets.map((w, i) => {
          const chosen = edit && edit.open === w._k;
          return (
            <li key={w._k ?? i} data-block={i} aria-label={name(w)}
              onDragOver={edit && (e => { if (drag !== null) { e.preventDefault(); setOver(i); } })} onDrop={edit && (e => { if (drag === null) return; e.preventDefault(); move(drag, i); end(); })}
              className={`min-w-0 rounded-2xl border bg-surface-card ${SPAN[sizeOf(w)]} ${chosen ? 'border-primary' : over === i && drag !== null && drag !== i ? 'border-primary border-dashed' : 'border-overlay/6'} ${drag === i ? 'opacity-50' : ''}`}>
              {edit ? (
                <div className="flex flex-wrap items-center gap-0.5 border-b border-overlay/6 px-1.5 py-1">
                  <button type="button" data-move="grip" draggable onKeyDown={keys(i)} aria-label={`Déplacer : ${name(w)} (flèches du clavier)`} title="Glisser pour déplacer"
                    onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); setDrag(i); }} onDragEnd={end} className={`${TOOL} cursor-grab`}><GripVertical size={14} /></button>
                  <button type="button" data-open={w._k} aria-pressed={chosen} onClick={() => edit.onOpen(w._k)} className="min-w-0 flex-1 basis-24 text-left text-xs font-semibold text-ink-2 hover:text-primary-light px-1 py-1.5 wrap-anywhere"><span className="sr-only">Régler : </span><Title w={w} /></button>
                  <span className="inline-flex shrink-0 ml-auto">
                    <button type="button" data-move="back" onClick={() => move(i, i - 1, 'back')} disabled={i === 0} aria-label={`Avancer : ${name(w)}`} className={TOOL}><ArrowLeft size={13} /></button>
                    <button type="button" data-move="next" onClick={() => move(i, i + 1, 'next')} disabled={i === widgets.length - 1} aria-label={`Reculer : ${name(w)}`} className={TOOL}><ArrowRight size={13} /></button>
                    <button type="button" onClick={() => edit.onRemove(i)} aria-label={`Retirer : ${name(w)}`} className={`${TOOL} hover:text-red-400`}><Trash2 size={13} /></button>
                  </span>
                </div>
              ) : <h2 className="px-4 pt-4 text-xs font-semibold text-ink-3 wrap-anywhere"><Title w={w} /></h2>}
              <div className={edit ? 'p-4 space-y-1' : 'px-4 pb-4 pt-2 space-y-1'}><BlockView w={w} d={data[i]} still={still || !!edit} hideSubjects={hideSubjects} /></div>
            </li>
          );
        })}
      </ol>
      <p role="status" className="sr-only">{said}</p>
    </div>
  );
}
