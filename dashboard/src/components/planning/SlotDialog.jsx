import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { PRIMARY, SECONDARY } from '../RecordPage';
import { localInput } from './model';
import { Dialog, FIELD, Field, PersonOptions, WHY, fail, tz, usePeople, when } from './shared';

// A slot of a shared planning, written or changed (v22.3): for a repeated one, this time only, from this
// time on, or the whole repetition. Changed by someone else meanwhile: said, with what it is now.
const SCOPES = [['one', 'Cette fois seulement'], ['next', 'Cette fois et les suivantes'], ['all', 'Toute la répétition']];
const REMOVE = { one: 'Sauter cette fois', next: 'Arrêter à partir d\'ici', all: 'Supprimer la répétition' };
const draftOf = x => ({ id: x.id || null, occurrence: x.occurrence || 0, version: x.version, title: x.title || '', userId: x.userId || '', username: x.username || '', skillId: x.skillId || '', startsAt: localInput(x.startsAt), endsAt: localInput(x.endsAt), weekly: !!x.weekly, until: x.until ? String(x.until).slice(0, 10) : '' });
export const newSlotOn = (day, h = 9, to = 18) => { const a = new Date(day), b = new Date(day); a.setHours(h, 0, 0, 0); b.setHours(to, 0, 0, 0); return { startsAt: a, endsAt: b }; };

export default function SlotDialog({ planningId, slot, skills, onClose, onSaved }) {
  const [f, setF] = useState(() => draftOf(slot)), [scope, setScope] = useState('one'), [busy, setBusy] = useState(false), [clash, setClash] = useState(null);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const repeats = !!f.id && !!slot.weekly;
  const people = usePeople(planningId, { startsAt: f.startsAt, endsAt: f.endsAt, skillId: f.skillId, slotKey: f.id ? `${f.id}:${f.occurrence}` : '' });
  const chosen = people.find(p => p.id === String(f.userId)), bad = f.startsAt && f.endsAt && new Date(f.endsAt) <= new Date(f.startsAt);
  const url = `/planning/shared/${planningId}/slots`;
  const run = async (call, done) => {
    setBusy(true);
    try { await call(); toast.success(done); onSaved(); } catch (err) {
      const c = err.response?.data?.conflict;
      if (c?.field === 'slot') setClash(c); else fail(err);
      setBusy(false);
    }
  };
  const save = e => {
    e.preventDefault();
    const body = { title: f.title, userId: f.userId || null, skillId: f.skillId || null, startsAt: new Date(f.startsAt).toISOString(), endsAt: new Date(f.endsAt).toISOString(), tz: tz(),
      ...(repeats ? (scope === 'one' ? {} : { until: f.until || null }) : { weekly: f.weekly, until: f.weekly ? f.until || null : null }), ...(f.id ? { version: f.version, occurrence: f.occurrence, ...(repeats ? { scope } : {}) } : {}) };
    run(() => (f.id ? api.patch(`${url}/${f.id}`, body) : api.post(url, body)), 'Créneau enregistré');
  };
  const drop = () => run(() => api.delete(`${url}/${f.id}`, { params: { occurrence: f.occurrence, scope: repeats ? scope : undefined, version: f.version } }), repeats && scope === 'one' ? 'Créneau sauté cette fois' : 'Créneau supprimé');
  return (
    <Dialog title={f.id ? 'Modifier le créneau' : 'Nouveau créneau'} onClose={onClose}>
      <form onSubmit={save} className="space-y-4">
        {clash && (
          <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-3 space-y-2 text-xs text-ink-1">
            <p>Ce créneau a été modifié pendant que tu l'avais ouvert.{clash.by && <> <span translate="no">{clash.by}</span>{clash.at && <>, <time>{fmtDate(clash.at)}</time></>}</>}</p>
            {clash.current ? <>
              <p className="wrap-anywhere"><span>Il est maintenant :</span> <span translate="no">{clash.current.title}</span> · <span>{when(clash.current.startsAt, clash.current.endsAt)}</span> · {clash.current.username ? <span translate="no">{clash.current.username}</span> : <span>à pourvoir</span>}</p>
              <button type="button" className={SECONDARY} onClick={() => { setF(draftOf(clash.current)); setClash(null); }}>Partir de cette version</button>
            </> : <p>Cette fois a été sautée.</p>}
          </div>
        )}
        <Field label="Intitulé du créneau"><input value={f.title} maxLength={120} onChange={e => set('title', e.target.value)} placeholder="Astreinte, Accueil…" className={`${FIELD} w-full`} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Début du créneau"><input type="datetime-local" value={f.startsAt} onChange={e => set('startsAt', e.target.value)} className={`${FIELD} w-full`} /></Field>
          <Field label="Fin du créneau"><input type="datetime-local" value={f.endsAt} onChange={e => set('endsAt', e.target.value)} className={`${FIELD} w-full`} /></Field>
          <Field label="Personne"><select value={f.userId} onChange={e => set('userId', e.target.value)} className={`${FIELD} w-full`}><PersonOptions people={people} value={f.userId} currentName={f.username} /></select></Field>
          <Field label="Compétence demandée">
            <select value={f.skillId} onChange={e => set('skillId', e.target.value)} className={`${FIELD} w-full`}>
              <option value="">Aucune compétence demandée</option>
              {skills.map(k => <option key={k.id} value={k.id} translate="no">{k.name}</option>)}
            </select>
          </Field>
        </div>
        <p role="status" className="min-h-4 text-xs text-amber-400">{bad ? <span>La fin vient avant le début.</span> : chosen?.why && <><span translate="no">{chosen.name}</span> <span>{WHY[chosen.why]}</span></>}</p>
        {repeats ? (
          <fieldset className="space-y-1.5 text-xs text-ink-2">
            <legend className="mb-1 text-ink-3">Ce créneau revient chaque semaine. Changer :</legend>
            {SCOPES.map(([id, label]) => <label key={id} className="flex min-h-6 items-center gap-2"><input type="radio" name="portee" checked={scope === id} onChange={() => setScope(id)} className="accent-primary" /><span>{label}</span></label>)}
            {scope !== 'one' && <label className="flex flex-wrap items-center gap-1.5 pt-1 text-ink-3"><span>Répéter jusqu'au</span><input type="date" value={f.until} onChange={e => set('until', e.target.value)} className={FIELD} /></label>}
          </fieldset>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={f.weekly} onChange={e => set('weekly', e.target.checked)} className="accent-primary" />Chaque semaine</label>
            {f.weekly && <label className="inline-flex items-center gap-1.5 text-xs text-ink-3"><span>Répéter jusqu'au</span><input type="date" value={f.until} onChange={e => set('until', e.target.value)} className={FIELD} /></label>}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy || bad || !f.title.trim() || !f.startsAt || !f.endsAt} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Enregistrer le créneau</button>
          <button type="button" onClick={onClose} className={SECONDARY}>Annuler</button>
          {f.id && <button type="button" onClick={drop} disabled={busy} className="ml-auto px-3 py-2 rounded-lg text-xs border border-overlay/8 text-red-400 disabled:opacity-50">{repeats ? REMOVE[scope] : 'Supprimer le créneau'}</button>}
        </div>
      </form>
    </Dialog>
  );
}
