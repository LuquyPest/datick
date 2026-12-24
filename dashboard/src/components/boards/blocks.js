import { ChartColumn, Gauge, Hash, ListOrdered, MessageCircleReply, Smile } from 'lucide-react';

// The blocks a board is made of (v5.6, utils/dashboards.js; v21.4: one choice for « what it shows »)
export const METRICS = { open: 'Tickets ouverts', unassigned: 'Ouverts sans attribution', mine: 'Mes tickets ouverts', waiting: 'En attente du demandeur', breached: 'Objectifs SLA dépassés', created: 'Tickets créés', closed: 'Tickets fermés' };
export const KINDS = { count: 'Compteur', chart: 'Courbe créés / fermés', list: 'Liste de tickets', sla: 'Objectifs SLA tenus', satisfaction: 'Satisfaction', fcr: 'Résolution au premier contact' };
export const ICONS = { count: Hash, chart: ChartColumn, list: ListOrdered, sla: Gauge, satisfaction: Smile, fcr: MessageCircleReply };
export const ABOUT = {
  open: 'Tous les tickets ouverts, en ce moment.', unassigned: 'Ceux que personne n\'a pris.', mine: 'Ceux de la personne qui regarde le tableau.', waiting: 'La réponse est chez le demandeur.',
  breached: 'Un délai promis est passé.', created: 'Sur la période choisie.', closed: 'Sur la période choisie.', chart: 'Jour par jour, sur la période choisie.', list: 'Les ouverts, urgents puis plus anciens d\'abord.',
  sla: 'La part des délais tenus sur la période.', satisfaction: 'La moyenne des notes et leur répartition.', fcr: 'Les tickets fermés avec une seule réponse.',
};
// What a block shows, as one word: a counter by its metric, the others by their kind
export const whatOf = w => (w.kind === 'count' ? w.metric : w.kind);
export const withWhat = (w, what) => (METRICS[what] ? { ...w, kind: 'count', metric: what, limit: undefined } : { ...w, kind: what, metric: undefined, limit: what === 'list' ? w.limit || 10 : undefined });
export const ownTitle = w => (w.kind === 'count' ? METRICS[w.metric] : KINDS[w.kind]);
export const sizeOf = w => w.size || (w.kind === 'chart' ? 2 : 1);
// A counter of what is open now does not depend on the period; nor does the list
export const dated = w => (w.kind === 'count' ? ['created', 'closed'].includes(w.metric) : w.kind !== 'list');
export const PERIODS = [7, 14, 30, 90, 365];
export const PRIORITIES = { urgent: 'Urgente', normal: 'Normale', low: 'Basse' };
export const TYPES = { incident: 'Incident', request: 'Demande' };

// Written blocks carry a key of their own, so that a block moved stays the same one; never saved
let last = 0;
export const keyed = w => ({ filters: { days: 30 }, ...w, _k: `b${++last}` });
export const bare = ({ _k, ...w }) => w;

export const SHARING = { private: 'Pour moi', team: 'Avec une équipe', space: 'Avec tout le staff' };
const ISSUES = {
  'shared-team': 'L\'équipe avec qui il est partagé n\'existe plus.', team: 'Un bloc vise une équipe qui n\'existe plus.', organization: 'Un bloc vise une organisation qui n\'existe plus.',
  board: 'Une vue montre un tableau qui n\'existe plus.', 'board-hidden': 'Une vue montre un tableau que d\'autres ne voient pas.',
};
export const issuesOf = b => [...new Set((b.issues || []).map(i => (i.what === 'team' && i.view !== undefined ? 'Une vue suit une équipe qui n\'existe plus.' : ISSUES[i.what])))].filter(Boolean);
