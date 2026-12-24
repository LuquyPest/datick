import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../api';
import { bare } from './blocks';

// The figures of some blocks (POST /dashboards/data). Kept by what each block asks: moving, renaming or
// widening one asks nothing again, a late answer never lands on another block, and a refresh leaves the
// figures on the screen until the new ones are there.
export const signOf = w => JSON.stringify([w.kind, w.metric || null, w.limit || null, w.filters || {}]);
const DOWN = { error: 'Indisponible', down: true };

export default function useBlocks(widgets, every = 0) {
  const [got, setGot] = useState({}); // sign → figures
  const [at, setAt] = useState(null), [failed, setFailed] = useState(false), [busy, setBusy] = useState(false);
  const asked = useRef(new Set()), turn = useRef(0), live = useRef(true), signs = widgets.map(signOf), all = signs.join('|');
  const now = useRef(widgets);
  now.current = widgets;
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  const read = useCallback(async list => {
    const mine = ++turn.current, keys = list.map(signOf);
    setBusy(true);
    try {
      const { data } = await api.post('/dashboards/data', { widgets: list.map(bare) });
      if (!live.current) return;
      const found = Array.isArray(data?.data) ? data.data : [];
      setGot(g => ({ ...g, ...Object.fromEntries(keys.map((k, i) => [k, found[i] || DOWN])) }));
      setAt(new Date()); setFailed(false);
    } catch {
      if (!live.current) return;
      // What was read before stays, said to be old
      setGot(g => ({ ...g, ...Object.fromEntries(keys.filter(k => !g[k]).map(k => [k, DOWN])) }));
      setFailed(true);
    } finally {
      keys.forEach(k => asked.current.delete(k));
      if (live.current && mine === turn.current) setBusy(false);
    }
  }, []);
  const refresh = useCallback(() => { if (now.current.length) read(now.current); }, [read]);

  useEffect(() => {
    const t = setTimeout(() => {
      const list = now.current.filter((w, i, a) => { const k = signOf(w); return !(k in got) && !asked.current.has(k) && a.findIndex(x => signOf(x) === k) === i; });
      if (!list.length) return;
      list.forEach(w => asked.current.add(signOf(w)));
      read(list);
    }, Object.keys(got).length ? 250 : 0);
    return () => clearTimeout(t);
  }, [all, read]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!every) return undefined;
    const t = setInterval(() => { if (!document.hidden) refresh(); }, every);
    return () => clearInterval(t);
  }, [every, refresh]);
  return { data: signs.map(k => got[k] || null), at, failed, busy, refresh };
}
