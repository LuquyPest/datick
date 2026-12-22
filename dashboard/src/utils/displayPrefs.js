import { useEffect, useState } from 'react';
import api from '../api';
import { setDatePrefs } from './format';

// v12 (ROADMAP 3.6): display preferences of the account, the same on every device —
// theme, time zone, date order, clock, open sections of the menu, width of the resizable panels.
// Kept in this browser (first paint without waiting) and on the account (PUT /api/profile/prefs
// { display }); the account wins when the dashboard loads (adoptAccountDisplay).
const KEY = 'displayPrefs';
const listeners = new Set();
let state = {};
try { state = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { state = {}; }
// Before this store: the theme and the menu sections were kept here only
try {
  if (!state.theme && localStorage.getItem('theme')) state.theme = localStorage.getItem('theme');
  if (!state.sidebarGroups && localStorage.getItem('sidebar.groups')) state.sidebarGroups = JSON.parse(localStorage.getItem('sidebar.groups'));
} catch { /* storage unavailable */ }
setDatePrefs(state);

const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable */ } };
const notify = () => { for (const fn of listeners) fn(state); };

function merge(patch) {
  const next = { ...state, ...patch };
  if (patch.panels) next.panels = { ...(state.panels || {}), ...patch.panels };
  if (patch.sidebarGroups) next.sidebarGroups = { ...(state.sidebarGroups || {}), ...patch.sidebarGroups };
  if (patch.lists) next.lists = { ...(state.lists || {}), ...patch.lists };
  state = next;
  setDatePrefs(state);
  persist();
  notify();
}

export const getDisplayPrefs = () => state;
// v12 (ROADMAP 3.8, WCAG 2.1.4): shortcuts made of a single character key (j, k, r, ?, « g » then a
// letter…) can be turned off; Ctrl / ⌘ shortcuts, arrows, Enter and Escape stay
export const singleKeysOn = () => state.singleKeys !== false;
export const isSingleKey = e => e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey;

// What is changed here goes to the account a moment later (several changes, one request)
let pending = {};
let timer = null;
export function updateDisplayPrefs(patch, { delay = 600 } = {}) {
  merge(patch);
  pending = { ...pending, ...patch, ...(patch.panels ? { panels: { ...(pending.panels || {}), ...patch.panels } } : {}),
    ...(patch.sidebarGroups ? { sidebarGroups: { ...(pending.sidebarGroups || {}), ...patch.sidebarGroups } } : {}),
    ...(patch.lists ? { lists: { ...(pending.lists || {}), ...patch.lists } } : {}) };
  clearTimeout(timer);
  return new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      const body = pending;
      pending = {};
      api.put('/profile/prefs', { display: body }).then(resolve, reject);
    }, delay);
  });
}

// The account's preferences (chosen on another device) replace those of this browser
export function adoptAccountDisplay(display) {
  if (!display || typeof display !== 'object' || !Object.keys(display).length) {
    // Nothing on the account yet: what this browser had becomes the account's
    const local = Object.fromEntries(Object.entries(state).filter(([, v]) => v !== undefined));
    if (Object.keys(local).length) api.put('/profile/prefs', { display: local }).catch(() => {});
    return;
  }
  merge(display);
}

export function useDisplayPrefs() {
  const [prefs, setPrefs] = useState(state);
  useEffect(() => {
    listeners.add(setPrefs);
    return () => { listeners.delete(setPrefs); };
  }, []);
  return prefs;
}
