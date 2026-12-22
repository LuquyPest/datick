import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ListFilter, X } from 'lucide-react';

// v15.1: the filters of a list. Only those in use are shown, each as a chip that says its value;
// the others wait behind « Filtrer ». Used by the ticket list and by components/DataList.jsx.
//   filters: [{ id, label, value, text?, options?: [{ value, label }], render?: close => node, clear }]
//   « clear » empties the filter; « render » replaces the options (dates, typed value…)
const PANEL = 'absolute z-40 top-full left-0 mt-1.5 w-64 max-w-[calc(100vw-2rem)] rounded-xl border border-overlay/10 bg-surface-elevated shadow-card p-1.5';
const ROW = 'w-full flex items-center justify-between gap-2 text-left px-2.5 py-2 rounded-lg text-xs text-ink-2 hover:bg-overlay/6 hover:text-ink-1';

export function Popover({ label, className, button, children, buttonLabel }) {
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const root = useRef(null), opener = useRef(null), panel = useRef(null);
  const close = back => { setOpen(false); if (back) opener.current?.focus(); };
  useEffect(() => {
    if (!open) return undefined;
    const out = e => { if (!root.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', out);
    return () => document.removeEventListener('mousedown', out);
  }, [open]);
  // Kept inside the window, or inside the list when a ticket is open beside it
  useLayoutEffect(() => {
    if (!open || !panel.current) { setShift(0); return; }
    const pane = root.current.closest('[data-list-pane]')?.getBoundingClientRect().right ?? window.innerWidth;
    const left = root.current.getBoundingClientRect().left;
    setShift(Math.min(0, Math.max(8 - left, Math.min(pane, window.innerWidth) - 8 - left - panel.current.offsetWidth)));
    panel.current.querySelector('input, select, button')?.focus();
  }, [open]);
  return (
    <div ref={root} className="relative" onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); close(true); } }}
      onBlur={e => { if (open && e.relatedTarget && !root.current.contains(e.relatedTarget)) setOpen(false); }}>
      <button ref={opener} type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-haspopup="dialog" aria-label={buttonLabel} className={className}>{button}</button>
      {open && <div ref={panel} role="dialog" aria-label={label} style={{ marginLeft: shift }} className={PANEL}>{children(() => close(true))}</div>}
    </div>
  );
}

function Options({ filter, close }) {
  const [q, setQ] = useState('');
  if (filter.render) return <div className="p-1.5">{filter.render(close)}</div>;
  const plain = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const shown = filter.options.filter(o => plain(o.label).includes(plain(q)));
  return (
    <>
      {filter.options.length > 8 && (
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Chercher…" aria-label={`Chercher : ${filter.label}`}
          onKeyDown={e => { if (e.key === 'Enter' && shown[0]) { filter.onChange(shown[0].value); close(); } }}
          className="w-full mb-1 bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary" />
      )}
      <div className="max-h-64 overflow-y-auto">
        {shown.length === 0 && <p className="px-2.5 py-2 text-xs text-ink-4">Aucun résultat.</p>}
        {shown.map(o => (
          <button key={o.value} type="button" aria-pressed={String(o.value) === String(filter.value)} onClick={() => { filter.onChange(o.value); close(); }} className={ROW}>
            <span className="min-w-0 wrap-anywhere">{o.label}</span>{String(o.value) === String(filter.value) && <Check size={12} className="text-primary-light shrink-0" aria-hidden="true" />}
          </button>
        ))}
      </div>
    </>
  );
}

function AddFilter({ filters, close }) {
  const [id, setId] = useState(null);
  const box = useRef(null);
  const chosen = filters.find(f => f.id === id);
  useEffect(() => { if (id) box.current?.querySelector('input, select, button:not([data-back])')?.focus(); }, [id]);
  if (!chosen) return <div className="max-h-72 overflow-y-auto">{filters.map(f => <button key={f.id} type="button" onClick={() => setId(f.id)} className={ROW}>{f.label}<ChevronDown size={11} className="-rotate-90 text-ink-4" aria-hidden="true" /></button>)}</div>;
  return (
    <div ref={box}>
      <button type="button" data-back onClick={() => setId(null)} className="w-full text-left px-2.5 py-1.5 text-[11px] font-semibold text-ink-3 hover:text-ink-1">{`‹ ${chosen.label}`}</button>
      <Options filter={chosen} close={close} />
    </div>
  );
}

const isOn = f => f.value !== '' && f.value !== null && f.value !== undefined;

export default function FilterChips({ filters, onClear }) {
  const on = filters.filter(isOn), off = filters.filter(f => !isOn(f) && !f.hidden);
  return (
    <div role="group" aria-label="Filtres" className="flex flex-wrap items-center gap-1.5">
      {on.map(f => {
        const text = f.text || f.options?.find(o => String(o.value) === String(f.value))?.label || String(f.value);
        const cls = 'inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1.5 text-xs hover:text-ink-1';
        const label = <><span className="text-ink-3">{f.label}</span><span className="font-semibold text-primary-light max-w-40 truncate">{text}</span></>;
        return (
          <span key={f.id} data-filter={f.id} className="inline-flex items-center rounded-lg border border-primary/30 bg-primary/8">
            {f.options || f.render
              ? <Popover label={f.label} className={cls} button={label}>{close => <Options filter={f} close={close} />}</Popover>
              : <span className={cls}>{label}</span>}
            <button type="button" onClick={f.clear} aria-label={`Retirer le filtre ${f.label}`} className="tap pr-2 pl-0.5 py-1.5 text-ink-3 hover:text-ink-1"><X size={11} /></button>
          </span>
        );
      })}
      {off.length > 0 && (
        <Popover label="Ajouter un filtre" className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dashed border-overlay/15 text-xs text-ink-3 hover:text-ink-1 hover:border-overlay/25"
          button={<><ListFilter size={12} aria-hidden="true" />Filtrer</>}>
          {close => <AddFilter filters={off} close={close} />}
        </Popover>
      )}
      {on.length > 1 && onClear && <button type="button" onClick={onClear} className="px-1.5 py-1.5 text-xs text-ink-3 hover:text-ink-1 underline">Tout effacer</button>}
    </div>
  );
}
