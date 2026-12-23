import { useEffect, useRef } from 'react';

// Changes not saved: asked before leaving, by a link or by closing the page
export default function useLeaveGuard(dirty) {
  const on = useRef(false);
  on.current = dirty;
  useEffect(() => {
    const link = e => {
      const a = e.target.closest?.('a[href]');
      if (!on.current || !a || a.target === '_blank' || e.ctrlKey || e.metaKey) return;
      if (window.confirm('Des modifications de cette page ne sont pas enregistrées. Les abandonner ?')) on.current = false;
      else { e.preventDefault(); e.stopPropagation(); }
    };
    const close = e => { if (on.current) e.preventDefault(); };
    document.addEventListener('click', link, true);
    window.addEventListener('beforeunload', close);
    return () => { document.removeEventListener('click', link, true); window.removeEventListener('beforeunload', close); };
  }, []);
}
