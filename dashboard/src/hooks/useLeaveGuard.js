import { useEffect, useRef } from 'react';
import { ask } from '../utils/ask';

export const LEAVE = 'Des modifications de cette page ne sont pas enregistrées. Les abandonner ?';

// Changes not saved: asked before leaving, by a link or by closing the page
export default function useLeaveGuard(dirty) {
  const on = useRef(false);
  on.current = dirty;
  useEffect(() => {
    // The answer comes later than the click: the link is held, then followed when the answer is yes
    const link = async e => {
      const a = e.target.closest?.('a[href]');
      if (!on.current || !a || a.target === '_blank' || e.ctrlKey || e.metaKey) return;
      e.preventDefault(); e.stopPropagation();
      if (await ask(LEAVE, 'Abandonner')) { on.current = false; a.click(); }
    };
    const close = e => { if (on.current) e.preventDefault(); };
    document.addEventListener('click', link, true);
    window.addEventListener('beforeunload', close);
    return () => { document.removeEventListener('click', link, true); window.removeEventListener('beforeunload', close); };
  }, []);
}
