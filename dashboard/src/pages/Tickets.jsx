import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Download, Eye, Megaphone } from 'lucide-react';
import { useViewCounts } from '../hooks/useViewCounts';
import api from '../api';
import ShortcutsHelp from '../components/ShortcutsHelp';
import Pagination from '../components/Pagination';
import { confirmToast } from '../utils/confirmToast';
import { useAutoRefresh } from '../hooks/useAutoRefresh';
import { useAuth } from '../App';
import { useSSE } from '../hooks/useSSE';
import toast from 'react-hot-toast';
import PlayButton from '../components/PlayButton';
import ContactMember from '../components/ContactMember';
import PinnedTickets from '../components/PinnedTickets';
import TicketTrash from '../components/TicketTrash';
import TicketDetail from './TicketDetail';
import MessageSearch from '../components/MessageSearch';
import { useStages } from '../hooks/useStages';
import Splitter from '../components/Splitter';
import { updateDisplayPrefs, useDisplayPrefs, isSingleKey, singleKeysOn } from '../utils/displayPrefs';
import { isTyping } from '../utils/typing';
import { EMPTY_FILTERS, BUILTIN_VIEWS, syncStages, QuickView } from './tickets/shared';
import Views from './tickets/Views';
import Filters from './tickets/Filters';
import Rows from './tickets/Rows';
import BulkBar from './tickets/BulkBar';
import { nextSort, parseSort, sortText } from '../components/ListHeader';
const fromAddress = search => {
  const p = new URLSearchParams(search), organization = p.get('organization'), tag = p.get('tag');
  return { ...(organization ? { organization } : {}), ...(tag ? { tag, status: '', archived: 'all' } : {}) };
};

export default function Tickets() {
  const navigate = useNavigate();
  const { user } = useAuth();
  syncStages(useStages());

  const [data, setData]   = useState({ tickets: [], total: 0, pages: 1 });
  const back = useLocation().state?.list; // v15.2: back from « Traiter à la suite », the list as it was left
  const [page, setPage]   = useState(back?.page || 1);
  // ?organization=<id> (Organisations page): its tickets, sub-organisations included; ?tag=<id> (v16.5, a tag's
  // page): the tickets it is counted on, closed and archived ones included
  const [filters, setFilters] = useState(() => (back ? { ...EMPTY_FILTERS, ...back.filters } : { ...EMPTY_FILTERS, status: 'open', ...fromAddress(window.location.search) }));
  // v12: an organisation chosen in the palette while this page is already open
  const location = useLocation();
  useEffect(() => {
    const asked = Object.entries(fromAddress(location.search));
    if (asked.length) setFilters(f => (asked.every(([k, v]) => f[k] === v) ? f : { ...f, ...Object.fromEntries(asked) }));
  }, [location.search]);
  const [teamList, setTeamList] = useState([]);
  useEffect(() => { api.get('/teams').then(r => setTeamList(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, []);
  const [orgList, setOrgList] = useState([]);
  // Columns of the list (v5.4): chosen by each person, kept in their preferences
  const DEFAULT_COLS = ['user', 'status', 'priority', 'assignee', 'created', 'closedBy'];
  const [cols, setCols] = useState(DEFAULT_COLS);
  useEffect(() => { api.get('/profile/ui-prefs').then(r => { if (Array.isArray(r.data?.listColumns)) setCols(r.data.listColumns); }).catch(() => {}); }, []);
  const toggleCol = c => {
    const next = cols.includes(c) ? cols.filter(x => x !== c) : [...cols, c];
    setCols(next);
    api.put('/profile/ui-prefs', { listColumns: next }).catch(() => {});
  };
  const on = c => cols.includes(c);
  // v12.3: order and width of the columns, kept on the account (components/ListHeader.jsx)
  const prefs = useDisplayPrefs();
  const sortKey = prefs.ticketSort || '';
  const sortKeys = useMemo(() => parseSort(sortKey), [sortKey]);
  const [dragWidths, setDragWidths] = useState(null);
  const widths = dragWidths || (prefs.colWidths && Object.keys(prefs.colWidths).length ? prefs.colWidths : null);
  const shownCols = ['id', ...(on('user') ? ['user'] : []), 'subject', ...['type', 'status', 'priority', 'assignee', 'team', 'organization', 'created', 'last', 'closedBy'].filter(on)];
  const tableWidth = widths ? shownCols.reduce((n, c) => n + (widths[c] || 140), 28 + 40) : undefined;
  const head = {
    sort: sortKeys,
    onSort: (col, add) => { updateDisplayPrefs({ ticketSort: sortText(nextSort(sortKeys, col, add)) }).catch(() => {}); setPage(1); },
    onWidth: (col, px, done) => {
      // The first change starts from the widths shown, so that only this column moves
      const base = widths || Object.fromEntries([...tableRef.current.querySelectorAll('th[data-col]')].map(th => [th.dataset.col, th.offsetWidth]));
      const next = { ...base, [col]: Math.round(Math.min(900, Math.max(60, px))) };
      setDragWidths(done ? null : next);
      if (done) updateDisplayPrefs({ colWidths: next }).catch(() => {});
    },
    onReset: () => { setDragWidths(null); updateDisplayPrefs({ colWidths: {} }).catch(() => {}); },
  };
  // v12 (ROADMAP 1.15): tickets with a draft kept on the server (started on another device)
  const [serverDrafts, setServerDrafts] = useState(() => new Set());
  useEffect(() => { api.get('/tickets/drafts').then(r => setServerDrafts(new Set(Array.isArray(r.data) ? r.data : []))).catch(() => {}); }, []);
  // v12: where a view can be shared (teams, roles, whole staff)
  const [shareOpts, setShareOpts] = useState({ teams: [], roles: [], all: false });
  useEffect(() => {
    api.get('/ticket-views/share-options').then(r => setShareOpts({ teams: Array.isArray(r.data?.teams) ? r.data.teams : [], roles: Array.isArray(r.data?.roles) ? r.data.roles : [], all: !!r.data?.all })).catch(() => {});
  }, []);
  const [showKeys, setShowKeys] = useState(false);
  useEffect(() => { api.get('/organizations').then(r => setOrgList(Array.isArray(r.data) ? r.data : [])).catch(() => {}); }, []);
  const [activeView, setActiveView] = useState(back ? back.view : fromAddress(window.location.search).tag ? '' : 'open'); // built-in id or `saved:<id>`
  const [savedViews, setSavedViews] = useState([]);
  const [quickView, setQuickView] = useState(null);
  const [loading,     setLoading]     = useState(true);
  const [selected,    setSelected]    = useState(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);
  const [templates, setTemplates] = useState([]);
  const [customFields, setCustomFields] = useState([]);
  useEffect(() => { api.get('/fields').then(r => setCustomFields(r.data.filter(f => f.active))).catch(() => {}); }, []);
  const [staffList,  setStaffList]  = useState([]);
  const [tagList,    setTagList]    = useState([]);
  const [focusedRow, setFocusedRow] = useState(-1);

  const searchRef    = useRef(null);
  const [searchError, setSearchError] = useState('');
  // Bulk actions: each one needs its permission (checked again by the server)
  const can = perm => user?.role === 'fondateur' || user?.permissions?.includes(perm);
  const canBulk = ['reply_ticket', 'claim_ticket', 'close_ticket'].some(can);

  // Split view (Profile preference): the ticket opens next to the list on wide screens
  const [splitPref, setSplitPref] = useState(false);
  useEffect(() => { api.get('/profile/prefs').then(r => setSplitPref(!!r.data.splitView)).catch(() => {}); }, []);
  const [wide, setWide] = useState(() => window.matchMedia?.('(min-width: 1280px)').matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.('(min-width: 1280px)');
    if (!mq) return undefined;
    const on = e => setWide(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  const split = splitPref && wide;
  const [openId, setOpenId] = useState(null);
  // v12 (ROADMAP 3.6): share of the list in the split view (%), resizable, kept on the account
  const savedList = useDisplayPrefs().panels?.ticketList || 46;
  const [listPct, setListPct] = useState(savedList);
  useEffect(() => { setListPct(savedList); }, [savedList]);
  const splitRef = useRef(null);
  const openTicket = id => (split ? setOpenId(id) : navigate(`/tickets/${id}`));
  // Search in subjects (list filter) or in every message (full-text results)
  const [searchMode, setSearchModeState] = useState(() => { try { return localStorage.getItem('ticketSearchMode') || 'subject'; } catch { return 'subject'; } });
  const setSearchMode = m => { setSearchModeState(m); try { localStorage.setItem('ticketSearchMode', m); } catch { /* storage unavailable */ } };
  const messageSearch = searchMode === 'messages' && filters.subject.trim().length > 0;
  const tableRef     = useRef(null);

  const load = useCallback(async () => {
    if (messageSearch) return; // the full-text results replace the list
    setLoading(true);
    try {
      const params = {
        page,
        ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)),
        ...(sortKey ? { sort: sortKey } : {}),
      };
      const { data: res } = await api.get('/tickets', { params });
      setData(res);
      setSearchError('');
    } catch (err) {
      // Invalid search operator (étape:xyz, avant:2026-02-30…): explained under the search box
      if (err.response?.status === 400) setSearchError(err.response.data?.error || 'Recherche invalide');
    } finally {
      setLoading(false);
    }
  }, [page, filters, messageSearch, sortKey]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setSelected(new Set()); setFocusedRow(-1); }, [page, filters]);
  useAutoRefresh(load);

  /* Load staff + tags + templates */
  useEffect(() => {
    api.get('/tickets/staff').then(r => setStaffList(r.data)).catch(() => {});
    api.get('/ticket-views').then(r => {
      setSavedViews(r.data);
      const def = r.data.find(v => v.is_default);
      if (def && !back && !Object.keys(fromAddress(window.location.search)).length) applyView(`saved:${def.id}`, def.filters);
    }).catch(() => {});
    api.get('/tags').then(r => setTagList(r.data)).catch(() => {});
    api.get('/templates').then(r => setTemplates(r.data)).catch(() => {});
  }, []);

  // Known issues in progress (announced to new tickets)
  const [incidents, setIncidents] = useState([]);
  useEffect(() => { api.get('/incidents', { params: { active: 1 } }).then(r => setIncidents(r.data)).catch(() => {}); }, []);

  // Tickets a colleague has open right now: ticketId -> [viewers]
  const [presence, setPresence] = useState({});
  useEffect(() => { api.get('/tickets/presence').then(r => setPresence(r.data)).catch(() => {}); }, []);
  const viewersOf = id => (presence[id] || []).filter(v => v.userId !== user?.id);
  const viewersMark = id => {
    const v = viewersOf(id);
    if (!v.length) return null;
    const label = `Ouvert par ${v.map(x => x.username).join(', ')}`;
    return <span className="inline-flex items-center gap-0.5 text-amber-400" title={label} role="img" aria-label={label}><Eye size={11} />{v.length > 1 && <span className="text-[10px]">{v.length}</span>}</span>;
  };

  useSSE({
    resync: () => load(), // v12: events missed while disconnected
    presence: (d) => setPresence(p => ({ ...p, [d.ticketId]: d.viewers })),
    ticket: (d) => {
      setData(prev => ({
        ...prev,
        tickets: prev.tickets.map(t => t.id === d.id ? { ...t, ...d } : t),
      }));
    },
    new_ticket: () => {
      if (page === 1 && filters.status !== 'closed') load();
    },
  });

  const patchFilters = patch => { setFilters(f => ({ ...f, ...patch })); setPage(1); };
  // v15.1: priority and stage changed from the row, with the value shown (utils/ticketEditGuard.js)
  const editRow = async (t, key, value) => {
    const { url, field } = key === 'priority' ? { url: 'priority', field: 'priority' } : { url: 'move', field: 'stage' };
    try {
      await api.patch(`/tickets/${t.id}/${url}`, { [field]: value, expected: t[field] ?? null });
      setData(d => ({ ...d, tickets: d.tickets.map(x => (x.id === t.id ? { ...x, [field]: value } : x)) }));
      toast.success('Ticket mis à jour');
    } catch (err) {
      toast.error(err.response?.data?.error || 'Erreur');
      if (err.response?.status === 409) load();
    }
  };

  const applyView = (id, viewFilters) => {
    setActiveView(id);
    setFilters({ ...EMPTY_FILTERS, ...viewFilters });
    setPage(1);
  };

  const saveCurrentView = async () => {
    const name = window.prompt('Nom de la vue :');
    if (!name?.trim()) return;
    const viewFilters = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
    try {
      const { data: v } = await api.post('/ticket-views', { name: name.trim(), filters: viewFilters });
      setSavedViews(list => [...list, v].sort((a, b) => a.name.localeCompare(b.name)));
      setActiveView(`saved:${v.id}`);
      toast.success(`Vue « ${v.name} » enregistrée`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  const deleteView = async (v) => {
    if (!await confirmToast(`Supprimer la vue « ${v.name} » ?`)) return;
    try {
      await api.delete(`/ticket-views/${v.id}`);
      setSavedViews(list => list.filter(x => x.id !== v.id));
      if (activeView === `saved:${v.id}`) applyView('open', BUILTIN_VIEWS[0].filters);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  const toggleDefaultView = async (v) => {
    try {
      await api.patch(`/ticket-views/${v.id}`, { is_default: !v.is_default });
      setSavedViews(list => list.map(x => ({ ...x, is_default: x.id === v.id ? !v.is_default : false })));
      toast.success(v.is_default ? 'Vue par défaut retirée (retour à « Ouverts »)' : `« ${v.name} » est ta vue par défaut`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };

  // v12 (ROADMAP 1.13): sharing with a team, a role or the whole staff; pin in the sidebar; counters
  const shareValue = v => (v.shared_all ? 'all' : v.role_id ? `r:${v.role_id}` : v.team_id ? `t:${v.team_id}` : '');
  const shareView = async (v, value) => {
    const body = { team_id: null, role_id: null, shared_all: value === 'all' };
    if (value.startsWith('t:')) body.team_id = Number(value.slice(2));
    if (value.startsWith('r:')) body.role_id = Number(value.slice(2));
    try {
      await api.patch(`/ticket-views/${v.id}`, body);
      setSavedViews(l => l.map(x => (x.id === v.id ? { ...x, ...body } : x)));
      toast.success(value ? 'Vue partagée' : 'Vue gardée pour toi');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const toggleViewPin = async (v) => {
    try {
      if (v.pinned) await api.delete(`/ticket-views/${v.id}/pin`); else await api.post(`/ticket-views/${v.id}/pin`);
      setSavedViews(l => l.map(x => (x.id === v.id ? { ...x, pinned: !v.pinned } : x)));
      window.dispatchEvent(new Event('datick:view-pins'));
      toast.success(v.pinned ? 'Vue retirée de la barre latérale' : 'Vue épinglée dans la barre latérale');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const sharedLabel = v => (v.shared_all ? 'tout le staff' : v.role_name || v.team_name || '');
  const viewCounts = useViewCounts(useMemo(() => Object.fromEntries([
    ...BUILTIN_VIEWS.map(v => [v.id, v.filters]),
    ...savedViews.map(v => [`saved:${v.id}`, v.filters]),
  ]), [savedViews]));
  const countChip = key => (typeof viewCounts[key] === 'number'
    ? <span className="ml-1 text-[10px] tabular-nums">{viewCounts[key] > 999 ? '999+' : viewCounts[key]}</span> : null);
  // « /tickets?view=ID » (sidebar): open that saved view
  const viewParam = new URLSearchParams(location.search).get('view');
  useEffect(() => {
    if (!viewParam) return;
    const v = savedViews.find(x => String(x.id) === viewParam);
    if (v) applyView(`saved:${v.id}`, v.filters);
  }, [viewParam, savedViews]); // eslint-disable-line react-hooks/exhaustive-deps


  const activeFilters = Object.fromEntries(Object.entries(filters).filter(([, v]) => v));
  const viewLabel = BUILTIN_VIEWS.find(v => v.id === activeView) || savedViews.find(v => `saved:${v.id}` === activeView);

  const allIds      = data.tickets.map(t => t.id);
  const allSelected = allIds.length > 0 && allIds.every(id => selected.has(id));
  const someSelected = selected.size > 0;

  const toggleAll = () => {
    if (allSelected) {
      setSelected(prev => { const s = new Set(prev); allIds.forEach(id => s.delete(id)); return s; });
    } else {
      setSelected(prev => new Set([...prev, ...allIds]));
    }
  };

  const toggleOne = (id, e) => {
    e.stopPropagation();
    setSelected(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });
  };

  const bulkAction = async (action, value) => {
    const ids = [...selected];
    if (!ids.length) return;
    setBulkLoading(true);
    try {
      const { data: r } = await api.post('/tickets/bulk', { ids, action, value });
      const label = { close: 'fermé(s)', reopen: 'réouvert(s)', send_template: 'envoyé(s)', merge: `fusionné(s) dans #${r.into}` }[action] || 'mis à jour';
      toast.success(`${r.affected} ticket(s) ${label}`);
      if (r.errors?.length) toast.error(r.errors.join(' · '), { duration: 7000 });
      setSelected(new Set());
      await load();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Erreur');
    } finally {
      setBulkLoading(false);
    }
  };

  /* ── keyboard navigation ──────────────────────────────────── */
  useEffect(() => {
    function handler(e) {
      // Don't capture when typing in an input
      if (isTyping()) return;
      if (isSingleKey(e) && !singleKeysOn()) return;

      if (e.key === '/' || e.key === 's') {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.key === '?') { e.preventDefault(); setShowKeys(true); return; }
      if (e.key === 'j' || e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedRow(r => Math.min(r + 1, data.tickets.length - 1));
        return;
      }
      if (e.key === 'k' || e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedRow(r => Math.max(r - 1, 0));
        return;
      }
      if (e.key === 'Enter' && focusedRow >= 0) {
        e.preventDefault();
        const t = data.tickets[focusedRow];
        if (t) openTicket(t.id);
        return;
      }
      if (e.key === 'Escape') {
        setFocusedRow(-1);
        setSelected(new Set());
        setQuickView(null);
        return;
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [data.tickets, focusedRow, navigate, split]); // eslint-disable-line react-hooks/exhaustive-deps

  const colCount = (canBulk ? 1 : 0) + 3 + cols.length;


  return (
    <div ref={splitRef} className={split && openId ? 'flex items-start' : ''}>
      {showKeys && <ShortcutsHelp which="list" onClose={() => setShowKeys(false)} />}
    <div data-list-pane style={split && openId ? { width: `${listPct}%` } : undefined} className={`p-6 space-y-5 pb-24 min-w-0 ${split && openId ? 'shrink-0 overflow-x-auto' : ''}`}>

      {quickView && <QuickView ticket={quickView.ticket} x={quickView.x} y={quickView.y} messages={quickView.messages} />}

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="page-header">
          <h1>Tickets</h1>
          <p>{messageSearch ? "Recherche dans les messages" : `${data.total} ticket(s) trouvé(s)`}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        {!messageSearch && <PlayButton quiet disabled={!data.total} openOnly={filters.status === 'open'} label={viewLabel?.name || viewLabel?.label || 'Liste filtrée'} custom={!!viewLabel?.name}
          back={{ path: '/tickets', state: { list: { filters: activeFilters, view: activeView, page } } }}
          load={() => api.get('/tickets/ids', { params: { ...activeFilters, ...(sortKey ? { sort: sortKey } : {}) } }).then(r => {
            if (r.data.total > r.data.ids.length) toast(`Les ${r.data.ids.length} premiers tickets de la liste`, { icon: 'ℹ️' });
            return r.data.ids;
          }).catch(err => { toast.error(err.response?.data?.error || 'Erreur'); throw err; })} />}
        {(user?.role === 'fondateur' || user?.permissions?.includes('create_ticket')) && !user?.demo && <ContactMember />}
        {(user?.role === 'fondateur' || user?.permissions?.includes('close_ticket')) && <TicketTrash isFounder={user?.role === 'fondateur'} onChange={load} />}
        {user?.role === 'fondateur' && (
          <a
            href="/api/tickets/export"
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface border border-overlay/[0.07]
                       text-ink-3 hover:text-ink-1 hover:border-overlay/12 text-xs font-medium
                       transition-all duration-150"
          >
            <Download size={13} /> Export CSV
          </a>
        )}
        </div>
      </div>

      <PinnedTickets onOpen={openTicket} refreshKey={openId} />

      <Views {...{ activeView, applyView, countChip, deleteView, saveCurrentView, savedViews, shareOpts, shareValue, shareView, sharedLabel, toggleDefaultView, toggleViewPin }} />
      {/* One line whatever the number of incidents; the details on demand */}
      {incidents.length > 0 && (
        <details className="rounded-xl border border-amber-500/30 bg-amber-500/8 px-3 py-2 text-sm">
          <summary className="cursor-pointer flex items-center gap-2 text-ink-1">
            <Megaphone size={14} className="text-amber-400 shrink-0" aria-hidden="true" />
            <span className="min-w-0 truncate font-medium">{incidents.length === 1 ? `Incident en cours : ${incidents[0].title}` : `${incidents.length} incidents en cours : ${incidents.map(i => i.title).join(', ')}`}</span>
            <span className="ml-auto text-xs text-ink-3 shrink-0">Détails</span>
          </summary>
          <ul className="mt-2 space-y-1 text-xs text-ink-3">
            {incidents.map(inc => <li key={inc.id}><span className="text-ink-1 font-medium">{inc.title}</span>{' · '}<span>annoncé aux nouveaux tickets</span>{inc.subjects?.length ? ` (${inc.subjects.join(', ')})` : ''}{' · '}<span>{`${inc.members} membre(s) touché(s)`}</span></li>)}
          </ul>
          {can('manage_settings') && <Link to="/incidents" className="inline-block mt-2 text-xs text-primary-light hover:underline">Gérer</Link>}
        </details>
      )}

      <Filters {...{ customFields, data, filters, on, orgList, searchError, searchMode, searchRef, setActiveView, setFilters: patchFilters, setSearchMode, setShowKeys, staffList, tagList, teamList, toggleCol }} />
      {messageSearch ? <MessageSearch q={filters.subject} status={filters.status} /> : (<>
      <Rows {...{ allSelected, canBulk, canReply: can('reply_ticket'), colCount, data, editRow, filters, focusedRow, head, loading, navigate, on, openId, openTicket, orgList, selected, serverDrafts, setFocusedRow, setQuickView, shownCols, tableRef, tableWidth, teamList, toggleAll, toggleOne, user, viewersMark, widths }} />
      <Pagination page={page} pages={data.pages} onChange={setPage} />
      </>)}

      <BulkBar {...{ bulkAction, bulkLoading, can, canBulk, selected, setSelected, someSelected, staffList, tagList, templates }} />
    </div>
    {split && openId && (
      <Splitter label="Largeur de la liste" value={listPct} min={20} max={75} step={2} defaultValue={46}
        toValue={(dx, v) => v + (dx / (splitRef.current?.clientWidth || window.innerWidth)) * 100}
        onChange={setListPct} onCommit={p => updateDisplayPrefs({ panels: { ticketList: p } }).catch(() => {})}
        className="sticky top-0 h-screen" />
    )}
    {split && openId && (
      <section aria-label={`Ticket #${openId}`} className="flex-1 min-w-0 sticky top-0 h-screen overflow-y-auto border-l border-overlay/6">
        <TicketDetail key={openId} embeddedId={openId} onClose={() => setOpenId(null)} />
      </section>
    )}
    </div>
  );
}
