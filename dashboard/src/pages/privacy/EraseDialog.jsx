import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2, UserX } from 'lucide-react';
import api from '../../api';
import KindIcon from '../../components/KindIcon';
import { SECONDARY } from '../../components/RecordPage';
import { Dialog, FIELD } from '../../components/planning/shared';

// What an erasure would remove, identity by identity, before it is confirmed (v23.5). The server refuses it
// when the figures have changed since they were shown
const COUNTS = [['tickets', 'Tickets'], ['messages', 'Messages'], ['transcripts', 'Transcripts'], ['ratings', 'Notes de satisfaction'], ['participations', 'Participations'], ['journalEntries', 'Lignes du journal rendues anonymes']];

export default function EraseDialog({ request, onClose, onDone, onChanged }) {
  const [list, setList] = useState(null), [out, setOut] = useState(() => new Set()), [confirm, setConfirm] = useState(''), [busy, setBusy] = useState(false), [note, setNote] = useState('');
  const url = `/privacy/requests/${request.id}`;
  const load = useCallback(() => api.get(`${url}/preview`).then(r => setList(r.data.identities)).catch(err => setList({ error: err.response?.data?.error || 'Erreur' })), [url]);
  useEffect(() => { load(); }, [load]);
  const chosen = Array.isArray(list) ? list.filter(i => !out.has(i.id)) : [], staff = chosen.some(i => i.staff), open = chosen.reduce((n, i) => n + i.counts.openTickets, 0);
  const erase = async () => {
    setBusy(true); setNote('');
    try {
      const { data } = await api.post(`${url}/erase`, { confirm, ids: chosen.map(i => i.id), expected: Object.fromEntries(chosen.map(i => [i.id, i.counts])), version: request.version });
      toast.success(`${data.ticketsDeleted} ticket(s) et ${data.messagesElsewhere} message(s) supprimés`); onDone();
    } catch (err) {
      const c = err.response?.data?.conflict;
      setNote(err.response?.data?.error || 'Erreur');
      if (c?.identities) { setList(c.identities); setConfirm(''); } else if (c?.field === 'request') onChanged();
      setBusy(false);
    }
  };
  return (
    <Dialog title="Effacer les données de cette personne" onClose={onClose} wide>
      {list === null ? <p role="status" className="flex min-h-40 items-center gap-2 text-sm text-ink-3"><Loader2 size={14} className="animate-spin" aria-hidden="true" />Calcul de ce qui serait effacé…</p>
        : list.error ? <p role="alert" className="text-sm text-red-400">{list.error}</p> : <>
          <p className="text-sm text-ink-2">Voici ce qui serait supprimé pour toujours. Les tickets des autres personnes restent, sans ses messages.</p>
          <ul className="space-y-2">
            {list.map(i => (
              <li key={i.id} className="rounded-xl border border-overlay/8 p-3">
                <label className="flex items-start gap-2 text-sm text-ink-1">
                  <input type="checkbox" checked={!out.has(i.id)} disabled={i.id === request.subjectId || busy} onChange={e => setOut(x => { const n = new Set(x); if (e.target.checked) n.delete(i.id); else n.add(i.id); return n; })} className="mt-1 accent-primary" />
                  <span className="min-w-0"><span className="inline-flex flex-wrap items-center gap-1.5"><KindIcon kind={i.kind} size={13} /><span translate="no" className="wrap-anywhere">{i.label || i.id}</span></span><span className="block font-mono text-xs text-ink-3 wrap-anywhere" translate="no">{i.id}</span></span>
                </label>
                <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:grid-cols-3">{COUNTS.map(([k, l]) => <div key={k} className="flex min-w-0 flex-wrap items-baseline gap-1.5"><dt className="text-ink-3">{l}</dt><dd className="font-semibold text-ink-1 tabular-nums">{i.counts[k]}</dd></div>)}</dl>
                {i.staff && <p className="mt-2 text-xs text-amber-400">Ce compte fait partie du staff : retire-le d'abord depuis la page Équipe.</p>}
              </li>
            ))}
          </ul>
          {out.size > 0 && <p className="text-xs text-amber-400">Une identité est laissée de côté : ses données resteront dans l'espace.</p>}
          {open > 0 && <p className="text-xs text-amber-400">{`${open} ticket(s) encore ouvert(s) seront supprimés aussi.`}</p>}
          <p className="text-xs text-ink-3">Cette demande perdra elle aussi le nom et les textes. Il restera ses dates, sa nature et le nombre de tickets effacés. Une sauvegarde déjà faite garde ces données jusqu'à ce qu'elle soit remplacée.</p>
          <label className="block space-y-1 text-xs text-ink-3"><span className="block wrap-anywhere">{'Pour confirmer, recopie : '}<span translate="no" className="font-mono text-ink-1">{request.subjectId}</span></span>
            <input value={confirm} onChange={e => setConfirm(e.target.value)} className={`${FIELD} w-full font-mono`} autoComplete="off" /></label>
          <p role="alert" className="text-xs text-red-400 empty:hidden">{note}</p>
        </>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className={SECONDARY}>Annuler</button>
        <button type="button" onClick={erase} disabled={busy || staff || !chosen.length || confirm !== request.subjectId} className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-40">
          {busy ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <UserX size={13} aria-hidden="true" />}Effacer définitivement</button>
      </div>
    </Dialog>
  );
}
