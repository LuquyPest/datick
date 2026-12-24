import React from 'react';
import { Fingerprint, KeyRound, Monitor, ShieldCheck } from 'lucide-react';
import Folds from '../Fold';
import LoginMethods from '../LoginMethods';
import Passkeys from '../Passkeys';
import { useParam } from '../Connections';
import Sessions from './Sessions';
import TwoFactor from './TwoFactor';

// Profil → Sécurité (v21.2): one subject open at a time (?volet=), each saying where it stands
export default function Security({ safety, mandatory, onCodes, reload }) {
  const [open, setOpen] = useParam('volet');
  const s = safety || null;
  const codes = s?.recoveryCodes;
  return (
    <Folds open={open || null} onOpen={id => setOpen(id)} items={[
      { id: 'connexion', title: 'Moyens de connexion', icon: KeyRound, summary: s && (s.methods === 1 ? '1 moyen de te connecter' : `${s.methods} moyens de te connecter`), content: <LoginMethods onChange={reload} /> },
      { id: '2fa', title: 'Double authentification', icon: ShieldCheck, summary: s && (!s.totp ? 'Désactivée' : codes ? `Activée · codes de secours restants : ${codes}` : 'Activée · aucun code de secours'),
        content: safety === false ? <p className="text-xs text-ink-3">Indisponible.</p> : <TwoFactor enabled={!!s?.totp} loading={safety === null} required={mandatory || !!s?.items.some(x => x.id === '2fa-required')} onCodes={onCodes} onChange={reload} /> },
      { id: 'passkeys', title: 'Passkeys', icon: Fingerprint, summary: s && (s.passkeys ? `Passkeys enregistrées : ${s.passkeys}` : 'Aucune passkey'), content: <Passkeys onChange={reload} /> },
      { id: 'sessions', title: 'Sessions actives', icon: Monitor, summary: s && (s.sessions === 1 ? '1 appareil connecté' : `${s.sessions} appareils connectés`), content: <Sessions onChange={reload} /> },
    ]} />
  );
}
