import { fmtMinutes } from '../SlaBadge';

// The wall screens (v21.4, utils/wallScreens.js): their blocks, and what /noc shows without any setting
export const BLOCKS = [
  ['open', 'Tickets ouverts', 'now'], ['waiting', 'Sans première réponse', 'now'], ['breached', 'Objectif SLA dépassé', 'now'], ['urgent', 'Priorité urgente ou majeure', 'now'],
  ['openedToday', 'Ouverts aujourd\'hui', 'day'], ['closedToday', 'Fermés aujourd\'hui', 'day'], ['median', '1re réponse, médiane du jour', 'day'], ['p90', '1re réponse, 90e centile du jour', 'day'],
  ['incidents', 'Incidents majeurs en cours', 'panel'], ['teams', 'Par équipe', 'panel'], ['oldest', 'Attendent une réponse depuis le plus longtemps', 'panel'],
];
export const ALL = BLOCKS.map(b => b[0]);
export const labelOf = id => BLOCKS.find(b => b[0] === id)?.[1] || id;
export const LEVELS = [['open', 'Tickets ouverts'], ['unassigned', 'Ouverts sans attribution'], ['waiting', 'Sans première réponse'], ['oldest', 'Attente du plus ancien (minutes)'], ['breached', 'Objectif SLA dépassé'], ['urgent', 'Priorité urgente ou majeure']];
export const DEFAULTS = { views: [{ name: '', team: null, blocks: ALL }], seconds: 30, size: 'normal', levels: { waiting: { warn: 1, bad: null }, breached: { warn: null, bad: 1 }, urgent: { warn: 1, bad: null } }, hideSubjects: false };
export const SIZES = { normal: ['Normal', 1], large: ['Grand', 1.3], huge: ['Très grand', 1.6] };

const rank = (v, l) => (v == null || !l ? 0 : l.bad && v >= l.bad ? 2 : l.warn && v >= l.warn ? 1 : 0);
export const minutesSince = d => Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000));
export const age = d => fmtMinutes(minutesSince(d));
// neutral, good, warn or bad: the tile of a figure, coloured by its level and the one of what it carries
export function toneOf(id, data, levels) {
  const values = { open: [['open', data.open], ['unassigned', data.unassigned]], waiting: [['waiting', data.waiting], ['oldest', data.oldestWaitingAt ? minutesSince(data.oldestWaitingAt) : null]], breached: [['breached', data.breached]], urgent: [['urgent', data.urgent]] }[id];
  if (!values) return 'neutral';
  const worst = Math.max(...values.map(([k, v]) => rank(v, levels[k])));
  if (worst) return worst === 2 ? 'bad' : 'warn';
  return ['waiting', 'breached'].includes(id) && !data[id] ? 'good' : 'neutral';
}
