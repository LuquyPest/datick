import React, { useState } from 'react';
import { MAX_DAYS, MAX_TICKETS, offlineOn, setOffline } from '../utils/offlineTickets';

// v15.0: Profile → « Lecture hors ligne », shown when the space allows it. For this device only.
export default function OfflinePrefs({ user }) {
  const [on, setOn] = useState(() => offlineOn(user));
  const change = async e => { const next = e.target.checked; setOn(next); await setOffline(user, next); };
  return (
    <div>
      <label className="flex items-center gap-2.5 text-sm font-medium text-ink-1 cursor-pointer">
        <input type="checkbox" checked={on} onChange={change} className="accent-primary" />
        Garder sur cet appareil les tickets que j'ouvre
      </label>
      <p className="text-xs text-ink-3 mt-1.5">{`Sans réseau, tu relis les ${MAX_TICKETS} derniers tickets ouverts depuis moins de ${MAX_DAYS} jours : le texte des messages, sans les fichiers.`}</p>
      <p className="text-xs text-ink-3 mt-1">Les tickets confidentiels ou réservés à un grade ne sont jamais gardés. Tout est effacé quand tu te déconnectes ou que tu décoches cette case. N'active pas cette option sur un ordinateur partagé.</p>
    </div>
  );
}
