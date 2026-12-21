import React, { useEffect, useState } from 'react';
import { NavLink, useNavigate, useParams } from 'react-router-dom';
import { X } from 'lucide-react';
import api from '../api';

// v12 (ROADMAP 1.14): the tickets kept open as tabs above the ticket page. The list is kept in the
// person's preferences (PUT /api/profile/ui-prefs { ticketTabs }) and so follows them from one
// device to another; 12 tabs at most, the oldest one goes first. A ticket that is no longer visible
// (restricted, in the trash) leaves the tabs by itself.
const MAX_TABS = 12;
const save = ids => api.put('/profile/ui-prefs', { ticketTabs: ids }).catch(() => {});

export default function TicketTabs() {
  const { id: routeId } = useParams();
  const current = Number(routeId) || 0;
  const navigate = useNavigate();
  const [tabs, setTabs] = useState([]); // [{ id, subject, status }]

  useEffect(() => {
    if (!current) return undefined;
    let live = true;
    api.get('/profile/ui-prefs').then(async r => {
      const stored = Array.isArray(r.data?.ticketTabs) ? r.data.ticketTabs.filter(n => Number.isInteger(n) && n > 0) : [];
      const ids = stored.includes(current) ? [...stored] : [...stored, current];
      while (ids.length > MAX_TABS) ids.splice(ids.findIndex(n => n !== current), 1); // the oldest other tab
      const { data } = await api.get('/tickets/brief', { params: { ids: ids.join(',') } });
      const seen = Array.isArray(data) ? data : [];
      const kept = ids.filter(n => seen.some(t => t.id === n));
      if (!live) return;
      setTabs(kept.map(n => seen.find(t => t.id === n)));
      if (kept.join() !== stored.join()) save(kept);
    }).catch(() => {});
    return () => { live = false; };
  }, [current]);

  const close = (e, t) => {
    e.preventDefault();
    e.stopPropagation();
    const i = tabs.findIndex(x => x.id === t.id);
    const next = tabs.filter(x => x.id !== t.id);
    setTabs(next);
    save(next.map(x => x.id));
    if (t.id === current) {
      const neighbour = next[i] || next[i - 1];
      navigate(neighbour ? `/tickets/${neighbour.id}` : '/tickets');
    }
  };

  if (tabs.length < 2) return null;
  return (
    <nav aria-label="Onglets de tickets" className="flex items-end gap-1 px-3 pt-2 border-b border-overlay/6 overflow-x-auto shrink-0">
      {tabs.map(t => {
        const active = t.id === current;
        return (
          <NavLink key={t.id} to={`/tickets/${t.id}`} aria-current={active ? 'page' : undefined}
            className={`group flex items-center gap-1.5 max-w-[14rem] pl-3 pr-1.5 py-1.5 rounded-t-lg text-xs border border-b-0 transition-colors
              ${active ? 'bg-surface-card text-ink-1 border-overlay/10' : 'text-ink-3 border-transparent hover:text-ink-1 hover:bg-overlay/4'}`}>
            <span className="tabular-nums shrink-0">{`#${t.id}`}</span>
            {t.status !== 'open' && <span className="sr-only">(fermé)</span>}
            {t.subject && <span className="truncate" translate="no">{t.subject}</span>}
            <button type="button" onClick={e => close(e, t)} aria-label={`Fermer l'onglet du ticket #${t.id}`}
              className="p-0.5 rounded-sm text-ink-4 hover:text-ink-1 hover:bg-overlay/8"><X size={11} /></button>
          </NavLink>
        );
      })}
    </nav>
  );
}
