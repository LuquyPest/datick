import React from 'react';
import { INPUT } from '../ObjectPicker';
import { STATUS_LABELS } from './words';

// v23.3: the state a published incident gives to each service it touches — proposed, never imposed.
//   list    [{ id, name, status (shown now), hold (given by this incident), others: [{ title, status }] }]
//   value   { id: state } · '' leaves the service as it is · end: the incident ends, what is left behind
const GIVEN = ['operational', 'degraded', 'partial_outage', 'major_outage'];
export const proposed = (list, end = false) => Object.fromEntries(list.map(c => [c.id, end ? 'operational' : c.hold || '']));
export const statesBody = value => Object.fromEntries(Object.entries(value).filter(([, v]) => v));
export default function TouchedStates({ list, value, onChange, end = false }) {
  if (!list.length) return null;
  return (
    <fieldset className="space-y-1.5 text-xs">
      <legend className="mb-1 font-medium text-ink-2">{end ? 'État des services après l\'incident' : 'État des services sur la page de statut'}</legend>
      {list.map(c => (
        <div key={c.id} className="space-y-0.5">
          <label className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="min-w-32 flex-1 text-ink-1 wrap-anywhere" translate="no">{c.name}</span>
            <select value={value[c.id] || ''} onChange={e => onChange({ ...value, [c.id]: e.target.value })} className={`${INPUT} w-44!`}>
              {(!end || !value[c.id]) && <option value="">Laisser tel quel</option>}{GIVEN.map(k => <option key={k} value={k}>{STATUS_LABELS[k]}</option>)}
            </select></label>
          {c.others?.map(o => <p key={`${o.type}${o.id}`} className="text-ink-3 wrap-anywhere"><span>Aussi touché par</span> <span translate="no">{o.title}</span> : <span>{STATUS_LABELS[o.status]}</span></p>)}
        </div>
      ))}
    </fieldset>
  );
}
