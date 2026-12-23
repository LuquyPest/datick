import { Bug, Gavel, GitPullRequestArrow, Megaphone, Rocket } from 'lucide-react';
import { CHANGE_STATUS, INCIDENT_STATE, MEETING_STATUS, PROBLEM_STATUS, RELEASE_STATUS } from './changeLabels';

// v19.5: the five kinds of records of « Services », named and drawn the same everywhere
export const KINDS = {
  incident: { label: 'Incident', plural: 'Incidents', icon: Megaphone, path: '/incidents', status: INCIDENT_STATE },
  problem: { label: 'Problème', plural: 'Problèmes', icon: Bug, path: '/problemes', status: PROBLEM_STATUS },
  change: { label: 'Changement', plural: 'Changements', icon: GitPullRequestArrow, path: '/changements', status: CHANGE_STATUS },
  release: { label: 'Mise en production', plural: 'Mises en production', icon: Rocket, path: '/mises-en-production', status: RELEASE_STATUS },
  meeting: { label: 'Réunion du comité', plural: 'Comité', icon: Gavel, path: '/comite', status: MEETING_STATUS },
};
export const pathOf = x => `${KINDS[x.type].path}/${x.id}`;
