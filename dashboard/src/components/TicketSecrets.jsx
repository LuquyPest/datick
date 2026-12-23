import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Eye, EyeOff, KeyRound, Link2, Loader2, ShieldAlert, Trash2, X } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';
import useDialog from '../hooks/useDialog';
import { useSSE } from '../hooks/useSSE';
import { ask } from '../utils/ask';

// Secrets of a ticket (v12, utils/ticketSecrets.js): those masked in the messages, the values given or
// asked through a link that works once. A value read stays on screen 60 seconds at most.
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const SMALL = 'px-2.5 py-1.5 rounded-lg text-[11px] font-semibold disabled:opacity-50 inline-flex items-center gap-1';
const SHOWN_MS = 60000;
export const SECRET_TYPE = { password: 'Mot de passe', pin: 'Code PIN', key: 'Clé ou jeton', private_key: 'Clé privée', card: 'Numéro de carte' };
const STATE = {
  waiting: ['En attente', 'text-amber-300'], opened: ['Ouvert', 'text-emerald-400'], received: ['Reçu', 'text-emerald-400'], kept: ['Masqué', 'text-ink-3'],
  expired: ['Expiré', 'text-ink-4'], revoked: ['Annulé', 'text-ink-4'], erased: ['Effacé', 'text-ink-4'],
};
const HOURS = [[1, '1 heure'], [24, '24 heures'], [72, '3 jours'], [168, '7 jours']];
const errorOf = err => toast.error(err.response?.data?.error || 'Erreur');
const copy = text => navigator.clipboard.writeText(text).then(() => toast.success('Copié'), () => toast.error('Copie impossible'));

// Reads a value, shows it, hides it again
export function RevealSecret({ ticketId, id, label }) {
  const [value, setValue] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (value === null) return undefined;
    const t = setTimeout(() => setValue(null), SHOWN_MS);
    return () => clearTimeout(t);
  }, [value]);
  const read = async () => {
    setBusy(true);
    try { setValue((await api.post(`/tickets/${ticketId}/secrets/${id}/reveal`)).data.value); } catch (err) { errorOf(err); }
    setBusy(false);
  };
  if (value === null) return (
    <button type="button" onClick={read} disabled={busy} aria-label={`Voir : ${label}`} title="La lecture est inscrite au journal"
      className="inline-flex items-center gap-1 text-[11px] text-primary-light hover:underline disabled:opacity-50">
      {busy ? <Loader2 size={11} className="animate-spin" /> : <Eye size={11} aria-hidden="true" />}Voir
    </button>
  );
  return (
    <span className="inline-flex items-center gap-1.5 max-w-full">
      <code translate="no" className="text-xs text-ink-1 bg-overlay/6 rounded px-1.5 py-0.5 break-all whitespace-pre-wrap max-h-40 overflow-y-auto">{value}</code>
      <button type="button" onClick={() => copy(value)} aria-label="Copier le secret" className="p-1 text-ink-3 hover:text-ink-1"><Copy size={11} /></button>
      <button type="button" onClick={() => setValue(null)} aria-label="Cacher le secret" className="p-1 text-ink-3 hover:text-ink-1"><EyeOff size={11} /></button>
    </span>
  );
}

// Under a message: what was masked in it, and what still looks like a secret
export function NoteSecrets({ ticketId, note, canRead, onMasked }) {
  const [busy, setBusy] = useState(false);
  const hidden = note.hidden || [];
  const types = note.deleted_at ? [] : note.secret_types || [];
  if (!hidden.length && !types.length) return null;
  const mask = async () => {
    setBusy(true);
    try {
      const { data } = await api.post(`/tickets/${ticketId}/notes/${note.id}/mask`);
      toast.success('Secret masqué : la valeur reste lisible dans la fiche');
      if (data.elsewhere) toast('Il reste des copies hors de Datick (MP, e-mail, message tapé dans le salon) : fais changer ce secret.', { duration: 9000, icon: '⚠️' });
      onMasked();
    } catch (err) { errorOf(err); }
    setBusy(false);
  };
  return (
    <div className="flex flex-col gap-1 max-w-sm">
      {hidden.map(h => (
        <div key={h.id} className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3">
          <KeyRound size={11} aria-hidden="true" /><span>{SECRET_TYPE[h.type] || 'Secret'}</span>
          {h.readable ? canRead && <RevealSecret ticketId={ticketId} id={h.id} label={SECRET_TYPE[h.type] || 'Secret'} /> : <span className="text-ink-4">Effacé</span>}
        </div>
      ))}
      {types.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-amber-300">
          <ShieldAlert size={11} aria-hidden="true" />
          <span>Secret lisible dans ce message :</span>
          {types.map(t => <span key={t} className="font-semibold">{SECRET_TYPE[t] || 'Secret'}</span>)}
          {canRead && <button type="button" onClick={mask} disabled={busy} className="text-primary-light hover:underline disabled:opacity-50">Masquer</button>}
        </div>
      )}
    </div>
  );
}

// The message about to leave holds a secret: what to do with it. onChoice('link' | 'mask' | 'send' | null)
export function SecretChoice({ types, internal, onChoice }) {
  const ref = useDialog(() => onChoice(null));
  return (
    <div ref={ref} className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Secret dans le message">
      <div className="w-full max-w-md bg-surface-card border border-overlay/8 rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldAlert size={16} className="text-amber-300" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-ink-1 mr-auto">Ce message contient un secret</h2>
          <button type="button" onClick={() => onChoice(null)} aria-label="Fermer" className="p-1 text-ink-3 hover:text-ink-1"><X size={14} /></button>
        </div>
        <p className="text-xs text-ink-2 flex flex-wrap gap-1.5">{types.map(t => <span key={t} className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300">{SECRET_TYPE[t] || 'Secret'}</span>)}</p>
        <p className="text-xs text-ink-3">{internal
          ? 'Écrit tel quel, il reste lisible dans la note, les notifications et les exports. Masqué, il reste lisible d\'un clic dans la fiche, et chaque lecture est inscrite au journal.'
          : 'Écrit tel quel, il reste lisible dans la conversation et dans la messagerie du demandeur. Un lien à usage unique s\'ouvre une seule fois, puis le secret est effacé.'}</p>
        <div className="flex flex-col gap-2">
          <button type="button" autoFocus onClick={() => onChoice(internal ? 'mask' : 'link')} className="py-2 rounded-xl text-xs font-semibold bg-primary text-white inline-flex items-center justify-center gap-1.5">
            {internal ? <><EyeOff size={12} aria-hidden="true" />Masquer et enregistrer</> : <><Link2 size={12} aria-hidden="true" />Remplacer par un lien à usage unique</>}
          </button>
          <button type="button" onClick={() => onChoice(null)} className="py-2 rounded-xl text-xs text-ink-1 border border-overlay/8 hover:bg-overlay/4">Modifier le message</button>
          <button type="button" onClick={() => onChoice('send')} className="py-2 rounded-xl text-xs text-ink-3 hover:text-ink-1">{internal ? 'Enregistrer tel quel' : 'Envoyer tel quel'}</button>
        </div>
      </div>
    </div>
  );
}

// Column of the ticket
export default function TicketSecrets({ ticketId, onInsert = null }) {
  const [list, setList] = useState(null);
  const [form, setForm] = useState(null); // { kind: share | request, label, value, hours }
  const [link, setLink] = useState(null); // { url, kind, label } just made, shown once
  const [busy, setBusy] = useState(false);
  const current = useRef(ticketId);
  current.current = ticketId;
  const load = useCallback(() => {
    api.get(`/tickets/${ticketId}/secrets`).then(r => { if (current.current === ticketId) setList(Array.isArray(r.data?.secrets) ? r.data.secrets : []); }).catch(() => setList(null));
  }, [ticketId]);
  useEffect(() => { setForm(null); setLink(null); load(); }, [load]);
  useSSE({ secret: d => { if (d.ticketId === Number(ticketId)) load(); }, resync: load });
  if (list === null) return null;

  const start = kind => { setLink(null); setForm(f => (f?.kind === kind ? null : { kind, label: '', value: '', hours: 24 })); };
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const create = async e => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { label: form.label, hours: Number(form.hours) };
      const { data } = form.kind === 'share' ? await api.post(`/tickets/${ticketId}/secrets`, { ...body, value: form.value }) : await api.post(`/tickets/${ticketId}/secrets/request`, body);
      setLink({ url: data.url, kind: form.kind, label: form.label.trim() });
      setForm(null);
      load();
    } catch (err) { errorOf(err); }
    setBusy(false);
  };
  const erase = async s => {
    if (!await ask(s.state === 'waiting' ? 'Annuler ce lien ? Il ne s\'ouvrira plus.' : 'Effacer ce secret ? Plus personne ne pourra le lire.')) return;
    try { await api.delete(`/tickets/${ticketId}/secrets/${s.id}`); load(); } catch (err) { errorOf(err); }
  };
  const insert = () => { onInsert(link.label ? `${link.label} : ${link.url}` : link.url); setLink(null); toast.success('Lien ajouté à la réponse'); };

  return (
    <section aria-label="Secrets" className="space-y-2">
      <h3 className="text-xs font-semibold text-ink-2 inline-flex items-center gap-1.5"><KeyRound size={12} aria-hidden="true" />Secrets</h3>
      <div className="flex flex-wrap gap-1.5">
        {[['share', 'Partager un secret'], ['request', 'Demander un secret']].map(([k, label]) => (
          <button key={k} type="button" onClick={() => start(k)} aria-expanded={form?.kind === k} className={`${SMALL} border border-overlay/8 text-ink-2 hover:text-ink-1 hover:bg-overlay/4`}>{label}</button>
        ))}
      </div>
      {form && (
        <form onSubmit={create} className="space-y-1.5">
          <input value={form.label} onChange={e => set('label', e.target.value)} maxLength={100} required={form.kind === 'request'} autoFocus autoComplete="off"
            placeholder={form.kind === 'request' ? 'Ce que tu demandes (mot de passe du routeur…)' : 'Nom (facultatif)'} aria-label={form.kind === 'request' ? 'Ce que tu demandes' : 'Nom du secret'} className={INPUT} />
          {form.kind === 'share' && <textarea value={form.value} onChange={e => set('value', e.target.value)} rows={2} maxLength={4000} required autoComplete="off" spellCheck={false}
            placeholder="Le secret" aria-label="Le secret à partager" className={`${INPUT} font-mono`} />}
          <label className="block text-[11px] text-ink-3">Le lien expire après
            <select value={form.hours} onChange={e => set('hours', e.target.value)} className={`${INPUT} mt-1`}>{HOURS.map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select>
          </label>
          <p className="text-[10px] text-ink-4">{form.kind === 'share' ? 'Le lien s\'ouvre une seule fois, puis le secret est effacé. Toi non plus, tu ne pourras plus le relire.' : 'Le demandeur écrit le secret sur une page à part. Il arrive ici chiffré ; chaque lecture est inscrite au journal.'}</p>
          <button type="submit" disabled={busy} className={`${SMALL} bg-primary text-white`}>{busy ? <Loader2 size={11} className="animate-spin" /> : <Link2 size={11} aria-hidden="true" />}Créer le lien</button>
        </form>
      )}
      {link && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-2 space-y-1.5" role="status">
          <p className="text-[11px] text-ink-2">Lien créé. Il n'est affiché qu'une fois : envoie-le au demandeur, ne l'ouvre pas toi-même.</p>
          <code translate="no" className="block text-[10px] text-ink-3 break-all">{link.url}</code>
          <div className="flex flex-wrap gap-1.5">
            {onInsert && <button type="button" onClick={insert} className={`${SMALL} bg-primary text-white`}>Ajouter à la réponse</button>}
            <button type="button" onClick={() => copy(link.url)} className={`${SMALL} border border-overlay/8 text-ink-2 hover:text-ink-1`}><Copy size={11} aria-hidden="true" />Copier</button>
          </div>
        </div>
      )}
      {list.length === 0 && !form && !link && <p className="text-[11px] text-ink-4">Aucun secret dans ce ticket.</p>}
      <ul className="space-y-1.5">
        {list.map(s => (
          <li key={s.id} className="text-[11px] space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {s.label ? <span className="text-ink-1 break-all" translate="no">{s.label}</span> : <span className="text-ink-1">{SECRET_TYPE[s.type] || 'Secret'}</span>}
              <span className={STATE[s.state]?.[1]}>{STATE[s.state]?.[0] || s.state}</span>
              {s.readable && <RevealSecret ticketId={ticketId} id={s.id} label={s.label || SECRET_TYPE[s.type] || 'Secret'} />}
              {(s.readable || s.state === 'waiting') && <button type="button" onClick={() => erase(s)} aria-label={s.state === 'waiting' ? 'Annuler le lien' : 'Effacer le secret'} className="p-0.5 text-ink-4 hover:text-red-400"><Trash2 size={11} /></button>}
            </div>
            <p className="text-ink-4">
              <span>{s.kind === 'share' ? 'Partagé' : s.kind === 'request' ? 'Demandé' : 'Dans un message'}</span> · <span translate="no">{s.by || '—'}</span> · {fmtDate(s.usedAt || s.createdAt)}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
