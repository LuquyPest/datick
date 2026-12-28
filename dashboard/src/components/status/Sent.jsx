import React from 'react';
import { RefreshCw } from 'lucide-react';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { SECONDARY } from '../RecordPage';
import { when } from './words';

// Who receives what (v23.3): the subscribers, and where each sending stands
export const KIND = { opened: 'Incident publié', updated: 'Mise à jour d\'un incident', resolved: 'Incident résolu', component: 'État d\'un service', planned: 'Maintenance annoncée', reminder: 'Rappel de maintenance', changed: 'Maintenance modifiée', started: 'Maintenance commencée', done: 'Maintenance terminée', cancelled: 'Maintenance annulée' };
export default function Sent({ s, act, busy, canManage }) {
  const { confirmed, chosen = 0, total } = s.subscribers, failed = (s.sent || []).some(n => n.failed);
  return (
    <div className="space-y-3 text-xs">
      <ul className="space-y-1 text-ink-2">
        <li>{`${confirmed - chosen} abonné(s) reçoivent tout`}</li>
        <li>{`${chosen} abonné(s) ont choisi leurs services`}</li>
        {total > confirmed && <li>{`${total - confirmed} adresse(s) pas encore confirmée(s) : rien ne leur est envoyé`}</li>}
      </ul>
      <p className="text-ink-3">On s'abonne depuis la page publique. Chaque e-mail porte un lien pour choisir ses services, et un autre pour se désabonner.</p>
      <section aria-label="Derniers envois" className="space-y-1.5">
        <h3 className="font-semibold text-ink-2">Derniers envois</h3>
        {!s.sent?.length && <p className="text-ink-3">Rien n'a encore été envoyé.</p>}
        <ul className="divide-y divide-overlay/6">{(s.sent || []).map(n => (
          <li key={n.id} className="space-y-0.5 py-2">
            <p className="text-ink-1 wrap-anywhere"><span>{KIND[n.kind] || n.kind}</span> · <span translate="no">{n.title}</span></p>
            <p className="flex flex-wrap gap-x-2 text-ink-3"><time>{fmtDate(n.at, when)}</time><span>{`${n.recipients} abonné(s) concerné(s)`}</span>
              {n.waiting > 0 && <span className="text-sky-300">{`${n.waiting} en attente`}</span>}{n.failed > 0 && <span className="text-red-300">{`${n.failed} en échec`}</span>}{n.dropped > 0 && <span>{`${n.dropped} non envoyé(s) : plus d'actualité`}</span>}</p>
          </li>))}</ul>
        {canManage && failed && <button type="button" disabled={busy} onClick={() => act(api.post('/status-page/sent/retry'), 'Nouvel essai lancé')} className={SECONDARY}><RefreshCw size={12} aria-hidden="true" />Renvoyer ceux d'aujourd'hui en échec</button>}
      </section>
    </div>
  );
}
