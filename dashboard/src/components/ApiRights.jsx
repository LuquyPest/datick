import React from 'react';
import { Check, Copy } from 'lucide-react';
import { API_DOMAINS, apiPermLabel } from '../utils/apiPermissions';

// The rights of an API key or of a service account: to choose, or to read (v16.5)
export function RightsPicker({ value, onChange, idPrefix }) {
  const toggle = p => onChange(value.includes(p) ? value.filter(x => x !== p) : [...value, p]);
  return (
    <div className="space-y-4">
      {API_DOMAINS.map(d => (
        <fieldset key={d.id} className="space-y-2">
          <legend className="text-xs font-semibold text-ink-3 mb-1.5">{d.label}</legend>
          {d.items.map(p => (
            <div key={p.id} className="flex items-start gap-2.5">
              <input id={`${idPrefix}-${p.id}`} type="checkbox" checked={value.includes(p.id)} onChange={() => toggle(p.id)} aria-describedby={`${idPrefix}-${p.id}-aide`} className="accent-primary mt-1" />
              <span className="min-w-0"><label htmlFor={`${idPrefix}-${p.id}`} className="block text-sm text-ink-1 cursor-pointer">{p.label}</label><span id={`${idPrefix}-${p.id}-aide`} className="block text-xs text-ink-3">{p.help}</span></span>
            </div>
          ))}
        </fieldset>
      ))}
    </div>
  );
}
export function RightsList({ value }) {
  if (!value.length) return <p className="text-sm text-ink-3">Aucun droit : cette clé ne peut rien lire ni écrire.</p>;
  return <ul className="space-y-1.5">{value.map(p => <li key={p} className="flex items-start gap-2 text-sm text-ink-1"><Check size={14} className="text-emerald-400 mt-0.5 shrink-0" aria-hidden="true" /><span>{apiPermLabel(p)}</span></li>)}</ul>;
}

export function CopyButton({ text }) {
  const [copied, setCopied] = React.useState(false);
  const copy = () => { navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); };
  return <button type="button" onClick={copy} title="Copier" aria-label="Copier" className="tap p-1 rounded-sm text-ink-4 hover:text-ink-1 transition-colors">{copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}</button>;
}

// State of a key: [words, tone]
const DAY = 86400000;
export function keyState(k) {
  if (!k.active) return ['Révoquée', 'off'];
  const left = k.expires_at ? new Date(k.expires_at).getTime() - Date.now() : Infinity;
  if (left <= 0) return ['Expirée', 'off'];
  if (left <= 14 * DAY) return [`Expire dans ${Math.ceil(left / DAY)} j`, 'soon'];
  return ['Active', 'on'];
}
const TONE = { on: 'bg-emerald-500/10 text-emerald-400', soon: 'bg-amber-500/10 text-amber-400', off: 'bg-overlay/6 text-ink-3' };
export const KeyBadge = ({ k }) => { const [text, tone] = keyState(k); return <span className={`px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${TONE[tone]}`}>{text}</span>; };
