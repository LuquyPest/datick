import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { TONES, time } from './model';

// One entry of the planning, the same in the three views. ctx: { scope, sharedId, onTask, onShift, onSlot }
// `compact`: one line, for the month; `tight`: a short box, the title of a task on one line;
// `single`: room for one line only.
export default function Entry({ entry, ctx, compact = false, tight = false, single = false, className = '', style }) {
  const { kind, item, start, end } = entry;
  const box = `w-full min-h-6 text-left text-[11px] leading-4 rounded-md border px-1.5 py-0.5 overflow-hidden ${TONES[kind]} ${kind === 'slot' && ctx.sharedId ? 'flex items-start' : 'block'} ${className}`;
  const line = compact || single ? 'block w-full truncate' : 'block break-words';
  if (kind === 'blackout') return <p className={box} style={style}><span className={line}><span>Changements bloqués :</span> <span translate="no">{item.title}</span></span></p>;
  if (kind === 'absence') return <p className={box} style={style} title={item.reason || undefined}><span className={line}><span>Absence</span>{item.username && <> · <span translate="no">{item.username}</span></>}</span></p>;
  if (kind === 'deadline') return <Link to={`/tickets/${item.ticketId}`} title={`#${item.ticketId}${item.subject ? ` · ${item.subject}` : ''}`} className={`${box} hover:underline`} style={style}><span className={line}><span>{time(start)}</span> · <span>Échéance</span> <span>#{item.ticketId}</span></span></Link>;
  if (kind === 'change') return <Link to={`/changements/${item.id}`} title={item.title} className={`${box} hover:underline`} style={style}><span className={line}><span>{time(start)}</span> · <span>Changement</span> <span translate="no">{item.title}</span></span></Link>;
  if (kind === 'slot') {
    const text = (
      <span className={line}>
        <span>{compact ? time(start) : `${time(start)}–${time(end)}`}</span> · <span translate="no">{item.title}</span>{' · '}
        {item.username ? <span translate="no">{item.username}</span> : <span>à pourvoir</span>}
        {item.changed && !compact && <> <span className="opacity-80">(changé cette fois)</span></>}
        {!ctx.sharedId && !compact && <span translate="no">{` (${item.planning})`}</span>}
      </span>
    );
    return ctx.sharedId
      ? <button type="button" draggable onDragStart={e => { e.dataTransfer.setData('text/slot', item.key); e.dataTransfer.setData('text/offset', String(Math.round(e.clientY - e.currentTarget.getBoundingClientRect().top))); }} onClick={() => ctx.onSlot(item)} className={`${box} hover:underline`} style={style}>{text}</button>
      : <p className={box} style={style}>{text}</p>;
  }
  const todo = item.state === 'todo';
  return (
    <div draggable={todo} style={style} className={`${box} ${todo ? 'cursor-grab' : 'line-through'}`}
      onDragStart={e => {
        e.dataTransfer.setData('text/task', String(item.id)); e.dataTransfer.setData('text/ticket', String(item.ticketId));
        // Where it was taken, so that its top lands on the hour
        e.dataTransfer.setData('text/offset', String(Math.round(e.clientY - e.currentTarget.getBoundingClientRect().top)));
      }}>
      <button type="button" onClick={() => ctx.onTask(item)} title={compact || tight ? item.title : undefined} className={`${compact || tight ? 'block w-full truncate' : 'block w-full break-words'} min-h-5 text-left hover:underline`}><span>{time(start)}</span> · <span translate="no">{item.title}</span></button>
      {!compact && (
        <div className="flex flex-wrap items-center gap-x-1">
          <Link to={`/tickets/${item.ticketId}`} className="text-ink-3 hover:underline"><span>#{item.ticketId}</span>{item.assigneeName && ctx.scope !== 'me' && <> · <span translate="no">{item.assigneeName}</span></>}</Link>
          {todo && (
            <span className="ml-auto flex items-center">
              <button type="button" onClick={() => ctx.onShift(item, -1)} aria-label={`Décaler « ${item.title} » au jour précédent`} title="Jour précédent" className="tap rounded-sm text-ink-3 hover:text-ink-1 hover:bg-overlay/8"><ChevronLeft size={12} /></button>
              <button type="button" onClick={() => ctx.onShift(item, 1)} aria-label={`Décaler « ${item.title} » au jour suivant`} title="Jour suivant" className="tap rounded-sm text-ink-3 hover:text-ink-1 hover:bg-overlay/8"><ChevronRight size={12} /></button>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
