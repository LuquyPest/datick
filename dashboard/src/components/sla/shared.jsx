import React, { useEffect, useState } from 'react';
import api from '../../api';
import { CHOICES } from '../rules/shared';

// v19.0: shared by the pages « SLA et horaires » (Réglages): the words, a duration, a choice of several
export const FIELD = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary';
export const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
export const PILL = 'inline-block px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap';
export const TH = 'px-4 py-2 text-left text-[11px] font-semibold text-ink-3', TD = 'sm:px-4 sm:py-3 text-xs text-ink-2 align-middle';
export const OBJECTIVE = { tto: 'Prise en charge', nrt: 'Prochaine réponse', ttr: 'Résolution', ola: 'Délai interne', status: 'Délai du statut' };
export const STATE = { ok: ['Dans les temps', 'bg-emerald-500/10 text-emerald-400'], met: ['Tenu', 'bg-emerald-500/10 text-emerald-400'], warning: ['Bientôt dépassé', 'bg-amber-500/10 text-amber-400'],
  breached: ['Dépassé', 'bg-red-500/10 text-red-400'], missed: ['Dépassé', 'bg-red-500/10 text-red-400'], paused: ['En pause', 'bg-sky-500/10 text-sky-400'] };
export const StateOf = ({ state }) => <span className={`${PILL} ${STATE[state]?.[1] || ''}`}>{STATE[state]?.[0] || '—'}</span>;
// The three delays of an objective, in the order a ticket meets them
export const TIMES = [['ttoMinutes', 'Prise en charge', 'tto'], ['nrtMinutes', 'Prochaine réponse', 'nrt'], ['ttrMinutes', 'Résolution', 'ttr']];
export const CRITERIA = [['priorities', 'Priorités'], ['types', 'Types'], ['channels', 'Canaux'], ['organizations', 'Organisations'], ['subjects', 'Sujets']];
export const EMPTY_C = { priorities: [], types: [], subjects: [], channels: [], organizations: [] };
const FIXED = { priorities: CHOICES.priority, types: CHOICES.type, channels: CHOICES.channel };
export const short = min => { const h = Math.floor(min / 60), m = min % 60; return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' '); };
export const pct = r => (r === null || r === undefined ? '—' : `${String(r).replace('.', ',')} %`);
export const rateCls = r => (r === null || r === undefined ? 'text-ink-3' : r >= 95 ? 'text-emerald-400' : r >= 80 ? 'text-amber-400' : 'text-red-400');

// What can be chosen: subjects, teams, staff, organisations, calendars. Empty until read
export function useSlaContext() {
  const [ctx, setCtx] = useState({ ready: false, subjects: [], teams: [], staff: [], orgs: [], calendars: [], spaceCalendarId: null });
  useEffect(() => {
    let live = true;
    const get = (url, pick) => api.get(url).then(r => pick(r.data)).catch(() => ({}));
    const list = d => (Array.isArray(d) ? d : []);
    Promise.all([get('/teams/options', d => ({ subjects: list(d?.subjects) })), get('/teams', d => ({ teams: list(d) })), get('/tickets/staff', d => ({ staff: list(d) })), get('/organizations', d => ({ orgs: list(d) })),
      get('/calendars', d => ({ calendars: list(d?.calendars), spaceCalendarId: d?.spaceCalendarId || null }))]).then(parts => { if (live) setCtx(c => Object.assign({}, c, ...parts, { ready: true })); });
    return () => { live = false; };
  }, []);
  return ctx;
}

export function Duration({ value, onChange, label, of = '', hideLabel = false }) {
  const h = value ? Math.floor(value / 60) : '', m = value ? value % 60 : '';
  const set = (hh, mm) => { const total = (parseInt(hh) || 0) * 60 + (parseInt(mm) || 0); onChange(total > 0 ? total : null); };
  return (
    <span className="inline-flex items-center gap-1 text-xs text-ink-3">{!hideLabel && <span>{label}</span>}
      <input type="number" min={0} max={8760} value={h} onChange={e => set(e.target.value, m)} aria-label={of ? `${of} — ${label} : heures` : `${label} : heures`} className={`${FIELD} ${hideLabel ? 'w-14' : 'w-16'}`} /> h
      <input type="number" min={0} max={59} value={m} onChange={e => set(h, e.target.value)} aria-label={of ? `${of} — ${label} : minutes` : `${label} : minutes`} className={`${FIELD} w-14`} /> min
    </span>
  );
}

// Several choices, none = all. own: written by the space, never translated
export function Chips({ label, options, value, onChange, own = false }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-xs text-ink-3"><span>{label}</span>{!value.length && <>{' · '}<span>tous</span></>}</legend>
      <div className="flex flex-wrap gap-1">
        {options.map(([v, l]) => (
          <button key={v} type="button" translate={own ? 'no' : undefined} aria-pressed={value.includes(v)} onClick={() => onChange(value.includes(v) ? value.filter(x => x !== v) : [...value, v])}
            className={`px-2 py-1 rounded-md text-[11px] border wrap-anywhere text-left ${value.includes(v) ? 'bg-primary/15 text-primary-light border-primary/40' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{l}</button>
        ))}
      </div>
    </fieldset>
  );
}

// The criteria of an objective, in words. orgs: to name them
export function Criteria({ conditions, orgs, empty = 'Tous les tickets' }) {
  const c = { ...EMPTY_C, ...conditions }, parts = CRITERIA.filter(([f]) => c[f].length);
  if (!parts.length) return <span>{empty}</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {parts.map(([f, l]) => (
        <span key={f} className="rounded-md bg-overlay/6 px-1.5 py-0.5"><span>{l}</span>{' : '}<Values field={f} values={c[f]} orgs={orgs} /></span>
      ))}
    </span>
  );
}
export function Values({ field, values, orgs = [] }) {
  const fixed = FIXED[field];
  if (!fixed) return <span translate="no" className="wrap-anywhere">{values.map(v => (field === 'organizations' ? orgs.find(o => o.id === v)?.name || `#${v}` : v)).join(', ')}</span>;
  return values.map((v, i) => <React.Fragment key={v}>{i > 0 && ', '}<span>{fixed.find(o => o[0] === v)?.[1] || v}</span></React.Fragment>);
}
export const Delays = ({ p }) => TIMES.filter(([f]) => p[f]).map(([f, l]) => <span key={f} className="whitespace-nowrap"><span>{l}</span>{' '}<strong className="text-ink-1 font-semibold">{short(p[f])}</strong></span>);

// A part of what is written, read on the left; pressed, its fields open on the right (as in rules/RuleForm.jsx)
export function Part({ id, kind, icon: Icon, open, onOpen, badge, children }) {
  return (
    <button type="button" aria-pressed={open === id} onClick={() => onOpen(id)}
      className={`w-full text-left flex items-start gap-3 rounded-2xl border bg-surface-card p-4 ${open === id ? 'border-primary/60 ring-1 ring-primary/40' : 'border-overlay/6 hover:border-overlay/20'}`}>
      <Icon size={17} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" />
      <span className="flex-1 min-w-0"><span className="block text-[11px] font-semibold text-ink-3">{kind}</span>{' '}<span className="block mt-0.5 text-sm text-ink-1 wrap-anywhere">{children}</span></span>
      {badge}
    </button>
  );
}
export const TODO = <span className="shrink-0 text-[11px] font-medium text-amber-400">À compléter</span>;
