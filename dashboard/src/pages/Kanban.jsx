import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRightLeft, Gauge, Kanban as KanbanIcon, RefreshCw, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuth } from '../App';
import { useSSE } from '../hooks/useSSE';
import { Popover } from '../components/FilterChips';
import SlaBadge from '../components/SlaBadge';
import { useStages, STAGE_CLS } from '../hooks/useStages';
import { confirmToast } from '../utils/confirmToast';
import { BUILTIN_VIEWS, EMPTY_FILTERS, syncStages } from './tickets/shared';
import Filters from './tickets/Filters';
import Views from './tickets/Views';
import useViews, { useFilterLists } from './tickets/useViews';

// The board: the tickets in columns (web/routes/tickets/board.js counts and sorts them). v17: grouped by
// status, person, team or priority, with the filters and views of the list; a ticket changes column by
// drag and drop or by its « Déplacer » menu (keyboard, phone); a column says when it goes over its limit.
const GROUPS = [['stage', 'Statut'], ['assignee', 'Personne'], ['team', 'Équipe'], ['priority', 'Priorité']];
const NEEDS = { stage: 'reply_ticket', priority: 'reply_ticket', assignee: 'claim_ticket', team: 'claim_ticket' };
const PRIO = {
  low:    { label: 'Faible', color: 'sky', cls: 'bg-sky-500/10 text-sky-400 border border-sky-500/20' },
  normal: { label: 'Normal', color: 'amber', cls: 'bg-amber-500/10 text-amber-400 border border-amber-500/20' },
  urgent: { label: 'Urgent', color: 'rose', cls: 'bg-red-500/10 text-red-400 border border-red-500/20' },
};
const NOBODY = { assignee: 'Non attribués', team: 'Sans équipe' };
const VIEWS = BUILTIN_VIEWS.filter(v => v.id !== 'open' && v.id !== 'closed' && !v.filters.stage); // the statuses are the columns
const remembered = () => { try { return localStorage.getItem('kanbanGroup'); } catch { return null; } };
const groupOf = p => { const g = p.get('groupe') || remembered(); return GROUPS.some(([k]) => k === g) ? g : 'stage'; };
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); };

// Where a ticket can go, said before trying: the workflow answers for the statuses
const refusals = (group, id) => (group === 'stage' ? api.get(`/tickets/${id}/transitions`).then(r => Object.fromEntries((r.data?.options || []).filter(o => !o.allowed).map(o => [o.stage, o.reason]))).catch(() => ({})) : Promise.resolve({}));

function MoveMenu({ ticket, group, from, targets, onMove, close }) {
  const [no, setNo] = useState(null);
  useEffect(() => { let live = true; refusals(group, ticket.id).then(r => { if (live) setNo(r); }); return () => { live = false; }; }, [group, ticket.id]);
  return (
    <div className="max-h-72 overflow-y-auto">
      <p className="px-2.5 py-1.5 text-xs text-ink-3">Déplacer vers</p>
      {targets.filter(t => t.key !== from).map(t => (
        <button key={t.key} type="button" aria-disabled={!!no?.[t.key]} onClick={() => { if (!no?.[t.key]) { close(); onMove(t.key); } }}
          className={`w-full text-left px-2.5 py-2 rounded-lg text-xs ${no?.[t.key] ? 'text-ink-3 cursor-not-allowed' : 'text-ink-1 hover:bg-overlay/6'}`}>
          <span className="wrap-anywhere" translate={t.named ? 'no' : undefined}>{t.label}</span>{no?.[t.key] && <span className="block text-[11px] text-ink-3">{no[t.key]}</span>}
        </button>
      ))}
    </div>
  );
}

function Card({ ticket, column, menu, onDragStart, onDragEnd }) {
  return (
    <article draggable={!!menu} onDragStart={onDragStart} onDragEnd={onDragEnd}
      className={`relative bg-surface border border-overlay/6 rounded-xl transition-all hover:border-overlay/12 hover:bg-surface-hover hover:shadow-card-hover group ${menu ? 'cursor-grab active:cursor-grabbing' : ''}`}>
      <Link to={`/tickets/${ticket.id}`} draggable={false} data-card={`${column}:${ticket.id}`} className="block p-3 space-y-2 rounded-xl">
        <span className="flex items-center gap-2 pr-7">
          <span className="text-xs text-ink-4 font-mono tabular-nums">#{ticket.id}</span>
          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${(PRIO[ticket.priority] || PRIO.normal).cls}`}>{PRIO[ticket.priority]?.label || ticket.priority}</span>
        </span>
        <span translate="no" className="block text-sm font-semibold text-ink-2 group-hover:text-ink-1 leading-snug transition-colors wrap-anywhere">{ticket.owner_tag}</span>
        {ticket.subject && <span translate="no" className="block text-xs text-ink-3 truncate">{ticket.subject}</span>}
        {ticket.assignees?.length > 0 && <span className="flex items-center gap-1 text-[10px] text-ink-4 min-w-0"><Users size={10} className="shrink-0" aria-hidden="true" /><span translate="no" className="truncate">{ticket.assignees.map(a => a.username).join(', ')}</span></span>}
        <SlaBadge sla={ticket.sla} />
      </Link>
      {menu && <div className="absolute top-2 right-2"><Popover label={`Déplacer le ticket #${ticket.id}`} buttonLabel={`Déplacer le ticket #${ticket.id}`} button={<ArrowRightLeft size={13} aria-hidden="true" />} className="tap p-1 rounded-md text-ink-4 hover:text-ink-1 hover:bg-overlay/6">{menu}</Popover></div>}
    </article>
  );
}

function LimitBox({ value, onSave, close }) {
  const [n, setN] = useState(value || '');
  return (
    <form className="p-1.5 space-y-2" onSubmit={e => { e.preventDefault(); onSave(Number(n) || null); close(); }}>
      <label className="block space-y-1 text-xs text-ink-3"><span className="block">Nombre de tickets à ne pas dépasser</span>
        <input type="number" min="1" max="999" value={n} onChange={e => setN(e.target.value)} className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs" /></label>
      <p className="text-[11px] text-ink-3">Au-delà, la colonne le signale. Rien n'est bloqué. Vide : pas de limite.</p>
      <button type="submit" className="w-full px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold">Enregistrer</button>
    </form>
  );
}

export default function Kanban() {
  const { user } = useAuth();
  const can = perm => user?.role === 'fondateur' || !!user?.permissions?.includes(perm);
  const [params, setParams] = useSearchParams();
  const [group, setGroup] = useState(() => groupOf(params));
  const [filters, setFilters] = useState(() => ({ ...EMPTY_FILTERS, ...Object.fromEntries(Object.keys(EMPTY_FILTERS).map(k => [k, params.get(k) || ''])) }));
  const [empty, setEmpty] = useState(false); // the people without a ticket too
  const [board, setBoard] = useState(null), [loading, setLoading] = useState(true), [more, setMore] = useState(null), [error, setError] = useState('');
  const [drag, setDrag] = useState(null); // { ticket, from, no }
  const [over, setOver] = useState(null), [said, setSaid] = useState('');
  const shown = useRef({}), timer = useRef(null), asked = useRef(0), focus = useRef(null), search = useRef(null);
  const lists = useFilterLists(), stages = useStages();
  syncStages(stages);
  const views = useViews({ filters, start: Object.keys(EMPTY_FILTERS).some(k => params.get(k)) ? '' : 'all', keep: Object.keys(EMPTY_FILTERS).some(k => params.get(k)), asked: params.get('view'), onApply: next => setFilters({ ...EMPTY_FILTERS, ...next }) });

  // The address follows what is shown: it can be sent to someone, and « back » finds it again
  useEffect(() => {
    try { localStorage.setItem('kanbanGroup', group); } catch { /* storage unavailable */ }
    setParams({ ...(group === 'stage' ? {} : { groupe: group }), ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) }, { replace: true });
  }, [group, filters]); // eslint-disable-line react-hooks/exhaustive-deps

  const query = useMemo(() => {
    const { status: _s, stage, ...rest } = filters;
    return { group, ...(empty ? { empty: 1 } : {}), ...Object.fromEntries(Object.entries({ ...rest, ...(group === 'stage' ? {} : { stage }) }).filter(([, v]) => v)) };
  }, [filters, group, empty]);
  const next = useCallback(async (key, offset) => (await api.get('/tickets/board', { params: { ...query, column: key, offset } })).data.columns[0], [query]);
  const load = useCallback(async () => {
    const turn = ++asked.current;
    setLoading(true);
    try {
      const { data } = await api.get('/tickets/board', { params: query });
      const columns = await Promise.all(data.columns.map(async c => {
        let { tickets } = c;
        while (tickets.length < Math.min(shown.current[c.key] || 0, c.total)) {
          const page = (await next(c.key, tickets.length)).tickets;
          if (!page.length) break;
          tickets = [...tickets, ...page];
        }
        return { ...c, tickets };
      }));
      if (turn !== asked.current) return; // another grouping or filter was asked meanwhile
      setBoard({ ...data, columns }); setError('');
    } catch (err) {
      if (turn !== asked.current) return;
      if (err.response?.status === 400) setError(err.response.data?.error || 'Recherche invalide'); else toast.error(err.response?.data?.error || 'Erreur de chargement');
    } finally { if (turn === asked.current) setLoading(false); }
  }, [query, next]);
  useEffect(() => { shown.current = {}; timer.current = setTimeout(load, 150); return () => clearTimeout(timer.current); }, [load]);
  // A change may move a ticket to another column: the board is read again, once for a burst of events
  const soon = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(load, 400); }, [load]);
  useSSE({ ticket: soon, new_ticket: soon, assigned: soon, resync: load });
  // After a move from the keyboard, the focus follows the ticket into its new column
  useEffect(() => { if (focus.current) { document.querySelector(`[data-card="${focus.current}"]`)?.focus(); focus.current = null; } }, [board]);

  const loadMore = async key => {
    setMore(key);
    try {
      const had = board.columns.find(c => c.key === key).tickets, c = await next(key, had.length), seen = new Set(had.map(t => t.id));
      const tickets = [...had, ...c.tickets.filter(t => !seen.has(t.id))];
      shown.current[key] = tickets.length;
      setBoard(b => ({ ...b, columns: b.columns.map(x => (x.key === key ? { ...x, total: c.total, tickets } : x)) }));
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur de chargement'); } finally { setMore(null); }
  };

  // The name and colour of a column: the server names people and teams, the rest is known here
  const fresh = board?.group === group ? board : null;
  const look = c => {
    if (group === 'stage') return c.key === 'closed' ? { label: 'Fermés', color: 'slate' } : stages.find(s => s.key === c.key) || { label: c.key, color: 'slate' };
    if (group === 'priority') return PRIO[c.key];
    return c.key === 'none' ? { label: NOBODY[group], color: 'slate' } : { label: c.me ? `${c.label} (moi)` : c.label, color: c.me ? 'violet' : 'sky', named: !c.me };
  };
  const columns = (fresh?.columns || (group === 'stage' ? [...stages, { key: 'closed' }].map(s => ({ key: s.key, total: 0, tickets: [] })) : [])).map(c => ({ ...c, ...look(c) }));
  const movable = can(NEEDS[group]);
  const targets = [
    ...(group === 'assignee' ? [{ key: 'none', label: NOBODY.assignee }, ...lists.staffList.map(s => ({ key: String(s.user_id), label: s.username, named: true }))] : columns.filter(c => c.key !== 'closed')),
    ...(group === 'stage' && can('close_ticket') ? [{ key: 'closed', label: 'Fermer le ticket' }] : []),
  ];

  const move = async (ticket, from, to, keyboard = false) => {
    if (from === to) return;
    const url = `/tickets/${ticket.id}`, name = targets.find(t => t.key === to)?.label;
    if (to === 'closed' && !await confirmToast(`Fermer le ticket #${ticket.id} ?`)) return;
    try {
      if (to === 'closed') await api.post('/tickets/bulk', { ids: [ticket.id], action: 'close' });
      else if (group === 'stage') await api.patch(`${url}/move`, { stage: to, expected: ticket.stage ?? null });
      else if (group === 'priority') await api.patch(`${url}/priority`, { priority: to, expected: ticket.priority ?? null });
      else if (group === 'team') await api.patch(`${url}/team`, { teamId: to === 'none' ? null : Number(to), expected: ticket.team_id ?? null });
      else {
        // From one person to another: the new one first, so that the ticket never stays without anybody
        if (to !== 'none' && !ticket.assignees?.some(a => String(a.user_id) === to)) await api.post(`${url}/assignees`, { user_id: to });
        if (from !== 'none') await api.delete(`${url}/assignees/${from}`);
      }
    } catch (err) { failed(err); soon(); return; }
    const c = columns.find(x => x.key === to);
    if (keyboard) focus.current = `${to}:${ticket.id}`;
    setBoard(b => b && ({ ...b, columns: b.columns.map(x => (x.key === from ? { ...x, total: x.total - 1, ...(x.limit ? { all: x.all - 1 } : {}), tickets: x.tickets.filter(t => t.id !== ticket.id) }
      : x.key === to && !x.tickets.some(t => t.id === ticket.id) ? { ...x, total: x.total + 1, ...(x.limit ? { all: x.all + 1 } : {}), tickets: [{ ...ticket, ...(group === 'stage' && to !== 'closed' ? { stage: to } : group === 'priority' ? { priority: to } : {}) }, ...x.tickets] } : x)) }));
    setSaid(to === 'closed' ? `Ticket #${ticket.id} fermé` : `Ticket #${ticket.id} déplacé : ${name}`);
    if (c?.limit && c.all + 1 > c.limit) toast(`« ${c.label} » dépasse sa limite de ${c.limit}`, { icon: '⚠️' });
    soon();
  };
  const start = (ticket, from) => e => {
    e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', `#${ticket.id}`);
    setDrag({ ticket, from, no: {} });
    refusals(group, ticket.id).then(no => setDrag(d => (d?.ticket.id === ticket.id ? { ...d, no } : d)));
  };
  const accepts = key => drag && key !== drag.from && !drag.no[key] && targets.some(t => t.key === key);
  const drop = key => e => {
    e.preventDefault();
    const d = drag; setDrag(null); setOver(null);
    if (!d || key === d.from) return;
    if (d.no[key]) toast.error(d.no[key]); else if (targets.some(t => t.key === key)) move(d.ticket, d.from, key);
  };
  const setLimit = (key, limit) => api.put('/tickets/board/limit', { group, column: key, limit }).then(() => { toast.success(limit ? 'Limite enregistrée' : 'Limite retirée'); load(); }).catch(failed);

  return (
    <div className="p-4 sm:p-6 space-y-4 h-full flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5"><KanbanIcon size={18} className="text-primary-light" aria-hidden="true" /><div className="page-header"><h1>Kanban</h1></div></div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-2 text-xs text-ink-3"><span>Regrouper par</span>
            <select value={group} onChange={e => { setGroup(e.target.value); setEmpty(false); }} className="bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs">{GROUPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <button type="button" onClick={load} aria-label="Actualiser" title="Actualiser" className="p-2 rounded-xl text-ink-3 hover:text-ink-1 hover:bg-overlay/6 border border-overlay/6 transition-all"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /></button>
        </div>
      </div>
      <Views {...views} builtin={VIEWS} />
      <Filters {...lists} data={board || {}} filters={filters} without={['status', ...(group === 'stage' ? ['stage'] : [])]} searchError={error} searchRef={search} setActiveView={views.setActiveView} setFilters={patch => setFilters(f => ({ ...f, ...patch }))} />
      <p role="status" className="sr-only">{said}</p>
      {group !== 'stage' && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3"><span>Tickets ouverts seulement.</span>
          {group === 'assignee' && <><span>Un ticket à plusieurs personnes est dans la colonne de chacune.</span>
            {(fresh?.hidden > 0 || empty) && <button type="button" onClick={() => setEmpty(x => !x)} className="tap text-primary-light underline">{empty ? 'Masquer les personnes sans ticket' : `Afficher aussi ${fresh.hidden} personne(s) sans ticket`}</button>}</>}
        </p>
      )}

      <div data-scroll-x className={`flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 min-h-0 ${columns.length > 4 ? 'xl:grid-cols-none xl:grid-flow-col xl:auto-cols-[minmax(16rem,1fr)] overflow-x-auto' : columns.length === 3 ? 'xl:grid-cols-3' : 'xl:grid-cols-4'}`}>
        {columns.map(col => {
          const s = STAGE_CLS[col.color] || STAGE_CLS.slate, full = col.limit && col.all > col.limit, ok = accepts(col.key);
          return (
            <section key={col.key} aria-label={col.label} onDragOver={e => { if (ok) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(col.key); } else if (drag?.no[col.key]) e.preventDefault(); }}
              onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); }} onDrop={drop(col.key)}
              className={`flex flex-col bg-surface-card border rounded-2xl shadow-card transition-opacity ${over === col.key && ok ? 'border-primary ring-2 ring-primary/40' : full ? 'border-amber-500/50' : 'border-overlay/6'} ${drag && !ok && col.key !== drag.from ? 'opacity-50' : ''}`}>
              <div className={`flex items-center justify-between gap-2 px-4 py-3 border-b rounded-t-2xl ${s.header}`}>
                <div className="flex items-center gap-2 min-w-0"><span className={`w-2 h-2 rounded-full shrink-0 ${s.dot}`} aria-hidden="true" /><h2 translate={col.named ? 'no' : undefined} className="text-sm font-semibold text-ink-1 truncate">{col.label}</h2></div>
                <div className="flex items-center gap-1 shrink-0">
                  {can('manage_settings') && col.key !== 'closed' && !col.gone && fresh && <Popover label={`Limite de la colonne ${col.label}`} buttonLabel={`Limite de la colonne ${col.label}`} button={<Gauge size={13} aria-hidden="true" />} className="tap p-1 rounded-md text-ink-4 hover:text-ink-1 hover:bg-overlay/6">{close => <LimitBox value={col.limit} close={close} onSave={n => setLimit(col.key, n)} />}</Popover>}
                  <span className="text-xs font-bold text-ink-3 bg-overlay/5 px-2 py-0.5 rounded-full tabular-nums">{col.total}</span>
                </div>
              </div>
              {col.limit > 0 && <p className={`px-4 pt-2 text-xs ${full ? 'text-amber-400 font-medium' : 'text-ink-3'}`}>{full ? `${col.all} sur ${col.limit} : limite dépassée` : `${col.all} sur ${col.limit}`}</p>}
              <div className="flex-1 p-3 space-y-2">
                {!fresh ? <div className="text-center py-8 text-ink-4 text-sm">Chargement...</div> : col.tickets.length === 0 ? <div className="text-center py-8 text-ink-4 text-sm">Aucun ticket</div> : col.tickets.map(t => (
                  <Card key={t.id} ticket={t} column={col.key} onDragStart={start(t, col.key)} onDragEnd={() => { setDrag(null); setOver(null); }}
                    menu={movable && t.status !== 'closed' && (close => <MoveMenu ticket={t} group={group} from={col.key} targets={targets} close={close} onMove={to => move(t, col.key, to, true)} />)} />
                ))}
                {col.tickets.length > 0 && col.tickets.length < col.total && (
                  <button type="button" onClick={() => loadMore(col.key)} disabled={more === col.key} className="w-full rounded-xl border border-overlay/8 py-2 text-xs font-medium text-ink-2 hover:text-ink-1 hover:bg-overlay/4 disabled:opacity-50">
                    {`Afficher la suite (${col.total - col.tickets.length})`}
                  </button>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
