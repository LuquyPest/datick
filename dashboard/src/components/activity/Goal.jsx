import React, { useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import GoalBar from './GoalBar';

// The month's target (web/routes/goals.js): the common one, or mine, which nobody else reads
export default function Goal() {
  const [goal, setGoal] = useState(null), [edit, setEdit] = useState(null), [saving, setSaving] = useState(false);
  useEffect(() => { api.get('/goals').then(r => setGoal(r.data?.enabled ? r.data : null)).catch(() => {}); }, []);
  if (!goal) return null;
  const left = Math.max(0, goal.target - goal.achieved);
  const save = async target => {
    setSaving(true);
    try { setGoal((await api.put('/goals', { target })).data); setEdit(null); toast.success('Objectif enregistré'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setSaving(false);
  };
  const typed = Number(edit), valid = Number.isInteger(typed) && typed >= 1 && typed <= 5000;
  return (
    <section aria-labelledby="objectif" data-goal className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="objectif" className="flex items-center gap-2 text-sm font-semibold text-ink-1"><Target size={16} className="text-primary-light" aria-hidden="true" />Objectif du mois</h2>
        <span className="text-xs text-ink-3">{goal.own ? 'Le tien : toi seul le vois.' : 'Celui de l\'espace.'}</span>
        {edit === null && <button type="button" onClick={() => setEdit(String(goal.target))} className="ml-auto text-xs font-medium text-primary-light hover:underline">Changer mon objectif</button>}
      </div>
      <GoalBar goal={goal} />
      {left > 0 && <p className="text-xs text-ink-2">{`Il en reste ${left} en ${goal.daysLeft} jour(s), soit ${Math.ceil(left / goal.daysLeft)} par jour.`}</p>}
      {edit !== null && (
        <form onSubmit={e => { e.preventDefault(); if (valid) save(typed); }} className="flex flex-wrap items-end gap-2 border-t border-overlay/6 pt-3">
          <label className="text-xs text-ink-2"><span className="block mb-1">Tickets à traiter dans le mois</span>
            <input autoFocus type="number" min="1" max="5000" value={edit} onChange={e => setEdit(e.target.value)} className="w-28 rounded-lg border border-overlay/8 bg-surface px-2.5 py-1.5 text-sm text-ink-1" /></label>
          <button type="submit" disabled={!valid || saving} className="rounded-lg bg-primary px-3 py-2 text-xs font-medium text-white disabled:opacity-50">Enregistrer</button>
          {goal.own && <button type="button" disabled={saving} onClick={() => save(null)} className="rounded-lg border border-overlay/8 px-3 py-2 text-xs text-ink-2">{`Reprendre celui de l'espace (${goal.defaultTarget})`}</button>}
          <button type="button" onClick={() => setEdit(null)} className="rounded-lg border border-overlay/8 px-3 py-2 text-xs text-ink-2">Annuler</button>
        </form>
      )}
    </section>
  );
}
