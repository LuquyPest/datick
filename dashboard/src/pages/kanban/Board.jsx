import React, { memo, useState } from 'react';
import { ChevronDown, ChevronsLeftRight, ChevronsRightLeft, Gauge } from 'lucide-react';
import { Popover } from '../../components/FilterChips';
import { STAGE_CLS } from '../../hooks/useStages';
import Card from './Card';

const ICON = 'tap p-1 rounded-md text-ink-4 hover:text-ink-1 hover:bg-overlay/6';
export const cellKey = (row, col) => (row === null ? col : `${row}|${col}`);

function LimitBox({ value, onSave, close }) {
  const [n, setN] = useState(value || '');
  return (
    <form className="p-1.5 space-y-2" onSubmit={e => { e.preventDefault(); onSave(Number(n) || null); close(); }}>
      <label className="block space-y-1 text-xs text-ink-3"><span className="block">Nombre de tickets à ne pas dépasser</span>
        <input type="number" min="1" max="999" value={n} onChange={e => setN(e.target.value)} className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs" /></label>
      <p className="text-[11px] text-ink-3">Au-delà, la colonne le signale. Rien n'est bloqué. Vide : pas de limite.</p>
      <button type="submit" className="w-full px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold">Enregistrer</button>
    </form>
  );
}

// The top of a column; folded, it is a narrow strip on a wide screen, a single line on the others
export function ColumnHead({ col, folded, onFold, onLimit, alone }) {
  const s = STAGE_CLS[col.color] || STAGE_CLS.slate, full = col.limit > 0 && col.all > col.limit;
  const fold = (
    <button type="button" data-fold={col.key} onClick={onFold} aria-expanded={!folded} aria-label={folded ? `Déplier la colonne ${col.label}` : `Replier la colonne ${col.label}`} className={ICON}>
      {folded ? <ChevronsLeftRight size={13} aria-hidden="true" /> : <ChevronsRightLeft size={13} aria-hidden="true" />}
    </button>
  );
  const total = <span className="text-xs font-bold text-ink-3 bg-overlay/5 px-2 py-0.5 rounded-full tabular-nums">{col.total}</span>;
  const name = <h2 translate={col.named ? 'no' : undefined} className={`text-sm font-semibold text-ink-1 truncate ${!folded ? '' : alone ? 'xl:[writing-mode:vertical-rl] xl:max-h-48' : 'xl:sr-only'}`}>{col.label}</h2>;
  const dot = <span className={`w-2 h-2 rounded-full shrink-0 ${s.dot}`} aria-hidden="true" />;
  // Above lines, the strip stays as low as the others: its name is in its button
  if (folded) return <div title={alone ? undefined : col.label} className={`flex items-center justify-between gap-2 rounded-2xl px-4 xl:flex-col xl:justify-start xl:px-1 ${s.header} ${alone ? 'py-3 xl:h-full' : 'py-1.5 xl:py-3'}`}><div className="flex min-w-0 items-center gap-2 xl:flex-col xl:order-3">{dot}{name}</div><div className="flex shrink-0 items-center gap-1 xl:flex-col">{total}{fold}</div></div>;
  return (
    <>
      <div className={`flex items-center justify-between gap-2 px-4 border-b ${alone ? 'rounded-t-2xl py-3' : 'rounded-2xl py-1.5 xl:py-3'} ${s.header}`}>
        <div className="flex items-center gap-2 min-w-0">{dot}{name}</div>
        <div className="flex items-center gap-1 shrink-0">
          {fold}
          {onLimit && <Popover label={`Limite de la colonne ${col.label}`} buttonLabel={`Limite de la colonne ${col.label}`} button={<Gauge size={13} aria-hidden="true" />} className={ICON}>{close => <LimitBox value={col.limit} close={close} onSave={onLimit} />}</Popover>}
          {total}
        </div>
      </div>
      {col.limit > 0 && <p className={`px-4 pt-2 text-xs ${alone ? '' : 'pb-2'} ${full ? 'text-amber-400 font-medium' : 'text-ink-3'}`}>{full ? `${col.all} sur ${col.limit} : limite dépassée` : `${col.all} sur ${col.limit}`}</p>}
    </>
  );
}

// The cards of a column, or of a column in a line
export const Cards = memo(function Cards({ row, col, cell, cards, movable, act, busy }) {
  const { total = 0, tickets = [] } = cell || {};
  return (
    <>
      {tickets.map(t => <Card key={t.id} ticket={t} row={row} col={col} cards={cards} movable={movable && t.status !== 'closed'} act={act} />)}
      {tickets.length > 0 && tickets.length < total && (
        <button type="button" onClick={() => act.more(row, col)} disabled={busy} className="w-full rounded-xl border border-overlay/8 py-2 text-xs font-medium text-ink-2 hover:text-ink-1 hover:bg-overlay/4 disabled:opacity-50">{`Afficher la suite (${total - tickets.length})`}</button>
      )}
    </>
  );
});

// What a place says while a card is held over it
const HELD = { over: 'border-primary ring-2 ring-primary/40', no: 'opacity-50' };
export const held = state => HELD[state] || '';

// A line: its name, its total, then one cell per column. Drawn by the browser only when it comes into sight,
// except when one of its menus is open (it would be cut at the edge of the line)
export function Line({ line, columns, folded, closed, onToggle, cells, cards, movable, act, busy, zone, state, dragging }) {
  return (
    <section aria-label={line.label} data-line={line.key} className="rounded-2xl border border-overlay/6 bg-surface-card [content-visibility:auto] [contain-intrinsic-size:auto_220px] has-[[role=dialog]]:[content-visibility:visible]">
      <h2 className="text-sm font-semibold text-ink-1">
        <button type="button" onClick={onToggle} aria-expanded={!closed} className="tap flex w-full items-center gap-2 rounded-2xl px-4 py-2.5 text-left hover:bg-overlay/4 xl:sticky xl:left-0 xl:w-fit">
          <ChevronDown size={14} className={`shrink-0 text-ink-3 transition-transform ${closed ? '-rotate-90' : ''}`} aria-hidden="true" />
          <span className="min-w-0 wrap-anywhere" translate={line.named ? 'no' : undefined}>{line.label}</span>
          <span className="shrink-0 rounded-full bg-overlay/5 px-2 py-0.5 text-xs font-bold text-ink-3 tabular-nums">{line.total}</span>
        </button>
      </h2>
      {!closed && (
        <div className="grid grid-cols-1 gap-3 px-3 pb-3 md:grid-cols-2 xl:[grid-template-columns:var(--cols)]">
          {columns.map(col => {
            const cell = cells[cellKey(line.key, col.key)], s = STAGE_CLS[col.color] || STAGE_CLS.slate, hidden = folded.includes(col.key);
            return (
              <div key={col.key} role="group" aria-label={`${line.label}, ${col.label}`} {...zone(line.key, col.key)}
                className={`min-w-0 space-y-2 rounded-xl border border-transparent transition-opacity xl:min-h-16 ${!cell?.total && !dragging ? 'hidden xl:block xl:bg-overlay/2' : 'xl:bg-overlay/2'} ${held(state(line.key, col.key))}`}>
                <p className="flex items-center gap-2 px-1 pt-1 text-xs text-ink-3 xl:sr-only"><span className={`h-1.5 w-1.5 shrink-0 rounded-full ${s.dot}`} aria-hidden="true" /><span translate={col.named ? 'no' : undefined}>{col.label}</span> <span className="tabular-nums">{cell?.total || 0}</span></p>
                {hidden ? cell?.total > 0 && <p className="hidden pt-2 text-center text-xs font-bold text-ink-3 tabular-nums xl:block" aria-hidden="true">{cell.total}</p>
                  : <Cards row={line.key} col={col.key} cell={cell} cards={cards} movable={movable} act={act} busy={busy === cellKey(line.key, col.key)} />}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
