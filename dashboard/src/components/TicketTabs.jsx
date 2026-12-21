import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { X, Plus, Columns2, Search } from 'lucide-react';
import api from '../api';
import { panesOf, panesUrl, placeNextTo, announceDrag, TICKET_DRAG_TYPE } from '../utils/ticketPanes';

// v12 (ROADMAP 1.14): the tickets kept open as tabs above the ticket page. The list is kept in the
// person's preferences (PUT /api/profile/ui-prefs { ticketTabs }) and so follows them from one
// device to another; 12 tabs at most, the oldest one goes first. A ticket that is no longer visible
// (restricted, in the trash) leaves the tabs by itself.
// v12.1: the bar is always there, with « + » to find a ticket and open it; a tab is dragged onto a
// window to open its ticket side by side (pages/TicketWorkspace.jsx), or « Ouvrir à côté » without dragging.
const MAX_TABS = 12;
const save = ids => api.put('/profile/ui-prefs', { ticketTabs: ids }).catch(() => {});

// « + »: a search among the tickets (number, subject, requester), then open or open side by side
function TicketPicker({ onOpen, onSide, onClose }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    const away = e => { if (box.current && !box.current.contains(e.target)) onClose(); };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [onClose]);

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
    <div ref={box} role="dialog" aria-label="Ouvrir un ticket" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }}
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

  // The tickets on screen are among the tabs
  useEffect(() => {
    const shown = paneKey.split(',').map(Number).filter(Boolean);
    if (!shown.length) return undefined;
    let live = true;
    api.get('/profile/ui-prefs').then(async r => {
      const stored = Array.isArray(r.data?.ticketTabs) ? r.data.ticketTabs.filter(n => Number.isInteger(n) && n > 0) : [];
      const ids = [...stored, ...shown.filter(n => !stored.includes(n))];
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
      <div className="flex items-end gap-1 overflow-x-auto min-w-0">
        {tabs.map(t => {
          const onScreen = panes.includes(t.id);
          const active = t.id === panes[0] || (panes.length > 1 && onScreen);
          return (
            <Link key={t.id} to={show(t)} aria-current={onScreen ? 'page' : undefined} draggable
              onDragStart={e => { e.dataTransfer.setData(TICKET_DRAG_TYPE, String(t.id)); e.dataTransfer.effectAllowed = 'copyMove'; announceDrag(true); }}
              onDragEnd={() => announceDrag(false)}
              title="Glisser sur la fiche pour l'ouvrir à côté"
              className={`group flex items-center gap-1.5 max-w-[15rem] pl-3 pr-1 py-1.5 rounded-t-lg text-xs border border-b-0 transition-colors shrink-0
                ${active ? 'bg-surface-card text-ink-1 border-overlay/10' : 'text-ink-3 border-transparent hover:text-ink-1 hover:bg-overlay/4'}`}>
              {onScreen && panes.length > 1 && <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-hidden="true" />}
              <span className="tabular-nums shrink-0">{`#${t.id}`}</span>
              {t.status !== 'open' && <span className="sr-only">(fermé)</span>}
              {t.subject && <span className="truncate" translate="no">{t.subject}</span>}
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
      <div className="relative shrink-0 pb-1">
        <button type="button" onClick={() => setPicking(v => !v)} aria-expanded={picking} aria-haspopup="dialog" aria-label="Ouvrir un ticket" title="Ouvrir un ticket"
          className="min-w-7 min-h-7 inline-flex items-center justify-center rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6">
          <Plus size={15} />
        </button>
        {picking && <TicketPicker onOpen={open} onSide={t => { setPicking(false); side(t); }} onClose={() => setPicking(false)} />}
      </div>
    </nav>
  );
}
