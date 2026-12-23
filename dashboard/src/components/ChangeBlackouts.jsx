import React, { useEffect, useState } from 'react';
import { Ban, Pencil, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { fmtDate } from '../utils/format';
import { ask } from '../utils/ask';

// Blocked periods of the changes (v14.2, utils/changeBlackouts.js)
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const local = d => (d ? new Date(new Date(d).getTime() - new Date(d).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
const when = d => fmtDate(d, { dateStyle: 'short', timeStyle: 'short' });
const EMPTY = { title: '', reason: '', startsAt: '', endsAt: '' };

export default function ChangeBlackouts({ canEdit, onChange }) {
  const [list, setList] = useState([]);
  const [form, setForm] = useState(null);
  useEffect(() => { api.get('/changes/blackouts').then(r => setList(r.data.blackouts || [])).catch(() => {}); }, []);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const act = async (call, ok) => { try { setList((await call).data.blackouts); setForm(null); toast.success(ok); onChange?.(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  const save = () => {
    const body = { title: form.title, reason: form.reason, startsAt: new Date(form.startsAt).toISOString(), endsAt: new Date(form.endsAt).toISOString() };
    act(form.id ? api.put(`/changes/blackouts/${form.id}`, body) : api.post('/changes/blackouts', body), 'Période enregistrée');
  };
  if (!list.length && !canEdit) return null;
  const now = Date.now();
  return (
    <section className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-2 max-w-2xl" aria-label="Périodes bloquées">
      <h2 className="text-xs font-semibold text-ink-2 flex items-center gap-1.5"><Ban size={13} aria-hidden="true" /> Périodes bloquées</h2>
      {!list.length && <p className="text-[11px] text-ink-4">Aucune. Pendant une période bloquée, un changement ne part que si son exception est expliquée.</p>}
      <ul className="space-y-1.5">
        {list.map(b => {
          const running = new Date(b.startsAt) <= now && new Date(b.endsAt) > now, over = new Date(b.endsAt) <= now;
          return (
            <li key={b.id} className="flex items-start gap-2 text-xs">
              <div className="min-w-0 flex-1">
                <p className={over ? 'text-ink-3' : 'text-ink-1'}><span translate="no">{b.title}</span>{running && <span className="ml-1.5 rounded-md bg-red-500/10 text-red-300 px-1.5 py-0.5 text-[11px] font-semibold">En cours</span>}{over && <span className="text-ink-3"> · <span>terminée</span></span>}</p>
                <p className="text-[11px] text-ink-3">{`Du ${when(b.startsAt)} au ${when(b.endsAt)}`}</p>
                {b.reason && <p className="text-[11px] text-ink-3" translate="no">{b.reason}</p>}
              </div>
              {canEdit && <>
                <button type="button" onClick={() => setForm({ id: b.id, title: b.title, reason: b.reason, startsAt: local(b.startsAt), endsAt: local(b.endsAt) })} aria-label={`Modifier « ${b.title} »`} className="tap text-ink-4 hover:text-ink-1"><Pencil size={12} /></button>
                <button type="button" onClick={async () => await ask(`Supprimer « ${b.title} » ?`) && act(api.delete(`/changes/blackouts/${b.id}`), 'Période supprimée')} aria-label={`Supprimer « ${b.title} »`} className="tap text-ink-4 hover:text-red-400"><Trash2 size={12} /></button>
              </>}
            </li>
          );
        })}
      </ul>
      {canEdit && !form && <button type="button" onClick={() => setForm(EMPTY)} className="px-2.5 py-1 rounded-lg text-[11px] border border-overlay/8 text-ink-2 hover:text-ink-1">Bloquer une période</button>}
      {form && (
        <div className="space-y-1.5">
          <input value={form.title} onChange={e => set('title', e.target.value)} maxLength={150} placeholder="Soldes, clôture comptable…" aria-label="Nom de la période" className={INPUT} />
          <label className="block text-[11px] text-ink-3">Du<input type="datetime-local" value={form.startsAt} onChange={e => set('startsAt', e.target.value)} className={`${INPUT} mt-0.5`} /></label>
          <label className="block text-[11px] text-ink-3">Au<input type="datetime-local" value={form.endsAt} min={form.startsAt} onChange={e => set('endsAt', e.target.value)} className={`${INPUT} mt-0.5`} /></label>
          <input value={form.reason} onChange={e => set('reason', e.target.value)} maxLength={500} placeholder="Pourquoi (facultatif)" aria-label="Raison de la période" className={INPUT} />
          <div className="flex gap-1.5">
            <button type="button" disabled={!form.title.trim() || !form.startsAt || !form.endsAt} onClick={save} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Enregistrer la période</button>
            <button type="button" onClick={() => setForm(null)} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-3">Annuler</button>
          </div>
        </div>
      )}
    </section>
  );
}
