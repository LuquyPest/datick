import { useEffect, useRef } from 'react';
import { useSSE } from './useSSE';

export function useAutoRefresh(fn, intervalMs = 30000) {
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    const id = setInterval(() => fnRef.current(), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  // v12: live events were missed while disconnected: refresh at once
  useSSE({ resync: () => fnRef.current() });
}
