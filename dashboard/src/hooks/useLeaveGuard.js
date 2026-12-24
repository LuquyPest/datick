import { useEffect, useRef } from 'react';
import { ask } from '../utils/ask';

export const LEAVE = 'Des modifications de cette page ne sont pas enregistrées. Les abandonner ?';

// Changes not saved: asked before leaving, by a link or by closing the page
// samePage: the page keeps its changes from one of its parts to another (?partie=…): not asked there
export default function useLeaveGuard(dirty, { samePage = false, message = LEAVE } = {}) {
  const on = useRef(false);
  on.current = dirty;
  const text = useRef(message);
  text.current = message;
  useEffect(() => {
    // The answer comes later than the click: the link is held, then followed when the answer is yes
    const link = async e => {
      const a = e.target.closest?.('a[href]');
      if (!on.current || !a || a.target === '_blank' || e.ctrlKey || e.metaKey || (samePage && a.host === window.location.host && a.pathname === window.location.pathname)) return;
      e.preventDefault(); e.stopPropagation();
      if (await ask(text.current, text.current === LEAVE ? 'Abandonner' : 'Quitter')) { on.current = false; a.click(); }
    };
    const close = e => { if (on.current) e.preventDefault(); };
    document.addEventListener('click', link, true);
    window.addEventListener('beforeunload', close);
    return () => { document.removeEventListener('click', link, true); window.removeEventListener('beforeunload', close); };
  }, [samePage]);
}
