import React, { useEffect, useState } from 'react';
import { Pin } from 'lucide-react';
import api from '../api';

// v12: the tickets I pinned (fiche ticket → « Épingler »), on top of the ticket list. Personal.
export default function PinnedTickets({ onOpen, refreshKey }) {
  const [list, setList] = useState([]);
  useEffect(() => { api.get('/tickets/pinned').then(r => setList(Array.isArray(r.data) ? r.data : [])).catch(() => setList([])); }, [refreshKey]);
  if (!list.length) return null;
  return (
    <nav aria-label="Tickets épinglés" className="flex items-center gap-2 flex-wrap">
      <span className="flex items-center gap-1 text-[11px] text-ink-4"><Pin size={11} aria-hidden="true" />Épinglés</span>
      {list.map(t => (
        <button key={t.id} type="button" onClick={() => onOpen(t.id)}
          className={`flex items-center gap-1.5 max-w-[16rem] px-2.5 py-1 rounded-lg text-xs border border-overlay/[0.07] bg-surface hover:border-overlay/12 hover:text-ink-1 ${t.status === 'open' ? 'text-ink-2' : 'text-ink-4'}`}>
          <span className="tabular-nums shrink-0">{`#${t.id}`}</span>
          {t.subject && <span className="truncate" translate="no">{t.subject}</span>}
        </button>
      ))}
    </nav>
  );
}
