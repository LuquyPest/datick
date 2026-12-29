import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, Loader2, Pencil } from 'lucide-react';
import api from '../api';
import { fmtDate } from '../utils/format';

// v15.1 (conception/v16.md §3): the page of every kind of record, on the model of the ticket page:
// where it is and what can be done at the top, tabs, and its properties on the right. It is read
// first; a click on a value changes that value alone. « said » (v23.5): the title is a word of Datick. « banner » (v15.4): shown above the tabs, whichever is open.
export const PRIMARY = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-primary text-white hover:brightness-90 disabled:opacity-50 transition';
export const SECONDARY = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-overlay/8 text-ink-2 hover:text-ink-1 hover:border-overlay/15 disabled:opacity-50';
const BOX = 'w-full bg-surface border border-primary/50 text-ink-1 rounded-lg px-2.5 py-1.5 text-sm focus:outline-hidden';

export default function RecordPage({ list, listLabel, icon: Icon, title, onTitle, maxTitle = 200, badge, subtitle, actions, banner, tabs, side, sideLabel = 'Propriétés', said = false }) {
  const [params, setParams] = useSearchParams();
  const tab = tabs.find(t => t.id === params.get('onglet')) || tabs[0];
  const open = id => setParams(p => { const n = new URLSearchParams(p); if (id === tabs[0].id) n.delete('onglet'); else n.set('onglet', id); return n; }, { replace: true });
  const move = e => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const next = tabs[(tabs.indexOf(tab) + step + tabs.length) % tabs.length];
    e.preventDefault(); open(next.id); document.getElementById(`onglet-${next.id}`)?.focus();
  };
  return (
    <div>
      <div className="sticky top-0 z-10 glass-dark border-b border-overlay/6 pl-14 lg:pl-6 pr-3 sm:pr-6 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <nav aria-label="Fil d'Ariane" className="flex items-center gap-1.5 text-sm min-w-0">
          <Link to={list} className="font-medium text-primary-light hover:underline">{listLabel}</Link>
          <ChevronRight size={14} className="text-ink-4 shrink-0" aria-hidden="true" />
          <span aria-current="page" translate={said ? undefined : 'no'} className="font-semibold text-ink-1 truncate max-w-48">{title}</span>
        </nav>
        {badge}
        <div className="ml-auto flex flex-wrap items-center gap-1.5">{actions}</div>
      </div>
      <div className="p-4 sm:p-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] items-start">
        <div className="min-w-0 space-y-4">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-xl bg-primary/10 flex items-center justify-center shrink-0" aria-hidden="true"><Icon size={19} className="text-primary-light" /></span>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg font-bold text-ink-1">{said ? title : <EditableText value={title} onSave={onTitle} label="Nom" max={maxTitle} required />}</h1>
              {subtitle && <p className="text-xs text-ink-3">{subtitle}</p>}
            </div>
          </div>
          {banner}
          {tabs.length > 1 && (
            <div role="tablist" aria-label="Sections de la fiche" onKeyDown={move} className="flex gap-1 border-b border-overlay/8 overflow-x-auto">
              {tabs.map(t => (
                <button key={t.id} id={`onglet-${t.id}`} type="button" role="tab" aria-selected={t === tab} aria-controls="onglet-contenu" tabIndex={t === tab ? 0 : -1} onClick={() => open(t.id)}
                  className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${t === tab ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>
                  {t.label}{typeof t.count === 'number' && <span className="ml-1.5 text-[11px] text-ink-3 tabular-nums">{t.count}</span>}
                </button>
              ))}
            </div>
          )}
          <div id="onglet-contenu" key={tab.id} {...(tabs.length > 1 ? { role: 'tabpanel', 'aria-labelledby': `onglet-${tab.id}` } : {})} className="space-y-4">{tab.content}</div>
        </div>
        <aside aria-label={sideLabel} className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3">
          <h2 className="text-sm font-semibold text-ink-1">{sideLabel}</h2>{side}
        </aside>
      </div>
    </div>
  );
}

// A text read as text; the pencil, or a click on it, opens it. Enter saves a line, Ctrl + Enter a
// paragraph, Escape gives the text back. Without « onSave » it is only read.
// v15.3: « type » (date, number, url…) of the box, « display » when what is read is not what is typed
export function EditableText({ value, onSave, label, max = 5000, multiline = false, placeholder = '', required = false, type = 'text', display }) {
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const back = useRef(null), refocus = useRef(false);
  useEffect(() => { if (draft === null && refocus.current) { refocus.current = false; back.current?.focus(); } }, [draft]);
  const filled = value !== '' && value !== null && value !== undefined;
  const shown = filled ? <span className="whitespace-pre-wrap wrap-anywhere" translate="no">{display ?? value}</span> : <span className="text-ink-4">{placeholder}</span>;
  if (!onSave) return shown;
  if (draft === null) return (
    <button ref={back} type="button" onClick={() => setDraft(filled ? String(value) : '')} className="group max-w-full text-left inline-flex items-start gap-2 rounded-md hover:text-primary-light">
      <span className="sr-only">{`Modifier : ${label}`}</span>{shown}<Pencil size={12} aria-hidden="true" className="mt-1 shrink-0 text-ink-4 group-hover:text-primary-light" />
    </button>
  );
  const done = () => { refocus.current = true; setDraft(null); };
  const save = async () => {
    const next = multiline ? draft : draft.trim();
    if (required && !next.trim()) return;
    if (next === (filled ? String(value) : '')) { done(); return; }
    setBusy(true);
    // Refused by the server: what was typed stays there
    try { if (await onSave(next) !== false) done(); } finally { setBusy(false); }
  };
  const keys = e => {
    if (e.key === 'Escape') { e.stopPropagation(); done(); }
    if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); }
  };
  const shared = { autoFocus: true, value: draft, disabled: busy, maxLength: max, 'aria-label': label, onChange: e => setDraft(e.target.value), onKeyDown: keys, className: BOX };
  return (
    <span className="block space-y-2 font-normal">
      {multiline ? <textarea rows={5} {...shared} /> : <input type={type} step={type === 'number' ? 'any' : undefined} {...shared} />}
      <span className="flex gap-1.5">
        <button type="button" onClick={save} disabled={busy || (required && !draft.trim())} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Enregistrer</button>
        <button type="button" onClick={done} disabled={busy} className={SECONDARY}>Annuler</button>
      </span>
    </span>
  );
}

// A paragraph of the record with its title
export function TextBlock({ title, hint, id, ...text }) {
  return (
    <section id={id} className="rounded-2xl border border-overlay/6 bg-surface-card p-4">
      <h2 className="text-sm font-semibold text-ink-1">{title}</h2>
      {hint && <p className="text-xs text-ink-3 mt-0.5">{hint}</p>}
      <div className="mt-2 text-sm text-ink-2"><EditableText multiline label={title} {...text} /></div>
    </section>
  );
}

// One line of the properties: a choice is changed on the spot, anything else is shown as given
// (v15.3 « own »: the label was written by the space, it is not translated)
export function Property({ id, label, value, options, onChange, own = false, children }) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-2 text-xs">
      <span className="text-ink-3 wrap-anywhere" translate={own ? 'no' : undefined}>{label}</span>
      {options && onChange ? (
        <select id={id} value={value ?? ''} onChange={e => onChange(e.target.value)} aria-label={label}
          className="min-w-0 w-full -ml-2 px-2 py-1.5 rounded-lg bg-transparent border border-transparent text-ink-1 hover:border-overlay/12 hover:bg-surface focus:border-primary focus:bg-surface cursor-pointer">
          {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : <span className="min-w-0 py-1.5 text-ink-1 wrap-anywhere">{options ? options.find(o => String(o.value) === String(value ?? ''))?.label : children}</span>}
    </div>
  );
}

// « Activité » (utils/recordActivity.js): loaded when the tab is opened
export function ActivityTab({ url }) {
  const [list, setList] = useState(null);
  useEffect(() => { api.get(url).then(r => setList(Array.isArray(r.data) ? r.data : [])).catch(() => setList(false)); }, [url]);
  if (list === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!list || !list.length) return <p className="text-sm text-ink-3">{list ? 'Rien pour le moment.' : 'Indisponible.'}</p>;
  return (
    <ol className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5">
      {list.map(a => <li key={a.id} className="flex flex-wrap items-baseline gap-x-2 px-4 py-2.5 text-xs"><span className="text-ink-1">{a.label}</span><span className="text-ink-3" translate="no">{a.actor}</span><time className="ml-auto text-ink-3">{fmtDate(a.at)}</time></li>)}
    </ol>
  );
}
