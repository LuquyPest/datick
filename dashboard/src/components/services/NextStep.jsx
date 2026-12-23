import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Circle, Clock } from 'lucide-react';
import { fmtDate, fmtSpan } from '../../utils/format';
import { PRIMARY } from '../RecordPage';

// v19.5 (utils/serviceNext.js): under the steps of a record, the one thing to do now, why, and its button.
//   next     what the server says ({ code, … }), null when nothing is left
//   actions  { code: [label, run] } — only what this person may do; « run » may be an address
const when = d => fmtDate(d, { dateStyle: 'medium', timeStyle: 'short' });
const MISSING = { deployPlan: 'Plan de déploiement', rollbackPlan: 'Plan de retour arrière', risk: 'Risque évalué', window: 'Créneau choisi', approver: 'Au moins une validation' };
const STAGE_NEXT = { test: 'Passer au test', deployment: 'Déployer', verification: 'Passer à la vérification', done: 'Terminer la mise en production' };
const WORDS = {
  incident_silent: n => ['Donner des nouvelles', `Rien n'a été publié depuis ${fmtSpan(Date.now() - new Date(n.since))}. Même sans avancée, un mot rassure les personnes touchées.`],
  incident_lead: () => ['Choisir un pilote', 'Personne ne mène cet incident : les messages risquent de se croiser ou de manquer.'],
  incident_identify: () => ['Chercher la cause', 'Dès qu\'elle est connue, dis-le dans une mise à jour avec l\'état « Cause identifiée ».'],
  incident_monitor: () => ['Appliquer le correctif', 'Une fois en place, passe à « Correctif en surveillance » et dis-le.'],
  incident_resolve: () => ['Vérifier, puis résoudre', 'Le correctif est en surveillance. Si tout tient, l\'incident peut être résolu.'],
  incident_review: () => ['Écrire la revue', 'Ce qui s\'est passé, pourquoi, et ce qui évitera que ça recommence.'],
  incident_actions: n => ['Terminer les actions décidées', `${n.count} action(s) de la revue restent à faire.`],
  problem_cause: () => ['Trouver la cause', 'Les symptômes et les tickets reliés aident à la chercher. Écris-la dès qu\'elle est connue.'],
  problem_known: () => ['Le déclarer « Erreur connue »', 'La cause est écrite. Ce statut dit à l\'équipe qu\'il ne reste qu\'à corriger.'],
  problem_workaround: () => ['Donner un contournement', 'Des tickets attendent encore : un contournement les dépanne avant la correction.'],
  problem_fix: () => ['Préparer la correction', 'Un changement planifie la correction. Si elle est déjà faite, le problème peut être résolu.'],
  problem_change: n => ['Attendre la fin du changement', <>Il corrige ce problème : <Link to={`/changements/${n.change.id}`} className="text-primary-light underline" translate="no">{n.change.title}</Link></>],
  problem_resolve: () => ['Résoudre le problème', 'Le changement qui le corrige est terminé. La solution peut partir sur les tickets ouverts.'],
  problem_close: () => ['Fermer le problème', 'La solution est donnée. Ferme-le si rien n\'est revenu.'],
  change_prepare: () => ['Finir la préparation', 'Avant de demander la validation, il reste à compléter :'],
  change_ask: () => ['Demander la validation', 'Tout est prêt. Les personnes choisies seront prévenues.'],
  change_approve: n => (n.mine ? ['Donner ta validation', 'Relis les plans et le créneau, puis valide ou refuse.'] : ['Attendre la validation', <><span>On attend</span> <span translate="no">{n.people.join(', ')}</span></>]),
  change_revise: n => (n.status === 'refused' ? ['Revoir le changement', 'Il a été refusé. Le motif est dans « Validations » ; corrige-le, puis redemande la validation.'] : ['Reprendre après l\'échec', 'Repasse-le en brouillon pour corriger le plan avant un nouvel essai.']),
  change_release: n => ['Suivre la mise en production', <>Elle démarrera ce changement : <Link to={`/mises-en-production/${n.release.id}`} className="text-primary-light underline" translate="no">{n.release.title}</Link></>],
  change_window: () => ['Choisir un nouveau créneau', 'Le créneau est passé et le changement n\'a pas démarré.'],
  change_start: n => ['Démarrer le changement', n.at ? `Il est validé, prévu le ${when(n.at)}.` : 'Il est validé, sans créneau choisi.'],
  change_tasks: n => ['Finir les tâches', `${n.count} tâche(s) restent à faire.`],
  change_finish: () => ['Terminer le changement', 'Vérifie que tout marche, puis termine-le ou déclare-le en échec.'],
  change_problem: n => ['Résoudre le problème corrigé', <>Le changement est terminé, ce problème reste ouvert : <Link to={`/problemes/${n.problem.id}`} className="text-primary-light underline" translate="no">{n.problem.title}</Link></>],
  meeting_agenda: () => ['Préparer l\'ordre du jour', 'Ajoute les changements à examiner : les membres pourront donner leur avis avant la réunion.'],
  meeting_votes: n => ['Recueillir les avis', `${n.count} avis manquent encore avant la réunion.`],
  meeting_decide: n => ['Décider', `${n.count} changement(s) attendent la décision du comité.`],
  meeting_hold: () => ['Marquer la réunion comme tenue', 'Tous les changements ont une décision.'],
  meeting_notes: () => ['Écrire le compte rendu', 'La réunion est passée, il ne reste que ses notes.'],
  release_move: n => [STAGE_NEXT[n.to], 'Rien ne bloque cette étape.'],
  release_points: n => ['Cocher les points de l\'étape', `${n.blockers[0].count} point(s) restent à vérifier avant la suite.`],
  release_empty: () => ['Ajouter un changement', 'Une mise en production emporte au moins un changement.'],
  release_blackout: () => ['Changer de créneau', 'Un de ses changements tombe dans une période bloquée, sans exception expliquée.'],
  release_unapproved: n => ['Faire valider les changements', <>Pas encore validés : {n.blockers[0].changes.map((c, i) => <React.Fragment key={c.id}>{i > 0 && ', '}<Link to={`/changements/${c.id}`} className="text-primary-light underline" translate="no">{c.title || `#${c.id}`}</Link></React.Fragment>)}</>],
  release_review: () => ['Écrire le bilan', 'Il est demandé pour terminer.'],
};

export default function NextStep({ next, actions = {} }) {
  const words = next && WORDS[next.code]?.(next);
  if (!words) return null;
  const [title, text] = words, [label, run] = actions[next.code] || [];
  const urgent = next.code === 'incident_silent' || next.late;
  return (
    <section aria-label="Prochaine action" className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2.5 ${urgent ? 'border-amber-500/30 bg-amber-500/8' : 'border-primary/25 bg-primary/5'}`}>
      <div className="flex-1 min-w-56 space-y-0.5">
        <p className="text-[11px] text-ink-3">Prochaine action</p>
        <h2 className="text-sm font-semibold text-ink-1">{title}</h2>
        <p className="text-xs text-ink-2">{text}</p>
        {next.missing && <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5 text-xs">{Object.entries(MISSING).map(([k, l]) => { const ok = !next.missing.includes(k); return <li key={k} className={`inline-flex items-center gap-1.5 ${ok ? 'text-ink-3' : 'text-ink-1'}`}>{ok ? <Check size={12} aria-hidden="true" className="text-emerald-300" /> : <Circle size={12} aria-hidden="true" />}<span>{l}</span>{ok && <span className="sr-only"> (fait)</span>}</li>; })}</ul>}
        {next.late && <p className="flex items-center gap-1 text-xs font-semibold text-amber-300"><Clock size={12} aria-hidden="true" />Le créneau est dépassé</p>}
      </div>
      {label && (typeof run === 'string' ? <Link to={run} className={PRIMARY}>{label}<ArrowRight size={13} aria-hidden="true" /></Link>
        : <button type="button" onClick={run} className={PRIMARY}>{label}<ArrowRight size={13} aria-hidden="true" /></button>)}
    </section>
  );
}

// Opens a tab of the record, then the field to write there (the « id » of its block, or of the field)
export function openField(tab, id) {
  document.getElementById(`onglet-${tab}`)?.click();
  if (id) setTimeout(() => {
    const box = document.getElementById(id), target = box?.matches('input, select, textarea, button') ? box : box?.querySelector('button, select, textarea, input');
    if (!target) return;
    target.scrollIntoView({ block: 'center' }); target.focus();
    if (target.tagName === 'BUTTON') target.click();
  }, 60);
}
