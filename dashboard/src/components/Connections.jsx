import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Check, ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import api from '../api';
import { fmtDate } from '../utils/format';
import { KINDS, RESULTS, STATES, WHAT, trouble } from '../utils/integrations';
import { PRIMARY } from './RecordPage';

// The connections of a settings page (v20.3, conception/v20-integrations.md): one line each with its real
// state; opened, its steps one at a time, then its last exchanges. ?branchement= and ?etape= name what is open.
const PILL = 'inline-block px-2 py-0.5 rounded-full text-[11px] font-medium';
export const StateBadge = ({ state }) => (STATES[state] ? <span className={`${PILL} ${STATES[state][1]}`}>{STATES[state][0]}</span> : null);
export const KindName = ({ kind, name }) => (name ? <span translate="no">{name}</span> : <span translate={KINDS[kind]?.brand ? 'no' : undefined}>{KINDS[kind]?.name || kind}</span>);
export function useParam(key) {
  const [params, setParams] = useSearchParams();
  const set = useCallback((v, also = {}) => setParams(p => { const n = new URLSearchParams(p); for (const [k, x] of Object.entries({ [key]: v, ...also })) if (x) n.set(k, x); else n.delete(k); return n; }, { replace: true }), [key, setParams]);
  return [params.get(key) || '', set];
}

// The states, as the overview says them: byId.telegram, byId['monitoring:3']; read again after a change
export function useIntegrations() {
  const [byId, setById] = useState({});
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(t => t + 1), []);
  useEffect(() => { let on = true; api.get('/integrations').then(r => on && setById(Object.fromEntries((r.data.integrations || []).map(x => [x.id, x])))).catch(() => null); return () => { on = false; }; }, [tick]);
  return { byId, reload, tick };
}

export function Exchange({ r }) {
  const why = trouble({ problem: r.reason ? { reason: r.reason } : null });
  return (
    <>
      <span>{WHAT[r.what] || r.what}</span>{r.label && r.what === 'event' && <> <code translate="no" className="text-[11px] text-ink-3">{r.label}</code></>}
      {r.times > 1 && <> <span className="text-ink-3">{`${r.times} fois`}</span></>}
      {why && <>{' : '}<span>{why.title}</span></>}
    </>
  );
}
function LastExchanges({ id, tick }) {
  const [rows, setRows] = useState(null);
  useEffect(() => { let on = true; api.get('/integrations/exchanges', { params: { connector: id, limit: 5 } }).then(r => on && setRows(r.data.rows || [])).catch(() => on && setRows([])); return () => { on = false; }; }, [id, tick]);
  if (!rows) return null;
  return (
    <section aria-label="Derniers échanges" className="space-y-2">
      <div className="flex flex-wrap items-center gap-2"><h4 className="text-xs font-semibold text-ink-2 flex-1">Derniers échanges</h4>
        {rows.length > 0 && <Link to={`/reglages/echanges?connector=${encodeURIComponent(id)}`} className="text-xs text-primary-light hover:underline inline-flex items-center gap-1">Tout voir<ArrowRight size={12} aria-hidden="true" /></Link>}</div>
      {!rows.length ? <p className="text-xs text-ink-3">Aucun échange dans les 30 derniers jours.</p> : (
        <ul className="divide-y divide-overlay/5 rounded-xl border border-overlay/8">
          {rows.map(r => (
            <li key={r.id} className="px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
              <time className="text-ink-3 tabular-nums">{fmtDate(r.at)}</time>
              <span className="flex-1 min-w-32"><Exchange r={r} />{r.ticketId && <> <Link to={`/tickets/${r.ticketId}`} className="text-primary-light underline">{`#${r.ticketId}`}</Link></>}</span>
              <span className={`${PILL} ${RESULTS[r.result]?.[1]}`}>{RESULTS[r.result]?.[0]}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
// What does not work and how to repair it, above the steps
export function Trouble({ x }) {
  const t = x && trouble(x);
  const [, setStep] = useParam('etape');
  if (!t) return null;
  return (
    <div className={`flex flex-wrap items-start gap-3 rounded-xl border px-3 py-2.5 text-xs ${x.state === 'failed' ? 'border-red-500/25 bg-red-500/5' : 'border-amber-500/25 bg-amber-500/5'}`}>
      <AlertTriangle size={15} className={`shrink-0 mt-0.5 ${x.state === 'failed' ? 'text-red-400' : 'text-amber-400'}`} aria-hidden="true" />
      <div className="flex-1 min-w-40 text-ink-2"><p className="font-semibold text-ink-1"><span>{t.title}</span>{t.at && <>{' · '}<time className="font-normal">{fmtDate(t.at)}</time></>}</p><p>{t.fix}</p></div>
      {t.step && <button type="button" onClick={() => setStep(t.step)} className="text-primary-light hover:underline min-h-6">Ouvrir cette étape</button>}
    </div>
  );
}
export function ConnectionBody({ x, id, tick, children }) {
  return <div className="space-y-4"><Trouble x={x} />{children}<LastExchanges id={id} tick={tick} /></div>;
}
// A page with a single connection: its state on top, no line to open
export function OneConnection({ id, integrations, children }) {
  const x = integrations.byId[id];
  return (
    <div className="space-y-4">
      {x && <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3"><StateBadge state={x.state} />{x.okAt && <span>{`Dernier échange réussi : ${fmtDate(x.okAt)}`}</span>}</p>}
      <ConnectionBody x={x} id={id} tick={integrations.tick}>{children}</ConnectionBody>
    </div>
  );
}

// items: [{ id (of the overview), key (in the address), kind, name, hint, body }]. A line closed keeps its body
// mounted, hidden: what was typed is still there.
export function Connections({ items, integrations, label }) {
  const [open, setOpen] = useParam('branchement');
  const seen = useRef(new Set());
  if (open) seen.current.add(open);
  return (
    <ul aria-label={label} className="space-y-2">
      {items.map(({ id, key = id, kind = id, name = null, hint, body }) => {
        const x = integrations.byId[id], on = open === key, Icon = KINDS[kind].icon, panel = `branchement-${key}`;
        return (
          <li key={key} className={`rounded-2xl border ${on ? 'border-overlay/15' : 'border-overlay/6'} bg-surface-card`}>
            <h3><button type="button" aria-expanded={on} aria-controls={panel} onClick={() => setOpen(on ? '' : key, { etape: '' })} className="w-full flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left rounded-2xl hover:bg-overlay/3">
              <Icon size={17} className="shrink-0 text-primary-light" aria-hidden="true" />
              <span className="flex-1 min-w-32"><span className="block text-sm font-semibold text-ink-1 wrap-anywhere"><KindName kind={kind} name={name} /></span>{hint && <span className="block text-xs text-ink-3">{hint}</span>}</span>
              {x && <StateBadge state={x.state} />}
              {on ? <ChevronDown size={15} className="text-ink-4" aria-hidden="true" /> : <ChevronRight size={15} className="text-ink-4" aria-hidden="true" />}
            </button></h3>
            <div id={panel} hidden={!on} className="border-t border-overlay/6 p-4">{seen.current.has(key) && <ConnectionBody x={x} id={id} tick={integrations.tick}>{typeof body === 'function' ? body(on) : body}</ConnectionBody>}</div>
          </li>
        );
      })}
    </ul>
  );
}

// steps: [{ id, title, done, hint, body }], one open. Numbered: a path, whose first step not done is open
// until another is chosen; a step just done opens the next one. A step opened once keeps what was typed. Else: subjects, all closed at first.
export function Steps({ steps, numbered = true, label, active = true }) {
  const [wanted, setWanted] = useParam('etape');
  const ref = useRef(null);
  const [shut, setShut] = useState(false);
  const next = numbered && !shut ? steps.find(s => !s.done && !s.optional)?.id : null;
  const mine = active && steps.some(s => s.id === wanted) ? wanted : null;
  const open = mine || (!numbered || (active && wanted) ? null : next);
  const done = steps.filter(s => s.done).map(s => s.id).join();
  const before = useRef(done), was = useRef(open), used = useRef(false), seen = useRef(new Set()), jump = useRef(false);
  if (open) seen.current.add(open);
  useEffect(() => {
    const had = before.current ? before.current.split(',') : [], now = done ? done.split(',') : [], last = was.current;
    before.current = done;
    // Nobody has touched it yet: it is not finished now, the page only learns that it was (v23.4)
    if (!used.current || !numbered || !active || !last || had.includes(last) || !now.includes(last)) return;
    setShut(false); if (mine) setWanted('');
    jump.current = true;
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps
  // Come by a link that names its step (« Réparer »): brought on the screen, whatever is above
  useEffect(() => { if (mine) ref.current?.querySelector(`[aria-controls="etape-${mine}"]`)?.scrollIntoView({ block: 'center' }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The keyboard follows once the next step is open: the address may change a moment after the save
  useEffect(() => {
    if (jump.current && open && open !== was.current) { jump.current = false; ref.current?.querySelector('button[aria-expanded="true"]')?.focus(); }
    was.current = open;
  });
  const Tag = numbered ? 'ol' : 'ul';
  return (
    <Tag ref={ref} aria-label={label} onClickCapture={() => { used.current = true; }} className="rounded-xl border border-overlay/8 divide-y divide-overlay/6">
      {steps.map((s, i) => {
        const on = open === s.id;
        return (
          <li key={s.id}>
            <h4><button type="button" aria-expanded={on} aria-controls={`etape-${s.id}`} onClick={() => { setShut(on); setWanted(on ? '' : s.id); }} className="w-full flex items-center gap-3 px-3 py-2.5 text-left hover:bg-overlay/3 rounded-xl">
              {numbered && <span aria-hidden="true" className={`w-6 h-6 rounded-full shrink-0 inline-flex items-center justify-center text-xs font-semibold ${s.done ? 'bg-emerald-500/12 text-emerald-400' : on ? 'bg-primary text-white' : 'bg-overlay/6 text-ink-2'}`}>{s.done ? <Check size={13} /> : i + 1}</span>}
              <span className="flex-1 min-w-0"><span className="block text-sm text-ink-1 font-medium">{s.title}</span>{s.hint && <span className="block text-xs text-ink-3 wrap-anywhere">{s.hint}</span>}</span>
              {numbered && (s.done || s.optional) && <span className="text-[11px] text-ink-3">{s.done ? 'Fait' : 'Facultatif'}</span>}
              {on ? <ChevronDown size={14} className="text-ink-4 shrink-0" aria-hidden="true" /> : <ChevronRight size={14} className="text-ink-4 shrink-0" aria-hidden="true" />}
            </button></h4>
            <div id={`etape-${s.id}`} hidden={!on} className="px-3 pb-4 pt-1 space-y-3">{seen.current.has(s.id) && s.body}</div>
          </li>
        );
      })}
    </Tag>
  );
}

// The button that saves a step, and what is not saved yet
export function SaveStep({ busy, dirty, disabled, onClick, label = 'Enregistrer', children }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type={onClick ? 'button' : 'submit'} onClick={onClick} disabled={busy || disabled} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}{label}</button>
      {children}
      {dirty && <span role="status" className="text-xs text-amber-400">Modifications non enregistrées</span>}
    </div>
  );
}
