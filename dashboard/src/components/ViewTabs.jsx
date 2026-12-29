import React from 'react';
import { Link } from 'react-router-dom';

// The views of a page (?vue=…), each with its number; the place of a number is kept while it is read (v23.4)
//   param: the name in the address, « vue » unless told otherwise
//   views: [[id, label, number | null while loading]] · the first one is the address without « vue »
export default function ViewTabs({ label, path, views, current, param = 'vue' }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1 border-b border-overlay/8">
      {views.map(([v, l, n]) => (
        <Link key={v} to={v ? `${path}?${param}=${v}` : path} aria-current={v === current ? 'page' : undefined}
          className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${v === current ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>
          <span>{l}</span>{n !== undefined && <>{' '}<span className="ml-0.5 inline-block min-w-3 text-[11px] text-ink-3 tabular-nums">{n ?? ''}</span></>}
        </Link>
      ))}
    </nav>
  );
}
