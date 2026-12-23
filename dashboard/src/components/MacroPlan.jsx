import React from 'react';
import { Check, CircleSlash, Minus } from 'lucide-react';

// v20: what each action of a macro would do on a ticket (utils/macroPlan.js): done, already so, or refused
// and why. Icon and words, never the color alone.
const PRIORITY = { low: 'Faible', normal: 'Normal', urgent: 'Urgent' };
const BUILTIN = { open: 'Ouvert', waiting: 'En attente', in_progress: 'En cours' };
const STATE = { do: [Check, 'text-emerald-400', 'Sera fait'], same: [Minus, 'text-ink-3', 'Déjà le cas'], refused: [CircleSlash, 'text-red-400', 'Ne se fera pas'] };
const LABEL = { assignSelf: 'M\'attribuer le ticket', close: 'Fermer le ticket', priority: 'Priorité', tag: 'Tag', stage: 'Statut' };

export default function MacroPlan({ actions }) {
  if (!actions?.length) return null;
  return (
    <ul aria-label="Actions de la macro" className="space-y-1.5 text-xs">
      {actions.map(a => {
        const [Icon, cls, said] = STATE[a.state], builtin = a.type === 'priority' ? PRIORITY[a.value] : a.type === 'stage' ? BUILTIN[a.value] : null;
        return (
          <li key={a.type} data-state={a.state} className="flex items-start gap-2">
            <Icon size={13} className={`mt-0.5 shrink-0 ${cls}`} aria-hidden="true" />
            <span className="min-w-0 text-ink-1 wrap-anywhere"><span>{LABEL[a.type]}</span>{builtin ? <>{' : '}<span>{builtin}</span></> : a.name && <>{' : '}<span translate="no">{a.name}</span></>}
              <span className={`block ${cls}`}><span>{said}</span>{a.reason && <>{' : '}<span className="text-ink-2">{a.reason}</span></>}</span></span>
          </li>
        );
      })}
    </ul>
  );
}
