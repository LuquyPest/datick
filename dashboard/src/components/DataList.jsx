import React, { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Columns3, Download, Loader2, Search, X } from 'lucide-react';
import FilterChips, { Popover } from './FilterChips';
import Pagination from './Pagination';
import { updateDisplayPrefs, useDisplayPrefs, isSingleKey, singleKeysOn } from '../utils/displayPrefs';
import { isTyping } from '../utils/typing';

// v15.1 (conception/v16.md §3): the list of every kind of record. Search, filters, columns, order,
// selection and actions on several rows, CSV. The search and the filters live in the address (they
// come back with « previous page », and can be shared); columns and order follow the account.
//   id        name of the list in the preferences (letters only)
//   rows      null while loading
//   columns   [{ id, label, text: row => string, sort?: row => value, render?: row => node, off?: hidden at first }]
//             the first one names the record: always shown, it is the link
//   filters   [{ id, label, options, match: (row, value) => bool }]
//             v16.5: « render: ({ value, onChange, close }) => node » instead of options, for a value that is
//             typed (a date, a person), and « text: value => string » for what its pill says
//   href      row => address, or null when a row leads nowhere
//   search    q => Promise<ids>, optional: a search done by the server (utils/kbSuggest.js…). Its rows come
//             first, in its order; the rows holding the words follow (v15.5)
//   actions   [{ id, label, options?, run: (rows, value) => Promise }] on the rows ticked
//             v15.3: « render: (go, close) => node » asks for the value in a small panel (a person, a text);
//             go(value) then runs the action
// v15.3, for the lists too long to be read whole (inventory, objects, contacts):
//   remote    { load: ({ q, filters: { id: value }, sort: 'col:dir', limit, offset }) => Promise<{ rows, total }>, key }
//             the server searches, filters, orders and cuts; « rows » and « match » are not used, a
//             column with « sort: false » cannot be ordered, and another « key » reads again
//   tools     ({ q, filters, sort, total }) => node, beside « Colonnes »
//   csv       false: no CSV button
const PER_PAGE = 50, CSV_STEP = 500, CSV_MAX = 10000;
const plain = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const CELL = 'px-3 py-2.5 text-xs text-ink-2 align-middle';
const TOOL = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-3 hover:text-ink-1';

// A cell starting like a formula is written as text (spreadsheets would run it)
const csvCell = v => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
function downloadCsv(name, cols, rows) {
  const text = [cols.map(c => csvCell(c.label)), ...rows.map(r => cols.map(c => csvCell(c.text(r))))].map(l => l.join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([`\ufeff${text}`], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${name}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// A bulk action, one row after the other: → how many changed; the first refusal is shown
export async function eachRow(rows, change) {
  let done = 0, refused = null;
  for (const r of rows) { try { await change(r); done++; } catch (err) { refused = refused || err; } }
  if (refused) toast.error(refused.response?.data?.error || 'Erreur');
  if (done) toast.success(`${done} modifié(s)`);
}

// The pills of the filters (FilterChips.jsx), from the address
export const chipsOf = (filters, params, set) => filters.map(f => {
  const value = params.get(f.id) || '', onChange = v => set(f.id, v);
  return { ...f, value, text: value && f.text ? f.text(value) : undefined, render: f.render && (close => f.render({ value, onChange, close })), onChange, clear: () => onChange('') };
});

export default function DataList({ id, label, rows, columns, filters = [], actions = [], href = () => null, defaultSort = '', empty, searchLabel = 'Rechercher', remote = null, tools = null, csv = true, search = null }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const saved = useDisplayPrefs().lists?.[id] || {};
  const save = patch => updateDisplayPrefs({ lists: { [id]: { ...saved, ...patch } } }).catch(() => {});
  const [picked, setPicked] = useState(() => new Map()); // id → row
  const [got, setGot] = useState(null), [tick, setTick] = useState(0), [reading, setReading] = useState(false); // remote
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const [at, setAt] = useState(-1);
  const box = useRef(null), body = useRef(null);
  const q = params.get('q') || '';
  const setParam = (k, v) => { setParams(p => { const n = new URLSearchParams(p); if (v === '' || v === null) n.delete(k); else n.set(k, v); return n; }, { replace: true }); setPage(1); setAt(-1); if (remote) setPicked(new Map()); };

  const [hits, setHits] = useState(null); // { q, ids } given by « search »
  const ask = useRef(search);
  ask.current = search;
  useEffect(() => {
    const text = q.trim();
    if (!ask.current || !text) { setHits(null); return undefined; }
    let live = true;
    const wait = setTimeout(() => ask.current(text).then(ids => { if (live) setHits({ q: text, ids }); }).catch(() => { if (live) setHits(null); }), 250);
    return () => { live = false; clearTimeout(wait); };
  }, [q]);
  const best = hits && hits.q === q.trim() ? hits.ids : null;

  const shown = columns.filter((c, i) => i === 0 || (saved.cols ? saved.cols.includes(c.id) : !c.off));
  const sortText = saved.sort || defaultSort;
  const [sortCol, sortDir] = best ? [] : sortText.split(':');
  const query = params.toString();
  const found = useMemo(() => {
    if (!rows || remote) return [];
    const words = plain(q).split(/\s+/).filter(Boolean);
    const active = filters.map(f => [f, params.get(f.id) || '']).filter(([, v]) => v);
    const out = rows.filter(r => active.every(([f, v]) => f.match(r, v)) && (!words.length || best?.includes(r.id) || (t => words.every(w => t.includes(w)))(plain(columns.map(c => c.text(r)).join(' ')))));
    if (best) { const rank = r => { const i = best.indexOf(r.id); return i < 0 ? best.length : i; }; return out.sort((a, b) => rank(a) - rank(b)); }
    const by = columns.find(c => c.id === sortCol);
    if (!by) return out;
    const key = by.sort || by.text, dir = sortDir === 'desc' ? -1 : 1;
    // Rows without a value stay last, whatever the order
    return [...out].sort((a, b) => {
      const x = key(a), y = key(b), nx = x === null || x === undefined || x === '', ny = y === null || y === undefined || y === '';
      if (nx || ny) return nx - ny;
      return dir * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' }));
    });
  }, [rows, query, sortCol, sortDir, columns, filters, best]); // eslint-disable-line react-hooks/exhaustive-deps
  const values = Object.fromEntries(filters.map(f => [f.id, params.get(f.id) || '']).filter(([, v]) => v));
  const view = { q: q.trim(), filters: values, sort: sortText }, asked = JSON.stringify([view, page]), typed = useRef(q);
  useEffect(() => {
    if (!remote) return undefined;
    let live = true;
    const t = setTimeout(async () => {
      setReading(true);
      try {
        const r = await remote.load({ ...view, limit: PER_PAGE, offset: (page - 1) * PER_PAGE });
        if (!live) return;
        const last = Math.max(1, Math.ceil(r.total / PER_PAGE));
        if (page > last) setPage(last); else setGot(r); // the last rows of the last page have gone
      } catch { if (live) setGot({ rows: [], total: 0, failed: true }); }
      if (live) setReading(false);
    }, typed.current === q ? 0 : 250);
    typed.current = q;
    return () => { live = false; clearTimeout(t); };
  }, [asked, remote?.key, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = remote ? got?.total || 0 : found.length;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE)), current = Math.min(page, pages);
  const visible = remote ? got?.rows || [] : found.slice((current - 1) * PER_PAGE, current * PER_PAGE);
  // Only what is still in the list counts: a row filtered out is never changed unseen (remote: the
  // selection is dropped with each search or filter, and kept from one page to the next)
  const chosen = remote ? [...picked.values()].map(r => visible.find(x => x.id === r.id) || r) : found.filter(r => picked.has(r.id));
  const all = visible.length > 0 && visible.every(r => picked.has(r.id));

  useEffect(() => {
    const keys = e => {
      if (isTyping() || e.defaultPrevented || document.querySelector('[role="dialog"]') || (isSingleKey(e) && !singleKeysOn())) return;
      if (e.key === '/') { e.preventDefault(); box.current?.focus(); }
      const step = { j: 1, k: -1 }[e.key];
      if (step && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); setAt(i => Math.max(0, Math.min(visible.length - 1, i + step))); }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [visible.length]);
  useEffect(() => { if (at >= 0) body.current?.children[at]?.querySelector('a')?.focus(); }, [at]);

  const order = c => save({ sort: sortCol !== c.id ? `${c.id}:asc` : sortDir === 'desc' ? defaultSort : `${c.id}:desc` });
  const toggle = r => setPicked(p => { const n = new Map(p); if (!n.delete(r.id)) n.set(r.id, r); return n; });
  const run = async (a, value) => { setBusy(true); try { await a.run(chosen, value); setPicked(new Map()); if (remote) setTick(n => n + 1); } finally { setBusy(false); } };
  const exportCsv = async () => {
    if (!remote) { downloadCsv(id, shown, found); return; }
    setBusy(true);
    try {
      const all = [];
      for (let more = true; more && all.length < CSV_MAX;) { const r = await remote.load({ ...view, limit: CSV_STEP, offset: all.length }); all.push(...r.rows); more = r.rows.length > 0 && all.length < r.total; }
      downloadCsv(id, shown, all);
      if (all.length < total) toast.error(`Les ${CSV_MAX} premières lignes seulement`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } finally { setBusy(false); }
  };
  const chips = chipsOf(filters, params, setParam);
  const clearAll = () => { setParams(p => { const n = new URLSearchParams(p); n.delete('q'); for (const f of filters) n.delete(f.id); return n; }, { replace: true }); setPage(1); if (remote) setPicked(new Map()); };

  if (remote ? !got : !rows) return <div className="py-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  if (got?.failed) return <p role="alert" className="rounded-2xl border border-overlay/6 bg-surface-card px-6 py-10 text-center text-sm text-ink-3">La liste ne répond pas. <button type="button" onClick={() => setTick(n => n + 1)} className="text-primary-light underline">Réessayer</button></p>;
  if (remote ? !total && !view.q && !Object.keys(values).length && !reading : !rows.length) return <div className="rounded-2xl border border-dashed border-overlay/12 px-6 py-12 text-center text-sm text-ink-3">{empty}</div>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search size={13} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-4 pointer-events-none" />
          <input ref={box} value={q} onChange={e => setParam('q', e.target.value)} placeholder={searchLabel} aria-label={searchLabel}
            className="w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg pl-8 pr-8 py-1.5 text-xs focus:outline-hidden focus:border-primary" />
          {q && <button type="button" onClick={() => { setParam('q', ''); box.current?.focus(); }} aria-label="Effacer la recherche" className="tap absolute right-2 top-1/2 -translate-y-1/2 text-ink-4 hover:text-ink-1"><X size={12} /></button>}
        </div>
        {chips.length > 0 && <FilterChips filters={chips} onClear={clearAll} />}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
          <span role="status" className="text-xs text-ink-3 tabular-nums mr-1">{remote ? `${total} résultat(s)` : `${found.length} sur ${rows.length}`}</span>
          {tools?.({ ...view, total })}
          <Popover label="Colonnes de la liste" className={TOOL} button={<><Columns3 size={12} aria-hidden="true" />Colonnes</>}>
            {() => (
              <div className="p-1 space-y-0.5">
                {columns.slice(1).map(c => (
                  <label key={c.id} className="flex items-center gap-2 px-2 py-1.5 text-xs text-ink-2">
                    <input type="checkbox" checked={shown.includes(c)} className="accent-primary"
                      onChange={() => save({ cols: columns.slice(1).filter(x => (x === c ? !shown.includes(c) : shown.includes(x))).map(x => x.id) })} />{c.label}
                  </label>
                ))}
              </div>
            )}
          </Popover>
          {csv && <button type="button" onClick={exportCsv} disabled={busy} className={TOOL}><Download size={12} aria-hidden="true" />CSV</button>}
        </div>
      </div>

      {chosen.length > 0 && (
        <div role="region" aria-label="Actions sur la sélection" className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary/8 px-3 py-2 text-xs">
          <span className="font-semibold text-ink-1">{`${chosen.length} sélectionné(s)`}</span>
          {actions.map(a => (a.render ? (
            <Popover key={a.id} label={a.label} className={TOOL} button={a.label}>{close => <div className="p-1.5">{a.render(v => { close(); run(a, v); }, close)}</div>}</Popover>
          ) : a.options ? (
            <select key={a.id} value="" disabled={busy} aria-label={a.label} onChange={e => e.target.value && run(a, e.target.value)}
              className="bg-surface border border-overlay/10 text-ink-2 rounded-lg px-2 py-1.5 text-xs">
              <option value="">{a.label}</option>{a.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : <button key={a.id} type="button" disabled={busy} onClick={() => run(a)} className={TOOL}>{a.label}</button>))}
          {busy && <Loader2 size={13} className="animate-spin text-ink-3" />}
          <button type="button" onClick={() => setPicked(new Map())} className="ml-auto text-ink-3 hover:text-ink-1 underline">Annuler la sélection</button>
        </div>
      )}

      {total === 0 ? (
        <div className="rounded-2xl border border-overlay/6 bg-surface-card px-6 py-10 text-center text-sm text-ink-3">
          <p>Rien ne correspond.</p><button type="button" onClick={clearAll} className="mt-2 text-xs text-primary-light underline">Effacer la recherche et les filtres</button>
        </div>
      ) : (
        <div className="rounded-2xl border border-overlay/6 bg-surface-card sm:overflow-x-auto" tabIndex={0} role="region" aria-label={label} aria-busy={reading || undefined}>
          <table className="block sm:table w-full">
            <thead className="hidden sm:table-header-group">
              <tr className="border-b border-overlay/6">
                {actions.length > 0 && <th className="w-9 p-0 pl-3 text-left"><input type="checkbox" checked={all} onChange={() => setPicked(p => { const n = new Map(p); for (const r of visible) if (all) n.delete(r.id); else n.set(r.id, r); return n; })} aria-label="Tout sélectionner" className="accent-primary" /></th>}
                {shown.map(c => (
                  <th key={c.id} aria-sort={sortCol === c.id ? (sortDir === 'desc' ? 'descending' : 'ascending') : undefined} className="px-3 py-1 text-left">
                    {c.sort === false ? <span className="text-[11px] font-semibold whitespace-nowrap text-ink-3">{c.label}</span> : <button type="button" onClick={() => order(c)} className={`inline-flex items-center gap-1 py-1.5 text-[11px] font-semibold whitespace-nowrap hover:text-ink-1 ${sortCol === c.id ? 'text-ink-1' : 'text-ink-3'}`}>
                      {c.label}{sortCol === c.id && (sortDir === 'desc' ? <ArrowDown size={11} aria-hidden="true" /> : <ArrowUp size={11} aria-hidden="true" />)}
                    </button>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody ref={body} className="block sm:table-row-group divide-y divide-overlay/5">
              {visible.map(r => (
                // A click anywhere on the row opens the record; the name is the real link (keyboard, new tab)
                <tr key={r.id} onClick={e => { if (href(r) && !e.target.closest('a, button, input, select, label')) navigate(href(r)); }}
                  className={`block sm:table-row py-2 sm:py-0 ${href(r) ? 'cursor-pointer' : ''} hover:bg-overlay/3 focus-within:bg-overlay/4 ${picked.has(r.id) ? 'bg-primary/5' : ''}`}>
                  {actions.length > 0 && <td className="hidden sm:table-cell w-9 p-0 pl-3 align-middle"><input type="checkbox" checked={picked.has(r.id)} onChange={() => toggle(r)} aria-label={`Sélectionner « ${columns[0].text(r)} »`} className="accent-primary" /></td>}
                  {shown.map((c, i) => (i === 0 ? (
                    <td key={c.id} className="block sm:table-cell px-3 py-1.5 sm:py-2.5 align-middle">
                      {href(r) ? <Link to={href(r)} className="text-sm font-medium text-ink-1 hover:text-primary-light wrap-anywhere">{c.render ? c.render(r) : c.text(r)}</Link> : <span className="text-sm font-medium text-ink-1 wrap-anywhere">{c.render ? c.render(r) : c.text(r)}</span>}
                    </td>
                  ) : (
                    <td key={c.id} className={`${CELL} flex items-center justify-between gap-3 py-1! sm:py-2.5! sm:table-cell`}>
                      <span className="sm:hidden text-ink-4">{c.label}</span><span className="text-right sm:text-left">{(c.render ? c.render(r) : c.text(r)) || <span className="text-ink-4">—</span>}</span>
                    </td>
                  )))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && <Pagination page={current} pages={pages} onChange={setPage} />}
    </div>
  );
}
