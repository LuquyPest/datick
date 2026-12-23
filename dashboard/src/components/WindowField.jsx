import React, { useState } from 'react';
import { Ban, Loader2, Pencil } from 'lucide-react';
import { INPUT } from './ObjectPicker';
import { PRIMARY, SECONDARY } from './RecordPage';
import { fmtDate, fmtTime } from '../utils/format';
import { fromLocal, toLocal } from '../utils/changeLabels';

// v15.4: the planned window of a change or a release. Both ends are saved together.
const when = d => fmtDate(d, { dateStyle: 'medium', timeStyle: 'short' });
export function windowText(startsAt, endsAt) {
  if (!startsAt) return '';
  if (!endsAt) return when(startsAt);
  const sameDay = new Date(startsAt).toDateString() === new Date(endsAt).toDateString();
  return `${when(startsAt)} → ${sameDay ? fmtTime(endsAt) : when(endsAt)}`;
}
export function WindowInputs({ value, onChange }) {
  return (
    <>
      <label className="block text-[11px] text-ink-3">Début du créneau<input type="datetime-local" value={value.startsAt} onChange={e => onChange({ ...value, startsAt: e.target.value })} className={`${INPUT} mt-0.5`} /></label>
      <label className="block text-[11px] text-ink-3">Fin du créneau<input type="datetime-local" value={value.endsAt} min={value.startsAt} onChange={e => onChange({ ...value, endsAt: e.target.value })} className={`${INPUT} mt-0.5`} /></label>
    </>
  );
}
export const windowBody = v => ({ startsAt: fromLocal(v.startsAt), endsAt: fromLocal(v.endsAt) });

export default function WindowField({ startsAt, endsAt, onSave }) {
  const [v, setV] = useState(null);
  const [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { if (await onSave(windowBody(v)) !== false) setV(null); } finally { setBusy(false); } };
  if (v) return (
    <div role="group" aria-label="Créneau" className="space-y-2 rounded-xl border border-overlay/8 p-2.5">
      <WindowInputs value={v} onChange={setV} />
      <div className="flex gap-1.5"><button type="button" onClick={save} disabled={busy} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Enregistrer</button><button type="button" onClick={() => setV(null)} className={SECONDARY}>Annuler</button></div>
    </div>
  );
  const text = windowText(startsAt, endsAt);
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-2 text-xs">
      <span className="text-ink-3">Créneau</span>
      {onSave ? (
        <button type="button" onClick={() => setV({ startsAt: toLocal(startsAt), endsAt: toLocal(endsAt) })} className="group min-w-0 py-1.5 text-left text-ink-1 hover:text-primary-light inline-flex items-start gap-1.5">
          <span className="sr-only">Modifier le créneau : </span><span>{text || <span className="text-ink-3">Pas encore choisi</span>}</span><Pencil size={11} aria-hidden="true" className="mt-0.5 shrink-0 text-ink-4 group-hover:text-primary-light" />
        </button>
      ) : <span className="py-1.5 text-ink-1">{text || '—'}</span>}
    </div>
  );
}

// v14.2: refused by a blocked period → the exception is explained in the page, then sent again with it.
//   run(send) → the answer, or false; send(extra) makes the request with what is added to its body
export function useBlockedPeriod(onError) {
  const [ask, setAsk] = useState(null);
  const [reason, setReason] = useState('');
  const run = async (send, extra = {}) => {
    try { return await send(extra); }
    catch (err) {
      const period = err.response?.data?.blackout;
      if (!period) { onError(err); return false; }
      return new Promise(answer => setAsk({ period, send, answer }));
    }
  };
  const close = value => { ask.answer(value); setAsk(null); setReason(''); };
  const go = async () => { try { close(await ask.send({ blackoutReason: reason.trim() })); } catch (err) { onError(err); } };
  const box = ask && (
    <section aria-label="Période bloquée" className="rounded-2xl border border-amber-500/30 bg-amber-500/8 p-4 space-y-2">
      <h2 className="text-sm font-semibold text-ink-1 flex items-center gap-1.5"><Ban size={14} aria-hidden="true" className="text-amber-300" />{`Période bloquée : ${ask.period.title}`}</h2>
      <textarea autoFocus value={reason} onChange={e => setReason(e.target.value)} rows={2} maxLength={500} aria-label="Pourquoi faire une exception ?" placeholder="Pourquoi faire une exception ? Les personnes qui valident le liront." className={INPUT} />
      <div className="flex gap-1.5"><button type="button" onClick={go} disabled={!reason.trim()} className={PRIMARY}>Continuer avec cette exception</button><button type="button" onClick={() => close(false)} className={SECONDARY}>Annuler</button></div>
    </section>
  );
  return { run, box };
}
