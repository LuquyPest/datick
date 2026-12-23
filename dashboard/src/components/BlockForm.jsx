import React, { useState } from 'react';
import toast from 'react-hot-toast';
import api from '../api';
import { fmtDate } from '../utils/format';
import KindIcon, { KIND } from './KindIcon';
import { INPUT } from './ObjectPicker';
import { PRIMARY, SECONDARY } from './RecordPage';

// Blocking a person (founders): from their page and from Réglages → Blacklist. v16.5: every way of
// writing of the person, or an address nobody wrote from yet (« email »)
const DURATIONS = [['1d', '1 jour'], ['7d', '7 jours'], ['30d', '30 jours'], ['permanent', 'Permanent']];
export default function BlockForm({ name, identities = [], blocked = [], reason: before = '', until = null, email = '', onDone }) {
  const [reason, setReason] = useState(before || '');
  const [duration, setDuration] = useState(until ? 'keep' : 'permanent');
  const [ids, setIds] = useState(() => (blocked.length ? blocked : identities.map(i => i.value)));
  const [busy, setBusy] = useState(false);
  const go = async e => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/blacklist', { ...(email ? { email } : { userIds: ids }), userTag: String(name || email || ids[0]).slice(0, 100), reason, duration });
      // Ticked before, not any more: that way of writing is open again
      for (const id of blocked.filter(b => !ids.includes(b))) await api.delete(`/blacklist/${encodeURIComponent(id)}`);
      toast.success('Contact bloqué'); onDone(true);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  return (
    <form onSubmit={go} className="rounded-2xl border border-red-500/25 bg-red-500/5 p-4 space-y-3 max-w-2xl">
      <h2 className="text-sm font-semibold text-ink-1">{blocked.length ? 'Modifier ce blocage' : 'Bloquer ce contact'}</h2>
      <p className="text-xs text-ink-3">Cette personne ne pourra plus ouvrir de ticket dans cet espace. Ses tickets actuels restent ouverts.</p>
      {email ? <p className="text-xs text-ink-2">Par e-mail et dans l'espace membre.</p> : (
        <fieldset className="space-y-1.5">
          <legend className="text-xs text-ink-3 mb-1">Ne peut plus écrire par</legend>
          {identities.map(i => (
            <label key={i.value} className="flex items-center gap-2 py-1 text-xs text-ink-2">
              <input type="checkbox" checked={ids.includes(i.value)} onChange={() => setIds(l => (l.includes(i.value) ? l.filter(x => x !== i.value) : [...l, i.value]))} className="accent-primary" />
              <KindIcon kind={i.kind} size={13} /><span>{KIND[i.kind]?.label || 'Discord'}</span>{i.label && <span className="text-ink-3 wrap-anywhere" translate="no">{i.label}</span>}
            </label>
          ))}
        </fieldset>
      )}
      <div className="grid gap-2 sm:grid-cols-[1fr_10rem]">
        <input autoFocus value={reason} onChange={e => setReason(e.target.value)} maxLength={500} placeholder="Raison (facultative)" aria-label="Raison du blocage" className={INPUT} />
        <select value={duration} onChange={e => setDuration(e.target.value)} aria-label="Durée du blocage" className={INPUT}>{until && <option value="keep">{`Jusqu'au ${fmtDate(until, { dateStyle: 'short' })}`}</option>}{DURATIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </div>
      <div className="flex gap-1.5"><button type="submit" disabled={busy || (!email && !ids.length)} className={PRIMARY}>{blocked.length ? 'Enregistrer' : 'Bloquer'}</button><button type="button" onClick={() => onDone(false)} className={SECONDARY}>Annuler</button></div>
    </form>
  );
}
