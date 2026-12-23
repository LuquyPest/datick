import React, { useEffect, useRef, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Kanban as KanbanIcon, RefreshCw, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useSSE } from '../hooks/useSSE';
import SlaBadge from '../components/SlaBadge';
import { useStages, STAGE_CLS } from '../hooks/useStages';

// Columns follow the ticket statuses of the space (built-in and custom, Paramètres → Tickets), then the
// closed tickets. The server counts and sorts them (GET /tickets/board): a ticket whose custom status was
// deleted stands under « Ouvert ».
const CLOSED = { key: 'closed', label: 'Fermés', color: 'slate' };

const PRIO_COLOR = {
  low:    'bg-sky-500/10 text-sky-400 border border-sky-500/20',
  normal: 'bg-amber-500/10 text-amber-400 border border-amber-500/20',
  urgent: 'bg-red-500/10 text-red-400 border border-red-500/20',
};
const PRIO_LABEL = { low: 'Faible', normal: 'Normal', urgent: 'Urgent' };

function TicketCard({ ticket, onClick }) {
  return (
    <button
      onClick={onClick}
      className="w-full text-left bg-surface border border-overlay/6 rounded-xl p-3 space-y-2
                 transition-all hover:border-overlay/12 hover:bg-surface-hover
                 hover:shadow-card-hover group"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs text-ink-4 font-mono tabular-nums">#{ticket.id}</span>
        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${PRIO_COLOR[ticket.priority] || PRIO_COLOR.normal}`}>
          {PRIO_LABEL[ticket.priority] || ticket.priority}
        </span>
      </div>
      <p className="text-sm font-semibold text-ink-2 group-hover:text-ink-1 leading-snug transition-colors">
        {ticket.owner_tag}
      </p>
      {ticket.subject && (
        <p translate="no" className="text-xs text-ink-3 truncate">{ticket.subject}</p>
      )}
      {ticket.assignees?.length > 0 && (
        <p className="flex items-center gap-1 text-[10px] text-ink-4 min-w-0"><Users size={10} className="shrink-0" aria-hidden="true" /><span className="truncate">{ticket.assignees.map(a => a.username).join(', ')}</span></p>
      )}
      <SlaBadge sla={ticket.sla} />
    </button>
  );
}

export default function Kanban() {
  const [board, setBoard] = useState(null); // { <status>: { total, tickets } }
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(null);
  const shown = useRef({}); // how many tickets of each column were asked for
  const timer = useRef(null);
  const navigate = useNavigate();
  const stages = useStages();
  const COLUMNS = [...stages, CLOSED];

  const next = async (key, offset) => (await api.get('/tickets/board', { params: { column: key, offset } })).data.columns[0];
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get('/tickets/board');
      const out = {};
      for (const c of data.columns) {
        let tickets = c.tickets;
        while (tickets.length < Math.min(shown.current[c.key] || 0, c.total)) {
          const page = (await next(c.key, tickets.length)).tickets;
          if (!page.length) break;
          tickets = [...tickets, ...page];
        }
        out[c.key] = { total: c.total, tickets };
      }
      setBoard(out);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur de chargement'); } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); return () => clearTimeout(timer.current); }, [load]);

  const loadMore = async key => {
    setMore(key);
    try {
      const c = await next(key, board[key].tickets.length);
      const seen = new Set(board[key].tickets.map(t => t.id));
      const tickets = [...board[key].tickets, ...c.tickets.filter(t => !seen.has(t.id))];
      shown.current[key] = tickets.length;
      setBoard(b => ({ ...b, [key]: { total: c.total, tickets } }));
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur de chargement'); } finally { setMore(null); }
  };

  // A change may move a ticket to another column: the board is read again, once for a burst of events
  const soon = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(load, 400); }, [load]);
  useSSE({ ticket: soon, new_ticket: soon, resync: load });

  return (
    <div className="p-6 space-y-5 h-full flex flex-col">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <KanbanIcon size={18} className="text-primary-light" />
          <div className="page-header">
            <h1>Kanban</h1>
          </div>
        </div>
        <button onClick={load} aria-label="Actualiser" title="Actualiser"
          className="p-2 rounded-xl text-ink-3 hover:text-ink-1 hover:bg-overlay/6
                     border border-overlay/6 transition-all">
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      <div data-scroll-x className={`flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 min-h-0 ${COLUMNS.length > 4 ? 'xl:grid-cols-none xl:grid-flow-col xl:auto-cols-[minmax(16rem,1fr)] overflow-x-auto' : 'xl:grid-cols-4'}`}>
        {COLUMNS.map(col => {
          const { total = 0, tickets: items = [] } = board?.[col.key] || {};
          const s = STAGE_CLS[col.color] || STAGE_CLS.slate;
          return (
            <div key={col.key}
              className="flex flex-col bg-surface-card border border-overlay/6 rounded-2xl overflow-hidden shadow-card">
              <div className={`flex items-center justify-between px-4 py-3 border-b ${s.header}`}>
                <div className="flex items-center gap-2">
                  <span className={`w-2 h-2 rounded-full ${s.dot}`} />
                  <h3 className="text-sm font-semibold text-ink-1">{col.label}</h3>
                </div>
                <span className="text-xs font-bold text-ink-3 bg-overlay/5 px-2 py-0.5 rounded-full tabular-nums">
                  {total}
                </span>
              </div>
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {!board ? (
                  <div className="text-center py-8 text-ink-4 text-sm">Chargement...</div>
                ) : items.length === 0 ? (
                  <div className="text-center py-8 text-ink-4 text-sm">Aucun ticket</div>
                ) : items.map(t => (
                  <TicketCard key={t.id} ticket={t} onClick={() => navigate(`/tickets/${t.id}`)} />
                ))}
                {items.length > 0 && items.length < total && (
                  <button type="button" onClick={() => loadMore(col.key)} disabled={more === col.key}
                    className="w-full rounded-xl border border-overlay/8 py-2 text-xs font-medium text-ink-2 hover:text-ink-1 hover:bg-overlay/4 disabled:opacity-50">
                    {`Afficher la suite (${total - items.length})`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
