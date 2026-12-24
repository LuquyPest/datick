import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

// v20.1: subjects one under the other, one open at a time; closed, each says where it stands.
//   items: [{ id, title, name? (when the title is not a plain text), icon?, summary?, count?, content }] · open / onOpen: kept by the page when it wants to
export default function Folds({ items, first = null, open: given, onOpen, heading: Heading = 'h2' }) {
  const [own, setOwn] = useState(first);
  const uid = useId(), open = given === undefined ? own : given;
  const toggle = id => (onOpen || setOwn)(open === id ? null : id);
  return (
    <ul className="space-y-2">
      {items.map(({ id, title, name, icon: Icon, summary, count, content }) => {
        const shown = open === id;
        return (
          <li key={id} className="rounded-2xl border border-overlay/8 bg-surface-card">
            <Heading>
              <button type="button" onClick={() => toggle(id)} aria-expanded={shown} aria-controls={`${uid}${id}`} className="w-full flex items-center gap-3 px-4 py-3 text-left rounded-2xl hover:bg-overlay/3">
                {Icon && <Icon size={17} className="shrink-0 text-primary-light" aria-hidden="true" />}
                <span className="flex-1 min-w-0"><span className="block text-sm font-semibold text-ink-1">{title}</span>{summary && <span className="block text-xs font-normal text-ink-3 wrap-anywhere">{summary}</span>}</span>
                {count > 0 && <span className="px-2 py-0.5 rounded-full text-xs font-semibold tabular-nums bg-amber-500/12 text-amber-400">{count}</span>}
                <ChevronDown size={16} className={`shrink-0 text-ink-3 transition-transform motion-reduce:transition-none ${shown ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>
            </Heading>
            {shown && <div id={`${uid}${id}`} role="region" aria-label={name || title} className="px-4 pb-4">{content}</div>}
          </li>
        );
      })}
    </ul>
  );
}
