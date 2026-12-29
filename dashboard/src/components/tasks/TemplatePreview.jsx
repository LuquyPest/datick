import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Eye, Hourglass, Loader2, Square, TriangleAlert } from 'lucide-react';
import api from '../../api';
import { fmtDay } from '../../utils/format';
import { PRIMARY, SECONDARY } from '../RecordPage';

// What a template of tasks adds (v23.4): the same drawing on its own page and on a ticket
export function TaskLines({ tasks }) {
  return (
    <ol className="space-y-2">
      {tasks.map((k, i) => {
        const after = k.after === null || k.after === undefined ? null : tasks[k.after], Icon = after ? Hourglass : Square;
        return (
          <li key={i} className="flex items-start gap-2 text-sm text-ink-1">
            <Icon size={14} className={`shrink-0 mt-0.5 ${after ? 'text-amber-400' : 'text-ink-4'}`} aria-hidden="true" />
            <span className="min-w-0"><span translate="no" className="wrap-anywhere">{k.title}</span>
              <span className="flex flex-wrap gap-x-2 text-xs text-ink-3">
                {after && <span className="wrap-anywhere">{`attend « ${after.title} »`}</span>}
                {after && k.afterDays !== null && k.afterDays !== undefined && <span>{k.afterDays === 0 ? 'à faire le jour même' : `à faire ${k.afterDays} jour(s) après`}</span>}
                {k.dueAt && <span>{`pour le ${fmtDay(k.dueAt)}`}</span>}
                {k.plannedMinutes > 0 && <span>{`${k.plannedMinutes} min`}</span>}
                {k.assigneeName && <span translate="no">{k.assigneeName}</span>}
                {k.teamName && <span translate="no">{k.teamName}</span>}
                {k.visible && <span className="inline-flex items-center gap-1"><Eye size={11} aria-hidden="true" /><span>vue par le demandeur</span></span>}
              </span>
              {(k.gone || k.teamGone || k.unseen) && <span className="flex items-start gap-1 text-xs text-amber-400"><TriangleAlert size={12} className="shrink-0 mt-0.5" aria-hidden="true" /><span>{k.gone ? 'La personne du modèle n\'est plus dans l\'équipe : tâche ajoutée sans personne' : k.teamGone ? 'L\'équipe du modèle n\'existe plus' : 'Cette personne ne voit pas ce ticket'}</span></span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// Before a template is added to a ticket
export default function TemplatePreview({ ticketId, template, onDone, onClose }) {
  const [plan, setPlan] = useState(null), [busy, setBusy] = useState(false);
  const read = useCallback(() => api.get(`/tickets/${ticketId}/tasks/preview`, { params: { template: template.id } }).then(r => setPlan(Array.isArray(r.data?.tasks) ? r.data : false)).catch(err => { toast.error(err.response?.data?.error || 'Erreur'); setPlan(false); }), [ticketId, template.id]);
  useEffect(() => { setPlan(null); read(); }, [read]);
  const add = async () => {
    setBusy(true);
    try { onDone((await api.post(`/tickets/${ticketId}/tasks`, { templateId: template.id, last: plan.last, version: plan.template.version })).data); toast.success('Tâches ajoutées'); onClose(); return; } catch (err) {
      toast.error(err.response?.data?.error || 'Erreur');
      if (err.response?.status === 409) await read();
    }
    setBusy(false);
  };
  return (
    <section aria-label={`Aperçu : ${template.name}`} className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-3">
      <h3 className="text-xs font-semibold text-ink-1"><span>Ce qui sera ajouté</span> · <span translate="no">{template.name}</span></h3>
      {plan === null && <Loader2 size={14} className="animate-spin text-ink-4" aria-label="Chargement" />}
      {plan === false && <p role="alert" className="text-xs text-ink-3">Indisponible.</p>}
      {plan && <TaskLines tasks={plan.tasks} />}
      {plan && plan.room < plan.tasks.length && <p className="text-xs text-amber-400">{`Un ticket a 50 tâches au plus : ${plan.room} seront ajoutées sur ${plan.tasks.length}.`}</p>}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={add} disabled={!plan || busy || plan.room === 0} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Ajouter ces tâches</button>
        <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>Annuler</button>
      </div>
    </section>
  );
}
