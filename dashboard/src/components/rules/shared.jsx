import React from 'react';

// Shared by the pieces of the rule editor (RulesEditor.jsx, RuleSteps.jsx)
export const INPUT = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary';
export const ACTIONS = [['priority', 'Priorité'], ['urgency', 'Urgence'], ['impact', 'Impact'], ['type', 'Type'], ['subject', 'Sujet'], ['team', 'Équipe'], ['assign', 'Attribuer à'],
  ['tagAdd', 'Ajouter le tag'], ['tagRemove', 'Retirer le tag'], ['stage', 'Statut'], ['grade', 'Restreindre au grade'], ['follower', 'Observateur'], ['notify', 'Prévenir'],
  ['reply', 'Réponse automatique'], ['note', 'Note interne'], ['tasks', 'Modèle de tâches'], ['sla', 'Objectif SLA'], ['skill', 'Compétence demandée'], ['escalate', 'Escalader au niveau supérieur'], ['channelPost', 'Message dans un salon Discord'], ['sideMail', 'E-mail à un tiers'], ['approval', 'Demander une validation'], ['webhook', 'Webhook'], ['close', 'Fermer le ticket']];
export const CHOICES = {
  channel: [['discord', 'Discord'], ['email', 'E-mail'], ['web', 'Web'], ['whatsapp', 'WhatsApp'], ['messenger', 'Messenger'], ['instagram', 'Instagram'], ['telegram', 'Telegram'], ['sms', 'SMS'], ['phone', 'Téléphone']], type: [['incident', 'Incident'], ['request', 'Demande']],
  priority: [['low', 'Basse'], ['normal', 'Normale'], ['urgent', 'Urgente']], hours: [['open', 'Support ouvert'], ['closed', 'Support fermé']],
  assigned: [['yes', 'Oui'], ['no', 'Non']], resolved: [['yes', 'Oui'], ['no', 'Non']],
  slaObjective: [['tto', 'Prise en charge'], ['ttr', 'Résolution'], ['nrt', 'Prochaine réponse']],
  language: [['fr', 'Français'], ['en', 'English'], ['es', 'Español'], ['de', 'Deutsch'], ['it', 'Italiano'], ['pt', 'Português']],
};

export function Chips({ options, value, onChange, single = false, label }) {
  return (
    <span className="inline-flex flex-wrap gap-1" role="group" aria-label={label}>
      {options.map(([v, l]) => {
        const on = value.map(String).includes(String(v));
        return <button key={v} type="button" aria-pressed={on} onClick={() => onChange(single ? [v] : on ? value.filter(x => String(x) !== String(v)) : [...value, v])}
          className={`px-2 py-0.5 rounded-md text-[11px] border ${on ? 'bg-primary/15 text-primary-light border-primary/40' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{l}</button>;
      })}
    </span>
  );
}
