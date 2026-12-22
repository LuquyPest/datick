import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown, KeyRound, Loader2, MailWarning, Mails, Paperclip, Plus, Send } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import useDraft, { dropDraft } from '../../hooks/useDraft';
import { useSSE } from '../../hooks/useSSE';
import { fmtDate } from '../../utils/format';
import AddressList from '../../components/AddressList';
import MessageContent from '../../components/MessageContent';
import { RevealSecret, SECRET_TYPE } from '../../components/TicketSecrets';

// « Tiers » tab (v14.3, utils/sideConversations.js): e-mails exchanged with somebody outside the ticket
// (supplier, carrier…). The requester never sees them.
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-2.5 py-2 text-sm focus:outline-hidden focus:border-primary';
const BTN = 'px-3 py-1.5 rounded-lg text-xs font-medium text-ink-2 hover:text-ink-1 border border-overlay/8 hover:bg-overlay/4 disabled:opacity-50';
const MAIN = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-primary text-white hover:bg-primary-light disabled:opacity-50';
const DELIVERY = { failed: 'Pas parti', bounced: 'Non remis', pending: 'En attente d\'envoi', cancelled: 'Envoi annulé' };
const when = d => fmtDate(d, { dateStyle: 'short', timeStyle: 'short' });
const fail = err => toast.error(err.response?.data?.error || 'Erreur');

// The files of the ticket that can go with the message
function FilePicker({ files, value, onChange }) {
  if (!files.length) return null;
  return (
    <details className="text-xs">
      <summary className="inline-flex min-h-6 items-center gap-1.5 cursor-pointer text-ink-3 hover:text-ink-1"><Paperclip size={12} aria-hidden="true" />{`Joindre des fichiers du ticket (${value.length})`}</summary>
      <ul className="mt-1.5 max-h-36 overflow-y-auto space-y-0.5">
        {files.map(f => (
          <li key={f.id}><label className="flex min-h-6 items-center gap-2 text-ink-2 cursor-pointer">
            <input type="checkbox" className="accent-primary" checked={value.includes(f.id)} onChange={e => onChange(e.target.checked ? [...value, f.id] : value.filter(x => x !== f.id))} />
            <span className="truncate" translate="no">{f.filename}</span>
          </label></li>
        ))}
      </ul>
    </details>
  );
}

function Mail({ ticketId, m, canWrite }) {
  const out = m.direction === 'out';
  return (
    <li className={`rounded-xl border px-3 py-2.5 space-y-1.5 ${out ? 'border-primary/20 bg-primary/5 sm:ml-8' : 'border-overlay/8 bg-surface sm:mr-8'}`}>
      <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-ink-3">
        <span className="font-semibold text-ink-1" translate="no">{m.author}</span>
        <span>{out ? 'a écrit au tiers' : 'a répondu'}</span><span>{when(m.createdAt)}</span>
        {DELIVERY[m.delivery] && <span className={`inline-flex items-center gap-1 font-semibold ${m.delivery === 'pending' ? 'text-amber-300' : 'text-red-400'}`}><MailWarning size={11} aria-hidden="true" />{DELIVERY[m.delivery]}</span>}
      </p>
      {m.deliveryError && <p className="text-[11px] text-ink-3 wrap-break-word" translate="no">{m.deliveryError}</p>}
      <div className="text-sm text-ink-1 leading-relaxed whitespace-pre-wrap wrap-break-word"><MessageContent text={m.content} /></div>
      {m.hidden.map(h => (
        <p key={h.id} className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3"><KeyRound size={11} aria-hidden="true" /><span>{SECRET_TYPE[h.type] || 'Secret'}</span>
          {h.readable ? canWrite && <RevealSecret ticketId={ticketId} id={h.id} label={SECRET_TYPE[h.type] || 'Secret'} /> : <span>Effacé</span>}</p>
      ))}
      {(m.files.length > 0 || m.sentFiles.length > 0) && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Pièces jointes du message">
          {m.files.map(f => <li key={f.id}><a href={`/api/tickets/${ticketId}/attachments/${f.id}`} download translate="no" className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1"><Paperclip size={12} aria-hidden="true" />{f.filename}</a></li>)}
          {m.sentFiles.map((f, i) => <li key={`s${i}`} translate="no" className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-3"><Paperclip size={12} aria-hidden="true" />{f}</li>)}
        </ul>
      )}
    </li>
  );
}

function Thread({ ticket, conv, open, onToggle, canWrite, files, withSecrets, draftKey, reload }) {
  const key = draftKey && `${draftKey}:tiers:${conv.id}`;
  const [text, setText] = useDraft(key);
  const [picked, setPicked] = useState([]);
  const [copies, setCopies] = useState(null); // the other people, when changed here
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const { data } = await withSecrets(false, extra => api.post(`/tickets/${ticket.id}/side/${conv.id}/messages`, { message: text, fileIds: picked, ...(copies ? { copies } : {}), ...extra }));
      if (data) {
        if (key) dropDraft(key);
        setText(''); setPicked([]); setCopies(null);
        if (data.delivery === 'sent') toast.success('E-mail envoyé'); else toast.error('L\'e-mail n\'est pas parti : la raison est dans la conversation');
        reload();
      }
    } catch (err) { fail(err); }
    setBusy(false);
  };
  const setStatus = status => api.post(`/tickets/${ticket.id}/side/${conv.id}/status`, { status }).then(reload).catch(fail);
  return (
    <li className="bg-surface-card rounded-xl border border-overlay/8">
      <button type="button" onClick={onToggle} aria-expanded={open} className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-overlay/3 rounded-xl">
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink-1 truncate" translate="no">{conv.subject}</span>
          <span className="block text-xs text-ink-3 truncate"><span translate="no">{[conv.name ? `${conv.name} · ${conv.address}` : conv.address, ...conv.copies.map(c => c.address)].join(', ')}</span> · <span>{when(conv.lastAt)}</span></span>
        </span>
        {conv.unread > 0 && <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary text-white">Nouvelle réponse</span>}
        {conv.status === 'closed' && <span className="shrink-0 px-2 py-0.5 rounded-full text-[11px] bg-overlay/6 text-ink-3">Terminée</span>}
        <ChevronDown size={15} className={`shrink-0 text-ink-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-3">
          <ul className="space-y-2">{conv.messages.map(m => <Mail key={m.id} ticketId={ticket.id} m={m} canWrite={canWrite} />)}</ul>
          {canWrite && ticket.status === 'open' && (
            <div className="space-y-2">
              <textarea value={text} onChange={e => setText(e.target.value)} rows={3} maxLength={8000} aria-label="Message au tiers" placeholder="Répondre au tiers…" className={`${INPUT} resize-y`} />
              <label className="block text-xs text-ink-3">Autres destinataires<AddressList value={copies || conv.copies.map(c => c.address)} onChange={setCopies} placeholder="Séparés par des virgules" className={`${INPUT} mt-1`} /></label>
              <FilePicker files={files} value={picked} onChange={setPicked} />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={send} disabled={busy || !text.trim()} className={MAIN}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} aria-hidden="true" />}Envoyer au tiers</button>
                <button type="button" onClick={() => setStatus(conv.status === 'closed' ? 'open' : 'closed')} className={BTN}>{conv.status === 'closed' ? 'Rouvrir' : 'Marquer comme terminée'}</button>
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export default function SideTab({ ticket, canWrite, withSecrets, draftKey, tabCard, onRead }) {
  const [data, setData] = useState(null);
  const [files, setFiles] = useState([]);
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState(null); // { address, name, copies, subject, message, fileIds }
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get(`/tickets/${ticket.id}/side`).then(r => { setData(r.data); return r.data; }).catch(() => { setData({ conversations: [], known: [], blocked: null, error: true }); return null; }), [ticket.id]);
  useEffect(() => {
    load().then(d => { if (d?.conversations.length === 1) setOpen(d.conversations[0].id); });
    api.get(`/tickets/${ticket.id}/attachments`).then(r => setFiles((r.data || []).filter(f => !f.restricted))).catch(() => {});
  }, [load, ticket.id]);
  useSSE({ side: d => { if (d.ticketId === ticket.id) load(); }, resync: load });

  // Opened by somebody who can answer: read
  const unread = data?.conversations.find(c => c.id === open)?.unread || 0;
  useEffect(() => {
    if (open && unread && canWrite) api.post(`/tickets/${ticket.id}/side/${open}/read`).then(() => { load(); onRead(); }).catch(() => {});
  }, [open, unread, canWrite, ticket.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <div role="tabpanel" id="panel-tiers" aria-labelledby="tab-tiers"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const start = async e => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data: r } = await withSecrets(false, extra => api.post(`/tickets/${ticket.id}/side`, { ...form, ...extra }));
      if (r) {
        if (r.delivery === 'sent') toast.success('E-mail envoyé'); else toast.error('L\'e-mail n\'est pas parti : la raison est dans la conversation');
        setForm(null); setOpen(r.id); load(); onRead();
      }
    } catch (err) { fail(err); }
    setBusy(false);
  };
  const mayStart = canWrite && ticket.status === 'open' && !data.blocked;
  // The files a third party sent can go on to another one
  const all = [...files, ...data.conversations.flatMap(c => c.messages.flatMap(m => m.files))];
  return (
    <div role="tabpanel" id="panel-tiers" aria-labelledby="tab-tiers" className="space-y-4 max-w-3xl">
      <div className={`${tabCard} flex flex-wrap items-center gap-3`}>
        <p className="flex-1 min-w-52 text-sm text-ink-2">Écris à un fournisseur, un transporteur ou un autre service sans quitter le ticket. <strong className="font-semibold text-ink-1">Le demandeur ne voit rien de ces échanges.</strong></p>
        {mayStart && !form && <button type="button" onClick={() => setForm({ address: '', name: '', copies: [], subject: ticket.subject || '', message: '', fileIds: [] })} className={MAIN}><Plus size={13} aria-hidden="true" />Écrire à un tiers</button>}
        {data.blocked === 'confidential' && <p className="w-full text-xs text-ink-3">Un ticket confidentiel n'a pas de conversation avec un tiers.</p>}
        {data.blocked === 'email' && <p className="w-full text-xs text-ink-3">Règle d'abord la boîte e-mail de l'espace dans les paramètres (Intégrations) : c'est elle qui envoie et reçoit.</p>}
      </div>
      {form && (
        <form onSubmit={start} className={`${tabCard} space-y-3`} aria-label="Nouvelle conversation avec un tiers">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs text-ink-3">Adresse e-mail<input type="email" required autoFocus maxLength={254} list="tiers-connus" value={form.address} onChange={e => { const known = data.known.find(k => k.address === e.target.value); setForm(f => ({ ...f, address: e.target.value, name: known?.name || f.name })); }} placeholder="sav@fournisseur.fr" className={`${INPUT} mt-1`} /></label>
            <label className="text-xs text-ink-3">Nom (facultatif)<input maxLength={100} value={form.name} onChange={e => set('name', e.target.value)} className={`${INPUT} mt-1`} /></label>
          </div>
          <datalist id="tiers-connus">{data.known.map(k => <option key={k.address} value={k.address}>{k.name || ''}</option>)}</datalist>
          <label className="block text-xs text-ink-3">Autres destinataires (facultatif)<AddressList value={form.copies} onChange={v => set('copies', v)} placeholder="Séparés par des virgules" className={`${INPUT} mt-1`} /><span className="block mt-1">Ils voient les adresses des uns et des autres, et leurs réponses arrivent ici aussi.</span></label>
          <label className="block text-xs text-ink-3">Objet de l'e-mail<input required maxLength={150} value={form.subject} onChange={e => set('subject', e.target.value)} className={`${INPUT} mt-1`} /></label>
          <label className="block text-xs text-ink-3">Message<textarea required rows={5} maxLength={8000} value={form.message} onChange={e => set('message', e.target.value)} className={`${INPUT} mt-1 resize-y`} /></label>
          <FilePicker files={all} value={form.fileIds} onChange={v => set('fileIds', v)} />
          <p className="text-xs text-ink-3">Seul ce message part : ni la conversation du ticket, ni le nom du demandeur.</p>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy || !form.address.trim() || !form.subject.trim() || !form.message.trim()} className={MAIN}>{busy ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} aria-hidden="true" />}Envoyer au tiers</button>
            <button type="button" onClick={() => setForm(null)} className={BTN}>Annuler</button>
          </div>
        </form>
      )}
      {data.error && <p className="text-sm text-red-400">Ces conversations n'ont pas pu être chargées.</p>}
      {!data.error && !data.conversations.length && !form && !data.blocked && (
        <p className="flex items-center gap-2 text-sm text-ink-3"><Mails size={15} aria-hidden="true" /><span>Aucune conversation avec un tiers sur ce ticket.</span></p>
      )}
      <ul className="space-y-3">
        {data.conversations.map(c => (
          <Thread key={c.id} ticket={ticket} conv={c} open={open === c.id} onToggle={() => setOpen(o => (o === c.id ? null : c.id))} canWrite={canWrite && !data.blocked}
            files={all} withSecrets={withSecrets} draftKey={draftKey} reload={load} />
        ))}
      </ul>
    </div>
  );
}
