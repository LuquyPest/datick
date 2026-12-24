import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Pencil, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import MessageForm from '../../components/MessageForm';
import { useSSE } from '../../hooks/useSSE';
import { ask } from '../../utils/ask';
import { fmtDate } from '../../utils/format';

// v20: the messages of this ticket that leave later, above the reply box: nobody answers twice. One line
// each; the text opens on demand. refreshKey: one was just added
const ICON = 'tap p-1.5 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6';
export default function ScheduledStrip({ ticketId, refreshKey }) {
  const [list, setList] = useState([]), [form, setForm] = useState(null);
  const load = useCallback(() => api.get('/messages', { params: { ticket_id: ticketId, state: 'pending' } }).then(r => setList(Array.isArray(r.data) ? r.data.filter(m => Number(m.ticket_id) === Number(ticketId)) : [])).catch(() => {}), [ticketId]);
  useEffect(() => { load(); }, [load, refreshKey]);
  useSSE({ note: d => { if (d.ticketId === ticketId && d.note.source === 'scheduled') load(); } });
  const cancel = async m => {
    if (!await ask('Annuler ce message programmé ?')) return;
    try { await api.delete(`/messages/${m.id}`); toast.success('Message annulé'); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    load();
  };
  if (!list.length) return null;
  return (
    <section aria-label="Messages programmés" className="shrink-0 px-4 sm:px-5 py-2 border-t border-overlay/6">
      {form && <MessageForm message={form} onClose={() => setForm(null)} onSaved={load} />}
      <ul className="space-y-1">
        {list.map(m => (
          <li key={m.id} className="flex items-start gap-2 text-xs text-ink-2">
            <CalendarClock size={13} className="mt-1.5 shrink-0 text-primary-light" aria-hidden="true" />
            <details className="flex-1 min-w-0 py-1">
              <summary className="cursor-pointer"><span>{`Partira le ${fmtDate(m.send_at, { dateStyle: 'medium', timeStyle: 'short' })}`}</span><span translate="no" className="text-ink-3">{` · ${m.sender_tag}`}</span></summary>
              <p translate="no" className="mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap wrap-anywhere text-ink-1">{m.content}</p>
            </details>
            {m.editable && <>
              <button type="button" onClick={() => setForm(m)} aria-label="Modifier ce message" title="Modifier" className={ICON}><Pencil size={13} /></button>
              <button type="button" onClick={() => cancel(m)} aria-label="Annuler ce message" title="Annuler" className={`${ICON} hover:text-red-400`}><Trash2 size={13} /></button>
            </>}
          </li>
        ))}
      </ul>
    </section>
  );
}
