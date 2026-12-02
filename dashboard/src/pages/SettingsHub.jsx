import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Navigate, useNavigate, useParams } from 'react-router-dom';
import { Search, ExternalLink, Loader2, Settings as SettingsIcon } from 'lucide-react';
import { useAuth } from '../App';
import ErrorBoundary from '../components/ErrorBoundary';
import { CATEGORIES, Settings, searchPages, visiblePages } from '../settings/registry';
import { isDirty, onDirty, setDirty } from './settings/dirty';

// Réglages (v10, conception/v10.md §3.3): one screen for every setting — a sidebar by category, a
// search, and one page per subject with the same header everywhere. The pages are the existing
// ones (a tab of Settings, or a page of its own): nothing changes in what they save.
export default function SettingsHub() {
  const { user } = useAuth();
  const { pageId } = useParams();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const searchRef = useRef(null);
  // v11: a page with unsaved changes is marked, and leaving it asks first
  const [dirty, setDirtyState] = useState(isDirty());
  useEffect(() => onDirty(setDirtyState), []);
  const leave = e => {
    if (!isDirty()) return;
    if (window.confirm('Des modifications de cette page ne sont pas enregistrées. Les abandonner ?')) setDirty(false);
    else e.preventDefault();
  };
  const pages = useMemo(() => visiblePages(user), [user]);
  const shown = useMemo(() => searchPages(pages, query), [pages, query]);
  const current = pages.find(p => p.id === pageId);
  if (!pages.length) return <Navigate to="/" replace />;
  if (!current || current.href) return <Navigate to={`/reglages/${pages.find(p => !p.href)?.id || pages[0].id}`} replace />;
  const category = CATEGORIES.find(c => c.id === current.category);

  const onSearchKey = e => {
    if (e.key === 'Enter' && shown[0]) {
      e.preventDefault();
      if (shown[0].href) window.location.href = shown[0].href; else navigate(`/reglages/${shown[0].id}`);
      setQuery('');
    }
    if (e.key === 'Escape') setQuery('');
  };

  return (
    <div className="flex flex-col md:flex-row min-h-full">
      <nav aria-label="Réglages" className="md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-overlay/6 p-4 space-y-4 md:sticky md:top-0 md:h-screen md:overflow-y-auto">
        <h1 className="text-lg font-bold text-ink-1 inline-flex items-center gap-2"><SettingsIcon size={18} aria-hidden="true" />Réglages</h1>
        <label className="relative block">
          <span className="sr-only">Rechercher un réglage</span>
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-4" aria-hidden="true" />
          <input ref={searchRef} type="search" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={onSearchKey} placeholder="Rechercher un réglage…"
            className="w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg pl-8 pr-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary" />
        </label>
        {query && shown.length === 0 && <p className="text-xs text-ink-4">Aucun réglage ne correspond.</p>}
        {CATEGORIES.map(c => {
          const items = shown.filter(p => p.category === c.id);
          if (!items.length) return null;
          return (
            <div key={c.id}>
              <p className="text-[10px] font-bold text-ink-4 uppercase tracking-[0.12em] mb-1.5">{c.label}</p>
              <ul className="space-y-0.5">
                {items.map(p => (
                  <li key={p.id}>
                    {p.href ? (
                      <a href={p.href} onClick={leave} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-sm text-ink-2 hover:text-ink-1 hover:bg-overlay/4">
                        <span>{p.label}</span><ExternalLink size={12} className="text-ink-4" aria-hidden="true" />
                      </a>
                    ) : (
                      <NavLink to={`/reglages/${p.id}`} onClick={e => { leave(e); if (!e.defaultPrevented) setQuery(''); }}
                        className={({ isActive }) => `flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-sm ${isActive ? 'bg-primary/10 text-primary-light font-medium' : 'text-ink-2 hover:text-ink-1 hover:bg-overlay/4'}`}>
                        <span>{p.label}</span>
                        {dirty && p.id === current.id && <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" title="Non enregistré" aria-label="Non enregistré" role="img" />}
                      </NavLink>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>

      <main className="flex-1 min-w-0 p-4 md:p-6 space-y-5 max-w-5xl" aria-labelledby="settings-page-title">
        <header className="space-y-1 border-b border-overlay/6 pb-4">
          <p className="text-xs text-ink-4"><span>Réglages</span> › <span>{category?.label}</span></p>
          <h2 id="settings-page-title" className="text-xl font-bold text-ink-1">{current.label}</h2>
          <p className="text-sm text-ink-3">{current.description}</p>
        </header>
        <ErrorBoundary key={current.id}>
          <Suspense fallback={<div className="flex items-center gap-2 text-ink-3 text-sm"><Loader2 size={14} className="animate-spin" aria-hidden="true" />Chargement…</div>}>
            {current.tab ? <Settings only={current.tab} /> : <div className="settings-embedded"><current.page /></div>}
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
}
