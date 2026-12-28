import React, { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import api from '../../api';
import { PRIMARY, SECONDARY } from '../RecordPage';
import { addDays, isoDay, startOfWeek } from './model';
import { CARD, FIELD, Field, PILL, WHY, fail, tz, when } from './shared';

// A typical week applied over a period (v22.3): what will be written is seen first, slot by slot, with what
// does not hold. The server refuses to write anything else than what was shown.
export default function WeekApply({ planning, week, onDone, onCancel }) {
  const next = addDays(startOfWeek(new Date()), 7);
  const [from, setFrom] = useState(isoDay(next)), [to, setTo] = useState(isoDay(addDays(next, 27))), [seen, setSeen] = useState(null), [busy, setBusy] = useState(false), [all, setAll] = useState(false), title = useRef(null);
  const url = `/planning/shared/${planning.id}/weeks/${week.id}`, body = { from, to, tz: tz() };
  const move = (set, v) => { set(v); setSeen(null); };
  const look = async () => { setBusy(true); try { setSeen((await api.post(`${url}/preview`, body)).data); setAll(false); requestAnimationFrame(() => title.current?.focus()); } catch (err) { fail(err); } setBusy(false); };
  const apply = async () => {
    setBusy(true);
    try { const { count } = (await api.post(`${url}/apply`, { ...body, signature: seen.signature })).data; toast.success(`${count} créneau(x) posé(s)`); onDone(); return; } catch (err) {
      const c = err.response?.data?.conflict; if (c?.preview) setSeen(c.preview);
      fail(err);
    }
    setBusy(false);
  };
  const odd = seen ? seen.items.filter(i => i.why).length : 0, open = seen ? seen.items.filter(i => !i.already && !i.userId).length : 0;
  return (
    <section className={`${CARD} space-y-4`} aria-label="Appliquer la semaine type">
      <h3 className="text-sm font-semibold text-ink-1"><span>Appliquer :</span> <span translate="no">{week.name}</span></h3>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Du"><input type="date" value={from} onChange={e => move(setFrom, e.target.value)} className={FIELD} /></Field>
        <Field label="Au (compris)"><input type="date" value={to} onChange={e => move(setTo, e.target.value)} className={FIELD} /></Field>
        <button type="button" onClick={look} disabled={busy || !from || !to || to < from} className={seen ? SECONDARY : PRIMARY}>{busy && !seen && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Voir l'aperçu</button>
        <button type="button" onClick={onCancel} className={SECONDARY}>Annuler</button>
      </div>
      {seen && (
        <div className="space-y-3">
          <h4 ref={title} tabIndex={-1} className="text-xs font-semibold text-ink-1 outline-hidden">{seen.count ? `${seen.count} créneau(x) à poser` : 'Rien à écrire sur cette période.'}</h4>
          <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-3">
            {seen.already > 0 && <span>{`${seen.already} déjà là, laissé(s) comme ils sont`}</span>}{open > 0 && <span>{`${open} à pourvoir`}</span>}{odd > 0 && <span className="text-amber-400">{`${odd} à vérifier`}</span>}
          </p>
          {seen.items.length > 0 && (
            <ul className="max-h-96 divide-y divide-overlay/6 overflow-y-auto rounded-xl border border-overlay/6" tabIndex={0} aria-label="Créneaux à poser">
              {(all ? seen.items : seen.items.slice(0, 40)).map((i, n) => (
                <li key={n} className={`flex flex-wrap items-baseline gap-x-2 gap-y-0.5 px-3 py-1.5 text-xs ${i.already ? 'text-ink-3' : 'text-ink-1'}`}>
                  <span className="tabular-nums">{when(i.startsAt, i.endsAt)}</span> <span translate="no" className="min-w-0 wrap-anywhere">{i.title}</span>
                  {i.username ? <span translate="no" className="text-ink-2">{i.username}</span> : !i.already && <span className="text-ink-3">à pourvoir</span>}
                  {i.already ? <span className={`${PILL} bg-overlay/6`}>déjà là</span> : i.why && <span className={`${PILL} bg-amber-500/10 text-amber-400`}>{WHY[i.why]}</span>}
                </li>
              ))}
            </ul>
          )}
          {!all && seen.items.length > 40 && <button type="button" onClick={() => setAll(true)} className="text-xs text-primary-light hover:underline">{`Afficher ${seen.items.length - 40} de plus`}</button>}
          {seen.count > 0 && <>
            <p className="text-xs text-ink-3">Chaque personne reçoit un seul message pour tous ses créneaux. L'historique permet de les retirer d'un coup.</p>
            <button type="button" onClick={apply} disabled={busy} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}{`Poser ${seen.count} créneau(x)`}</button>
          </>}
        </div>
      )}
    </section>
  );
}
