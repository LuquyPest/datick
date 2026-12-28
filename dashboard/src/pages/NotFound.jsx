import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { SearchX, Home, Search } from 'lucide-react';

// v21.5.1: an address the dashboard does not have. It used to leave the page empty
export default function NotFound() {
  const { pathname } = useLocation();
  const btn = 'inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-semibold transition-colors';
  return (
    <div className="flex flex-col items-center justify-center min-h-[60dvh] p-6 sm:p-12 gap-4 text-center">
      <SearchX size={32} aria-hidden="true" className="text-ink-3" />
      <h1 className="text-xl font-bold text-ink-1">Page introuvable</h1>
      <p className="text-sm text-ink-2 max-w-md">Rien n'existe à cette adresse. Le lien est peut-être incomplet, ou la page a changé de place.</p>
      <code translate="no" className="max-w-full break-all rounded-lg border border-overlay/8 bg-surface px-2.5 py-1 text-xs text-ink-2">{pathname}</code>
      <div className="flex flex-wrap justify-center gap-2">
        <Link to="/" className={`${btn} border-primary bg-primary text-white hover:bg-primary-light`}><Home size={14} aria-hidden="true" /> Aller à l'accueil</Link>
        <Link to="/search" className={`${btn} border-overlay/8 bg-surface text-ink-1 hover:bg-surface-hover`}><Search size={14} aria-hidden="true" /> Rechercher</Link>
      </div>
    </div>
  );
}
