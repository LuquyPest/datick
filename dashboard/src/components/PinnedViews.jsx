import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Bookmark } from 'lucide-react';
import api from '../api';
import { useViewCounts } from '../hooks/useViewCounts';

// v12: the ticket views pinned by the person (Tickets → a view → pin), with their live counters.
export default function PinnedViews({ onNavigate }) {
  const [views, setViews] = useState([]);
  const { pathname, search } = useLocation();
  const load = () => api.get('/ticket-views/pinned').then(r => setViews(Array.isArray(r.data) ? r.data : [])).catch(() => setViews([]));
  useEffect(() => { load(); }, []);
  // Pinned or unpinned from the Tickets page
  useEffect(() => { const h = () => load(); window.addEventListener('datick:view-pins', h); return () => window.removeEventListener('datick:view-pins', h); }, []);
  const filters = useMemo(() => Object.fromEntries(views.map(v => [String(v.id), v.filters])), [views]);
  const counts = useViewCounts(filters);
  if (!views.length) return null;
  const current = pathname === '/tickets' ? new URLSearchParams(search).get('view') : null;
  return (
    <div className="pt-2" aria-label="Vues épinglées" role="group">
      {views.map(v => {
        const active = current === String(v.id);
        const n = counts[String(v.id)];
        return (
          <NavLink key={v.id} to={`/tickets?view=${v.id}`} onClick={onNavigate}
            className={`group flex items-center gap-2.5 px-3 py-1.5 rounded-xl text-[13px] transition-colors ${active ? 'bg-primary/10 text-ink-1' : 'text-ink-3 hover:text-ink-2 hover:bg-overlay/4'}`}>
            <Bookmark size={13} aria-hidden="true" className={`shrink-0 ${active ? 'text-primary-light' : 'text-ink-4'}`} />
            <span className="truncate flex-1" translate="no">{v.name}</span>
            {typeof n === 'number' && <span className="ml-auto shrink-0 text-[10px] tabular-nums text-ink-3">{n > 999 ? '999+' : n}</span>}
          </NavLink>
        );
      })}
    </div>
  );
}
