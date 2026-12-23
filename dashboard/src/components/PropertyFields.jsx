import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Pencil } from 'lucide-react';
import { fmtDay } from '../utils/format';
import ObjectPicker, { searchObjects } from './ObjectPicker';
import { EditableText, Property } from './RecordPage';

// v15.3: more lines for the properties of a record (components/RecordPage.jsx), each read first and
// changed on its own: a typed value, someone or something found by its name, a field of a type
export const TextProperty = ({ label, onSave, own, ...text }) => <Property label={label} own={own}><EditableText label={label} onSave={onSave} placeholder="—" {...text} /></Property>;

// value: { id, name } or null; to: where its name leads; onPick(null) empties it
export function PickProperty({ label, value, to, search, onPick, placeholder, own }) {
  const [open, setOpen] = useState(false);
  if (open) return (
    <div className="space-y-1.5 text-xs" onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}>
      <span className="text-ink-3" translate={own ? 'no' : undefined}>{label}</span>
      <ObjectPicker autoFocus search={search} label={label} placeholder={placeholder} onPick={x => { setOpen(false); onPick(x); }} />
      <span className="flex gap-3">
        {value && <button type="button" onClick={() => { setOpen(false); onPick(null); }} className="tap text-ink-3 hover:text-red-400 underline">Retirer</button>}
        <button type="button" onClick={() => setOpen(false)} className="tap text-ink-3 hover:text-ink-1 underline">Annuler</button>
      </span>
    </div>
  );
  const name = value ? (to ? <Link to={to} translate="no" className="text-primary-light hover:underline wrap-anywhere">{value.name}</Link> : <span translate="no">{value.name}</span>) : <span className="text-ink-4">—</span>;
  return (
    <Property label={label} own={own}>
      <span className="flex items-center gap-2">{name}
        {onPick && <button type="button" onClick={() => setOpen(true)} aria-label={`Modifier : ${label}`} className="tap text-ink-4 hover:text-primary-light"><Pencil size={12} aria-hidden="true" /></button>}
      </span>
    </Property>
  );
}

// A field of a type (inventory, objects). name: what an « object » field points to
export function FieldProperty({ field: f, value, name, onSave }) {
  const label = f.label;
  if (f.type === 'choice') return <Property own label={label} value={value ?? ''} options={[...(f.required && value ? [] : [{ value: '', label: '—' }]), ...f.options.map(o => ({ value: o, label: o }))]} onChange={onSave && (v => onSave(v || null))} />;
  if (f.type === 'checkbox') return (
    <Property own label={label}>
      <input type="checkbox" checked={!!value} disabled={!onSave} onChange={e => onSave(e.target.checked)} aria-label={label} className="accent-primary" />
    </Property>
  );
  if (f.type === 'object') return <PickProperty own label={label} value={value ? { id: value, name: name || `#${value}` } : null} to={`/objets/${value}`} search={searchObjects(f.target)} placeholder="Chercher par nom…" onPick={onSave && (x => onSave(x ? x.id : null))} />;
  if (f.type === 'link' && value) return (
    <Property own label={label}>
      <a href={value} target="_blank" rel="noopener noreferrer" translate="no" className="block text-primary-light hover:underline wrap-anywhere">{value}</a>
      {onSave && <EditableText label={label} value={value} display={<span className="sr-only">{value}</span>} type="url" max={500} onSave={v => onSave(v || null)} />}
    </Property>
  );
  return <TextProperty own label={label} value={value} required={!!f.required} type={{ number: 'number', date: 'date', link: 'url' }[f.type] || 'text'} display={f.type === 'date' && value ? fmtDay(value) : undefined}
    multiline={f.type === 'longtext'} max={{ longtext: 5000, link: 500 }[f.type] || 300} onSave={onSave && (v => onSave(v === '' ? null : v))} />;
}
