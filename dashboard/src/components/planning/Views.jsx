import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import Entry from './Entry';
import { addDays, entriesOn, fmt, layout, sameDay } from './model';

const taskOf = (e, tasks) => tasks.find(k => k.id === Number(e.dataTransfer.getData('text/task')));
const allow = e => { if ([...e.dataTransfer.types].includes('text/task')) e.preventDefault(); };
const count = c => c && (
  <span title={c.absent.length ? `Absents : ${c.absent.join(', ')}` : undefined} className={`block text-[11px] font-normal ${c.present === 0 ? 'text-red-300' : 'text-ink-3'}`}>{`${c.present}/${c.total} présent(s)`}</span>
);
const AddSlot = ({ day, ctx }) => (
  <button type="button" onClick={() => ctx.onNewSlot(day)} aria-label={`Ajouter un créneau le ${fmt(day)}`} className="flex min-h-6 items-center gap-1 text-[11px] text-ink-3 hover:text-ink-1"><Plus size={11} aria-hidden="true" />créneau</button>
);

// Day and week: one column per day, the hours down the side
// Heights follow the text (em): a reader with larger text gets taller hours and boxes
const HOUR = 56;
const em = n => `${n / 16}em`;
export function HourGrid({ days, entries, tasks, coverage, ctx }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);
  const perDay = days.map(day => ({ day, ...entriesOn(entries, day) }));
  // Working hours, wider when something falls outside
  const hourOf = (d, day) => Math.max(0, Math.min(24, (d - day) / 36e5));
  const starts = perDay.flatMap(p => p.timed.map(e => hourOf(e.start, p.day))), ends = perDay.flatMap(p => p.timed.map(e => hourOf(e.end, p.day)));
  const from = Math.floor(Math.min(8, ...starts)), to = Math.ceil(Math.max(19, ...ends, ...starts.map(h => Math.min(24, h + 0.8))));
  const hours = Array.from({ length: to - from }, (_, i) => from + i);
  const cols = { gridTemplateColumns: `3.25em repeat(${days.length}, minmax(${days.length > 1 ? '7rem' : '0'}, 1fr))` };
  const drop = (e, day) => {
    e.preventDefault();
    const task = taskOf(e, tasks);
    if (!task) return;
    const area = e.currentTarget.getBoundingClientRect(), y = e.clientY - area.top - (Number(e.dataTransfer.getData('text/offset')) || 0);
    const minutes = Math.max(0, Math.min(24 * 60 - 15, from * 60 + Math.round((y / (area.height / hours.length)) * 4) * 15));
    const at = new Date(day); at.setHours(0, minutes, 0, 0);
    ctx.onMove(task, at);
  };
  const tops = perDay.some(p => p.top.length);
  return (
    <div className="overflow-x-auto rounded-2xl border border-overlay/6 bg-surface-card text-base" role="region" aria-label={days.length > 1 ? 'Semaine' : 'Jour'} tabIndex={0}>
      <div className={days.length > 1 ? 'min-w-[54rem]' : ''}>
        <div className="grid border-b border-overlay/6" style={cols}>
          <span />
          {days.map((day, i) => {
            const today = sameDay(day, now);
            return (
              <div key={day.toISOString()} className={`px-2 py-2 border-l border-overlay/6 ${today ? 'bg-primary/5' : ''}`}>
                <button type="button" onClick={() => ctx.onDay(day)} disabled={days.length === 1} aria-current={today ? 'date' : undefined} className={`block min-h-6 text-xs font-semibold enabled:hover:underline ${today ? 'text-primary-light' : 'text-ink-2'}`}>{fmt(day, { weekday: 'short', day: 'numeric', month: 'short' })}</button>
                {count(coverage?.[i])}
                {ctx.sharedId && <AddSlot day={day} ctx={ctx} />}
              </div>
            );
          })}
        </div>
        {tops && (
          <div className="grid border-b border-overlay/6" style={cols}>
            <span className="px-1.5 py-1.5 text-[11px] text-ink-3">Journée</span>
            {perDay.map(p => <div key={p.day.toISOString()} className="p-1 space-y-1 border-l border-overlay/6">{p.top.map(e => <Entry key={e.key} entry={e} ctx={ctx} />)}</div>)}
          </div>
        )}
        <div className="grid relative" style={cols}>
          <div className="relative" style={{ height: em(hours.length * HOUR) }}>
            {hours.map((h, i) => <div key={h} className="absolute right-1.5 leading-4" style={{ top: em(i * HOUR + 2) }}><span className="text-[11px] tabular-nums text-ink-3">{`${String(h).padStart(2, '0')}:00`}</span></div>)}
          </div>
          {perDay.map(({ day, timed }) => {
            const boxes = layout(timed.map(e => {
              const top = (hourOf(e.start, day) - from) * HOUR;
              return { entry: e, top, height: Math.max(e.kind === 'task' ? 50 : 26, (hourOf(e.end, day) - from) * HOUR - top) - 2 };
            }));
            const at = hourOf(now, day);
            return (
              <div key={day.toISOString()} role="group" aria-label={fmt(day, { weekday: 'long', day: 'numeric', month: 'long' })} onDragOver={allow} onDrop={e => drop(e, day)}
                className={`relative border-l border-overlay/6 ${sameDay(day, now) ? 'bg-primary/5' : ''}`} style={{ height: em(hours.length * HOUR) }}>
                {hours.slice(1).map((h, i) => <span key={h} className="absolute inset-x-0 border-t border-overlay/6" style={{ top: em((i + 1) * HOUR) }} aria-hidden="true" />)}
                {boxes.map(b => (
                  <div key={b.entry.key} className="absolute px-0.5" style={{ top: em(b.top + 1), height: em(b.height), left: `${(100 * b.col) / b.cols}%`, width: `${100 / b.cols}%` }}>
                    <Entry entry={b.entry} ctx={ctx} tight={b.height < 80} single={b.height < 40} className="h-full" />
                  </div>
                ))}
                {sameDay(day, now) && at >= from && at <= to && <span className="absolute inset-x-0 h-0.5 bg-primary pointer-events-none" style={{ top: em((at - from) * HOUR) }} aria-hidden="true" />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// The week on a small screen: the days one under the other
export function DayList({ days, entries, coverage, ctx }) {
  return (
    <div className="space-y-2" role="region" aria-label="Semaine">
      {days.map((day, i) => {
        const { top, timed } = entriesOn(entries, day), today = sameDay(day, new Date());
        return (
          <section key={day.toISOString()} aria-label={fmt(day, { weekday: 'long', day: 'numeric', month: 'long' })} className={`rounded-xl border p-3 space-y-1.5 ${today ? 'border-primary/40 bg-primary/5' : 'border-overlay/6 bg-surface-card'}`}>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => ctx.onDay(day)} aria-current={today ? 'date' : undefined} className={`min-h-6 text-xs font-semibold mr-auto ${today ? 'text-primary-light' : 'text-ink-2'}`}>{fmt(day, { weekday: 'long', day: 'numeric', month: 'short' })}</button>
              {count(coverage?.[i])}
              {ctx.sharedId && <AddSlot day={day} ctx={ctx} />}
            </div>
            {[...top, ...timed].map(e => <Entry key={e.key} entry={e} ctx={ctx} />)}
            {!top.length && !timed.length && <p className="text-[11px] text-ink-3">Rien de prévu</p>}
          </section>
        );
      })}
    </div>
  );
}

// Month: the first entries of each day, the rest one click away
const SHOWN = 3;
export function MonthGrid({ days, month, entries, tasks, coverage, ctx, small }) {
  const drop = (e, day) => {
    e.preventDefault();
    const task = taskOf(e, tasks);
    if (!task) return;
    const was = new Date(task.dueAt), at = new Date(day);
    at.setHours(was.getHours(), was.getMinutes(), 0, 0);
    ctx.onMove(task, at);
  };
  return (
    <div className="rounded-2xl border border-overlay/6 bg-surface-card overflow-hidden" role="region" aria-label="Mois">
      <div className="grid grid-cols-7 border-b border-overlay/6" aria-hidden="true">
        {days.slice(0, 7).map(d => <span key={d.getDay()} className="py-1.5 text-center text-[11px] font-semibold text-ink-3">{fmt(d, { weekday: 'short' })}</span>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day, i) => {
          const { top, timed } = entriesOn(entries, day), all = [...top, ...timed];
          const today = sameDay(day, new Date()), other = day.getMonth() !== month;
          const c = coverage?.[i];
          return (
            <div key={day.toISOString()} onDragOver={allow} onDrop={e => drop(e, day)} className={`min-w-0 border-overlay/6 p-1 space-y-1 ${i % 7 ? 'border-l' : ''} ${i >= 7 ? 'border-t' : ''} ${small ? 'min-h-14' : 'min-h-28'} ${today ? 'bg-primary/5' : other ? 'bg-overlay/2' : ''}`}>
              <button type="button" onClick={() => ctx.onDay(day)} aria-current={today ? 'date' : undefined}
                className={`${small ? 'w-full min-h-10 flex-col' : 'min-h-6 min-w-6'} inline-flex items-center justify-center gap-1 rounded-md text-xs hover:bg-overlay/6 ${today ? 'font-bold text-primary-light' : other ? 'text-ink-4' : 'text-ink-2'}`}>
                <span>{day.getDate()}</span><span className="sr-only">{fmt(day, { month: 'long' })}</span>
                {small && all.length > 0 && <span className="rounded-full bg-primary/15 px-1.5 text-[11px] text-primary-light">{all.length}</span>}
                {!small && all.length > 0 && <span className="sr-only">({all.length})</span>}
              </button>
              {!small && c && <span className={`float-right pt-1 text-[11px] ${c.present === 0 ? 'text-red-300' : 'text-ink-3'}`} title={`${c.present}/${c.total} présent(s)`}>{c.present}/{c.total}</span>}
              {!small && all.slice(0, all.length > SHOWN + 1 ? SHOWN : SHOWN + 1).map(e => <Entry key={e.key} entry={e} ctx={ctx} compact />)}
              {!small && all.length > SHOWN + 1 && <button type="button" onClick={() => ctx.onDay(day)} className="min-h-6 text-[11px] text-ink-3 hover:text-ink-1 hover:underline">{`et ${all.length - SHOWN} de plus`}</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
export const lastOf = days => addDays(days[days.length - 1], 1);
