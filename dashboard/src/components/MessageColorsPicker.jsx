import React from 'react';
import { Check } from 'lucide-react';
import { MESSAGE_KINDS, MESSAGE_TONES, KIND_LABELS, TONE_LABELS, cardClass, swatchClass, resolveMessageColors } from '../utils/messageColors';

// v12.1: one row of colours for each kind of message, and a preview of the three cards.
// value: { user, reply, note } (missing kinds take the default colour)
export default function MessageColorsPicker({ value, onChange, disabled = false }) {
  const colors = resolveMessageColors(value, null);
  return (
    <div className="space-y-3">
      {MESSAGE_KINDS.map(kind => (
        <div key={kind} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span id={`couleur-${kind}`} className="w-44 text-sm text-ink-2">{KIND_LABELS[kind]}</span>
          <div role="radiogroup" aria-labelledby={`couleur-${kind}`} className="flex flex-wrap gap-1.5">
            {MESSAGE_TONES.map(tone => {
              const on = colors[kind] === tone;
              return (
                <button key={tone} type="button" role="radio" aria-checked={on} aria-label={TONE_LABELS[tone]} title={TONE_LABELS[tone]} disabled={disabled}
                  onClick={() => onChange({ ...colors, [kind]: tone })}
                  className={`w-7 h-7 rounded-full flex items-center justify-center ring-offset-2 ring-offset-surface transition-shadow disabled:opacity-50 ${swatchClass(tone)} ${on ? 'ring-2 ring-ink-1' : 'hover:ring-2 hover:ring-overlay/30'}`}>
                  {on && <Check size={13} className="text-white" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <div aria-hidden="true" className="grid gap-2 sm:grid-cols-3 pt-1">
        {MESSAGE_KINDS.map(kind => (
          <div key={kind} className={`rounded-lg border px-3 py-2 text-xs text-ink-2 ${cardClass(colors[kind])} ${kind === 'note' ? 'border-dashed' : ''}`}>
            {KIND_LABELS[kind]}
          </div>
        ))}
      </div>
    </div>
  );
}
