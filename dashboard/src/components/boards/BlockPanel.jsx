import React from 'react';
import { INPUT } from '../ObjectPicker';
import { ABOUT, KINDS, METRICS, PERIODS, PRIORITIES, TYPES, dated, sizeOf, whatOf, withWhat } from './blocks';

// One block being written: what it shows first, then how it looks, then on which tickets
const LABEL = 'block text-xs text-ink-3 mb-1';
export function Pick({ label, value, onChange, options, any, gone }) {
  return (
    <label className="block"><span className={LABEL}>{label}</span>
      <select value={value ?? ''} onChange={e => onChange(e.target.value || null)} className={INPUT}>
        <option value="">{any}</option>{gone && value && !options.some(o => String(o[0]) === String(value)) && <option value={value}>{gone}</option>}
        {options.map(([v, l, own]) => <option key={v} value={v} translate={own ? 'no' : undefined}>{l}</option>)}
      </select></label>
  );
}
export const teamOptions = ctx => ctx.teams.map(t => [t.id, t.name, true]);
export const orgOptions = ctx => ctx.orgs.map(o => [o.id, o.name, true]);

export default function BlockPanel({ w, ctx, onChange }) {
  const f = w.filters || {}, set = (k, v) => onChange({ ...w, filters: { ...f, [k]: v } });
  const what = whatOf(w);
  return (
    <div className="space-y-4">
      <div>
        <label className="block"><span className={LABEL}>Ce que le bloc montre</span>
          <select value={what} onChange={e => onChange(withWhat(w, e.target.value))} className={INPUT}>
            <optgroup label="Un nombre">{Object.entries(METRICS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</optgroup>
            <optgroup label="Une vue">{Object.entries(KINDS).filter(([k]) => k !== 'count').map(([k, l]) => <option key={k} value={k}>{l}</option>)}</optgroup>
          </select></label>
        <p className="mt-1 text-xs text-ink-3">{ABOUT[what]}</p>
      </div>
      <label className="block"><span className={LABEL}>Titre du bloc (facultatif)</span><input value={w.title || ''} onChange={e => onChange({ ...w, title: e.target.value })} maxLength={60} className={INPUT} /></label>
      <fieldset>
        <legend className={LABEL}>Largeur</legend>
        <div className="flex flex-wrap gap-1.5">
          {[[1, 'Une colonne'], [2, 'Deux colonnes'], [3, 'Toute la largeur']].map(([n, l]) => (
            <label key={n} className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs ${sizeOf(w) === n ? 'border-primary/50 bg-primary/10 text-ink-1' : 'border-overlay/8 text-ink-3'}`}><input type="radio" name="size" checked={sizeOf(w) === n} onChange={() => onChange({ ...w, size: n })} className="accent-primary" /><span>{l}</span></label>
          ))}
        </div>
      </fieldset>
      {dated(w) && <label className="block"><span className={LABEL}>Période</span><select value={f.days || 30} onChange={e => set('days', Number(e.target.value))} className={INPUT}>{PERIODS.map(n => <option key={n} value={n}>{`${n} derniers jours`}</option>)}</select></label>}
      {w.kind === 'list' && <label className="block"><span className={LABEL}>Tickets montrés</span><select value={w.limit || 10} onChange={e => onChange({ ...w, limit: Number(e.target.value) })} className={INPUT}>{[5, 10, 15, 25].map(n => <option key={n} value={n}>{n}</option>)}</select></label>}
      <fieldset className="space-y-2">
        <legend className="text-xs font-semibold text-ink-2 mb-1.5">Sur quels tickets</legend>
        <Pick label="Équipe" value={f.team} onChange={v => set('team', v && Number(v))} any="Toutes équipes" gone="Équipe supprimée" options={teamOptions(ctx)} />
        <Pick label="Organisation" value={f.organization} onChange={v => set('organization', v && Number(v))} any="Toutes organisations" gone="Organisation supprimée" options={orgOptions(ctx)} />
        <Pick label="Priorité" value={f.priority} onChange={v => set('priority', v)} any="Toutes priorités" options={Object.entries(PRIORITIES)} />
        <Pick label="Type de ticket" value={f.type} onChange={v => set('type', v)} any="Tous les types" options={Object.entries(TYPES)} />
        {(ctx.subjects.length > 0 || f.subject) && <Pick label="Sujet" value={f.subject} onChange={v => set('subject', v)} any="Tous les sujets" gone={f.subject} options={ctx.subjects.map(s => [s, s, true])} />}
      </fieldset>
    </div>
  );
}
