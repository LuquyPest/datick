import { useSyncExternalStore } from 'react';
import toast from 'react-hot-toast';
import api from '../api';

// v15.2: « Traiter à la suite » — the tickets of a list one after the other. The list is taken when it
// starts and kept in this browser tab (a reload finds it again). A ticket a colleague has open, closed
// meanwhile or no longer visible is passed over, and said so.
//   { owner, label, custom, back: { path, state }, ids, at, marks: { id: 'done' | 'skipped' | 'busy' | 'gone' }, openOnly, tabs, ended }
//   tabs: the ticket tabs that were there before; those opened on the way leave with their ticket
const KEY = 'datick.play', AUTO = 'datick.play.auto';
const listeners = new Set();
const ownerOf = user => `${user?.id}:${user?.guildId}`;
let state = null, auto = true;
try { state = JSON.parse(sessionStorage.getItem(KEY)); auto = localStorage.getItem(AUTO) !== '0'; } catch { /* storage unavailable */ }

const emit = () => listeners.forEach(f => f());
function put(next) {
  state = next;
  try { if (next) sessionStorage.setItem(KEY, JSON.stringify(next)); else sessionStorage.removeItem(KEY); } catch { /* storage unavailable */ }
  emit();
}
const subscribe = f => { listeners.add(f); return () => listeners.delete(f); };

export const useAuto = () => useSyncExternalStore(subscribe, () => auto);
export function setAuto(on) { auto = on; try { localStorage.setItem(AUTO, on ? '1' : '0'); } catch { /* storage unavailable */ } emit(); }
// The run of this person in this space, or null
export function usePlay(user) {
  const s = useSyncExternalStore(subscribe, () => state);
  return s && s.owner === ownerOf(user) ? s : null;
}
export const isCurrent = (play, ticketId) => !!play && !play.ended && play.ids[play.at] === Number(ticketId);

// The first ticket to handle from `from`, in the direction of `step`: → { at, passed: [{ id, why, who }] }, at -1 when none is left
async function seek(run, me, from, step) {
  const passed = [];
  const open = (await api.get('/tickets/presence').catch(() => ({ data: {} }))).data || {};
  for (let start = from; start >= 0 && start < run.ids.length; start += step * 20) {
    const slice = Array.from({ length: 20 }, (_, i) => start + step * i).filter(i => i >= 0 && i < run.ids.length);
    const { data } = await api.get('/tickets/brief', { params: { ids: slice.map(i => run.ids[i]).join(',') } });
    for (const i of slice) {
      const id = run.ids[i], t = (Array.isArray(data) ? data : []).find(x => x.id === id);
      const others = (open[id] || []).filter(v => v.userId !== me);
      if (!t || (run.openOnly && t.status !== 'open')) passed.push({ id, why: 'gone' });
      else if (others.length) passed.push({ id, why: 'busy', who: others.map(v => v.username).join(', ') });
      else return { at: i, passed };
    }
  }
  return { at: -1, passed };
}
function tell(passed) {
  for (const p of passed.filter(x => x.why === 'busy').slice(0, 3)) toast(`#${p.id} passé : ouvert par ${p.who}`, { icon: '👀' });
}
const marksOf = (marks, passed) => ({ ...marks, ...Object.fromEntries(passed.filter(p => marks[p.id] !== 'done').map(p => [p.id, p.why])) });

export async function startPlay({ user, navigate, ids, label, custom = false, back, openOnly = true }) {
  const list = [...new Set(ids)].slice(0, 200);
  if (!list.length) { toast('Aucun ticket à traiter dans cette liste', { icon: 'ℹ️' }); return false; }
  const run = { owner: ownerOf(user), label, custom, back, ids: list, at: 0, marks: {}, openOnly, ended: false };
  try {
    const [found, prefs] = await Promise.all([seek(run, user?.id, 0, 1), api.get('/profile/ui-prefs').catch(() => ({ data: {} }))]);
    tell(found.passed);
    if (found.at === -1) { toast('Rien à traiter : ces tickets sont fermés, ou déjà ouverts par un collègue', { icon: 'ℹ️' }); return false; }
    put({ ...run, at: found.at, marks: marksOf({}, found.passed), tabs: Array.isArray(prefs.data?.ticketTabs) ? prefs.data.ticketTabs : [] });
    navigate(`/tickets/${list[found.at]}`);
    return true;
  } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); return false; }
}

let moving = false;
// mark: what happened to the ticket left ('done' after an answer or a closing, otherwise 'skipped')
export async function movePlay({ user, navigate, step = 1, mark = 'skipped' }) {
  if (!state || state.ended || moving) return;
  const run = state, id = run.ids[run.at];
  moving = true;
  try {
    const marks = step > 0 && run.marks[id] !== 'done' ? { ...run.marks, [id]: mark } : run.marks;
    if (step > 0) put({ ...run, marks });
    const found = await seek(run, user?.id, run.at + step, step);
    if (state?.ids !== run.ids) return; // left meanwhile
    tell(found.passed);
    if (found.at === -1) {
      if (step < 0) toast('Pas d\'autre ticket avant celui-ci', { icon: 'ℹ️' });
      else put({ ...run, marks: marksOf(marks, found.passed), ended: true });
      return;
    }
    put({ ...run, at: found.at, marks: step > 0 ? marksOf(marks, found.passed) : marks });
    navigate(`/tickets/${run.ids[found.at]}`);
  } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  finally { moving = false; }
}
export function markPlay(ticketId, mark) {
  if (isCurrent(state, ticketId) && state.marks[ticketId] !== mark) put({ ...state, marks: { ...state.marks, [ticketId]: mark } });
}
export const remaining = play => play.ids.filter(id => ['skipped', 'busy'].includes(play.marks[id]));
export function quitPlay(navigate) {
  const back = state?.back;
  put(null);
  if (navigate) navigate(back?.path || '/tickets', { state: back?.state });
}
// Tabs of the tickets already left behind (components/TicketTabs.jsx)
export const leftBehind = () => (state ? state.ids.filter((id, i) => (i !== state.at || state.ended) && state.marks[id] && !(state.tabs || []).includes(id)) : []);
