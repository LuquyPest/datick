import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { GitMerge, UsersRound } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import KindIcon from '../../components/KindIcon';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { fmtDate } from '../../utils/format';
import { ask } from '../../utils/ask';

// v20.1: two contact cards that look like the same person, side by side: keep one, or say they are
// two people (web/routes/clients.js). The merge is the one of the contact page.
const urlOf = id => `/profils/${encodeURIComponent(id)}`;
const LINES = [
  ['Adresse e-mail', c => (c.email ? <span translate="no">{c.email}</span> : null)],
  ['Organisation', c => (c.organization ? <span translate="no">{c.organization}</span> : null)],
  ['Tickets', c => `${c.tickets} dont ${c.open} ouvert(s)`],
  ['Dernière activité', c => (c.lastAt ? fmtDate(c.lastAt, { dateStyle: 'short' }) : null)],
  ['Fiche créée le', c => fmtDate(c.createdAt, { dateStyle: 'short' })],
  ['Notes', c => (c.notes ? 'Oui' : null)],
];
export const WHY = { email: 'Même adresse e-mail', name: 'Même nom' };

export default function Pair({ pair, canWrite, onDone }) {
  const [busy, setBusy] = useState(false);
  const run = async (f, said) => { setBusy(true); try { await f(); toast.success(said); await onDone(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } setBusy(false); };
  const keep = async (k, other) => {
    if (await ask(`Garder la fiche de ${k.name} et y réunir l'autre ? Ses identités, sa discussion et ses étiquettes la rejoignent ; les tickets ne bougent pas.`, 'Réunir')) await run(() => api.post(`/profiles/${encodeURIComponent(k.memberId)}/merge`, { other: other.memberId }), 'Fiches réunies');
  };
  const card = (c, other) => (
    <div className="min-w-0 rounded-xl border border-overlay/8 bg-surface p-3 space-y-3 flex flex-col">
      <p className="flex flex-wrap items-center gap-2 text-sm"><Link to={urlOf(c.memberId)} translate="no" className="font-semibold text-ink-1 hover:text-primary-light hover:underline wrap-anywhere">{c.name}</Link><span className="inline-flex gap-1">{c.kinds.map(k => <KindIcon key={k} kind={k} size={13} />)}</span></p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs flex-1 content-start">{LINES.map(([label, f]) => <React.Fragment key={label}><dt className="text-ink-3">{label}</dt><dd className="text-ink-1 wrap-anywhere">{f(c) || <span className="text-ink-3">—</span>}</dd></React.Fragment>)}</dl>
      {canWrite && <button type="button" disabled={busy} onClick={() => keep(c, other)} className={`${PRIMARY} self-start`}><GitMerge size={13} aria-hidden="true" />Garder cette fiche</button>}
    </div>
  );
  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2">{card(pair.a, pair.b)}{card(pair.b, pair.a)}</div>
      {canWrite && <button type="button" disabled={busy} onClick={() => run(() => api.put('/clients/apart', { a: pair.a.id, b: pair.b.id, apart: true }), 'Fiches gardées séparées')} className={SECONDARY}><UsersRound size={13} aria-hidden="true" />Ce sont deux personnes</button>}
    </div>
  );
}
