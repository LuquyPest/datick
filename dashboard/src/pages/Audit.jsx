import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Download, ListTree, Lock, RefreshCw, ShieldCheck } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import api from '../api';
import { useAuth } from '../App';
import AuditAnalytics, { CATEGORY_COLOR, CATEGORY_ORDER } from '../components/AuditAnalytics';
import AuditIntegrity from '../components/AuditIntegrity';
import ConfidentialAccess from '../components/ConfidentialAccess';
import DataList, { chipsOf } from '../components/DataList';
import FilterChips from '../components/FilterChips';
import ObjectPicker, { INPUT } from '../components/ObjectPicker';
import { useStages } from '../hooks/useStages';
import { describe, STAGE, targetHref } from '../utils/auditText';
import { fmtDate, fmtDay } from '../utils/format';

// Journal (v16.5): the common list, its filters as pills kept in the address, a person chosen by name;
// the CSV and the figures follow the same filters
const SOURCE_STYLE = {
  dashboard: 'text-primary-light bg-primary/10 border-primary/25',
  discord:   'text-indigo-300 bg-indigo-500/10 border-indigo-500/25',
  system:    'text-ink-3 bg-overlay/4 border-overlay/10',
  api:       'text-amber-300 bg-amber-500/10 border-amber-500/25',
  sa:        'text-red-300 bg-red-500/10 border-red-500/25',
};
const TOOL = 'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-3 hover:text-ink-1';
const searchActors = q => api.get('/audit/actors', { params: { q } }).then(r => (r.data || []).map(a => ({ id: a.id, name: a.name, detail: `${a.n} action(s)` })));
const load = quick => ({ q, filters, limit, offset }) => api.get('/audit', { params: { ...filters, view: quick || undefined, q: q || undefined, limit, offset } }).then(r => r.data);
const queryOf = ({ q, filters }, quick) => new URLSearchParams({ ...filters, ...(quick ? { view: quick } : {}), ...(q ? { q } : {}) }).toString();
const time = { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' };

const DayBox = ({ value, onChange, close, label }) => (
  <input type="date" defaultValue={value} aria-label={label} onChange={e => { if (/^2\d{3}-/.test(e.target.value)) onChange(e.target.value); }} onKeyDown={e => { if (e.key === 'Enter') close(); }} className={INPUT} />
);
function TicketBox({ value, onChange, close }) {
  const [n, setN] = useState(value);
  const go = e => { e.preventDefault(); const id = String(parseInt(n.replace('#', '')) || ''); if (id) { onChange(id); close(); } };
  return <form onSubmit={go} className="flex gap-1.5"><input value={n} onChange={e => setN(e.target.value)} inputMode="numeric" placeholder="42" aria-label="Numéro de ticket" className={INPUT} /><button type="submit" className={TOOL}>Filtrer</button></form>;
}

export default function Audit() {
  for (const st of useStages()) STAGE[st.key] = st.label;
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const founder = user?.role === 'fondateur';
  const TABS = [['journal', 'Journal', ListTree], ['analytics', 'Analytique', BarChart3], ['integrity', 'Intégrité', ShieldCheck], ...(founder ? [['confidential', 'Consultations confidentielles', Lock]] : [])];
  const tab = TABS.some(([id]) => id === params.get('tab')) ? params.get('tab') : 'journal';
  const put = (k, v) => setParams(p => { const n = new URLSearchParams(p); if (v) n.set(k, v); else n.delete(k); return n; }, { replace: true });
  const [meta, setMeta] = useState({ actions: {}, categories: {}, sources: {} });
  const [again, setAgain] = useState(0);
  const [names, setNames] = useState({}); // id → name of the people chosen
  useEffect(() => { api.get('/audit/meta').then(r => setMeta(r.data)).catch(() => {}); }, []);
  const actorId = params.get('actorId') || '';
  useEffect(() => { // an address opened with a person in it
    if (actorId && !names[actorId]) api.get('/audit/actors', { params: { id: actorId } }).then(r => setNames(n => ({ ...n, [actorId]: r.data?.[0]?.name || actorId }))).catch(() => {});
  }, [actorId]); // eslint-disable-line react-hooks/exhaustive-deps

  const category = params.get('category') || '';
  const filters = useMemo(() => [
    { id: 'actorId', label: 'Personne', text: v => names[v] || v, render: ({ onChange, close }) => <ObjectPicker autoFocus search={searchActors} label="Personne" placeholder="Nom" onPick={a => { if (!a) return; setNames(n => ({ ...n, [a.id]: a.name })); onChange(a.id); close(); }} /> },
    { id: 'category', label: 'Catégorie', options: CATEGORY_ORDER.map(c => ({ value: c, label: meta.categories?.[c] || c })) },
    { id: 'action', label: 'Action', options: Object.entries(meta.actions || {}).filter(([k, a]) => !category || a.category === category || k === params.get('action')).map(([k, a]) => ({ value: k, label: a.label })) },
    { id: 'source', label: 'Depuis', options: Object.entries(meta.sources || {}).map(([k, v]) => ({ value: k, label: v })) },
    { id: 'ticket', label: 'Ticket', text: v => `#${v}`, render: p => <TicketBox {...p} /> },
    { id: 'from', label: 'Du', text: v => fmtDay(v), render: p => <DayBox {...p} label="Du" /> },
    { id: 'to', label: 'Au', text: v => fmtDay(v), render: p => <DayBox {...p} label="Au" /> },
  ], [meta, names, category, params]);
  const columns = useMemo(() => [
    { id: 'action', label: 'Action', sort: false, text: r => meta.actions?.[r.action]?.label || r.action, render: r => {
      const a = meta.actions?.[r.action], detail = describe(r);
      return <><span className="inline-flex items-center gap-2 text-xs font-semibold">{a && <span className="w-2 h-2 rounded-xs shrink-0" style={{ background: CATEGORY_COLOR[a.category] }} title={meta.categories?.[a.category]} />}<span>{a?.label || r.action}</span></span>{detail && <span className="block text-xs font-normal text-ink-3 mt-0.5 wrap-anywhere">{detail}</span>}</>;
    } },
    { id: 'actor', label: 'Personne', sort: false, text: r => r.actor_tag, render: r => <span translate="no" className="text-ink-1 wrap-anywhere">{r.actor_tag}</span> },
    { id: 'source', label: 'Depuis', sort: false, text: r => meta.sources?.[r.source] || r.source, render: r => <span className={`inline-block text-[10px] px-1.5 py-0.5 rounded-md border whitespace-nowrap ${SOURCE_STYLE[r.source] || SOURCE_STYLE.system}`}>{meta.sources?.[r.source] || r.source}</span> },
    { id: 'date', label: 'Date', sort: false, text: r => fmtDate(r.created_at, time), render: r => <span className="tabular-nums whitespace-nowrap">{fmtDate(r.created_at, time)}</span> },
    { id: 'ticket', label: 'Ticket', sort: false, text: r => (r.ticket_id ? `#${r.ticket_id}` : ''), render: r => r.ticket_id && <Link to={`/tickets/${r.ticket_id}`} className="text-primary-light hover:underline tabular-nums">{`#${r.ticket_id}`}</Link> },
  ], [meta]);
  const chips = chipsOf(filters, params, put);
  const clear = () => setParams(p => { const n = new URLSearchParams(p); for (const f of filters) n.delete(f.id); return n; }, { replace: true });
  const quick = params.get('view') || '';
  const values = Object.fromEntries([...filters.map(f => f.id), 'q', 'view'].map(k => [k, params.get(k)]).filter(([, v]) => v));

  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <h1 className="text-xl font-bold text-ink-1">Journal d'activité</h1>
        <nav aria-label="Parties du journal" className="flex flex-wrap gap-0.5 bg-surface rounded-xl p-1 border border-overlay/6">
          {TABS.map(([id, label, Icon]) => (
            <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => put('tab', id === 'journal' ? '' : id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${tab === id ? 'bg-primary/15 text-primary-light' : 'text-ink-3 hover:text-ink-1'}`}>
              <Icon size={13} aria-hidden="true" /> {label}
            </button>
          ))}
        </nav>
      </div>
      {tab === 'confidential' && <ConfidentialAccess />}
      {tab === 'integrity' && <AuditIntegrity founder={founder} />}
      {tab === 'analytics' && <><FilterChips filters={chips} onClear={clear} /><AuditAnalytics filters={values} meta={meta} /></>}
      {(tab === 'journal' || tab === 'analytics') && Object.keys(meta.views || {}).length > 0 && <div role="group" aria-label="Vues rapides" className="flex flex-wrap gap-2">{Object.entries(meta.views).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={quick === id} onClick={() => put('view', quick === id ? '' : id)}
            className={`px-3 py-1.5 rounded-full border text-xs ${quick === id ? 'border-primary bg-primary/10 text-ink-1' : 'border-overlay/8 text-ink-2 hover:text-ink-1'}`}>{label}</button>
        ))}</div>}
      {tab === 'journal' && <>
        <DataList id="journal" label="Journal d'audit" columns={columns} filters={filters} csv={false} href={targetHref} searchLabel="Rechercher dans les détails"
          key={quick} remote={{ load: load(quick), key: String(again) }} empty={<p>Rien dans le journal pour l'instant.</p>}
          tools={view => <>
            <a href={`/api/audit/export?${queryOf(view, quick)}`} className={TOOL}><Download size={12} aria-hidden="true" />CSV</a>
            <button type="button" onClick={() => setAgain(n => n + 1)} aria-label="Actualiser" title="Actualiser" className={TOOL}><RefreshCw size={12} /></button>
          </>} />
      </>}
    </div>
  );
}
