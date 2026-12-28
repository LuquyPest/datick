import React, { createContext, useContext, useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuth } from '../App';
import { uiLocale } from '../i18n';
import { useSSE } from '../hooks/useSSE';

// v12 (ROADMAP 3.4): the personal notifications are kept by the server (utils/notificationCenter.js):
// loaded at start, read / unread, removed, the same in every open tab (notif_sync). A new ticket
// stays a live notice of this tab only. While « do not disturb » is on, no toast (quiet).
const NotifCtx = createContext({
  notifications: [], unreadCount: 0, loaded: false,
  markRead: () => {}, markTicketRead: () => {}, markAllRead: () => {}, remove: () => {}, reload: () => {},
});

export const useNotifications = () => useContext(NotifCtx);

const SLOT = {
  given: ['Un créneau t\'est donné', '{} créneaux te sont donnés'], moved: ['Un de tes créneaux est déplacé', '{} de tes créneaux sont déplacés'],
  removed: ['Un créneau t\'est retiré', '{} créneaux te sont retirés'], changed: ['Tes créneaux changent', '{} de tes créneaux changent'],
};
// The text of a notification, from what the server kept (the same as the live event)
export function describe(event, d = {}, hidden = false) {
  const href = d.ticketId ? `/tickets/${d.ticketId}` : null;
  if (hidden) return { type: event, title: 'Notification', body: `Ticket #${d.ticketId} — tu ne le vois plus`, href: null };
  switch (event) {
    case 'new_ticket':
      return { type: 'new_ticket', title: 'Nouveau ticket', body: d.subject ? `${d.ownerTag} — ${d.subject}` : (d.ownerTag || 'Nouveau ticket'), href: d.id ? `/tickets/${d.id}` : null };
    case 'reminder':
      return { type: 'reminder', title: '⏰ Rappel', body: `Ticket #${d.ticketId}${d.subject ? ` — ${d.subject}` : ''}${d.note ? ` · ${d.note}` : ''}`, href };
    case 'low_rating':
      return { type: 'low_rating', title: 'Note basse', body: `Note ${d.rating}/5 de ${d.ownerTag} sur le ticket #${d.ticketId} — à recontacter`, href };
    case 'mention': {
      const body = d.grade
        ? `${d.by} a mentionné ton grade « ${d.grade} » dans le ticket #${d.ticketId} : ${d.excerpt}`
        : d.team // v12 (ROADMAP 3.3): one of your teams
          ? `${d.by} a mentionné ton équipe « ${d.team} » dans le ticket #${d.ticketId} : ${d.excerpt}`
          : `${d.by} t'a mentionné dans le ticket #${d.ticketId} : ${d.excerpt}`;
      return { type: 'mention', title: 'Mention', body, href };
    }
    case 'approval': {
      const body = d.decision
        ? `${d.by} a ${d.decision === 'approved' ? 'accordé' : 'refusé'} la validation du ticket #${d.ticketId}`
        : `${d.by} demande ton accord sur le ticket #${d.ticketId}${d.reminder ? ' (relance)' : ''}`;
      return { type: 'approval', title: d.decision ? 'Réponse à une validation' : 'Validation demandée', body, href };
    }
    case 'assigned':
      return { type: 'assigned', title: 'Ticket attribué', body: `${d.by} t'a attribué le ticket #${d.ticketId}${d.subject ? ` — ${d.subject}` : ''}`, href };
    case 'followed':
      if (d.kind === 'slot' && SLOT[d.change]) { // v22.3 (utils/slotNotify.js): said here in the language of the page
        const at = o => new Date(d.startsAt).toLocaleString(uiLocale(), o), day = at({ weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
        const end = new Date(d.endsAt).toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' });
        return { type: 'follow', title: d.n > 1 ? SLOT[d.change][1].replace('{}', d.n) : SLOT[d.change][0], body: [`${d.planning} : ${d.slotTitle}`, d.n > 1 ? `${day}…` : `${day} – ${end}`, d.by].filter(Boolean).join(' · '), href: '/planning' };
      }
    // falls through
    default: // followed: tickets followed, rules, tasks, contracts, knowledge base…
      // v12: a page of the dashboard (« /api-keys »), never an outside address
      return { type: 'follow', title: d.title || 'Notification', body: d.body || (d.subject ? `Ticket #${d.ticketId} — ${d.subject}` : ''), href: href || (typeof d.link === 'string' && /^\/[a-z]/.test(d.link) ? d.link : null) };
  }
}

const TOAST_ICON = { reminder: '⏰', low_rating: '⚠️', mention: '💬', approval: '🛂', assigned: '📌' };

// An item of the list: { id, event, ticketId, data, at, read, hidden, live }
const fromServer = n => ({ ...n, ...describe(n.event, n.data, n.hidden), timestamp: Date.parse(n.at) || Date.now() });

let _uid = 1;

function NotifListener({ addLive, applySync, reload }) {
  const live = event => data => addLive(event, data);
  useSSE({
    new_ticket: live('new_ticket'),
    reminder: live('reminder'),
    low_rating: live('low_rating'),
    mention: live('mention'),
    followed: live('followed'),
    approval: live('approval'),
    assigned: live('assigned'),
    notif_sync: applySync,
    resync: reload,
  });
  return null;
}

export function NotificationProvider({ children }) {
  const { user } = useAuth() || {};
  const staff = !!(user?.guildId && !user.needsTotp && ['support', 'fondateur'].includes(user.role));
  const [items, setItems] = useState([]);
  const [serverUnread, setServerUnread] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [spoken, setSpoken] = useState('');
  const staffRef = useRef(staff);
  staffRef.current = staff;

  const reload = useCallback(() => {
    if (!staffRef.current) return;
    api.get('/notifications/center', { params: { limit: 30 } }).then(({ data }) => {
      setItems(prev => [...prev.filter(n => n.live && n.event === 'new_ticket'), ...data.items.map(fromServer)]);
      setServerUnread(data.unread);
      setLoaded(true);
    }).catch(() => {});
  }, []);
  useEffect(() => { if (staff) reload(); else { setItems([]); setServerUnread(0); setLoaded(false); } }, [staff, user?.guildId, reload]);

  const addLive = useCallback((event, data) => {
    const kept = Number(data?.notifId) > 0;
    const n = { id: kept ? Number(data.notifId) : `live-${_uid++}`, live: !kept, event, ticketId: data?.ticketId || null, data, read: false, quiet: !!data?.quiet, timestamp: Date.now() };
    setItems(prev => (prev.some(x => x.id === n.id) ? prev : [{ ...n, ...describe(event, data) }, ...prev].slice(0, 100)));
    if (kept) setServerUnread(u => u + 1);
    if (!data?.quiet && TOAST_ICON[event]) {
      const { body } = describe(event, data);
      toast(event === 'reminder' ? `Rappel : ${body}` : body.slice(0, 140), { icon: TOAST_ICON[event], duration: event === 'reminder' ? 10000 : 6000 });
    }
    // A new ticket only moves the bell: a screen reader is told (v13, WCAG 4.1.3)
    if (!data?.quiet && event === 'new_ticket') setSpoken(describe(event, data).body);
  }, []);

  // What another tab (or this one) changed on the server
  const applySync = useCallback((s) => {
    setItems(prev => {
      if (s.removed) return prev.filter(n => !s.removed.includes(n.id));
      if (s.clearedRead) return prev.filter(n => !n.read || n.live);
      return prev.map(n => {
        const hit = s.all || (s.ids && s.ids.map(Number).includes(n.id)) || (s.ticketId && Number(n.ticketId) === Number(s.ticketId) && !n.live);
        return hit ? { ...n, read: s.read !== false } : n;
      });
    });
    if (Number.isInteger(s.unread)) setServerUnread(s.unread);
  }, []);

  const post = useCallback((body, local) => {
    setItems(prev => prev.map(n => (local(n) ? { ...n, read: body.read !== false } : n)));
    const kept = body.ids ? { ...body, ids: body.ids.filter(id => typeof id === 'number') } : body;
    if (kept.ids && !kept.ids.length) return Promise.resolve();
    return api.post('/notifications/center/read', kept).then(({ data }) => setServerUnread(data.unread)).catch(() => toast.error('Notifications non mises à jour'));
  }, []);
  const markRead = useCallback((ids, read = true) => post({ ids, read }, n => ids.includes(n.id)), [post]);
  const markTicketRead = useCallback(ticketId => post({ ticketId }, n => Number(n.ticketId) === Number(ticketId)), [post]);
  const markAllRead = useCallback(() => post({ all: true }, () => true), [post]);
  const remove = useCallback((id) => {
    setItems(prev => prev.filter(n => n.id !== id));
    if (typeof id !== 'number') return;
    api.delete(`/notifications/center/${id}`).then(({ data }) => setServerUnread(data.unread)).catch(() => {});
  }, []);

  const unreadCount = serverUnread + items.filter(n => n.live && !n.read).length;

  return (
    <NotifCtx.Provider value={{ notifications: items, unreadCount, loaded, markRead, markTicketRead, markAllRead, remove, reload }}>
      <NotifListener addLive={addLive} applySync={applySync} reload={reload} />
      <p role="status" className="sr-only">{spoken && <><span>Nouveau ticket</span> : <span translate="no">{spoken}</span></>}</p>
      {children}
    </NotifCtx.Provider>
  );
}
