import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Loader2, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useSSE } from '../hooks/useSSE';
import { useNotifications, describe } from '../context/NotificationContext';
import { NotifRow } from '../components/NotificationBell';
import { groupByTicket } from '../utils/notifGroups';
import { byDay } from '../utils/days';
import NotificationSettings from '../components/NotificationSettings';
import { useParam } from '../components/Connections';

// v12 (ROADMAP 3.4): the history of the notifications (kept 90 days), read / unread, grouped by
// ticket; the tab « Réglages » is the one of the profile (components/NotificationSettings.jsx).
const FIELD = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary transition-colors';
const EVENTS = { '': 'Toutes', mention: 'Mentions', assigned: 'Attributions', approval: 'Validations', reminder: 'Rappels', low_rating: 'Notes basses', followed: 'Suivi et automatismes' };
const fromServer = n => ({ ...n, ...describe(n.event, n.data, n.hidden), timestamp: Date.parse(n.at) || Date.now() });

export default function Notifications() {
  const navigate = useNavigate();
  const { markRead, markTicketRead, markAllRead, remove, unreadCount } = useNotifications();
  const [items, setItems] = useState([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [unread, setUnread] = useState(false);
  const [event, setEvent] = useState('');
  const [grouped, setGrouped] = useState(true);
  const [wanted, setTab] = useParam('onglet'), tab = wanted === 'reglages' ? 'settings' : 'list';

  const load = useCallback(async (before) => {
    setLoading(true);
    try {
      const { data } = await api.get('/notifications/center', { params: { limit: 50, unread: unread ? 1 : undefined, event: event || undefined, before } });
      setItems(prev => (before ? [...prev, ...data.items.map(fromServer)] : data.items.map(fromServer)));
      setMore(data.more);
    } catch { toast.error('Notifications indisponibles'); }
    finally { setLoading(false); }
  }, [unread, event]);
  useEffect(() => { load(); }, [load]);

  // What the bell, another tab or this page changed
  useSSE({
    notif_sync: s => setItems(prev => {
      if (s.removed) return prev.filter(n => !s.removed.includes(n.id));
      if (s.clearedRead) return prev.filter(n => !n.read);
      return prev.map(n => ((s.all || (s.ids && s.ids.map(Number).includes(n.id)) || (s.ticketId && Number(n.ticketId) === Number(s.ticketId))) ? { ...n, read: s.read !== false } : n));
    }),
  });

  const clearRead = async () => {
    try { const { data } = await api.delete('/notifications/center'); toast.success(`${data.removed} notification(s) effacée(s)`); load(); }
    catch { toast.error('Effacement impossible'); }
  };
  const open = (n, group) => {
    if (group?.ticketId) markTicketRead(group.ticketId); else if (!n.read) markRead([n.id]);
    if (n.href) navigate(n.href);
  };
  const row = (n, group, extra = {}) => (
    <NotifRow key={n.id} n={n} onOpen={() => open(n, group)} onRemove={e => { e.stopPropagation(); remove(n.id); }}
      onToggleRead={e => { e.stopPropagation(); markRead([n.id], !n.read); }} {...extra} />
  );
  const groups = grouped ? groupByTicket(items) : items.map(n => ({ key: `n${n.id}`, ticketId: null, items: [n], unread: n.read ? 0 : 1 }));

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold text-ink-1 flex items-center gap-2"><Bell size={18} aria-hidden="true" /> Notifications</h1>
        <div role="tablist" className="flex gap-1 bg-overlay/4 rounded-lg p-1">
          {[['list', 'Historique'], ['settings', 'Réglages']].map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k === 'settings' ? 'reglages' : '', { volet: '', evenement: '' })} className={`px-3 py-1 rounded-md text-xs ${tab === k ? 'bg-surface-card text-ink-1' : 'text-ink-3'}`}>{label}</button>
          ))}
        </div>
      </div>

      {tab === 'settings' ? <NotificationSettings /> : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <select aria-label="Type de notification" value={event} onChange={e => setEvent(e.target.value)} className={FIELD}>
              {Object.entries(EVENTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
            <label className="text-xs text-ink-3 flex items-center gap-1.5"><input type="checkbox" checked={unread} onChange={e => setUnread(e.target.checked)} /> Non lues seulement</label>
            <label className="text-xs text-ink-3 flex items-center gap-1.5"><input type="checkbox" checked={grouped} onChange={e => setGrouped(e.target.checked)} /> Regrouper par ticket</label>
            <div className="flex-1" />
            {unreadCount > 0 && <button onClick={markAllRead} className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-ink-1"><CheckCheck size={13} aria-hidden="true" /> Tout marquer comme lu</button>}
            <button onClick={clearRead} className="inline-flex items-center gap-1 text-xs text-ink-3 hover:text-ink-1"><Trash2 size={13} aria-hidden="true" /> Effacer les lues</button>
          </div>
          <p className="text-xs text-ink-4">Les notifications sont gardées 90 jours.</p>

          {!loading && !groups.length && (
            <div className="bg-surface-card border border-overlay/8 rounded-2xl text-sm text-ink-3 text-center py-10 space-y-2">
              <p>{unread || event ? 'Aucune notification avec ces filtres' : 'Aucune notification'}</p>
              {(unread || event) && <button type="button" onClick={() => { setUnread(false); setEvent(''); }} className="tap text-xs text-primary-light underline">Tout afficher</button>}
            </div>
          )}
          {byDay(groups, g => g.items[0].timestamp).map(d => (
          <section key={d.key} className="space-y-1.5">
          <h2 className="text-xs font-semibold text-ink-3 first-letter:uppercase">{d.label}</h2>
          <ul className="bg-surface-card border border-overlay/8 rounded-2xl overflow-hidden list-none m-0 p-0">
            {d.items.map(g => (
              <li key={g.key} className="border-b border-overlay/4 last:border-0">
                {row(g.unread && g.items[0].read ? { ...g.items[0], read: false } : g.items[0], g)}
                {g.items.slice(1).map(n => row(n, null, { compact: true }))}
              </li>
            ))}
          </ul>
          </section>))}
          {loading && <div className="flex justify-center py-4"><Loader2 className="animate-spin text-ink-4" size={18} /></div>}
          {more && !loading && <button onClick={() => load(items[items.length - 1]?.id)} className="w-full py-2 text-xs text-ink-3 hover:text-ink-1">Plus ancien</button>}
        </>
      )}
    </div>
  );
}
