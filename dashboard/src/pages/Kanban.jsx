import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Kanban as KanbanIcon, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuth } from '../App';
import { useSSE } from '../hooks/useSSE';
import { useStages } from '../hooks/useStages';
import { confirmToast } from '../utils/confirmToast';
import { BUILTIN_VIEWS, EMPTY_FILTERS, syncStages } from './tickets/shared';
import Filters from './tickets/Filters';
import Views from './tickets/Views';
import useViews, { useFilterLists } from './tickets/useViews';
import { KEYS, NOBODY, PRIO, atStart, forView, keep, read, written } from './kanban/display';
import { Cards, ColumnHead, Line, cellKey, held } from './kanban/Board';
import Options from './kanban/Options';

// The board: the tickets in columns (web/routes/tickets/board.js counts and sorts them). v17: grouped by
// status, person, team or priority, with the filters and views of the list; a ticket changes column by
// drag and drop or by its « Déplacer » menu (keyboard, phone); a column says when it goes over its limit.
// v22.4: cut into lines (person, team, priority, organisation), folded at will, with the cards one chooses.
const NEEDS = { stage: 'reply_ticket', priority: 'reply_ticket', assignee: 'claim_ticket', team: 'claim_ticket' };
const VIEWS = BUILTIN_VIEWS.filter(v => v.id !== 'open' && v.id !== 'closed' && !v.filters.stage); // the statuses are the columns
const FILTERS = Object.keys(EMPTY_FILTERS), LINES = 30;
const filtersOf = p => ({ ...EMPTY_FILTERS, ...Object.fromEntries(FILTERS.map(k => [k, p.get(k) || ''])) });
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); };
// Where a ticket can go, said before trying: the workflow answers for the statuses
const workflow = (group, id) => (group === 'stage' ? api.get(`/tickets/${id}/transitions`).then(r => Object.fromEntries((r.data?.options || []).filter(o => !o.allowed).map(o => [o.stage, o.reason]))).catch(() => ({})) : Promise.resolve({}));
const FIXED_LINE = 'L\'organisation vient du demandeur : un ticket change de colonne, pas de ligne';
// One order for a move that changes two things: someone first (a status may ask for it), the priority last
const ORDER = ['assignee', 'stage', 'team', 'priority'];
const same = (a, b) => a.row === b.row && a.col === b.col;

export default function Kanban() {
  const { user } = useAuth();
  const can = perm => user?.role === 'fondateur' || !!user?.permissions?.includes(perm);
  const [params, setParams] = useSearchParams();
  const [asked] = useState(() => params.get('view'));
  const [display, setDisplay] = useState(() => atStart(params));
  const { group, rows, cards, folded, closed } = display;
  const set = useCallback(patch => setDisplay(d => ({ ...d, ...patch })), []);
  const [filters, setFilters] = useState(() => filtersOf(params));
  const [empty, setEmpty] = useState(false); // the people without a ticket too
  const [upto, setUpto] = useState(LINES);
  const [board, setBoard] = useState(null), [loading, setLoading] = useState(true), [more, setMore] = useState(null), [error, setError] = useState('');
  const [drag, setDrag] = useState(null); // { ticket, from: { row, col }, no }
  const [over, setOver] = useState(null), [said, setSaid] = useState('');
  const shown = useRef({}), timer = useRef(null), turns = useRef(0), focus = useRef(null), search = useRef(null), live = useRef({});
  const lists = useFilterLists(), stages = useStages();
  syncStages(stages);
  const given = FILTERS.some(k => params.get(k));
  const views = useViews({ filters, display: forView(display), start: given ? '' : 'all', keep: given || KEYS.some(k => params.has(k)), asked,
    onApply: (next, look) => { setFilters({ ...EMPTY_FILTERS, ...next }); if (look) setDisplay(read(new URLSearchParams(look))); } });

  // The address follows what is shown: it can be sent to someone, and « back » finds it again
  useEffect(() => {
    keep(display);
    setParams({ ...written(display), ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) }, { replace: true });
  }, [display, filters]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setEmpty(false); setUpto(LINES); }, [group, rows]);

  const tags = cards.includes('tags');
  const query = useMemo(() => {
    const { status: _s, stage, ...rest } = filters;
    return { group, ...(rows ? { rows } : {}), ...(empty ? { empty: 1 } : {}), ...(tags ? { tags: 1 } : {}), ...Object.fromEntries(Object.entries({ ...rest, ...(group === 'stage' ? {} : { stage }) }).filter(([, v]) => v)) };
  }, [filters, group, rows, empty, tags]);
  const next = useCallback(async (row, col, offset) => {
    const { data } = await api.get('/tickets/board', { params: { ...query, ...(row === null ? {} : { row }), column: col, offset } });
    return row === null ? data.columns[0] : data.cell;
  }, [query]);
  const load = useCallback(async () => {
    const turn = ++turns.current;
    setLoading(true);
    try {
      const { data } = await api.get('/tickets/board', { params: { ...query, ...(rows && upto > LINES ? { upto } : {}) } });
      const read1 = data.cells ? data.cells : data.columns.map(c => ({ row: null, column: c.key, total: c.total, tickets: c.tickets }));
      const cells = Object.fromEntries(await Promise.all(read1.map(async c => {
        const key = cellKey(c.row, c.column);
        let { tickets } = c;
        while (tickets.length < Math.min(shown.current[key] || 0, c.total)) {
          const page = (await next(c.row, c.column, tickets.length)).tickets;
          if (!page.length) break;
          tickets = [...tickets, ...page];
        }
        return [key, { total: c.total, tickets }];
      })));
      if (turn !== turns.current) return; // another grouping or filter was asked meanwhile
      setBoard({ ...data, rows: data.rows || '', columns: data.columns.map(({ tickets: _t, ...c }) => c), cells }); setError('');
    } catch (err) {
      if (turn !== turns.current) return;
      if (err.response?.status === 400) setError(err.response.data?.error || 'Recherche invalide'); else toast.error(err.response?.data?.error || 'Erreur de chargement');
    } finally { if (turn === turns.current) setLoading(false); }
  }, [query, rows, upto, next]);
  useEffect(() => { shown.current = {}; }, [query]);
  useEffect(() => { timer.current = setTimeout(load, 150); return () => clearTimeout(timer.current); }, [load]);
  // A change may move a ticket to another column: the board is read again, once for a burst of events
  const soon = useCallback(() => { clearTimeout(timer.current); timer.current = setTimeout(load, 400); }, [load]);
  useSSE({ ticket: soon, new_ticket: soon, assigned: soon, resync: load });
  // After a move from the keyboard, the focus follows the ticket; folded away or not there yet, it waits on its column
  useEffect(() => {
    const f = focus.current;
    if (!f) return;
    const card = document.querySelector(`[data-card="${CSS.escape(f.card)}"]`);
    if (card || f.tries++ > 0) focus.current = null;
    (card || document.querySelector(`[data-fold="${CSS.escape(f.col)}"]`))?.focus();
  }, [board]);

  // The name and colour of a column or a line: the server names people, teams and organisations, the rest is known here
  const fresh = board?.group === group && board.rows === rows ? board : null;
  const look = (kind, c) => {
    if (kind === 'stage') return c.key === 'closed' ? { label: 'Fermés', color: 'slate' } : stages.find(s => s.key === c.key) || { label: c.key, color: 'slate' };
    if (kind === 'priority') return PRIO[c.key] || { label: c.key, color: 'slate' };
    return c.key === 'none' ? { label: NOBODY[kind], color: 'slate' } : { label: c.me ? `${c.label} (moi)` : c.label, color: c.me ? 'violet' : 'sky', named: !c.me };
  };
  const columns = (fresh?.columns || (group === 'stage' ? [...stages, ...(rows ? [] : [{ key: 'closed' }])].map(s => ({ key: s.key, total: 0 })) : [])).map(c => ({ ...c, ...look(group, c) }));
  const lines = (fresh?.lines || []).map(l => ({ ...l, ...look(rows, l) }));
  const mayCol = can(NEEDS[group]), mayRow = !!rows && rows !== 'organization' && can(NEEDS[rows]);
  const targetsOf = kind => {
    if (kind === 'assignee') return [{ key: 'none', label: NOBODY.assignee }, ...lists.staffList.map(s => ({ key: String(s.user_id), label: s.username, named: true }))];
    if (kind === 'priority') return ['urgent', 'normal', 'low'].map(key => ({ key, label: PRIO[key].label }));
    if (kind === 'team') { const known = kind === group ? columns : lists.teamList.map(t => ({ key: String(t.id), label: t.name, named: true })); return kind === group ? known : [{ key: 'none', label: NOBODY.team }, ...known]; }
    if (kind === 'stage') return [...stages, ...(can('close_ticket') ? [{ key: 'closed', label: 'Fermer le ticket' }] : [])];
    return [];
  };
  const colTargets = targetsOf(group), rowTargets = rows ? targetsOf(rows) : [];

  // One change, with the value shown: someone who changed it meanwhile is told, not overwritten
  const change = async (kind, ticket, from, to) => {
    const url = `/tickets/${ticket.id}`;
    if (to === 'closed') await api.post('/tickets/bulk', { ids: [ticket.id], action: 'close' });
    else if (kind === 'stage') await api.patch(`${url}/move`, { stage: to, expected: ticket.stage ?? null });
    else if (kind === 'priority') await api.patch(`${url}/priority`, { priority: to, expected: ticket.priority ?? null });
    else if (kind === 'team') await api.patch(`${url}/team`, { teamId: to === 'none' ? null : Number(to), expected: ticket.team_id ?? null });
    else {
      // From one person to another: the new one first, so that the ticket never stays without anybody
      let expected = (ticket.assignees || []).map(a => String(a.user_id));
      if (to !== 'none' && !expected.includes(to)) { await api.post(`${url}/assignees`, { user_id: to, expected }); expected = [...expected, to]; }
      if (from !== 'none') await api.delete(`${url}/assignees/${from}`, { data: { expected } });
    }
  };
  // The ticket as it is after a change, until the board is read again
  const after = (kind, t, from, to) => {
    if (kind === 'stage') return { stage: to };
    if (kind === 'priority') return { priority: to };
    if (kind === 'team') return { team_id: to === 'none' ? null : Number(to) };
    const left = (t.assignees || []).filter(a => String(a.user_id) !== from);
    return { assignees: to === 'none' || left.some(a => String(a.user_id) === to) ? left : [...left, { user_id: to, username: lists.staffList.find(s => String(s.user_id) === to)?.username || to }] };
  };
  const move = async (ticket, from, to, keyboard = false) => {
    if (same(from, to)) return;
    const steps = [...(from.col !== to.col ? [[group, from.col, to.col]] : []), ...(from.row !== to.row ? [[rows, from.row, to.row]] : [])]
      .sort((a, b) => (a[2] === 'closed') - (b[2] === 'closed') || ORDER.indexOf(a[0]) - ORDER.indexOf(b[0]));
    if (to.col === 'closed' && !await confirmToast(`Fermer le ticket #${ticket.id} ?`)) return;
    let done = 0, now = ticket;
    try {
      for (const [kind, a, b] of steps) { await change(kind, now, a, b); done++; if (b !== 'closed') now = { ...now, ...after(kind, now, a, b) }; }
    } catch (err) {
      failed(err);
      if (done) toast(`Ticket #${ticket.id} : le déplacement n'a été fait qu'en partie`, { icon: '⚠️' });
      soon(); return;
    }
    const old = cellKey(from.row, from.col), key = cellKey(to.row, to.col), c = columns.find(x => x.key === to.col), known = !!c;
    if (keyboard) focus.current = { card: `${key}:${ticket.id}`, col: to.col, tries: 0 };
    if (from.col !== to.col) now = { ...now, since: group === 'priority' || to.col === 'none' ? null : new Date().toISOString() };
    setBoard(b => {
      if (!b) return b;
      const was = b.cells[old], into = b.cells[key] || { total: 0, tickets: [] }, there = into.tickets.some(t => t.id === ticket.id);
      const count = (list, a, z) => list.map(x => (a === z ? x : x.key === a ? { ...x, total: x.total - 1, ...(x.limit ? { all: x.all - 1 } : {}) } : x.key === z ? { ...x, total: x.total + 1, ...(x.limit ? { all: x.all + 1 } : {}) } : x));
      return { ...b, columns: count(b.columns, from.col, to.col), ...(b.lines ? { lines: count(b.lines, from.row, to.row) } : {}),
        cells: { ...b.cells, ...(was ? { [old]: { total: was.total - 1, tickets: was.tickets.filter(t => t.id !== ticket.id) } } : {}), ...(known && !there ? { [key]: { total: into.total + 1, tickets: [now, ...into.tickets] } } : {}) } };
    });
    const names = [from.col !== to.col && colTargets.find(t => t.key === to.col)?.label, from.row !== to.row && rowTargets.find(t => t.key === to.row)?.label].filter(Boolean).join(', ');
    setSaid(to.col === 'closed' ? `Ticket #${ticket.id} fermé` : `Ticket #${ticket.id} déplacé : ${names}`);
    if (from.col !== to.col && c?.limit && c.all + 1 > c.limit) toast(`« ${c.label} » dépasse sa limite de ${c.limit}`, { icon: '⚠️' });
    soon();
  };
  const loadMore = async (row, col) => {
    const key = cellKey(row, col);
    setMore(key);
    try {
      const had = board.cells[key].tickets, c = await next(row, col, had.length), seen = new Set(had.map(t => t.id));
      const tickets = [...had, ...c.tickets.filter(t => !seen.has(t.id))];
      shown.current[key] = tickets.length;
      setBoard(b => ({ ...b, cells: { ...b.cells, [key]: { total: c.total, tickets } } }));
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur de chargement'); } finally { setMore(null); }
  };

  // What the cards call: always the same object, so that a card is drawn again only when it changes
  useLayoutEffect(() => {
    live.current = { move, loadMore, group,
      start: (e, ticket, from) => {
        e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', `#${ticket.id}`);
        setDrag({ ticket, from, no: {} });
        workflow(group, ticket.id).then(no => setDrag(d => (d?.ticket.id === ticket.id ? { ...d, no } : d)));
      },
      sections: ({ row, col }) => [
        ...(mayCol ? [{ axis: 'col', label: 'Déplacer vers', targets: colTargets.filter(t => t.key !== col) }] : []),
        ...(mayRow ? [{ axis: 'row', label: 'Mettre sur la ligne', targets: rowTargets.filter(t => t.key !== row) }] : []),
      ] };
  });
  const { teamList, orgList } = lists;
  const act = useMemo(() => {
    const names = { teams: new Map(teamList.map(t => [t.id, t.name])), orgs: new Map(orgList.map(o => [o.id, o.name])) }, asks = new Map();
    return {
      names: () => names,
      start: (...a) => live.current.start(...a),
      end: () => { setDrag(null); setOver(null); },
      move: (...a) => live.current.move(...a),
      more: (...a) => live.current.loadMore(...a),
      sections: at => live.current.sections(at),
      refusals: t => { if (!asks.has(t.id)) asks.set(t.id, () => workflow(live.current.group, t.id)); return asks.get(t.id); },
    };
  }, [teamList, orgList]);

  // Why a card held cannot be put here, null when it can
  const refused = (row, col) => {
    const { from, no } = drag;
    if (row !== from.row) {
      if (rows === 'organization') return FIXED_LINE;
      if (!mayRow || !rowTargets.some(t => t.key === row)) return '';
    }
    if (col !== from.col) { if (no[col]) return no[col]; if (!mayCol || !colTargets.some(t => t.key === col)) return ''; }
    return null;
  };
  const state = (row, col) => {
    if (!drag || same(drag.from, { row, col })) return '';
    return refused(row, col) !== null ? 'no' : over === cellKey(row, col) ? 'over' : '';
  };
  const zone = (row, col) => (!drag ? {} : {
    onDragOver: e => {
      if (same(drag.from, { row, col })) return;
      const why = refused(row, col);
      if (why === null) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(cellKey(row, col)); } else if (why) e.preventDefault();
    },
    onDragLeave: e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); },
    onDrop: e => {
      e.preventDefault();
      const d = drag, to = { row, col }; setDrag(null); setOver(null);
      if (same(d.from, to)) return;
      const why = refused(row, col);
      if (why) toast.error(why); else if (why === null) move(d.ticket, d.from, to);
    },
  });
  const setLimit = (key, limit) => api.put('/tickets/board/limit', { group, column: key, limit }).then(() => { toast.success(limit ? 'Limite enregistrée' : 'Limite retirée'); load(); }).catch(failed);
  const flip = (name, key) => set({ [name]: display[name].includes(key) ? display[name].filter(k => k !== key) : [...display[name], key] });

  const open = columns.filter(c => !folded.includes(c.key)).length;
  const template = { '--cols': columns.map(c => (folded.includes(c.key) ? '3rem' : `minmax(${open > 4 ? '16rem' : '0'}, 1fr)`)).join(' ') || '1fr' };
  const head = (col, alone) => <ColumnHead col={col} alone={alone} folded={folded.includes(col.key)} onFold={() => flip('folded', col.key)} onLimit={can('manage_settings') && col.key !== 'closed' && !col.gone && fresh ? n => setLimit(col.key, n) : null} />;
  const box = col => `bg-surface-card border rounded-2xl shadow-card transition-opacity ${col.limit > 0 && col.all > col.limit ? 'border-amber-500/50' : 'border-overlay/6'}`;
  const movable = mayCol || mayRow, allClosed = lines.length > 0 && lines.every(l => closed.includes(l.key));

  return (
    <div className="p-4 sm:p-6 space-y-4 h-full flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5"><KanbanIcon size={18} className="text-primary-light" aria-hidden="true" /><div className="page-header"><h1>Kanban</h1></div></div>
        <div className="flex flex-wrap items-center gap-2">
          <Options display={display} set={set} />
          <button type="button" onClick={load} aria-label="Actualiser" title="Actualiser" className="p-2 rounded-xl text-ink-3 hover:text-ink-1 hover:bg-overlay/6 border border-overlay/6 transition-all"><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /></button>
        </div>
      </div>
      <Views {...views} builtin={VIEWS} />
      <Filters {...lists} data={board || {}} filters={filters} without={['status', ...(group === 'stage' ? ['stage'] : [])]} searchError={error} searchRef={search} setActiveView={views.setActiveView} setFilters={patch => setFilters(f => ({ ...f, ...patch }))} />
      <p role="status" className="sr-only">{said}</p>
      {(group !== 'stage' || rows) && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3"><span>Tickets ouverts seulement.</span>
          {rows === 'assignee' && <span>Un ticket à plusieurs personnes est sur la ligne de chacune.</span>}
          {rows === 'organization' && <span>{FIXED_LINE}.</span>}
          {group === 'assignee' && <><span>Un ticket à plusieurs personnes est dans la colonne de chacune.</span>
            {(fresh?.hidden > 0 || empty) && <button type="button" onClick={() => setEmpty(x => !x)} className="tap text-primary-light underline">{empty ? 'Masquer les personnes sans ticket' : `Afficher aussi ${fresh.hidden} personne(s) sans ticket`}</button>}</>}
          {lines.length > 1 && <button type="button" onClick={() => set({ closed: allClosed ? [] : lines.map(l => l.key) })} className="tap text-primary-light underline">{allClosed ? 'Déplier toutes les lignes' : 'Replier toutes les lignes'}</button>}
        </p>
      )}

      {rows ? (
        <div data-scroll-x style={template} className="space-y-3 xl:max-h-[calc(100dvh-6rem)] xl:overflow-auto">
          <div className="grid grid-cols-1 items-start gap-2 md:grid-cols-2 xl:sticky xl:top-0 xl:z-10 xl:gap-3 xl:bg-base xl:px-3 xl:pb-2 xl:[grid-template-columns:var(--cols)]">
            {columns.map(col => <div key={col.key} role="group" aria-label={col.label} className={`min-w-0 ${box(col)}`}>{head(col, false)}</div>)}
          </div>
          {!fresh ? <p className="py-8 text-center text-sm text-ink-3">Chargement...</p> : !lines.length ? <p className="py-8 text-center text-sm text-ink-3">Aucun ticket</p> : lines.map(l => (
            <Line key={l.key} line={l} columns={columns} folded={folded} closed={closed.includes(l.key)} onToggle={() => flip('closed', l.key)} cells={fresh.cells} cards={cards} movable={movable} act={act} busy={more} zone={zone} state={state} dragging={!!drag} />
          ))}
          {fresh?.moreLines > 0 && <button type="button" onClick={() => setUpto(u => u + LINES)} disabled={loading || upto >= 300} className="w-full rounded-xl border border-overlay/8 py-2 text-xs font-medium text-ink-2 hover:text-ink-1 hover:bg-overlay/4 disabled:opacity-50">{upto >= 300 ? `${fresh.moreLines} lignes ne sont pas montrées : filtre les tickets pour les voir` : `Afficher d'autres lignes (${fresh.moreLines})`}</button>}
        </div>
      ) : (
        <div data-scroll-x style={template} className={`flex-1 grid grid-cols-1 md:grid-cols-2 gap-4 min-h-0 xl:[grid-template-columns:var(--cols)] ${open > 4 ? 'overflow-x-auto' : ''}`}>
          {columns.map(col => {
            const off = folded.includes(col.key), cell = fresh?.cells[col.key];
            return (
              <section key={col.key} aria-label={col.label} {...zone(null, col.key)} className={`flex flex-col min-w-0 ${box(col)} ${held(state(null, col.key))}`}>
                {head(col, true)}
                {!off && (
                  <div className="flex-1 p-3 space-y-2">
                    {!fresh ? <div className="text-center py-8 text-ink-4 text-sm">Chargement...</div> : !cell?.tickets.length ? <div className="text-center py-8 text-ink-4 text-sm">Aucun ticket</div>
                      : <Cards row={null} col={col.key} cell={cell} cards={cards} movable={movable} act={act} busy={more === col.key} />}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
