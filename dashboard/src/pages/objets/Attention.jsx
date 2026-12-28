import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, CalendarClock, CircleCheckBig, Loader2, SquareDashed } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { inDays, untilText } from '../../utils/assets';
import { fmtDay } from '../../utils/format';
import { FieldInput, fail } from './fields';

// Objects → À traiter (v22.4, utils/objects.js « attention »): the dates their type watches that are near or past,
// the required fields left empty, each settled on the spot
const HERE = '/objets?vue=a-traiter';
const idOf = g => `${g.typeId}-${g.kind}-${g.key}`;
const When = ({ on }) => <><span className="tabular-nums">{fmtDay(on)}</span>, <span>{untilText(on)}</span></>;
const Name = ({ g, type }) => <><span translate="no">{`${type.icon ? `${type.icon} ` : ''}${type.name}`}</span> · <span translate="no">{g.label}</span>{g.kind === 'empty' && <> <span>à remplir</span></>}</>;

function Row({ x, g, type, canWrite, open, setOpen, reload }) {
  const f = type.fields.find(y => y.key === g.key), [v, setV] = useState(null), Icon = g.kind === 'date' ? CalendarClock : SquareDashed;
  const save = async e => {
    e.preventDefault();
    try { await api.put(`/objects/${x.id}`, { fields: { [g.key]: v }, expected: { fields: { [g.key]: x.on ?? null } } }); toast.success('Enregistré'); setOpen(null); reload(); } catch (err) { fail(err, reload); }
  };
  const action = g.kind === 'date' ? 'Nouvelle date' : 'Remplir';
  return (
    <li className="px-4 py-3 space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Icon size={17} className={`shrink-0 ${x.late ? 'text-red-400' : 'text-amber-400'}`} aria-hidden="true" />
        <div className="min-w-0 flex-1 basis-48">
          <Link to={`/objets/${x.id}`} translate="no" className="text-sm font-semibold text-ink-1 hover:text-primary-light hover:underline wrap-anywhere">{x.name}</Link>
          <p className="text-xs text-ink-3">{(x.contactName || x.organizationName) && <><span translate="no">{[x.contactName, x.organizationName].filter(Boolean).join(', ')}</span> · </>}{x.on ? <When on={x.on} /> : <span>Champ obligatoire vide</span>}</p>
        </div>
        {canWrite && f && <button type="button" onClick={() => { setV(null); setOpen(open ? null : x.id); }} aria-expanded={open} aria-label={`${action} : ${x.name}`} className={SECONDARY}>{action}</button>}
      </div>
      {open && <form onSubmit={save} className="flex max-w-lg flex-wrap items-end gap-1.5"><div className="min-w-0 flex-1 basis-48"><FieldInput field={{ ...f, required: true }} value={v} onChange={setV} /></div><button type="submit" disabled={!v} className={PRIMARY}>Enregistrer</button><button type="button" onClick={() => setOpen(null)} className={SECONDARY}>Annuler</button></form>}
    </li>
  );
}

const TAB = on => `inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs border ${on ? 'border-primary/50 bg-primary/10 text-ink-1 font-medium' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`;
export default function Attention({ types, canWrite, onChanged }) {
  const [params] = useSearchParams(), what = params.get('quoi') || '';
  const [data, setData] = useState(null), [page, setPage] = useState(null), [open, setOpen] = useState(null), [turn, setTurn] = useState(0);
  const asked = /^(\d+)-(date|empty)-([a-z0-9_]+)$/.exec(what);
  const one = offset => api.get('/objects/attention', { params: { type: asked[1], kind: asked[2], field: asked[3], offset } }).then(r => r.data.groups[0] || null);
  useEffect(() => {
    let live = true;
    api.get('/objects/attention').then(r => { if (live) setData(r.data); }).catch(err => { if (live) { fail(err); setData({ total: 0, groups: [] }); } });
    if (asked) one(0).then(g => { if (live) setPage(g || 'none'); }).catch(() => { if (live) setPage('none'); }); else setPage(null);
    return () => { live = false; };
  }, [what, turn]); // eslint-disable-line react-hooks/exhaustive-deps
  const reload = () => { setTurn(n => n + 1); onChanged(); };
  const typeOf = g => types.find(t => t.id === g.typeId), known = (data?.groups || []).filter(typeOf);
  const groups = !asked ? known : page && page !== 'none' && typeOf(page) && page.total ? [page] : [];
  const next = () => one(page.items.length).then(g => setPage(p => ({ ...p, items: [...p.items, ...(g?.items || [])] }))).catch(fail);
  return (
    <div className="p-4 sm:p-6 space-y-5">
      <Link to="/objets" className="inline-flex items-center gap-1.5 text-xs text-primary-light hover:underline"><ArrowLeft size={13} aria-hidden="true" />Objets</Link>
      <h1 className="text-xl font-bold text-ink-1">À traiter</h1>
      {!data || (asked && !page) ? <Loader2 size={16} className="animate-spin text-ink-4" /> : <>
        {known.length > 0 && <nav aria-label="Sujets à traiter" className="flex flex-wrap gap-1.5">
          <Link to={HERE} aria-current={!asked ? 'true' : undefined} className={TAB(!asked)}><span>Tout</span> <span className="tabular-nums">{data.total}</span></Link>
          {known.map(g => <Link key={idOf(g)} to={`${HERE}&quoi=${idOf(g)}`} aria-current={idOf(g) === what ? 'true' : undefined} className={TAB(idOf(g) === what)}><span className="min-w-0 wrap-anywhere"><Name g={g} type={typeOf(g)} /></span> <span className="tabular-nums">{g.total}</span></Link>)}
        </nav>}
        {groups.map(g => (
          <section key={idOf(g)} aria-labelledby={`t-${idOf(g)}`} className="space-y-2">
            <h2 id={`t-${idOf(g)}`} className="flex flex-wrap items-baseline gap-2 text-sm font-semibold text-ink-1"><span className="min-w-0 wrap-anywhere"><Name g={g} type={typeOf(g)} /></span> <span className="text-xs font-normal text-ink-3 tabular-nums">{g.total}</span></h2>
            <ul className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5">{g.items.map(x => <Row key={x.id} x={x} g={g} type={typeOf(g)} canWrite={canWrite} open={open === `${idOf(g)}-${x.id}`} setOpen={id => setOpen(id && `${idOf(g)}-${id}`)} reload={reload} />)}</ul>
            {g.total > g.items.length && (asked ? <button type="button" onClick={next} className={SECONDARY}>Voir la suite</button> : <Link to={`${HERE}&quoi=${idOf(g)}`} className="inline-block py-1 text-xs text-primary-light hover:underline">{`Voir les ${g.total}`}</Link>)}
          </section>
        ))}
        {!groups.length && <div className="rounded-2xl border border-overlay/6 bg-surface-card px-6 py-10 text-center text-sm text-ink-3"><CircleCheckBig size={20} className="mx-auto mb-2 text-emerald-400" aria-hidden="true" /><p>Rien n'attend. Les dates surveillées et les champs obligatoires vides s'affichent ici.</p></div>}
      </>}
    </div>
  );
}

// Above the list: what waits, in one line
export function AttentionStrip({ types, turn }) {
  const [data, setData] = useState(null);
  useEffect(() => { let live = true; api.get('/objects/attention').then(r => { if (live) setData(r.data); }).catch(() => {}); return () => { live = false; }; }, [turn]);
  const typeOf = g => types.find(t => t.id === g.typeId), groups = (data?.groups || []).filter(typeOf);
  if (!groups.length) return null;
  return (
    <section aria-label="À traiter" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-amber-500/25 bg-amber-500/5 px-4 py-3">
      <Link to={HERE} className="inline-flex items-center gap-2 text-sm font-semibold text-ink-1 hover:text-primary-light"><AlertTriangle size={16} className="text-amber-400" aria-hidden="true" /><span>{`${data.total} point(s) à traiter`}</span></Link>
      <ul className="flex min-w-0 flex-wrap gap-1.5">
        {groups.slice(0, 6).map(g => <li key={idOf(g)} className="min-w-0"><Link to={`${HERE}&quoi=${idOf(g)}`} className="inline-flex min-w-0 items-center gap-1.5 rounded-lg border border-overlay/8 bg-surface-card px-2.5 py-1.5 text-xs text-ink-2 hover:text-ink-1 hover:border-overlay/20"><span className="min-w-0 wrap-anywhere"><Name g={g} type={typeOf(g)} /></span> <span className="font-semibold tabular-nums text-ink-1">{g.total}</span></Link></li>)}
      </ul>
    </section>
  );
}

// On the page of an object: what waits there
export function Waits({ type, object: o }) {
  const list = type.fields.flatMap(f => (f.required && f.type !== 'checkbox' && [undefined, null].includes(o.fields[f.key]) ? [{ f }] : Number.isInteger(f.watch) && o.fields[f.key] && o.fields[f.key] <= inDays(f.watch) ? [{ f, on: o.fields[f.key] }] : []));
  if (!list.length) return null;
  return (
    <section aria-label="À traiter" className="rounded-2xl border border-amber-500/25 bg-amber-500/5 px-4 py-3">
      <ul className="space-y-1 text-xs text-ink-1">{list.map(({ f, on }) => <li key={f.key} className="flex items-baseline gap-2"><AlertTriangle size={12} className={`shrink-0 self-center ${on && on < inDays(0) ? 'text-red-400' : 'text-amber-400'}`} aria-hidden="true" /><span className="min-w-0"><span translate="no" className="font-medium">{f.label}</span> : {on ? <When on={on} /> : <span>champ obligatoire vide</span>}</span></li>)}</ul>
    </section>
  );
}
