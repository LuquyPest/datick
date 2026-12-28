import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Search, ExternalLink, Loader2, Settings as SettingsIcon, ChevronDown, ChevronRight, LayoutGrid, ArrowRight, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../App';
import api from '../api';
import ErrorBoundary from '../components/ErrorBoundary';
import { CATEGORIES, TONES, Settings, searchPages, visiblePages } from '../settings/registry';
import { waitingOf } from '../settings/attention';
import Waiting from '../components/Waiting';
import { isDirty, onDirty, setDirty } from './settings/dirty';
import { LEAVE } from '../hooks/useLeaveGuard';
import { ask } from '../utils/ask';

// Réglages (v10, conception/v10.md §3.3; v12: plus simple). A home page with every family of
// settings as a tile; then, on a page, a menu by family that opens one family at a time, the page's
// title and purpose, and a summary of its blocks. The pages are the same as before: nothing changes
// in what they save.

function Tile({ icon: Icon, tone, size = 'md' }) {
  const box = size === 'lg' ? 'w-11 h-11 rounded-xl' : size === 'sm' ? 'w-6 h-6 rounded-md' : 'w-8 h-8 rounded-lg';
  const px = size === 'lg' ? 22 : size === 'sm' ? 14 : 17;
  return <span className={`${box} ${TONES[tone] || TONES.ink} inline-flex items-center justify-center shrink-0`} aria-hidden="true">{Icon && <Icon size={px} />}</span>;
}

// A page of the list: inside the dashboard, or (Instance) a page of its own
function PageLink({ p, onClick, className, children }) {
  if (p.href) return <a href={p.href} onClick={onClick} className={className}>{children}<ExternalLink size={12} className="text-ink-4 ml-auto shrink-0" aria-hidden="true" /></a>;
  return <Link to={`/reglages/${p.id}`} onClick={onClick} className={className}>{children}</Link>;
}

// The blocks of the page being shown (its <section data-settings-block>), for « Sur cette page »
function useBlocks(ref, key) {
  const [blocks, setBlocks] = useState([]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const read = () => {
      const found = [...el.querySelectorAll('section[data-settings-block]')].map(s => ({ id: s.id, title: s.getAttribute('data-settings-block') }));
      setBlocks(b => (JSON.stringify(b) === JSON.stringify(found) ? b : found));
    };
    read();
    const obs = new MutationObserver(read);
    obs.observe(el, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [ref, key]);
  return blocks;
}

function SetupProgress() {
  const [s, setS] = useState(null);
  useEffect(() => { api.get('/config/setup-status').then(r => setS(r.data)).catch(() => setS(null)); }, []);
  if (!s || !s.total || s.done >= s.total) return null;
  const pct = Math.round(s.done / s.total * 100);
  return (
    <Link to="/reglages/mise-en-route" className="flex flex-wrap items-center gap-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/6 p-4 hover:bg-emerald-500/10 transition-colors">
      <Tile icon={CATEGORIES.find(c => c.id === 'demarrer').icon} tone="emerald" size="lg" />
      <span className="flex-1 min-w-48">
        <span className="block text-sm font-semibold text-ink-1">Mise en route</span>
        <span className="block text-sm text-ink-3">{`${s.done} sur ${s.total}`}</span>
        <span className="mt-2 block h-1.5 rounded-full bg-overlay/8 overflow-hidden" role="progressbar" aria-label="Mise en route" aria-valuemin={0} aria-valuemax={s.total} aria-valuenow={s.done}>
          <span className="block h-full bg-emerald-400" style={{ width: `${pct}%` }} />
        </span>
      </span>
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-400">Voir ce qu'il reste<ArrowRight size={15} aria-hidden="true" /></span>
    </Link>
  );
}

// v22.0: what deserves a look, over every page. Its line has its place from the start; the list opens on demand
function ToLookAt() {
  const [items, setItems] = useState(null), [open, setOpen] = useState(false);
  useEffect(() => { api.get('/config/attention').then(r => setItems(r.data.items || [])).catch(() => setItems(false)); }, []);
  const { list, words } = waitingOf(items || []);
  const line = 'flex min-h-14 w-full flex-wrap items-center gap-3 rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3 text-left text-sm';
  if (!list.length) {
    return (
      <p role="status" className={`${line} text-ink-3`}>
        {items && <CheckCircle2 size={17} className="text-emerald-400" aria-hidden="true" />}<span>{items ? 'Les réglages n\'attendent rien de toi.' : items === false ? 'Vérification impossible pour l\'instant.' : 'Vérification des réglages…'}</span>
      </p>
    );
  }
  return (
    <section aria-label="À regarder" className="space-y-2">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-controls="a-regarder" className={`${line} hover:bg-overlay/3`}>
        <AlertTriangle size={17} className="shrink-0 text-amber-400" aria-hidden="true" /><span className="min-w-0 flex-1 font-medium text-ink-1">{`${list.length} réglage(s) à regarder`}</span>
        <ChevronDown size={17} className={`text-ink-3 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && <div id="a-regarder"><Waiting items={list} words={words} /></div>}
    </section>
  );
}

// v23.5: pages gathered in « Données personnelles »; their old addresses lead to the part, with the rest of the query
const MOVED = { membres: 'personne', registre: 'registre', cloture: 'conservation' };
function movedTo(pageId, params) {
  if (!MOVED[pageId] || (pageId === 'cloture' && params.get('partie') !== 'retention')) return null;
  const n = new URLSearchParams(params);
  n.set('partie', MOVED[pageId]);
  return `/reglages/donnees-personnelles?${n}`;
}

export default function SettingsHub() {
  const { user } = useAuth();
  const { pageId } = useParams(), [params] = useSearchParams();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const mainRef = useRef(null);
  // v11: a page with unsaved changes is marked, and leaving it asks first
  const [dirty, setDirtyState] = useState(isDirty());
  useEffect(() => onDirty(setDirtyState), []);
  const leave = e => {
    if (!isDirty()) return;
    e.preventDefault();
    const link = e.currentTarget;
    ask(LEAVE, 'Abandonner').then(yes => { if (yes) { setDirty(false); link.click(); } });
  };
  const pages = useMemo(() => visiblePages(user), [user]);
  const shown = useMemo(() => searchPages(pages, query), [pages, query]);
  const current = pageId ? pages.find(p => p.id === pageId) : null;
  const families = CATEGORIES.filter(c => pages.some(p => p.category === c.id));
  // The menu opens the family of the page shown; the others open on demand
  const [open, setOpen] = useState(() => new Set(current ? [current.category] : []));
  useEffect(() => { if (current) setOpen(o => (o.has(current.category) ? o : new Set([...o, current.category]))); }, [current]);
  const blocks = useBlocks(mainRef, current?.id);
  const [menu, setMenu] = useState(false);
  useEffect(() => setMenu(false), [pageId]);

  if (!pages.length) return <Navigate to="/" replace />;
  const moved = movedTo(pageId, params);
  if (moved) return <Navigate to={moved} replace />;
  if (pageId && (!current || current.href)) return <Navigate to="/reglages" replace />;
  const category = current && CATEGORIES.find(c => c.id === current.category);

  const go = p => { if (p.href) window.location.href = p.href; else navigate(`/reglages/${p.id}`); setQuery(''); };
  const onSearchKey = e => {
    if (e.key === 'Enter' && shown[0]) { e.preventDefault(); go(shown[0]); }
    if (e.key === 'Escape') setQuery('');
  };
  const searchBox = (big = false) => (
    <label className="relative block">
      <span className="sr-only">Rechercher un réglage</span>
      <Search size={big ? 18 : 14} className={`absolute top-1/2 -translate-y-1/2 text-ink-4 ${big ? 'left-4' : 'left-3'}`} aria-hidden="true" />
      <input type="search" value={query} onChange={e => setQuery(e.target.value)} onKeyDown={onSearchKey} placeholder="Rechercher un réglage…"
        className={`w-full bg-surface border border-overlay/10 text-ink-1 placeholder-ink-4 focus:outline-hidden focus:border-primary ${big ? 'rounded-xl pl-11 pr-4 py-3 text-base' : 'rounded-lg pl-9 pr-3 py-2 text-sm'}`} />
    </label>
  );
  const results = (
    <ul className="space-y-2" aria-label="Résultats">
      {shown.map(p => {
        const c = CATEGORIES.find(x => x.id === p.category);
        return (
          <li key={p.id}>
            <PageLink p={p} onClick={e => { leave(e); if (!e.defaultPrevented) setQuery(''); }} className="flex items-center gap-3 rounded-xl border border-overlay/6 bg-surface-card px-4 py-3 hover:border-primary/40 hover:bg-overlay/3 transition-colors">
              <Tile icon={p.icon} tone={c?.tone} />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-ink-1">{p.label}</span>
                <span className="block text-xs text-ink-3">{c?.label}</span>
              </span>
            </PageLink>
          </li>
        );
      })}
      {shown.length === 0 && <li className="text-sm text-ink-3">Aucun réglage ne correspond.</li>}
    </ul>
  );

  // ── Home: every family as a tile ──
  if (!current) {
    return (
      <main className="p-4 md:p-8 space-y-6 max-w-6xl" aria-labelledby="settings-home-title">
        <header className="space-y-2">
          <h1 id="settings-home-title" className="text-2xl font-bold text-ink-1 inline-flex items-center gap-2.5"><SettingsIcon size={22} aria-hidden="true" />Réglages</h1>
          <p className="text-sm text-ink-3">Choisis ce que tu veux régler, ou cherche-le.</p>
        </header>
        <div className="max-w-2xl">{searchBox(true)}</div>
        {query ? results : (
          <>
            {user?.role === 'fondateur' && <><SetupProgress /><ToLookAt /></>}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {families.map(c => (
                <section key={c.id} aria-labelledby={`famille-${c.id}`} className="rounded-2xl border border-overlay/6 bg-surface-card p-5 flex flex-col gap-4">
                  <div className="flex items-start gap-3">
                    <Tile icon={c.icon} tone={c.tone} size="lg" />
                    <div className="min-w-0">
                      <h2 id={`famille-${c.id}`} className="text-base font-semibold text-ink-1">{c.label}</h2>
                      <p className="text-sm text-ink-3">{c.description}</p>
                    </div>
                  </div>
                  <ul className="space-y-0.5 -mx-2">
                    {pages.filter(p => p.category === c.id).map(p => (
                      <li key={p.id}>
                        <PageLink p={p} className="flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm text-ink-2 hover:text-ink-1 hover:bg-overlay/4">
                          <Tile icon={p.icon} tone={c.tone} size="sm" />
                          <span>{p.label}</span>
                        </PageLink>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
      </main>
    );
  }

  // ── v18.0: the automations; v19.0: the time limits, v20.1: the member space. One place with its tabs instead of the menu of the settings ──
  if (category.tabs) {
    return (
      <main ref={mainRef} className="p-4 md:p-6 space-y-5 max-w-6xl" aria-labelledby="settings-page-title">
        <header className="space-y-3">
          <nav aria-label="Fil d'Ariane" className="text-xs text-ink-4">
            <Link to="/reglages" onClick={leave} className="hover:text-ink-1 underline-offset-2 hover:underline">Réglages</Link>
            <span aria-hidden="true"> › </span><span>{category.label}</span>
          </nav>
          <div>
            <h1 id="settings-page-title" className="text-xl font-bold text-ink-1"><span>{category.label}</span><span className="sr-only">{' : '}</span><span className="sr-only">{current.label}</span></h1>
            <p className="text-sm text-ink-3">{current.description}</p>
          </div>
          <nav aria-label={category.label} className="flex flex-wrap gap-x-1 border-b border-overlay/8">
            {pages.filter(p => p.category === category.id).map(p => (
              <NavLink key={p.id} to={`/reglages/${p.id}`} onClick={leave} className={({ isActive }) => `px-3 py-2.5 text-sm border-b-2 -mb-px ${isActive ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>{p.label}</NavLink>
            ))}
          </nav>
        </header>
        <ErrorBoundary key={current.id}>
          <Suspense fallback={<div className="flex items-center gap-2 text-ink-3 text-sm"><Loader2 size={14} className="animate-spin" aria-hidden="true" />Chargement…</div>}>
            <div className="settings-embedded"><current.page /></div>
          </Suspense>
        </ErrorBoundary>
      </main>
    );
  }

  // ── A page: the menu by family, then the page ──
  return (
    <div className="flex flex-col md:flex-row min-h-full">
      <nav aria-label="Réglages" className="md:w-72 shrink-0 border-b md:border-b-0 md:border-r border-overlay/6 p-4 space-y-3 md:sticky md:top-0 md:h-screen md:overflow-y-auto">
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/reglages" onClick={leave} className="flex flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-ink-2 hover:text-ink-1 hover:bg-overlay/4">
            <LayoutGrid size={16} aria-hidden="true" />Tous les réglages
          </Link>
          {/* v16.1: on a phone the page comes first, the menu on demand */}
          <button type="button" aria-expanded={menu} aria-controls="settings-menu" onClick={() => setMenu(m => !m)}
            className="md:hidden inline-flex items-center gap-1.5 rounded-lg border border-overlay/10 px-3 py-1.5 text-sm text-ink-2 hover:text-ink-1">
            Menu{menu ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
          </button>
        </div>
        <div id="settings-menu" className={`space-y-3 ${menu ? '' : 'hidden md:block'}`}>
        {searchBox()}
        {query ? results : (
          <ul className="space-y-1">
            {families.map(c => {
              const isOpen = open.has(c.id);
              const items = pages.filter(p => p.category === c.id);
              return (
                <li key={c.id}>
                  <button type="button" aria-expanded={isOpen} aria-controls={`menu-${c.id}`}
                    onClick={() => setOpen(o => { const n = new Set(o); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}
                    className={`w-full flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm text-left hover:bg-overlay/4 ${c.id === current.category ? 'text-ink-1 font-semibold' : 'text-ink-2'}`}>
                    <Tile icon={c.icon} tone={c.tone} />
                    <span className="flex-1 min-w-0 wrap-anywhere">{c.label}</span>
                    {isOpen ? <ChevronDown size={15} className="text-ink-4" aria-hidden="true" /> : <ChevronRight size={15} className="text-ink-4" aria-hidden="true" />}
                  </button>
                  <ul id={`menu-${c.id}`} hidden={!isOpen} className="mt-0.5 mb-2 ml-[1.35rem] pl-3 border-l border-overlay/8 space-y-0.5">
                    {items.map(p => (
                      <li key={p.id}>
                        {p.href ? (
                          <PageLink p={p} onClick={leave} className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-sm text-ink-2 hover:text-ink-1 hover:bg-overlay/4"><span>{p.label}</span></PageLink>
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
                </li>
              );
            })}
          </ul>
        )}
        </div>
      </nav>

      <main ref={mainRef} className="flex-1 min-w-0 p-4 md:p-6 space-y-5 max-w-5xl" aria-labelledby="settings-page-title">
        <header className="space-y-3 border-b border-overlay/6 pb-4">
          <nav aria-label="Fil d'Ariane" className="text-xs text-ink-4">
            <Link to="/reglages" onClick={leave} className="hover:text-ink-1 underline-offset-2 hover:underline">Réglages</Link>
            <span aria-hidden="true"> › </span><span>{category?.label}</span>
          </nav>
          <div className="flex items-start gap-3">
            <Tile icon={current.icon} tone={category?.tone} size="lg" />
            <div className="min-w-0">
              <h1 id="settings-page-title" className="text-xl font-bold text-ink-1">{current.label}</h1>
              <p className="text-sm text-ink-3">{current.description}</p>
            </div>
          </div>
          {blocks.length > 1 && (
            <nav aria-label="Sur cette page" className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-ink-4 mr-1">Sur cette page :</span>
              {blocks.map(b => (
                <a key={b.id} href={`#${b.id}`} onClick={e => { e.preventDefault(); const el = document.getElementById(b.id); el?.scrollIntoView({ behavior: 'smooth', block: 'start' }); el?.querySelector('h2')?.setAttribute('tabindex', '-1'); el?.querySelector('h2')?.focus({ preventScroll: true }); }}
                  className="px-2.5 py-1 rounded-full text-xs border border-overlay/10 text-ink-2 hover:text-ink-1 hover:border-primary/40 hover:bg-overlay/4">{b.title}</a>
              ))}
            </nav>
          )}
        </header>
        <ErrorBoundary key={current.id}>
          <Suspense fallback={<div className="flex items-center gap-2 text-ink-3 text-sm"><Loader2 size={14} className="animate-spin" aria-hidden="true" />Chargement…</div>}>
            {current.blocks ? <Settings blocks={current.blocks} name={current.id} /> : <div className="settings-embedded"><current.page /></div>}
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
}
