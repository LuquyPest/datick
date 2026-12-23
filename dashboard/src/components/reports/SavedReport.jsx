import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { FileText, Loader2, Trash2, Users } from 'lucide-react';
import api from '../../api';
import { useAuth } from '../../App';
import { ask } from '../../utils/ask';
import { PRIMARY, SECONDARY } from '../RecordPage';
import { INPUT } from '../ObjectPicker';
import { CARD } from '../sla/shared';

// v19.1 (utils/savedReports.js): the table of the builder kept under a name, changed or deleted there. Only
// its choices are kept: the figures are those of who opens it.
const same = (a, b) => ['rows', 'cols', 'compare', 'days'].every(k => (a[k] || null) === (b[k] || null)) && [].concat(a.measures).join() === [].concat(b.measures).join();

export default function SavedReport({ id, options, rights, onSaved }) {
  const { user } = useAuth();
  const [row, setRow] = useState(null), [form, setForm] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    if (!id) { setRow(null); return undefined; }
    api.get('/analytics/saved').then(r => { if (live) setRow((r.data?.reports || []).find(x => x.id === id) || null); }).catch(() => null);
    return () => { live = false; };
  }, [id]);
  const mayEdit = !row || row.mine || user?.role === 'fondateur';
  const act = async (fn, ok, then) => { setBusy(true); try { const r = await fn(); toast.success(ok); then(r.data); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } setBusy(false); };
  const kept = (data, was) => { const now = (data.reports || []).find(x => x.id === (data.id || was)); setRow(now || null); setForm(null); if (now && now.id !== was) onSaved(now.id); };
  // form.id: changes that one; without: a new one
  const save = e => { e.preventDefault(); if (!form.name.trim()) return; const body = { name: form.name.trim(), shared: form.shared, options };
    act(() => (form.id ? api.put(`/analytics/saved/${form.id}`, body) : api.post('/analytics/saved', body)), 'Rapport enregistré', d => kept(d, form.id)); };
  const update = () => act(() => api.put(`/analytics/saved/${row.id}`, { name: row.name, shared: row.shared, options }), 'Rapport enregistré', d => kept(d, row.id));
  const remove = async () => { if (await ask(`Supprimer le rapport « ${row.name} » ?`)) act(() => api.delete(`/analytics/saved/${row.id}`), 'Rapport supprimé', () => { setRow(null); setForm(null); onSaved(null); }); };
  const changed = row && !same(row.options, options);
  return (
    <section aria-label="Rapport enregistré" className={`${CARD} space-y-3`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {row?.shared ? <Users size={16} className="text-primary-light" aria-hidden="true" /> : <FileText size={16} className="text-primary-light" aria-hidden="true" />}
        <div className="flex-1 min-w-40">{row ? <><h2 translate="no" className="text-sm font-semibold text-ink-1 wrap-anywhere">{row.name}</h2><p className="text-xs text-ink-3">{row.mine ? <span>{row.shared ? 'Partagé avec le staff' : 'Visible de toi seul'}</span> : <><span>Partagé par</span>{' '}<span translate="no">{row.ownerName || '—'}</span></>}{changed && <>{' · '}<span className="text-amber-400">Modifié depuis l'enregistrement</span></>}</p></>
          : <><h2 className="text-sm font-semibold text-ink-1">Tableau pas encore enregistré</h2><p className="text-xs text-ink-3">Enregistre-le pour le retrouver dans la galerie.</p></>}</div>
        {!form && <div className="flex flex-wrap gap-1.5">
          {row && mayEdit && changed && <button type="button" onClick={update} disabled={busy} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Enregistrer</button>}
          {row && mayEdit && <button type="button" onClick={() => setForm({ id: row.id, name: row.name, shared: row.shared })} className={SECONDARY}>Renommer ou partager</button>}
          <button type="button" onClick={() => setForm({ id: null, name: '', shared: false })} className={row ? SECONDARY : PRIMARY}>{row ? 'Enregistrer une copie' : 'Enregistrer ce tableau'}</button>
          {row && mayEdit && <button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>}
        </div>}
      </div>
      {form && (
        <form onSubmit={save} className="flex flex-wrap items-end gap-3">
          <label className="flex-1 min-w-52 space-y-1"><span className="block text-xs text-ink-3">Nom du rapport</span><input autoFocus value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} maxLength={80} className={INPUT} /></label>
          {(rights || form.shared) && <label className="flex items-center gap-1.5 py-2 text-xs text-ink-2"><input type="checkbox" checked={form.shared} onChange={e => setForm({ ...form, shared: e.target.checked })} className="accent-primary" />Partager avec le staff</label>}
          <button type="submit" disabled={busy || !form.name.trim()} className={PRIMARY}>Enregistrer</button><button type="button" onClick={() => setForm(null)} className="px-3 py-2 text-xs text-ink-3 hover:text-ink-1">Annuler</button>
        </form>
      )}
    </section>
  );
}
