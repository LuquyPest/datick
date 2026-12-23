import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import useLeaveGuard from './useLeaveGuard';

// v16.4: what the pages that write one record share (EditorPage.jsx): reading it, what changed since,
// saving, and asking before leaving. id: the address, « nouveau » for a new one; read(): the record or
// nothing; start: what a new one already holds (a template); bodyOf(form): what is sent, which also tells whether something changed
export default function useEditor({ id, read, empty, start, bodyOf, missing }) {
  const isNew = id === 'nouveau';
  const [saved, setSaved] = useState(null), [form, setForm] = useState(null), [failed, setFailed] = useState(''), [busy, setBusy] = useState(false);
  const open = row => { const x = { ...empty, ...row }; setSaved(x); setForm(x); };
  useEffect(() => {
    let live = true;
    setFailed(''); setForm(null);
    if (isNew) { open({}); if (start) setForm({ ...empty, ...start }); return undefined; }
    read().then(row => { if (!live) return; if (row) open(row); else setFailed(missing); }).catch(err => { if (live) setFailed(err.response?.data?.error || 'Erreur'); });
    return () => { live = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = !!form && JSON.stringify(bodyOf(form)) !== JSON.stringify(bodyOf(saved));
  useLeaveGuard(dirty);
  const act = async (fn, ok, then) => {
    setBusy(true);
    try { const r = await fn(); toast.success(typeof ok === 'function' ? ok(r.data) : ok); then?.(r.data); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return { isNew, saved, form, failed, busy, dirty, open, act, set: patch => setForm(f => ({ ...f, ...patch })) };
}
