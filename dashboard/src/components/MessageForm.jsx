import React, { useState } from 'react';
import { X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import ObjectPicker, { searchTickets } from './ObjectPicker';
import { PRIMARY, SECONDARY } from './RecordPage';
import { SecretChoice } from './TicketSecrets';
import useDialog from '../hooks/useDialog';

// A message that leaves later (utils/scheduledMessages.js), written or changed. v20: one window for the
// « Programmés » page and the ticket, where it starts from the text of the reply box
//   message: the one to change · ticket: { id, subject } already known · text: what is already written
const BOX = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';
// datetime-local works in local time: toISOString() would give UTC
export const local = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const MAX = 2000;
const nine = days => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(9, 0, 0, 0); return d; };
const nextMonday = () => nine((8 - new Date().getDay()) % 7 || 7);
export const SOON = [['Dans 2 heures', () => new Date(Date.now() + 2 * 3600000)], ['Demain 9 h', () => nine(1)], ['Lundi prochain 9 h', nextMonday]];

export default function MessageForm({ message = null, ticket: known = null, text = '', onClose, onSaved }) {
  const [secret, setSecret] = useState(null); // { types, resolve }
  const dialogRef = useDialog(onClose);
  const of = message ? { id: message.ticket_id, subject: message.subject } : known;
  const [ticket, setTicket] = useState(of ? { id: of.id, name: `#${of.id} ${of.subject || ''}` } : null);
  const [content, setContent] = useState(message?.content || text), [at, setAt] = useState(message ? local(new Date(message.send_at)) : ''), [busy, setBusy] = useState(false);
  const send = body => (message ? api.patch(`/messages/${message.id}`, body) : api.post('/messages', { ...body, ticket_id: ticket.id }));
  const submit = async e => {
    e.preventDefault();
    if (!ticket || !content.trim() || !at) { toast.error('Tous les champs sont requis'); return; }
    setBusy(true);
    // An absolute instant, not the browser's wall-clock time
    const body = { content, send_at: new Date(at).toISOString() };
    try {
      try { await send(body); } catch (err) {
        // The same question as for an answer sent at once: a link that opens once, or the text as it is
        const types = err.response?.status === 409 && err.response.data?.secret?.types;
        if (!types) throw err;
        const choice = await new Promise(resolve => setSecret({ types, resolve }));
        setSecret(null);
        if (!choice) { setBusy(false); return; }
        await send({ ...body, secrets: choice });
      }
      toast.success(message ? 'Message modifié' : 'Message programmé');
      onSaved(); onClose();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Erreur'); setBusy(false);
      if (err.response?.status === 409) { onSaved(); onClose(); } // it left meanwhile
    }
  };
  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
        <form ref={dialogRef} aria-labelledby="message-title" onSubmit={submit} className="bg-surface-card border border-overlay/8 rounded-2xl p-6 w-full max-w-md max-h-[92vh] overflow-y-auto shadow-2xl space-y-4">
          <div className="flex items-center justify-between"><h2 id="message-title" className="text-base font-semibold text-ink-1">{message ? 'Modifier ce message' : 'Programmer un message'}</h2><button type="button" aria-label="Fermer" onClick={onClose} className="tap text-ink-3 hover:text-ink-1"><X size={16} /></button></div>
          <div className="space-y-1"><p className="text-xs text-ink-3">Ticket</p>
            {of ? <p translate="no" className="text-sm text-ink-1 wrap-anywhere">{ticket.name}</p> : <ObjectPicker value={ticket} onPick={setTicket} search={searchTickets} label="Ticket" placeholder="Numéro, sujet ou demandeur" />}</div>
          <label className="block space-y-1"><span className="block text-xs text-ink-3">Message</span><textarea rows={5} value={content} maxLength={MAX} onChange={e => setContent(e.target.value)} className={BOX} />
            {content.length > MAX - 200 && <span className="block text-xs text-ink-3">{`${content.length} sur ${MAX} caractères`}</span>}</label>
          {/\{\{[a-z][a-z0-9_]*\}\}/i.test(content) && <p className="text-xs text-ink-3">Les variables seront remplies au moment de l'envoi.</p>}
          <div className="space-y-2">
            <label className="block space-y-1"><span className="block text-xs text-ink-3">Envoyer le</span><input type="datetime-local" min={local(new Date(Date.now() + 2 * 60000))} value={at} onChange={e => setAt(e.target.value)} className={BOX} /></label>
            <div role="group" aria-label="Dates proposées" className="flex flex-wrap gap-1.5">{SOON.map(([label, when]) => <button key={label} type="button" onClick={() => setAt(local(when()))} className="px-2 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1">{label}</button>)}</div>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className={SECONDARY}>Annuler</button><button type="submit" disabled={busy} className={PRIMARY}>{message ? 'Enregistrer' : 'Programmer'}</button></div>
        </form>
      </div>
      {secret && <SecretChoice types={secret.types} internal={false} onChoice={secret.resolve} />}
    </>
  );
}
