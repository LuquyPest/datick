import React from 'react';
import { Link } from 'react-router-dom';
import { Coins } from 'lucide-react';
import { uiLocale } from '../i18n';

// Amounts and words shared by the pages of the costs (v21.4). Amounts are in cents
export const money = (c, cur) => new Intl.NumberFormat(uiLocale(), { style: 'currency', currency: cur || 'EUR' }).format((c || 0) / 100);
export const span = s => { const m = Math.round((s || 0) / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`; };
// « 12,50 » or « 12.50 » → 1250; '' → null; anything else → NaN, never zero without a word
export const readAmount = v => { const s = String(v ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); if (!s) return null; const n = Math.round(Number(s) * 100); return /^\d+(\.\d{0,2})?$/.test(s) && n <= 100000000 ? n : NaN; };
export const writeAmount = c => (c === null || c === undefined ? '' : (c / 100).toFixed(2));
export const SOURCES = { user: 'Taux de la personne', team: 'Taux de l\'équipe du ticket', space: 'Taux de l\'espace', none: 'Aucun taux' };

export function CostHeader({ here, children }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-bold text-ink-1 flex items-center gap-2 mr-auto"><Coins size={20} className="text-primary-light" aria-hidden="true" /><span>Coûts</span></h1>{children}</div>
      <nav aria-label="Parties des coûts" className="flex flex-wrap gap-1 border-b border-overlay/8">
        {[['/couts', 'Rapport'], ['/couts/taux', 'Taux']].map(([to, label]) => <Link key={to} to={to} aria-current={here === to ? 'page' : undefined} className={`px-3 py-2 text-sm border-b-2 -mb-px ${here === to ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>{label}</Link>)}
      </nav>
    </>
  );
}
