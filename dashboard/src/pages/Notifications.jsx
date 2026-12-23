import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Loader2, Moon, Trash2, Mail } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useSSE } from '../hooks/useSSE';
import { useNotifications, describe } from '../context/NotificationContext';
import { NotifRow } from '../components/NotificationBell';
import { groupByTicket } from '../utils/notifGroups';
import { byDay } from '../utils/days';
import { getLang } from '../i18n';
import { fmtDate } from '../utils/format';

// v12 (ROADMAP 3.4): the history of the notifications (kept 90 days), read / unread, grouped by
// ticket, and the person's « do not disturb » and digest settings.
const FIELD = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary transition-colors';
const EVENTS = { '': 'Toutes', mention: 'Mentions', assigned: 'Attributions', approval: 'Validations', reminder: 'Rappels', low_rating: 'Notes basses', followed: 'Suivi et automatismes' };
const fromServer = n => ({ ...n, ...describe(n.event, n.data, n.hidden), timestamp: Date.parse(n.at) || Date.now() });
const browserTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris'; } catch { return 'Europe/Paris'; } };
const pad = n => String(n).padStart(2, '0');
const localInput = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

function Settings() {
  const [s, setS] = useState(null);
  const [quiet, setQuiet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [custom, setCustom] = useState('');

  useEffect(() => {
    api.get('/notifications/center/settings').then(({ data }) => {
      setS({ ...data.settings, timezone: data.settings.quietStart || data.settings.digest !== 'off' ? data.settings.timezone : browserTz() });
      setQuiet(data.quiet);
    }).catch(() => toast.error('Réglages indisponibles'));
  }, []);
  if (!s) return <div className="flex justify-center py-6"><Loader2 className="animate-spin text-ink-4" size={18} /></div>;

  const save = async (patch = {}) => {
    const next = { ...s, ...patch, lang: getLang() };
    setSaving(true);
    try {
      const { data } = await api.put('/notifications/center/settings', next);
      setS(data.settings); setQuiet(data.quiet);
      toast.success('Réglages enregistrés');
    } catch (err) { toast.error(err.response?.data?.error || 'Enregistrement impossible'); }
    finally { setSaving(false); }
  };
  const dndFor = hours => save({ dndUntil: new Date(Date.now() + hours * 3600 * 1000).toISOString() });
  const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d; };

  return (
    <div className="space-y-5">
      <section aria-labelledby="dnd-title" className="space-y-2.5">
        <h2 id="dnd-title" className="text-sm font-semibold text-ink-1 flex items-center gap-2"><Moon size={14} aria-hidden="true" /> Ne pas déranger</h2>
        <p className="text-xs text-ink-4">Pendant ce temps, rien ne t'interrompt : ni bulle, ni notification du navigateur, ni message privé Discord, ni SMS. Tout reste dans le centre ; les e-mails suivent ton profil.</p>
        <p className={`text-xs font-medium ${quiet ? 'text-amber-300' : 'text-ink-3'}`} role="status">
          {quiet ? (s.dndUntil && new Date(s.dndUntil) > new Date() ? `Activé jusqu'au ${fmtDate(s.dndUntil)}` : 'Activé (heures calmes)') : 'Désactivé'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={saving} onClick={() => dndFor(1)} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/10 text-ink-2 hover:bg-overlay/6">1 heure</button>
          <button type="button" disabled={saving} onClick={() => dndFor(4)} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/10 text-ink-2 hover:bg-overlay/6">4 heures</button>
          <button type="button" disabled={saving} onClick={() => save({ dndUntil: tomorrow().toISOString() })} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/10 text-ink-2 hover:bg-overlay/6">Jusqu'à demain 8:00</button>
          {s.dndUntil && <button type="button" disabled={saving} onClick={() => save({ dndUntil: null })} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/10 text-ink-2 hover:bg-overlay/6">Reprendre maintenant</button>}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-ink-3 flex flex-col gap-1">Jusqu'au
            <input type="datetime-local" value={custom} min={localInput(new Date())} onChange={e => setCustom(e.target.value)} className={FIELD} />
          </label>
          <button type="button" disabled={saving || !custom} onClick={() => save({ dndUntil: new Date(custom).toISOString() })} className="px-3 py-2 rounded-lg text-xs bg-primary/15 text-primary-light border border-primary/30 disabled:opacity-50">Activer</button>
        </div>
      </section>

      <section aria-labelledby="quiet-title" className="space-y-2.5">
        <h2 id="quiet-title" className="text-sm font-semibold text-ink-1">Heures calmes, chaque jour</h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-ink-3 flex flex-col gap-1">De
            <input type="time" value={s.quietStart || ''} onChange={e => setS({ ...s, quietStart: e.target.value || null })} className={FIELD} />
          </label>
          <label className="text-xs text-ink-3 flex flex-col gap-1">À
            <input type="time" value={s.quietEnd || ''} onChange={e => setS({ ...s, quietEnd: e.target.value || null })} className={FIELD} />
          </label>
          <label className="text-xs text-ink-3 flex flex-col gap-1">Fuseau horaire
            <input value={s.timezone} onChange={e => setS({ ...s, timezone: e.target.value })} className={`${FIELD} w-48`} />
          </label>
          {(s.quietStart || s.quietEnd) && <button type="button" onClick={() => setS({ ...s, quietStart: null, quietEnd: null })} className="px-3 py-2 rounded-lg text-xs text-ink-3 hover:text-ink-1">Retirer</button>}
        </div>
      </section>

      <section aria-labelledby="digest-title" className="space-y-2.5">
        <h2 id="digest-title" className="text-sm font-semibold text-ink-1 flex items-center gap-2"><Mail size={14} aria-hidden="true" /> Résumé par e-mail</h2>
        <p className="text-xs text-ink-4">Ce qui est encore non lu, envoyé à l'adresse vérifiée de ton compte. Rien n'est envoyé quand tout est lu.</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-ink-3 flex flex-col gap-1">Fréquence
            <select value={s.digest} onChange={e => setS({ ...s, digest: e.target.value })} className={FIELD}>
              <option value="off">Jamais</option>
              <option value="daily">Chaque jour</option>
              <option value="weekly">Chaque lundi</option>
            </select>
          </label>
          {s.digest !== 'off' && (
            <label className="text-xs text-ink-3 flex flex-col gap-1">À
              <select value={s.digestHour} onChange={e => setS({ ...s, digestHour: Number(e.target.value) })} className={FIELD}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{`${pad(h)}:00`}</option>)}
              </select>
            </label>
          )}
        </div>
      </section>

      <button type="button" disabled={saving} onClick={() => save()} className="px-4 py-2 rounded-lg text-sm font-medium bg-primary text-white disabled:opacity-50">
        {saving ? 'Enregistrement…' : 'Enregistrer'}
      </button>
    </div>
  );
}

export default function Notifications() {
  const navigate = useNavigate();
  const { markRead, markTicketRead, markAllRead, remove, unreadCount } = useNotifications();
  const [items, setItems] = useState([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [unread, setUnread] = useState(false);
  const [event, setEvent] = useState('');
  const [grouped, setGrouped] = useState(true);
  const [tab, setTab] = useState('list');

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
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`px-3 py-1 rounded-md text-xs ${tab === k ? 'bg-surface-card text-ink-1' : 'text-ink-3'}`}>{label}</button>
          ))}
        </div>
      </div>

      {tab === 'settings' ? <div className="bg-surface-card border border-overlay/8 rounded-2xl p-5"><Settings /></div> : (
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
