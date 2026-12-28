import React, { useState } from 'react';
import toast from 'react-hot-toast';
import ObjectPicker, { INPUT, searchObjects } from '../../components/ObjectPicker';
import { fmtDay } from '../../utils/format';

// Custom objects (v13, utils/objects.js): what the list, the record, the import and the ticket share
export const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
// Someone wrote in between (409): it is said with their name, and « again » reads what they wrote
export const fail = (err, again) => {
  const c = err.response?.data?.conflict;
  toast.error(c?.by ? `${c.by} a modifié cette fiche entre-temps : la voici à jour` : err.response?.data?.error || 'Erreur');
  if (c && again) again();
  return false;
};
export const shown = (f, v) => (f?.type === 'date' ? fmtDay(v) : String(v));

export function FieldInput({ field: f, value, name, onChange }) {
  const [picked, setPicked] = useState(name ? { id: value, name } : null);
  if (f.type === 'checkbox') return (
    <label className="flex items-center gap-1.5 text-xs text-ink-2 sm:mt-5"><input type="checkbox" checked={!!value} onChange={e => onChange(e.target.checked)} className="accent-primary" /><span translate="no">{f.label}</span></label>
  );
  const title = <span translate="no">{f.required ? `${f.label} *` : f.label}</span>;
  if (f.type === 'object') return (
    <div className="text-[11px] text-ink-3 space-y-0.5">{title}
      <ObjectPicker value={picked || (value ? { id: value, name: `#${value}` } : null)} onPick={x => { setPicked(x); onChange(x ? x.id : null); }} search={searchObjects(f.target)} label={f.label} placeholder="Chercher par nom…" />
    </div>
  );
  const props = { value: value ?? '', onChange: e => onChange(e.target.value), required: f.required, className: `${INPUT} mt-0.5` };
  return (
    <label className={`text-[11px] text-ink-3 ${f.type === 'longtext' ? 'sm:col-span-2' : ''}`}>{title}
      {f.type === 'choice' ? <select {...props} translate="no"><option value="">—</option>{f.options.map(o => <option key={o} value={o}>{o}</option>)}</select>
        : f.type === 'longtext' ? <textarea {...props} rows={3} maxLength={5000} />
          : <input {...props} type={{ number: 'number', date: 'date', link: 'url' }[f.type] || 'text'} step={f.type === 'number' ? 'any' : undefined} placeholder={f.type === 'link' ? 'https://' : undefined} />}
    </label>
  );
}
