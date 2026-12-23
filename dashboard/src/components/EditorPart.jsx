import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CARD } from './sla/shared';

// v19.1: what is written part by part (an objective, a scheduled report): the parts are read on the left
// (Part, sla/shared.jsx), the one being set is on the right
// The part opened: kept in the address, brought into view on a phone, the keyboard on its title
export function usePart(first, known) {
  const [params, setParams] = useSearchParams();
  const panel = useRef(null), heading = useRef(null), [asked, setAsked] = useState(null);
  const key = params.get('partie'), part = known(key) ? key : first;
  const open = (id, focus = false) => { setParams(p => { const n = new URLSearchParams(p); if (id === first) n.delete('partie'); else n.set('partie', id); return n; }, { replace: true }); setAsked({ focus }); };
  useEffect(() => {
    if (!asked) return;
    if (window.innerWidth < 1024) panel.current?.scrollIntoView({ block: 'start' });
    if (asked.focus || !document.activeElement || document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [asked, part]);
  return { part, open, params, panel, heading };
}
export const Panel = ({ at, title, children }) => (
  <section ref={at.panel} className={`${CARD} space-y-3 scroll-mt-40 lg:scroll-mt-20`} aria-labelledby="partie">
    <h3 id="partie" ref={at.heading} tabIndex={-1} className="outline-hidden text-sm font-semibold text-ink-1">{title}</h3>{children}
  </section>
);
