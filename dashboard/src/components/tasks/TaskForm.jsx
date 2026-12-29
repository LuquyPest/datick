import React, { useState } from 'react';
import toast from 'react-hot-toast';
import { Loader2 } from 'lucide-react';
import api from '../../api';
import { PRIMARY, SECONDARY } from '../RecordPage';

// One task of a ticket, opened under its line (v23.4): only what was changed is sent, with the version shown
const FIELD = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const LABEL = 'block space-y-1 text-xs text-ink-3 min-w-0';
export const localTime = d => { const x = new Date(d); return Number.isNaN(x.getTime()) ? '' : new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const formOf = t => ({ title: t.title, description: t.description || '', assigneeId: t.assigneeId || '', teamId: t.teamId ? String(t.teamId) : '', afterId: t.afterId ? String(t.afterId) : '', afterDays: t.afterDays ?? '', dueAt: t.dueAt && t.afterDays === null ? localTime(t.dueAt) : '', plannedMinutes: t.plannedMinutes ?? '', visible: !!t.visible });
const bodyOf = (f, was) => {
  const out = {}, moved = k => String(f[k]) !== String(was[k]);
  if (moved('title')) out.title = f.title.trim();
  if (moved('description')) out.description = f.description;
  for (const k of ['assigneeId', 'teamId', 'afterId']) if (moved(k)) out[k] = f[k] || null;
  if (moved('plannedMinutes')) out.plannedMinutes = f.plannedMinutes === '' ? null : Number(f.plannedMinutes);
  if (moved('visible')) out.visible = f.visible;
  if (f.afterId && f.afterDays !== '') { if (moved('afterDays') || moved('afterId')) out.afterDays = Number(f.afterDays); }
  else {
    if (was.afterDays !== '') out.afterDays = null;
    if (moved('dueAt')) out.dueAt = f.dueAt ? new Date(f.dueAt).toISOString() : null;
  }
  return out;
};

export default function TaskForm({ task, tasks, staff, teams, onSave, onClose, reload }) {
  const [base, setBase] = useState(task), [f, setF] = useState(() => formOf(task)), [busy, setBusy] = useState(false), [clash, setClash] = useState(false);
  const set = patch => setF(x => ({ ...x, ...patch })), body = bodyOf(f, formOf(base)), changed = Object.keys(body).length > 0;
  const others = tasks.filter(t => t.id !== task.id && t.parentId !== task.id);
  const save = async e => {
    e.preventDefault();
    if (!changed) { onClose(); return; }
    setBusy(true);
    try { onSave((await api.patch(`/tickets/${task.ticketId}/tasks/${task.id}`, { ...body, version: base.version })).data); toast.success('Tâche enregistrée'); onClose(); } catch (err) {
      // Changed by somebody else: what was typed stays, on top of the new version
      if (err.response?.data?.conflict?.field === 'task') { const now = (await reload())?.find(t => t.id === task.id); if (now) { setF(x => ({ ...formOf(now), ...Object.fromEntries(Object.entries(x).filter(([k]) => String(x[k]) !== String(formOf(base)[k]))) })); setBase(now); } setClash(true); }
      else toast.error(err.response?.data?.error || 'Erreur');
    }
    setBusy(false);
  };
  return (
    <form onSubmit={save} aria-label={`Modifier « ${task.title} »`} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }} className="mt-2 space-y-2.5 rounded-xl border border-overlay/10 p-3">
      {clash && <p role="alert" className="text-xs text-amber-400">Cette tâche a été modifiée entre-temps. Ta saisie est gardée : enregistre à nouveau pour l'appliquer.</p>}
      <label className={LABEL}><span className="block">Intitulé</span><input autoFocus value={f.title} onChange={e => set({ title: e.target.value })} maxLength={200} required className={FIELD} /></label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className={LABEL}><span className="block">Personne</span><select value={f.assigneeId} onChange={e => set({ assigneeId: e.target.value })} className={FIELD}><option value="">Sans personne</option>
          {f.assigneeId && !staff.some(s => String(s.user_id) === f.assigneeId) && <option value={f.assigneeId} translate="no">{task.assigneeName || f.assigneeId}</option>}
          {staff.map(s => <option key={s.user_id} value={s.user_id} translate="no">{s.username}</option>)}</select></label>
        <label className={LABEL}><span className="block">Équipe</span><select value={f.teamId} onChange={e => set({ teamId: e.target.value })} className={FIELD}><option value="">Aucune</option>{teams.map(t => <option key={t.id} value={t.id} translate="no">{t.name}</option>)}</select></label>
        <label className={LABEL}><span className="block">Attend la fin de</span><select value={f.afterId} onChange={e => set({ afterId: e.target.value, ...(e.target.value ? {} : { afterDays: '' }) })} className={FIELD}><option value="">Rien : elle peut commencer</option>{others.map(t => <option key={t.id} value={t.id} translate="no">{t.title}</option>)}</select></label>
        {f.afterId && <label className={LABEL}><span className="block">À faire sous (jours après cette fin)</span><input type="number" min={0} max={365} value={f.afterDays} onChange={e => set({ afterDays: e.target.value, ...(e.target.value === '' ? {} : { dueAt: '' }) })} className={FIELD} /></label>}
        {(!f.afterId || f.afterDays === '') && <label className={LABEL}><span className="block">Échéance</span><input type="datetime-local" value={f.dueAt} onChange={e => set({ dueAt: e.target.value })} className={FIELD} /></label>}
        <label className={LABEL}><span className="block">Durée (minutes)</span><input type="number" min={1} value={f.plannedMinutes} onChange={e => set({ plannedMinutes: e.target.value })} className={FIELD} /></label>
      </div>
      <label className={LABEL}><span className="block">Précisions</span><textarea rows={2} value={f.description} onChange={e => set({ description: e.target.value })} maxLength={2000} className={FIELD} /></label>
      <label className="flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={f.visible} onChange={e => set({ visible: e.target.checked })} className="accent-primary" />Vue par le demandeur</label>
      <div className="flex flex-wrap gap-1.5">
        <button type="submit" disabled={busy || !f.title.trim()} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Enregistrer</button>
        <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>Annuler</button>
      </div>
    </form>
  );
}
