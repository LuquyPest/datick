import React from 'react';
import { Link } from 'react-router-dom';
import { fmtDate } from '../../utils/format';
import { shown } from './fields';

// What changed on an object, in words (v22.4): the server gives names, never numbers; what the reader may not
// see is told as changed, without its name
const BASE = { name: 'Nom', contact_id: 'Contact', organization_id: 'Organisation' };
export function Change({ type, name, change: c }) {
  if (name === 'ticket') return <><span>{c.linked ? 'Ticket relié' : 'Ticket détaché'}</span> <Link to={`/tickets/${c.id}`} translate="no" className="text-primary-light hover:underline wrap-anywhere">{`#${c.id} ${c.subject || ''}`}</Link></>;
  const f = type.fields.find(x => x.label === name), box = f?.type === 'checkbox';
  const label = BASE[name] ? <span className="text-ink-3">{BASE[name]}</span> : <span translate="no" className="text-ink-3">{name}</span>;
  if (c.hidden) return <>{label} <span>modifié</span></>;
  const val = x => (x === null || x === undefined ? '—' : box ? (x ? 'Oui' : 'Non') : shown(f, x));
  return <>{label} <span translate={box ? undefined : 'no'} className="wrap-anywhere">{val(c.before)}</span> → <span translate={box ? undefined : 'no'} className="wrap-anywhere">{val(c.after)}</span></>;
}
export default function History({ type, items }) {
  return (
    <ol className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5" aria-label="Historique de l'objet">
      {items.map((h, i) => (
        <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-2.5 text-xs text-ink-1">
          {h.changes?.created ? <span>Création</span> : <ul className="min-w-0 space-y-0.5">{Object.entries(h.changes || {}).map(([k, c]) => <li key={k}><Change type={type} name={k} change={c} /></li>)}</ul>}
          <span className="ml-auto text-ink-3"><span translate="no">{h.by}</span> · <time>{fmtDate(h.at)}</time></span>
        </li>
      ))}
    </ol>
  );
}
