import React from 'react';
import { Link } from 'react-router-dom';
import { Smile, Star } from 'lucide-react';
import { uiLocale } from '../i18n';

// v22.2 (conception/v22-satisfaction.md): what the pages « Satisfaction » share, the words first
export const TODO = '/satisfaction/a-traiter?etat=attente';
export const STATES = { new: ['À traiter', 'bg-amber-500/12 text-amber-400'], taken: ['Confiée', 'bg-sky-500/10 text-sky-400'], contacted: ['Client recontacté', 'bg-emerald-500/10 text-emerald-400'], done: ['Traitée', 'bg-emerald-500/10 text-emerald-400'] };
export const TYPES = { rating: 'Note sur 5', yesno: 'Oui / non', text: 'Texte', nps: 'NPS (0 à 10 : recommanderiez-vous ?)', ces: 'CES (1 à 7 : facilité)' };
export const DELAYS = [[0, 'à la fermeture'], [60, '1 h après'], [240, '4 h après'], [1440, '1 jour après'], [4320, '3 jours après'], [10080, '1 semaine après']];
export const num = (v, digits = 1) => (v === null || v === undefined ? '—' : Number(v).toLocaleString(uiLocale(), { maximumFractionDigits: digits }));

export const StateOf = ({ state }) => <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${STATES[state]?.[1] || ''}`}>{STATES[state]?.[0] || '—'}</span>;
export function Rating({ value, size = 12 }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className="inline-flex" aria-hidden="true">{[1, 2, 3, 4, 5].map(i => <Star key={i} size={size} className={i <= value ? 'text-amber-400 fill-amber-400' : 'text-ink-4'} />)}</span><span className="tabular-nums text-ink-1">{`${value} / 5`}</span></span>
  );
}
// What was answered to one question, in words
export function Answer({ type, value }) {
  if (value === null || value === undefined || value === '') return <span className="text-ink-3">Sans réponse</span>;
  if (type === 'rating') return <Rating value={value} />;
  if (type === 'yesno') return <span>{value ? 'Oui' : 'Non'}</span>;
  if (type === 'nps') return <span className="tabular-nums">{`${value} / 10`}</span>;
  if (type === 'ces') return <span className="tabular-nums">{`${value} / 7`}</span>;
  return <span translate="no" className="whitespace-pre-wrap wrap-anywhere">{value}</span>;
}

export function SatisfactionHeader({ here, reads, children }) {
  const tabs = [['/satisfaction', 'Vue d\'ensemble'], ...(reads ? [['/satisfaction/reponses', 'Réponses'], ['/satisfaction/a-traiter', 'Notes basses', TODO]] : []), ['/satisfaction/enquete', 'Enquête']];
  return (
    <>
      <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-bold text-ink-1 flex items-center gap-2 mr-auto"><Smile size={20} className="text-primary-light" aria-hidden="true" /><span>Satisfaction</span></h1>{children}</div>
      <nav aria-label="Parties de la satisfaction" className="flex flex-wrap gap-1 border-b border-overlay/8">
        {tabs.map(([path, label, to]) => <Link key={path} to={to || path} aria-current={here === path ? 'page' : undefined} className={`px-3 py-2 text-sm border-b-2 -mb-px ${here === path ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>{label}</Link>)}
      </nav>
    </>
  );
}
