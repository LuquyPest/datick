import React from 'react';
import { PILL } from '../../components/sla/shared';
import { fmtDay } from '../../utils/format';

// The words and the drawings of the contracts (v23.4). A day of a contract is a day, not an instant
export const day = d => fmtDay(`${d}T12:00:00`);
export const STATE = { active: ['En cours', 'bg-emerald-500/10 text-emerald-400'], upcoming: ['À venir', 'bg-sky-500/10 text-sky-400'], ended: ['Terminé', 'bg-overlay/6 text-ink-3'] };
export const FLAG = { ending: ['Bientôt fini', 'bg-amber-500/10 text-amber-400'], low: ['Presque épuisé', 'bg-amber-500/10 text-amber-400'], over: ['Dépassé', 'bg-red-500/10 text-red-400'] };
export const Pills = ({ c }) => {
  const list = c.flags?.length ? c.flags.map(f => FLAG[f]).filter(Boolean) : [STATE[c.state]];
  return <span className="inline-flex flex-wrap gap-1">{list.map(([label, cls]) => <span key={label} className={`${PILL} ${cls}`}>{label}</span>)}</span>;
};
export const toneOf = c => (c.percent > 100 ? 'bg-red-500' : c.alertPercent > 0 && c.percent >= c.alertPercent ? 'bg-amber-500' : 'bg-emerald-500');
export const Bar = ({ c, className = 'h-1 w-24' }) => <span aria-hidden="true" className={`block overflow-hidden rounded-full bg-overlay/10 ${className}`}><span className={`block h-full ${toneOf(c)}`} style={{ width: `${Math.min(100, c.percent || 0)}%` }} /></span>;
