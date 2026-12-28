import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import api from '../../api';
import { uiLocale } from '../../i18n';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import { PRIMARY, SECONDARY } from '../RecordPage';
import WeekTable from './WeekTable';
import { dayName } from './ready';
import { CARD, FIELD, Field, SMALL, fail } from './shared';

// A typical week written (v22.3): the week is read whole, one slot is opened at a time
const BLANK = { day: 0, start: '09:00', end: '18:00', title: '', userId: null, skillId: null };
const ready = l => l.title.trim() && l.start && l.end;
export default function WeekEditor({ planning, people, skills, week, onDone, onCancel }) {
  const [name, setName] = useState(week.name), [slots, setSlots] = useState(week.slots), [open, setOpen] = useState(null), [touched, setTouched] = useState(!week.id && week.slots.length > 0), [busy, setBusy] = useState(false);
  const names = Object.fromEntries(people.map(p => [p.id, p.name])), line = open === null ? null : slots[open];
  useLeaveGuard(touched && !busy);
  const change = next => { setSlots(next); setTouched(true); };
  const set = (k, v) => change(slots.map((s, i) => (i === open ? { ...s, [k]: v } : s)));
  const add = () => { change([...slots, { ...BLANK, ...(line || {}), title: line?.title || '' }]); setOpen(slots.length); };
  // The same slot on other days: those that already have it are left alone
  const copy = days => change([...slots, ...days.filter(d => !slots.some(s => s.day === d && s.start === line.start && s.end === line.end && s.title === line.title)).map(d => ({ ...line, day: d }))]);
  const save = async () => {
    setBusy(true);
    try {
      const body = { name, slots, ...(week.id ? { version: week.version } : {}) }, url = `/planning/shared/${planning.id}/weeks`;
      const id = (await (week.id ? api.put(`${url}/${week.id}`, body) : api.post(url, body))).data.id;
      toast.success('Semaine type enregistrée'); onDone(id);
    } catch (err) { fail(err); setBusy(false); }
  };
  return (
    <section className={`${CARD} space-y-4`} aria-label="Semaine type">
      <Field label="Nom de la semaine type"><input value={name} maxLength={80} onChange={e => { setName(e.target.value); setTouched(true); }} className={`${FIELD} w-full`} /></Field>
      <WeekTable slots={slots} names={names} open={open} onOpen={i => setOpen(open === i ? null : i)} />
      <button type="button" onClick={add} className={SMALL}><Plus size={12} aria-hidden="true" />Ajouter un créneau à la semaine</button>
      {line && (
        <fieldset className="space-y-3 rounded-xl border border-primary/40 p-3"><legend className="px-1 text-xs font-semibold text-ink-1">Ce créneau</legend>
          <Field label="Intitulé du créneau"><input autoFocus value={line.title} maxLength={120} onChange={e => set('title', e.target.value)} placeholder="Astreinte, Accueil…" className={`${FIELD} w-full`} /></Field>
          <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))]">
            <Field label="Jour"><select value={line.day} onChange={e => set('day', Number(e.target.value))} className={`${FIELD} w-full`}>{[0, 1, 2, 3, 4, 5, 6].map(d => <option key={d} value={d}>{dayName(d, uiLocale())}</option>)}</select></Field>
            <Field label="De"><input type="time" value={line.start} onChange={e => set('start', e.target.value)} className={`${FIELD} w-full`} /></Field>
            <Field label="À" hint={line.end && line.end <= line.start ? 'le lendemain' : null}><input type="time" value={line.end} onChange={e => set('end', e.target.value)} className={`${FIELD} w-full`} /></Field>
            <Field label="Personne"><select value={line.userId || ''} onChange={e => set('userId', e.target.value || null)} className={`${FIELD} w-full`}><option value="">À pourvoir</option>
              {line.userId && !names[line.userId] && <option value={line.userId} translate="no">{line.userId}</option>}{people.map(p => <option key={p.id} value={p.id} translate="no">{p.name}</option>)}</select></Field>
            {skills.length > 0 && <Field label="Compétence demandée"><select value={line.skillId || ''} onChange={e => set('skillId', Number(e.target.value) || null)} className={`${FIELD} w-full`}><option value="">Aucune compétence demandée</option>{skills.map(k => <option key={k.id} value={k.id} translate="no">{k.name}</option>)}</select></Field>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!ready(line)} onClick={() => copy([0, 1, 2, 3, 4])} className={SMALL}>Copier du lundi au vendredi</button>
            <button type="button" disabled={!ready(line)} onClick={() => copy([5, 6])} className={SMALL}>Copier le week-end</button>
            <button type="button" onClick={() => { change(slots.filter((s, i) => i !== open)); setOpen(null); }} className={`${SMALL} text-red-400`}><Trash2 size={12} aria-hidden="true" />Retirer ce créneau</button>
          </div>
        </fieldset>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={save} disabled={busy || !name.trim() || !slots.length || !slots.every(ready)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Enregistrer la semaine type</button>
        <button type="button" onClick={onCancel} className={SECONDARY}>Annuler</button>
      </div>
    </section>
  );
}
