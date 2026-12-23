import React from 'react';
import { fmtDay } from '../utils/format';

// v16.4: a custom field of a ticket, whatever its type (utils/ticketFields.js): on the ticket page, in the
// member space, in the filters and in the preview of the settings. A value is always a text
export const FIELD_TYPES = [['text', 'Texte'], ['number', 'Nombre'], ['date', 'Date'], ['select', 'Liste'], ['multi', 'Liste à choix multiple'], ['checkbox', 'Case à cocher']];
export const typeLabel = t => FIELD_TYPES.find(([v]) => v === t)?.[1] || 'Texte';
export const HAS_CHOICES = ['select', 'multi'];
const parts = v => String(v || '').split(', ').filter(Boolean);
export const YES_NO = ['Oui', 'Non'];

// words: the texts of the member space, which has its own translations
export function FieldInput({ field: f, value, onChange, className, words = {} }) {
  const v = value ?? '', choices = f.choices || [], [yes, no] = words.yesNo || YES_NO;
  if (f.type === 'select') return (
    <select value={v} onChange={e => onChange(e.target.value)} aria-label={f.label} className={className}>
      <option value="">—</option>
      {v && !choices.includes(v) && <option value={v} disabled>{words.gone ? v : `${v} (n'existe plus)`}</option>}
      {choices.map(c => <option key={c} value={c}>{c}</option>)}
    </select>
  );
  if (f.type === 'multi') {
    const on = parts(v), gone = on.filter(x => !choices.includes(x));
    return (
      <div role="group" aria-label={f.label} className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-ink-2">
        {choices.map(c => <label key={c} className="inline-flex items-center gap-1.5"><input type="checkbox" checked={on.includes(c)} onChange={e => onChange(choices.filter(x => (x === c ? e.target.checked : on.includes(x))).join(', '))} className="accent-primary" /><span translate="no">{c}</span></label>)}
        {gone.length > 0 && <span className="text-ink-3">{`${gone.join(', ')} (n'existe plus)`}</span>}
      </div>
    );
  }
  if (f.type === 'checkbox') return (
    <label className="inline-flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={v === 'oui'} onChange={e => onChange(e.target.checked ? 'oui' : 'non')} aria-label={f.label} className="accent-primary" /><span>{v === 'oui' ? yes : no}</span></label>
  );
  return <input type={f.type === 'date' ? 'date' : 'text'} inputMode={f.type === 'number' ? 'decimal' : undefined} value={v} onChange={e => onChange(e.target.value)} maxLength={f.type === 'date' ? undefined : 200} aria-label={f.label} className={className} />;
}

export function FieldText({ field: f, value }) {
  if (!value) return <span>—</span>;
  if (f.type === 'checkbox') return <span>{value === 'oui' ? 'Oui' : 'Non'}</span>;
  return <span translate="no">{f.type === 'date' ? fmtDay(value) : value}</span>;
}

// What a filter or a condition can be given for this field; null: a free text
export const valuesOf = f => (f?.type === 'checkbox' ? [['oui', 'Oui'], ['non', 'Non']] : HAS_CHOICES.includes(f?.type) ? (f.choices || []).map(c => [c, c]) : null);
