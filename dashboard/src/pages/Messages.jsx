import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api';
import MessageForm from '../components/MessageForm';
import { PRIMARY } from '../components/RecordPage';
import { confirmToast } from '../utils/confirmToast';
import { byDay } from '../utils/days';
import { fmtDate } from '../utils/format';

// Messages that leave later (utils/scheduledMessages.js). v17: the ticket is found by its subject or
// requester, a message can be changed until it leaves, those to come are shown day by day
const time = d => fmtDate(d, { hour: '2-digit', minute: '2-digit' });
function Line({ m, children }) {
  return (
    <li className="flex flex-wrap sm:flex-nowrap items-start gap-x-4 gap-y-1 px-4 py-3">
      <time dateTime={new Date(m.send_at).toISOString()} className="w-12 shrink-0 text-sm font-medium text-ink-1 tabular-nums">{time(m.send_at)}</time>
      <div className="flex-1 min-w-0 space-y-1">
        <p className="flex flex-wrap items-center gap-x-2 text-xs text-ink-3"><Link to={`/tickets/${m.ticket_id}`} translate="no" className="text-primary-light underline wrap-anywhere">{`#${m.ticket_id} ${m.subject || ''}`}</Link><span translate="no">{m.owner_tag}</span><span>{`par ${m.sender_tag}`}</span></p>
        <p translate="no" className="text-sm text-ink-2 whitespace-pre-wrap wrap-anywhere">{m.content}</p>
      </div>
      {children}
    </li>
  );
}
const Days = ({ messages, side }) => byDay(messages, m => m.send_at).map(d => (
  <section key={d.key} className="space-y-2">
    <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-1"><span className="first-letter:uppercase">{d.label}</span><span className="text-xs font-normal text-ink-3 tabular-nums">{d.items.length}</span></h3>
    <ul className="bg-surface-card border border-overlay/6 rounded-2xl divide-y divide-overlay/5">{d.items.map(m => <Line key={m.id} m={m}>{side(m)}</Line>)}</ul>
  </section>
));

export default function Messages() {
  const [tab, setTab] = useState('pending'), [messages, setMessages] = useState(null), [loading, setLoading] = useState(true), [form, setForm] = useState(null); // form: true or the message
  const load = useCallback(() => {
    setLoading(true);
    return api.get('/messages', { params: { state: tab } }).then(r => setMessages(Array.isArray(r.data) ? r.data : [])).catch(() => setMessages([])).finally(() => setLoading(false));
  }, [tab]);
  useEffect(() => { setMessages(null); load(); }, [load]);

  const cancel = async id => {
    if (!await confirmToast('Annuler ce message programmé ?')) return;
    try { await api.delete(`/messages/${id}`); setMessages(l => l.filter(x => x.id !== id)); toast.success('Message annulé'); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); load(); }
  };
  const iconBtn = 'tap p-1.5 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6';
  const pending = m => {
    if (m.ticket_status !== 'open') return <span className="text-xs text-amber-400">Ticket fermé : ne partira pas</span>;
    return m.editable && <span className="flex gap-1 shrink-0"><button type="button" onClick={() => setForm(m)} aria-label={`Modifier le message du ticket #${m.ticket_id}`} title="Modifier" className={iconBtn}><Pencil size={14} /></button><button type="button" onClick={() => cancel(m.id)} aria-label={`Annuler le message du ticket #${m.ticket_id}`} title="Annuler" className={iconBtn}><Trash2 size={14} /></button></span>;
  };
  const sent = m => (m.sent_at ? <span className="text-xs text-emerald-400">Envoyé</span> : <span className="text-xs text-amber-400">Non envoyé : ticket fermé</span>);

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-4xl">
      {form && <MessageForm message={form === true ? null : form} onClose={() => setForm(null)} onSaved={load} />}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 flex items-start gap-2.5"><CalendarClock size={20} className="text-primary-light mt-1" aria-hidden="true" /><div><h1 className="text-xl font-bold text-ink-1">Messages programmés</h1><p className="text-sm text-ink-3">Des réponses écrites maintenant, envoyées au demandeur plus tard.</p></div></div>
        <div className="flex items-center gap-2">
          <button type="button" aria-label="Actualiser" title="Actualiser" onClick={load} className={iconBtn}><RefreshCw size={16} className={loading ? 'animate-spin' : ''} /></button>
          <button type="button" onClick={() => setForm(true)} className={PRIMARY}><Plus size={13} aria-hidden="true" />Programmer</button>
        </div>
      </div>
      <nav aria-label="Messages" className="flex gap-1 border-b border-overlay/8">
        {[['pending', 'À envoyer'], ['sent', 'Déjà passés']].map(([id, label]) => <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)} className={`px-3 py-2 text-sm border-b-2 -mb-px ${tab === id ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>{label}</button>)}
      </nav>
      {!messages ? <p className="py-8 text-center text-sm text-ink-3">Chargement...</p>
        : !messages.length ? <p className="rounded-2xl border border-overlay/6 bg-surface-card p-8 text-center text-sm text-ink-3">{tab === 'pending' ? 'Aucun message programmé' : 'Aucun message envoyé'}</p>
          : <Days messages={messages} side={tab === 'pending' ? pending : sent} />}
    </div>
  );
}
