import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Bell, BellRing, X, Ticket, UserPlus, AtSign, Star, AlarmClock, BadgeCheck, Check, CheckCheck, Circle, ChevronDown, ChevronRight, Moon } from 'lucide-react';
import { useNotifications } from '../context/NotificationContext';
import { groupByTicket, timeAgo } from '../utils/notifGroups';

export const ICON_MAP = { new_ticket: Ticket, assigned: UserPlus, mention: AtSign, low_rating: Star, reminder: AlarmClock, follow: BellRing, approval: BadgeCheck };

// One notification: opens its ticket (and marks it read), read / unread, remove
export function NotifRow({ n, onOpen, onToggleRead, onRemove, count = 0, expanded, onExpand, compact }) {
  const Icon = ICON_MAP[n.type] || Bell;
  return (
    <div className="relative flex items-start gap-2 group">
      <button onClick={onOpen} className={`flex-1 min-w-0 flex items-start gap-3 ${compact ? 'pl-10' : 'px-3.5'} py-2.5 hover:bg-overlay/4 text-left transition-colors pr-16`}>
        {!compact && (
          <div className="w-7 h-7 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
            <Icon size={13} className="text-primary-light" aria-hidden="true" />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className={`text-xs ${n.read ? 'text-ink-3' : 'font-semibold text-ink-1'} flex items-center gap-1.5`}>
            {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-label="Non lue" />}
            <span className="truncate">{n.title}</span>
            {n.quiet && <Moon size={10} className="text-ink-4 shrink-0" aria-label="Reçue pendant « Ne pas déranger »" />}
          </p>
          <p className="text-[11px] text-ink-3 truncate mt-0.5" translate="no">{n.body}</p>
          <p className="text-[10px] text-ink-4 mt-1">{timeAgo(n.timestamp)}</p>
        </div>
      </button>
      <div className="absolute right-2 top-2 flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        {count > 1 && onExpand && (
          <button onClick={onExpand} aria-expanded={!!expanded} aria-label={expanded ? 'Replier' : `Voir les ${count} notifications de ce ticket`} className="p-1 rounded text-ink-4 hover:text-ink-2">
            {expanded ? <ChevronDown size={11} aria-hidden="true" /> : <ChevronRight size={11} aria-hidden="true" />}
          </button>
        )}
        {typeof n.id === 'number' && (
          <button onClick={onToggleRead} aria-label={n.read ? 'Marquer comme non lue' : 'Marquer comme lue'} title={n.read ? 'Marquer comme non lue' : 'Marquer comme lue'} className="p-1 rounded text-ink-4 hover:text-ink-2">
            {n.read ? <Circle size={11} aria-hidden="true" /> : <Check size={11} aria-hidden="true" />}
          </button>
        )}
        <button onClick={onRemove} aria-label="Rejeter la notification" title="Rejeter la notification" className="p-1 rounded text-ink-4 hover:text-ink-2">
          <X size={11} aria-hidden="true" />
        </button>
      </div>
      {count > 1 && <span className="absolute right-2 bottom-2 text-[9px] px-1.5 rounded-full bg-overlay/8 text-ink-3 group-hover:hidden">+{count - 1}</span>}
    </div>
  );
}

export default function NotificationBell() {
  const { notifications, unreadCount, markRead, markTicketRead, markAllRead, remove } = useNotifications();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState({});
  const navigate = useNavigate();
  const ref = useRef(null);

  useEffect(() => {
    function handler(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const groups = groupByTicket(notifications).slice(0, 15);
  const openItem = (n, group) => {
    if (group?.ticketId) markTicketRead(group.ticketId);
    else if (!n.read) { if (typeof n.id === 'number') markRead([n.id]); else remove(n.id); }
    if (n.href) { navigate(n.href); setOpen(false); }
  };
  const rowProps = (n, group) => ({
    n, onOpen: () => openItem(n, group), onRemove: e => { e.stopPropagation(); remove(n.id); },
    onToggleRead: e => { e.stopPropagation(); markRead([n.id], !n.read); },
  });

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(o => !o)}
        aria-label={unreadCount > 0 ? `Notifications — ${unreadCount} non lue${unreadCount > 1 ? 's' : ''}` : 'Notifications'}
        aria-expanded={open}
        aria-controls="notif-panel"
        title="Notifications"
        className="relative p-1.5 rounded-lg text-ink-4 hover:text-ink-1 hover:bg-overlay/6
                   transition-all shrink-0"
      >
        <Bell size={13} aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 min-w-[1.75em] h-[1.75em] rounded-full bg-primary
                       text-white text-[8px] font-bold flex items-center justify-center
                       shadow-[0_0_8px_rgba(124,110,243,0.6)] leading-none"
          >
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          id="notif-panel"
          role="dialog"
          aria-label="Notifications"
          aria-live="polite"
          className="absolute bottom-full left-0 mb-2 w-80 bg-surface-card border border-overlay/10
                     rounded-2xl shadow-[0_8px_40px_rgba(0,0,0,0.7)] overflow-hidden animate-scale-in
                     z-50"
        >
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-overlay/6">
            <span className="text-xs font-semibold text-ink-2">Notifications</span>
            <div className="flex items-center gap-3">
              {unreadCount > 0 && (
                <button onClick={markAllRead} className="inline-flex items-center gap-1 text-[10px] text-ink-4 hover:text-ink-2 transition-colors">
                  <CheckCheck size={11} aria-hidden="true" /> Tout marquer comme lu
                </button>
              )}
              <Link to="/notifications" onClick={() => setOpen(false)} className="text-[10px] text-primary-light hover:underline">Tout voir</Link>
            </div>
          </div>

          <ul className="max-h-80 overflow-y-auto list-none m-0 p-0">
            {groups.length === 0 ? (
              <li className="text-xs text-ink-4 text-center py-6">Aucune notification</li>
            ) : groups.map(g => (
              <li key={g.key} className="border-b border-overlay/4 last:border-0">
                <NotifRow {...rowProps(g.items[0], g)} n={g.unread && g.items[0].read ? { ...g.items[0], read: false } : g.items[0]}
                  onToggleRead={e => { e.stopPropagation(); if (!g.unread) markRead([g.items[0].id], false); else if (g.ticketId) markTicketRead(g.ticketId); else markRead([g.items[0].id]); }}
                  count={g.items.length} expanded={expanded[g.key]} onExpand={e => { e.stopPropagation(); setExpanded(x => ({ ...x, [g.key]: !x[g.key] })); }} />
                {expanded[g.key] && g.items.slice(1).map(n => <NotifRow key={n.id} compact {...rowProps(n, null)} />)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
