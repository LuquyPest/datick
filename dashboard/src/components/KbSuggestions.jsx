import React, { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import api from '../api';

// Suggested articles of the knowledge base for a ticket (v11, utils/kbSuggest.js): a public one can
// be put in the reply as a link
export default function KbSuggestions({ ticketId, onInsert, panelClass }) {
  const [list, setList] = useState(null);
  useEffect(() => { api.get(`/tickets/${ticketId}/kb-suggestions`).then(r => setList(Array.isArray(r.data) ? r.data : [])).catch(() => setList([])); }, [ticketId]);
  if (!list?.length) return null;
  return (
    <div className={panelClass}>
      <p className="text-[10px] font-bold text-ink-4 uppercase tracking-[0.12em] mb-3">Articles suggérés</p>
      <ul className="space-y-2">
        {list.map(a => (
          <li key={a.id} className="text-xs">
            <a href={`/faq?article=${a.id}`} className="font-medium text-ink-1 hover:underline inline-flex items-start gap-1.5"><BookOpen size={12} className="mt-0.5 shrink-0" aria-hidden="true" />{a.question}</a>
            <p className="text-ink-4 mt-0.5 line-clamp-2">{a.excerpt}</p>
            {a.url && <button type="button" onClick={() => onInsert(a.url)} className="mt-1 text-primary-light hover:underline">Mettre le lien dans la réponse</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
