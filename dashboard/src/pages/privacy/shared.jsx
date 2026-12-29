import React from 'react';
import api from '../../api';
import { fmtDay } from '../../utils/format';
import { PILL } from '../../components/sla/shared';

// Shared by Réglages → Données personnelles (v23.5, utils/privacyRequests.js)
export const HOME = '/reglages/donnees-personnelles';
export const day = d => fmtDay(`${d}T12:00:00`);
export const KIND = {
  access: ['Accès', 'Demande d\'accès', 'Savoir ce que l\'espace garde sur elle, et en recevoir une copie.'],
  rectification: ['Rectification', 'Demande de rectification', 'Faire corriger ce qui est faux ou incomplet.'],
  erasure: ['Effacement', 'Demande d\'effacement', 'Faire supprimer ses données.'],
  objection: ['Opposition', 'Demande d\'opposition', 'Refuser un usage de ses données.'],
  restriction: ['Limitation', 'Demande de limitation', 'Faire geler ses données sans les supprimer.'],
  portability: ['Portabilité', 'Demande de portabilité', 'Recevoir ses données dans un fichier réutilisable.'],
};
export const STATE = { open: ['À traiter', 'bg-sky-500/10 text-sky-400'], answered: ['Réponse donnée', 'bg-emerald-500/10 text-emerald-400'], refused: ['Refusée', 'bg-overlay/6 text-ink-3'], withdrawn: ['Retirée', 'bg-overlay/6 text-ink-3'] };
export const ORIGIN = { manual: 'Notée à la main', ticket: 'Depuis un ticket', profile: 'Depuis la fiche d\'une personne', portal: 'Depuis l\'espace client' };
export const CHANNEL = { email: 'E-mail', ticket: 'Dans le ticket', portal: 'Dans son espace client', post: 'Courrier', other: 'Autre' };
export const left = r => (r.daysLeft < 0 ? `${-r.daysLeft} jour(s) de retard` : r.daysLeft === 0 ? 'aujourd\'hui' : `dans ${r.daysLeft} jour(s)`);

export const StatePill = ({ r }) => <span className={`${PILL} ${STATE[r.state][1]}`}>{STATE[r.state][0]}</span>;
export const LatePill = ({ r, soon }) => (r.state !== 'open' ? null : r.late ? <span className={`${PILL} bg-red-500/10 text-red-400`}>Échéance dépassée</span> : soon ? <span className={`${PILL} bg-amber-500/10 text-amber-400`}>Bientôt dépassée</span> : null);
// Whose request it is: a name typed by somebody, or what is left once it is gone
export const Who = ({ r, className = '' }) => (r.subjectName ? <span translate="no" className={className}>{r.subjectName}</span>
  : <span className="text-ink-3">{r.erasedAt ? 'Données effacées' : r.clearedAt ? 'Nom retiré avec le temps' : 'Personne inconnue'}</span>);

// A person of the space, found by name or address: the identity that wrote the most
export const searchMembers = q => api.get('/members/search', { params: { q } }).then(r => (r.data?.people || []).filter(p => p.identities.length).map(p => ({ id: p.identities[0].id, name: p.name, detail: p.email || p.identities[0].id })));
