import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { X, Plus, Columns2, Search, LayoutGrid, Trash2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { panesOf, panesUrl, placeNextTo, announceDrag, TICKET_DRAG_TYPE } from '../utils/ticketPanes';
import { leftBehind } from '../utils/playQueue';
import { isUnread } from '../utils/ticketSeen';
import { fmtDate } from '../utils/format';

// v12 (ROADMAP 1.14): the tickets kept open as tabs above the ticket page. The list is kept in the
// person's preferences (PUT /api/profile/ui-prefs { ticketTabs }) and so follows them from one
// device to another; 12 tabs at most, the oldest one goes first. A ticket that is no longer visible
// (restricted, in the trash) leaves the tabs by itself.
// v12.1: the bar is always there, with « + » to find a ticket and open it; a tab is dragged onto a
// window to open its ticket side by side (pages/TicketWorkspace.jsx), or « Ouvrir à côté » without dragging.
// v12.2: a tab shows the state of its ticket (SLA exceeded or close, urgent), a badge when a message
// came since it was last looked at, and a preview on hover or focus; window layouts can be saved
// (PUT /api/profile/ui-prefs { ticketLayouts }, 10 at most) and opened again in one click.
const MAX_TABS = 12;
const MAX_LAYOUTS = 10;
const REFRESH_MS = 60000;
const save = ids => api.put('/profile/ui-prefs', { ticketTabs: ids }).catch(() => {});
const PRIORITY = { low: 'Faible', normal: 'Normale', urgent: 'Urgente' };
const SOURCE = { user: 'a écrit', reply: 'a répondu', scheduled: 'a répondu', discord: 'a écrit sur Discord', web: 'note interne' };

// What a tab tells at a glance: a dot of colour, with its words for screen readers
function tabSignal(t) {
  if (t.status !== 'open') return null;
  if (t.sla === 'breached') return { cls: 'bg-red-500', label: 'SLA dépassé' };
  if (t.sla === 'warning') return { cls: 'bg-amber-400', label: 'SLA bientôt dépassé' };
  if (t.priority === 'urgent') return { cls: 'bg-rose-400', label: 'Urgent' };
  return null;
}

// The preview of a tab: shown on hover or focus, stays while the pointer is on it, Escape hides it (WCAG 1.4.13)
function TabPreview({ t, rect, id, onEnter, onLeave }) {
  const signal = tabSignal(t);
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - 328));
  return (
    <div id={id} role="tooltip" onMouseEnter={onEnter} onMouseLeave={onLeave} style={{ left, top: rect.bottom + 6 }}
      className="fixed z-50 w-80 rounded-xl border border-overlay/10 bg-surface-elevated shadow-card p-3 space-y-2 text-xs">
      <p className="text-sm font-semibold text-ink-1 line-clamp-2" translate="no">{t.subject || 'Sans sujet'}</p>
      <p className="text-ink-3 flex flex-wrap gap-x-2 gap-y-0.5">
        <span className="tabular-nums">{`#${t.id}`}</span>
        <span>{t.status === 'open' ? 'Ouvert' : 'Fermé'}</span>
        {t.priority && <span><span>Priorité</span> <span>{PRIORITY[t.priority] || t.priority}</span></span>}
        {signal && <span className={t.sla === 'breached' ? 'text-red-400' : 'text-amber-400'}>{signal.label}</span>}
      </p>
      {t.owner_tag && <p className="text-ink-3 flex gap-1.5"><span>Demandeur</span><span className="text-ink-1 truncate" translate="no">{t.owner_tag}</span></p>}
      {t.last ? (
        <div className="rounded-lg bg-overlay/4 px-2.5 py-2 space-y-1">
          <p className="text-ink-4 flex flex-wrap gap-x-1"><span translate="no">{t.last.author_tag || '—'}</span><span>{SOURCE[t.last.source] || 'a écrit'}</span><span aria-hidden="true">·</span><span>{fmtDate(t.last.created_at)}</span></p>
          {t.last.excerpt
            ? <p className="text-ink-1 line-clamp-3 wrap-break-word" translate="no">{t.last.excerpt}</p>
            : <p className="text-ink-4 italic">{t.confidential ? 'Ticket confidentiel : aperçu masqué' : 'Message sans texte'}</p>}
        </div>
      ) : <p className="text-ink-4 italic">Aucun message</p>}
      <p className="hidden lg:block text-[11px] text-ink-4">Glisser sur la fiche pour l'ouvrir à côté</p>
    </div>
  );
}

// Saved layouts of windows: open one, save the current one under a name, remove one
function LayoutsMenu({ layouts, panes, onOpen, onSave, onRemove, onClose }) {
  const [name, setName] = useState('');
  const box = useRef(null);
  const input = useRef(null);
  useMenuClose(box, onClose);
  const taken = layouts.some(l => l.name.toLowerCase() === name.trim().toLowerCase());
  const submit = e => { e.preventDefault(); if (name.trim() && panes.length && !taken) { onSave(name.trim()); setName(''); input.current?.focus(); } };
  return (
    <div ref={box} role="dialog" aria-label="Dispositions enregistrées"
      className="absolute right-0 top-full mt-1 z-50 w-[min(22rem,90vw)] rounded-xl border border-overlay/10 bg-surface-elevated shadow-card p-2 space-y-2">
      <p className="px-1.5 pt-1 text-xs font-semibold text-ink-2">Dispositions enregistrées</p>
      {layouts.length === 0
        ? <p className="px-1.5 text-xs text-ink-4">Aucune pour l'instant. Ouvre des tickets côte à côte, puis enregistre la disposition.</p>
        : (
          <ul className="space-y-0.5">
            {layouts.map(l => (
              <li key={l.name} className="flex items-center gap-1 rounded-lg hover:bg-overlay/5">
                <button type="button" onClick={() => onOpen(l)} className="flex-1 min-w-0 flex items-center gap-2 px-2.5 py-2 text-left">
                  <span className="text-sm text-ink-1 truncate" translate="no">{l.name}</span>
                  <span className="text-xs text-ink-4 tabular-nums shrink-0">{l.ids.map(n => `#${n}`).join(' ')}</span>
                </button>
                <button type="button" onClick={() => onRemove(l)} aria-label={`Supprimer la disposition « ${l.name} »`} title="Supprimer"
                  className="min-w-7 min-h-7 inline-flex items-center justify-center rounded-md text-ink-4 hover:text-red-400 hover:bg-overlay/8 mr-1">
                  <Trash2 size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
      <form onSubmit={submit} className="flex items-center gap-1.5 border-t border-overlay/8 pt-2">
        <input ref={input} value={name} onChange={e => setName(e.target.value)} maxLength={40} placeholder="Nom, par ex. Matin" aria-label="Nom de la disposition"
          className="flex-1 min-w-0 bg-surface border border-overlay/10 rounded-lg px-2.5 py-1.5 text-xs text-ink-1 placeholder-ink-4 focus:outline-hidden focus:border-primary/50" />
        <button type="submit" disabled={!name.trim() || !panes.length || taken || layouts.length >= MAX_LAYOUTS}
          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white hover:bg-primary-light disabled:opacity-40">Enregistrer celle-ci</button>
      </form>
      {taken && <p className="px-1.5 text-[11px] text-amber-400">Ce nom est déjà pris.</p>}
      {layouts.length >= MAX_LAYOUTS && <p className="px-1.5 text-[11px] text-ink-4">{`${MAX_LAYOUTS} dispositions au plus : supprime-en une pour en ajouter.`}</p>}
    </div>
  );
}

// A menu of the bar closes on a click outside it and on Escape; Escape is captured first so that it
// closes the menu and nothing else (the ticket page would go back to the list), wherever the focus is
function useMenuClose(box, onClose) {
  useEffect(() => {
    const away = e => { if (box.current && !box.current.contains(e.target)) onClose(); };
    const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    document.addEventListener('mousedown', away);
    window.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', away); window.removeEventListener('keydown', esc, true); };
  }, [box, onClose]);
}

// « + »: a search among the tickets (number, subject, requester), then open or open side by side
function TicketPicker({ onOpen, onSide, onClose }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const box = useRef(null);
  useMenuClose(box, onClose);

  useEffect(() => {
    const text = q.trim().replace(/^#/, '');
    let live = true;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const byNumber = /^\d+$/.test(text) ? (await api.get('/tickets/brief', { params: { ids: text } })).data : [];
        const { data } = await api.get('/tickets', { params: { subject: /^\d+$/.test(text) ? '' : text, page: 1 } });
        const list = [...(Array.isArray(byNumber) ? byNumber : []), ...(data?.tickets || [])];
        if (live) setResults(list.filter((t2, i) => list.findIndex(x => x.id === t2.id) === i).slice(0, 8));
      } catch { if (live) setResults([]); }
      finally { if (live) setLoading(false); }
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q]);

  return (
    <div ref={box} role="dialog" aria-label="Ouvrir un ticket"
      className="absolute left-0 top-full mt-1 z-50 w-[min(26rem,90vw)] rounded-xl border border-overlay/10 bg-surface-elevated shadow-card p-2">
      <label className="flex items-center gap-2 rounded-lg border border-overlay/10 bg-surface px-2.5 focus-within:border-primary/50">
        <Search size={14} className="text-ink-4 shrink-0" aria-hidden="true" />
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="N°, sujet ou demandeur…" aria-label="Chercher un ticket"
          onKeyDown={e => { if (e.key === 'Enter' && results[0]) onOpen(results[0]); }}
          className="flex-1 min-w-0 bg-transparent py-2 text-sm text-ink-1 placeholder-ink-4 focus:outline-hidden" />
      </label>
      <ul className="mt-1.5 max-h-80 overflow-y-auto" aria-busy={loading}>
        {results.map(t => (
          <li key={t.id} className="flex items-center gap-1 rounded-lg hover:bg-overlay/5">
            <button type="button" onClick={() => onOpen(t)} className="flex-1 min-w-0 flex items-center gap-2 px-2.5 py-2 text-left">
              <span className="text-xs text-ink-4 tabular-nums shrink-0">{`#${t.id}`}</span>
              <span className="text-sm text-ink-1 truncate" translate="no">{t.subject || 'Sans sujet'}</span>
              {t.owner_tag && <span className="text-xs text-ink-4 truncate shrink-0 max-w-[8rem]" translate="no">{t.owner_tag}</span>}
            </button>
            <button type="button" onClick={() => onSide(t)} aria-label={`Ouvrir #${t.id} à côté`} title="Ouvrir à côté"
              className="hidden lg:inline-flex min-w-7 min-h-7 items-center justify-center rounded-md text-ink-3 hover:text-ink-1 hover:bg-overlay/8 mr-1">
              <Columns2 size={14} />
            </button>
          </li>
        ))}
        {!loading && results.length === 0 && <li className="px-2.5 py-3 text-xs text-ink-4">Aucun ticket trouvé</li>}
      </ul>
    </div>
  );
}

export default function TicketTabs() {
  const { id: routeId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const panes = panesOf(routeId, location.search);
  const paneKey = panes.join();
  const [tabs, setTabs] = useState([]); // [{ id, subject, status }]
  const [picking, setPicking] = useState(false);
  const [layouts, setLayouts] = useState([]);
  const [arranging, setArranging] = useState(false);
  const [peek, setPeek] = useState(null); // { id, rect }
  const peekTimer = useRef(null);
  const closePicker = useCallback(() => setPicking(false), []);
  const closeLayouts = useCallback(() => setArranging(false), []);

  // The tickets on screen are among the tabs
  useEffect(() => {
    const shown = paneKey.split(',').map(Number).filter(Boolean);
    if (!shown.length) return undefined;
    let live = true;
    api.get('/profile/ui-prefs').then(async r => {
      const stored = Array.isArray(r.data?.ticketTabs) ? r.data.ticketTabs.filter(n => Number.isInteger(n) && n > 0) : [];
      if (live) setLayouts(Array.isArray(r.data?.ticketLayouts) ? r.data.ticketLayouts : []);
      const gone = leftBehind(); // v15.2: a list handled one after the other does not push out the tabs
      const open = stored.filter(n => shown.includes(n) || !gone.includes(n));
      const ids = [...open, ...shown.filter(n => !open.includes(n))];
      while (ids.length > MAX_TABS) ids.splice(ids.findIndex(n => !shown.includes(n)), 1); // the oldest tab not on screen
      const { data } = await api.get('/tickets/brief', { params: { ids: ids.join(',') } });
      const seen = Array.isArray(data) ? data : [];
      const kept = ids.filter(n => seen.some(t => t.id === n));
      if (!live) return;
      setTabs(kept.map(n => seen.find(t => t.id === n)));
      if (kept.join() !== stored.join()) save(kept);
    }).catch(() => {});
    return () => { live = false; };
  }, [paneKey]);

  // The state of the tabs (SLA, new messages) is refreshed every minute and when the page comes back
  const tabKey = tabs.map(t => t.id).join();
  const refresh = useCallback(() => {
    if (!tabKey || document.hidden) return;
    api.get('/tickets/brief', { params: { ids: tabKey } }).then(({ data }) => {
      if (!Array.isArray(data)) return;
      setTabs(list => list.map(t => data.find(x => x.id === t.id) || t));
    }).catch(() => {});
  }, [tabKey]);
  useEffect(() => {
    const t = setInterval(refresh, REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', refresh); };
  }, [refresh]);

  // Preview: after a short wait on hover, at once on focus; a short delay before hiding lets the pointer reach it
  const showPeek = (t, el, delay) => {
    clearTimeout(peekTimer.current);
    peekTimer.current = setTimeout(() => setPeek({ id: t.id, rect: el.getBoundingClientRect() }), delay);
  };
  const hidePeek = (delay = 150) => { clearTimeout(peekTimer.current); peekTimer.current = setTimeout(() => setPeek(null), delay); };
  useEffect(() => {
    if (!peek) return undefined;
    // captured first: Escape hides the preview and nothing else (the ticket page would go back to the list)
    const esc = e => { if (e.key === 'Escape') { e.stopPropagation(); setPeek(null); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [peek]);
  useEffect(() => () => clearTimeout(peekTimer.current), []);

  const saveLayouts = list => {
    setLayouts(list);
    api.put('/profile/ui-prefs', { ticketLayouts: list }).catch(err => toast.error(err.response?.data?.error || 'Erreur'));
  };

  const go = list => navigate(panesUrl(list, location.search));
  // A tab not on screen takes the place of the first window; one on screen stays where it is
  const show = t => (panes.includes(t.id) ? panesUrl(panes, location.search) : panesUrl([t.id, ...panes.slice(1).filter(x => x !== t.id)], location.search));
  const side = t => go(placeNextTo(panes, panes[panes.length - 1], t.id));

  const close = (e, t) => {
    e.preventDefault();
    e.stopPropagation();
    const i = tabs.findIndex(x => x.id === t.id);
    const next = tabs.filter(x => x.id !== t.id);
    setTabs(next);
    save(next.map(x => x.id));
    if (panes.includes(t.id)) {
      const left = panes.filter(x => x !== t.id);
      const neighbour = next[i] || next[i - 1];
      go(left.length ? left : neighbour ? [neighbour.id] : []);
    }
  };

  const open = t => { setPicking(false); navigate(show(t)); };

  return (
    <nav aria-label="Onglets de tickets" className="flex items-end gap-1 pl-14 lg:pl-3 pr-3 pt-2 border-b border-overlay/6 shrink-0">
      <div data-scroll-x className="flex items-end gap-1 overflow-x-auto min-w-0">
        {tabs.map(t => {
          const onScreen = panes.includes(t.id);
          const active = t.id === panes[0] || (panes.length > 1 && onScreen);
          const signal = tabSignal(t);
          const fresh = !onScreen && t.status === 'open' && isUnread(t.id, t.last_message_at);
          return (
            <Link key={t.id} to={show(t)} aria-current={onScreen ? 'page' : undefined} draggable
              aria-describedby={peek?.id === t.id ? `apercu-onglet-${t.id}` : undefined}
              onDragStart={e => { setPeek(null); e.dataTransfer.setData(TICKET_DRAG_TYPE, String(t.id)); e.dataTransfer.effectAllowed = 'copyMove'; announceDrag(true); }}
              onDragEnd={() => announceDrag(false)}
              onMouseEnter={e => showPeek(t, e.currentTarget, 450)} onMouseLeave={() => hidePeek()}
              onFocus={e => { if (e.target === e.currentTarget) showPeek(t, e.currentTarget, 0); }} onBlur={() => hidePeek(0)}
              className={`group relative flex items-center gap-1.5 max-w-[15rem] pl-3 pr-1 py-1.5 rounded-t-lg text-xs border border-b-0 transition-colors shrink-0
                ${active ? 'bg-surface-card text-ink-1 border-overlay/10' : 'text-ink-3 border-transparent hover:text-ink-1 hover:bg-overlay/4'}`}>
              {onScreen && panes.length > 1 && <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-hidden="true" />}
              {signal && <span className={`w-2 h-2 rounded-full shrink-0 ${signal.cls}`} aria-hidden="true" />}
              <span className="tabular-nums shrink-0">{`#${t.id}`}</span>
              {signal && <span className="sr-only">{signal.label}</span>}
              {t.status !== 'open' && <span className="sr-only">(fermé)</span>}
              {t.subject && <span className="truncate" translate="no">{t.subject}</span>}
              {fresh && <span className="shrink-0 px-1.5 rounded-full bg-primary text-white text-[10px] font-semibold leading-4"><span aria-hidden="true">Nouveau</span><span className="sr-only">Nouveau message</span></span>}
              {!onScreen && (
                <button type="button" onClick={e => { e.preventDefault(); e.stopPropagation(); side(t); }} aria-label={`Ouvrir le ticket #${t.id} à côté`} title="Ouvrir à côté"
                  className="tap hidden lg:inline-flex rounded-sm text-ink-4 hover:text-ink-1 hover:bg-overlay/8 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"><Columns2 size={12} /></button>
              )}
              <button type="button" onClick={e => close(e, t)} aria-label={`Fermer l'onglet du ticket #${t.id}`}
                className="tap rounded-sm text-ink-4 hover:text-ink-1 hover:bg-overlay/8"><X size={11} /></button>
            </Link>
          );
        })}
      </div>
      <div className="relative shrink-0 pb-1 flex items-center gap-0.5">
        <button type="button" onClick={() => setPicking(v => !v)} aria-expanded={picking} aria-haspopup="dialog" aria-label="Ouvrir un ticket" title="Ouvrir un ticket"
          className="min-w-7 min-h-7 inline-flex items-center justify-center rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6">
          <Plus size={15} />
        </button>
        {picking && <TicketPicker onOpen={open} onSide={t => { setPicking(false); side(t); }} onClose={closePicker} />}
      </div>
      <div className="relative shrink-0 pb-1 ml-auto">
        <button type="button" onClick={() => setArranging(v => !v)} aria-expanded={arranging} aria-haspopup="dialog" aria-label="Dispositions" title="Dispositions enregistrées"
          className="min-w-7 min-h-7 inline-flex items-center justify-center rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6">
          <LayoutGrid size={15} />
        </button>
        {arranging && (
          <LayoutsMenu layouts={layouts} panes={panes} onClose={closeLayouts}
            onOpen={l => { setArranging(false); go(l.ids); }}
            onSave={name => saveLayouts([...layouts, { name, ids: panes }])}
            onRemove={l => saveLayouts(layouts.filter(x => x.name !== l.name))} />
        )}
      </div>
      {peek && tabs.some(t => t.id === peek.id) && (
        <TabPreview t={tabs.find(t => t.id === peek.id)} rect={peek.rect} id={`apercu-onglet-${peek.id}`}
          onEnter={() => clearTimeout(peekTimer.current)} onLeave={() => hidePeek()} />
      )}
    </nav>
  );
}
