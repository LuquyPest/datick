import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../api';

// Unsent replies and notes, kept per user / server / ticket in this browser's localStorage.
// Storage can be missing (private window, blocked site data): everything degrades to plain state.
// v12 (ROADMAP 1.15): with `sync` ({ ticketId, kind }), the draft is also kept on the server
// (utils/ticketDrafts.js) and follows the person from one device to another: the most recent of the
// two copies wins when the ticket opens, and each change is sent a moment after typing stops.
const PREFIX = 'draft:';
const MAX_AGE = 30 * 24 * 3600 * 1000;

// { text, at } of a stored draft ({ text: '', at: 0 } when there is none)
function readEntry(key) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return { text: '', at: 0 };
    const { text, at } = JSON.parse(raw);
    if (Date.now() - at > MAX_AGE) { localStorage.removeItem(PREFIX + key); return { text: '', at: 0 }; }
    return typeof text === 'string' ? { text, at: Number(at) || 0 } : { text: '', at: 0 };
  } catch { return { text: '', at: 0 }; }
}
const read = key => readEntry(key).text;

function write(key, text, at = Date.now()) {
  try {
    if (text) localStorage.setItem(PREFIX + key, JSON.stringify({ text, at }));
    else localStorage.removeItem(PREFIX + key);
  } catch { /* storage unavailable */ }
}

// One request per ticket for its two drafts (reply and note), shared by the hooks of the page
const pending = new Map();
function serverDrafts(ticketId) {
  const hit = pending.get(ticketId);
  if (hit && Date.now() - hit.at < 5000) return hit.promise;
  const promise = api.get(`/tickets/${ticketId}/drafts`).then(r => (r.data && typeof r.data === 'object' ? r.data : {})).catch(() => ({}));
  pending.set(ticketId, { at: Date.now(), promise });
  return promise;
}

// Drops expired drafts (called once per page load)
export function purgeOldDrafts() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) read(k.slice(PREFIX.length));
    }
  } catch { /* storage unavailable */ }
}

// Signing out wipes every draft (shared computer): unsent replies can hold private content
export function clearAllDrafts() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) localStorage.removeItem(k);
    }
  } catch { /* storage unavailable */ }
}

// The text was sent while another ticket was already shown: its copy here goes away
export const dropDraft = key => write(key, '');

export function hasDraft(prefix) {
  try {
    for (let i = 0; i < localStorage.length; i++) if (localStorage.key(i)?.startsWith(PREFIX + prefix)) return true;
  } catch { /* storage unavailable */ }
  return false;
}

// Something else than a reply (the article being written, pages/kb/KbEditor.jsx): kept the same way, so
// that it expires and leaves with the others at sign-out. → { value, at } or null
export function readObjectDraft(key) {
  const { text, at } = readEntry(key);
  try { const value = text ? JSON.parse(text) : null; return value && typeof value === 'object' ? { value, at } : null; } catch { return null; }
}
export const writeObjectDraft = (key, value) => write(key, value ? JSON.stringify(value) : '');

// [text, setText, restored]: restored is true while the text is a draft left on a previous visit
export default function useDraft(key, sync = null) {
  const load = k => { const text = k ? read(k) : ''; return { key: k, text, restored: !!text }; };
  const [state, setState] = useState(() => load(key));
  // The key changed (other ticket): show that ticket's draft
  if (state.key !== key) setState(load(key));

  const ticketId = sync?.ticketId || null, kind = sync?.kind || null;
  const timer = useRef(null);
  const target = useRef(null);
  target.current = key && ticketId && kind ? { key, ticketId, kind } : null;
  const push = (t, text) => api.put(`/tickets/${t.ticketId}/drafts/${t.kind}`, { text }).catch(() => {});

  // On opening: the server's copy if it is more recent, otherwise ours goes up
  useEffect(() => {
    const t = target.current;
    if (!t) return undefined;
    let live = true;
    serverDrafts(t.ticketId).then(drafts => {
      if (!live || target.current?.key !== t.key) return;
      const remote = drafts[t.kind];
      const local = readEntry(t.key);
      const remoteAt = remote ? Date.parse(remote.updatedAt) || 0 : 0;
      if (remote?.text && remoteAt > local.at) {
        write(t.key, remote.text, remoteAt);
        setState(s => (s.key === t.key ? { ...s, text: remote.text, restored: true } : s));
      } else if (local.text && !remote) push(t, local.text);
    });
    return () => { live = false; };
  }, [key, ticketId, kind]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(timer.current), [key]);

  const setText = useCallback(v => {
    setState(s => {
      const text = typeof v === 'function' ? v(s.text) : v;
      if (s.key) write(s.key, text);
      const t = target.current;
      if (t && t.key === s.key) {
        // Sent once typing stops; a later change (or the reply being sent: '') replaces it
        clearTimeout(timer.current);
        timer.current = setTimeout(() => push(t, text), text ? 1200 : 0);
      }
      return { ...s, text, restored: s.restored && !!text };
    });
  }, []);

  return [state.text, setText, state.restored];
}
