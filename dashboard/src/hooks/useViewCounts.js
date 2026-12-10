import { useEffect, useRef, useState } from 'react';
import api from '../api';
import { useSSE } from './useSSE';

// v12 (ROADMAP 1.13): how many tickets each view gives — { key: count } — kept up to date in real
// time: recounted (POST /api/tickets/counts) a moment after a ticket changes, at most every 3 s.
export function useViewCounts(views) {
  const [counts, setCounts] = useState({});
  const key = JSON.stringify(views || {});
  const keyRef = useRef(key);
  keyRef.current = key;
  const timer = useRef(null);

  const fetchCounts = () => {
    const v = JSON.parse(keyRef.current);
    if (!Object.keys(v).length) { setCounts({}); return; }
    api.post('/tickets/counts', { views: v })
      .then(r => { if (keyRef.current === JSON.stringify(v)) setCounts(r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? r.data : {}); })
      .catch(() => {});
  };
  useEffect(fetchCounts, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(timer.current), []);
  const soon = () => { if (!timer.current) timer.current = setTimeout(() => { timer.current = null; fetchCounts(); }, 3000); };
  useSSE({ ticket: soon, new_ticket: soon, resync: soon });
  return counts;
}
