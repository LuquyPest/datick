import React, { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../api';
import { useViewCounts } from '../../hooks/useViewCounts';
import { confirmToast } from '../../utils/confirmToast';
import { BUILTIN_VIEWS } from './shared';
import { askText } from '../../utils/ask';
import { sameLook } from '../kanban/display';

// What the ticket list and the Kanban board (v17) share: the choices of the filters, and the saved views
// The filters in use, in a fixed order, to compare them
const sorted = f => Object.fromEntries(Object.entries(f || {}).filter(([, v]) => v).sort(([a], [b]) => (a < b ? -1 : 1)));
const list = r => (Array.isArray(r.data) ? r.data : []);
export function useFilterLists() {
  const [lists, setLists] = useState({ teamList: [], orgList: [], customFields: [], staffList: [], tagList: [] });
  useEffect(() => {
    const put = (key, url, keep = x => x) => api.get(url).then(r => setLists(l => ({ ...l, [key]: keep(list(r)) }))).catch(() => {});
    put('teamList', '/teams'); put('orgList', '/organizations'); put('customFields', '/fields', l => l.filter(f => f.active)); put('staffList', '/tickets/staff'); put('tagList', '/tags');
  }, []);
  return lists;
}

// filters: those shown (saved with « Enregistrer la vue ») · start: the view on at first · keep: the default
// view does not replace what is asked · asked: a view of the address (?view=ID) · onApply(filters, board)
// v22.4 — display: how the board shows them (kanban/display.js), saved with the view; the list has none and keeps
// what the view holds
export default function useViews({ filters, start = 'open', keep = false, asked = null, display = null, onApply }) {
  const [activeView, setActiveView] = useState(start); // built-in id or `saved:<id>`
  const [savedViews, setSavedViews] = useState([]);
  // v12: where a view can be shared (teams, roles, whole staff)
  const [shareOpts, setShareOpts] = useState({ teams: [], roles: [], all: false });
  useEffect(() => {
    api.get('/ticket-views/share-options').then(r => setShareOpts({ teams: Array.isArray(r.data?.teams) ? r.data.teams : [], roles: Array.isArray(r.data?.roles) ? r.data.roles : [], all: !!r.data?.all })).catch(() => {});
  }, []);
  const [lastSaved, setLastSaved] = useState(null); // v20: the saved view the filters shown come from
  const applyView = (id, { board, ...viewFilters }) => { setActiveView(id); setLastSaved(String(id).startsWith('saved:') ? id : null); onApply(viewFilters, board); };
  const failed = err => toast.error(err.response?.data?.error || 'Erreur');
  useEffect(() => {
    api.get('/ticket-views').then(r => {
      setSavedViews(list(r));
      const def = list(r).find(v => v.is_default);
      if (def && !keep) applyView(`saved:${def.id}`, def.filters);
    }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // « ?view=ID » (sidebar): open that saved view
  useEffect(() => {
    const v = asked && savedViews.find(x => String(x.id) === asked);
    if (v) applyView(`saved:${v.id}`, v.filters);
  }, [asked, savedViews]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveCurrentView = async () => {
    const name = await askText('Nom de la vue :');
    if (!name?.trim()) return;
    const viewFilters = Object.fromEntries(Object.entries({ ...filters, board: display }).filter(([, v]) => v));
    try {
      const { data: v } = await api.post('/ticket-views', { name: name.trim(), filters: viewFilters });
      setSavedViews(l => [...l, v].sort((a, b) => a.name.localeCompare(b.name)));
      setActiveView(`saved:${v.id}`);
      toast.success(`Vue « ${v.name} » enregistrée`);
    } catch (err) { failed(err); }
  };

  // v20: a saved view renamed, or brought up to date with the filters shown
  const shown = JSON.stringify(sorted(filters));
  const sameFilters = v => { const { board, ...rest } = v.filters || {}; return JSON.stringify(sorted(rest)) === shown && (!display || !board || sameLook(board, display)); };
  const renameView = async v => {
    const name = (await askText('Nouveau nom de la vue :', v.name))?.trim();
    if (!name || name === v.name) return;
    try {
      await api.patch(`/ticket-views/${v.id}`, { name });
      setSavedViews(l => l.map(x => (x.id === v.id ? { ...x, name } : x)).sort((a, b) => a.name.localeCompare(b.name)));
      if (v.pinned) window.dispatchEvent(new Event('datick:view-pins'));
      toast.success('Vue renommée');
    } catch (err) { failed(err); }
  };
  const updateView = async v => {
    const next = sorted({ ...filters, board: display || v.filters?.board });
    try {
      await api.patch(`/ticket-views/${v.id}`, { filters: next });
      setSavedViews(l => l.map(x => (x.id === v.id ? { ...x, filters: next } : x)));
      setActiveView(`saved:${v.id}`); setLastSaved(`saved:${v.id}`);
      if (v.pinned) window.dispatchEvent(new Event('datick:view-pins'));
      toast.success(`Vue « ${v.name} » mise à jour`);
    } catch (err) { failed(err); }
  };
  const from = lastSaved && savedViews.find(v => `saved:${v.id}` === lastSaved && !v.shared);
  const changedView = from && !sameFilters(from) ? from : null;

  const deleteView = async (v) => {
    if (!await confirmToast(`Supprimer la vue « ${v.name} » ?`)) return;
    try {
      await api.delete(`/ticket-views/${v.id}`);
      setSavedViews(l => l.filter(x => x.id !== v.id));
      if (activeView === `saved:${v.id}`) applyView('open', BUILTIN_VIEWS[0].filters);
    } catch (err) { failed(err); }
  };

  const toggleDefaultView = async (v) => {
    try {
      await api.patch(`/ticket-views/${v.id}`, { is_default: !v.is_default });
      setSavedViews(l => l.map(x => ({ ...x, is_default: x.id === v.id ? !v.is_default : false })));
      toast.success(v.is_default ? 'Vue par défaut retirée (retour à « Ouverts »)' : `« ${v.name} » est ta vue par défaut`);
    } catch (err) { failed(err); }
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
    } catch (err) { failed(err); }
  };
  const toggleViewPin = async (v) => {
    try {
      if (v.pinned) await api.delete(`/ticket-views/${v.id}/pin`); else await api.post(`/ticket-views/${v.id}/pin`);
      setSavedViews(l => l.map(x => (x.id === v.id ? { ...x, pinned: !v.pinned } : x)));
      window.dispatchEvent(new Event('datick:view-pins'));
      toast.success(v.pinned ? 'Vue retirée de la barre latérale' : 'Vue épinglée dans la barre latérale');
    } catch (err) { failed(err); }
  };
  const sharedLabel = v => (v.shared_all ? 'tout le staff' : v.role_name || v.team_name || '');
  const viewCounts = useViewCounts(useMemo(() => Object.fromEntries([
    ...BUILTIN_VIEWS.map(v => [v.id, v.filters]),
    ...savedViews.map(v => [`saved:${v.id}`, v.filters]),
  ]), [savedViews]));
  const countChip = key => (typeof viewCounts[key] === 'number'
    ? <span className="ml-1 text-[10px] tabular-nums">{viewCounts[key] > 999 ? '999+' : viewCounts[key]}</span> : null);

  return { activeView, setActiveView, savedViews, applyView, changedView, countChip, deleteView, renameView, sameFilters, saveCurrentView, updateView, shareOpts, shareValue, shareView, sharedLabel, toggleDefaultView, toggleViewPin };
}
