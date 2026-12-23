// A service of the catalogue as its page writes it (v19.2): what is sent, what is still missing, and the
// parts it is read in, from the request to the answer. The server checks everything again (utils/catalog.js).
import { SILENT } from '../../utils/serviceForm';
import { lacking } from '../forms/FormFields';

export const NEW = { name: '', icon: '', category: '', description: '', fields: [], organizationIds: [], orgApproval: false, approverId: null, askMessage: true, extraTickets: [], address: '', addressOpen: false, followLink: false,
  taskTemplateId: null, slaPolicyId: null, delayDays: null, template: { subject: null, type: null, priority: null, teamId: null } };
const KEYS = Object.keys(NEW);
// needsPerson: « someone of the team » was picked, not the person yet; it only lives in the page
export const formOf = s => { const x = { ...NEW, ...s, ...(s.draft || {}) }; return Object.fromEntries(KEYS.map(k => [k, x[k]])); };
export const bodyOf = s => ({ ...Object.fromEntries(KEYS.map(k => [k, s[k]])), fields: s.fields.map(f => ({ ...f, choices: (f.choices || []).map(c => c.trim()).filter(Boolean) })) });

// id · where it is said · its name · what it holds
export const PARTS = [
  ['carte', 'client', 'Ce qu\'il voit dans le catalogue', ['name', 'icon', 'category', 'description']],
  ['acces', 'client', 'Qui peut le demander', ['organizationIds', 'address', 'addressOpen', 'followLink']],
  ['questions', 'client', 'Ce qu\'on lui demande', ['fields', 'askMessage']],
  ['accord', 'equipe', 'L\'accord avant de commencer', ['orgApproval', 'approverId']],
  ['ticket', 'equipe', 'Le ticket ouvert', ['template', 'extraTickets']],
  ['taches', 'equipe', 'Les tâches à faire', ['taskTemplateId']],
  ['delai', 'equipe', 'Le délai', ['delayDays', 'slaPolicyId']],
];
// What is not the same in two services: the names of the parts
export const changes = (a, b) => PARTS.filter(([, , , keys]) => keys.some(k => JSON.stringify(formOf(a)[k]) !== JSON.stringify(formOf(b)[k]))).map(p => p[2]);

// { part: what is missing }
export function missing(s) {
  const out = {};
  if (!s.name.trim()) out.carte = 'Il lui faut un nom.';
  if (s.fields.some(lacking)) out.questions = 'Un champ n\'a pas de libellé, ou moins de deux choix.';
  else if (s.askMessage === false && !s.fields.some(f => f.required && !SILENT.includes(f.type))) out.questions = 'Sans message libre, il faut au moins un champ obligatoire.';
  if (s.needsPerson && !s.approverId) out.accord = 'Choisis qui donne son accord.';
  if (s.extraTickets.some(x => !x.title.trim())) out.ticket = 'Un autre ticket n\'a pas de sujet.';
  else if (s.extraTickets.length && (s.orgApproval || s.approverId || s.needsPerson)) out.ticket = 'Avec un accord à donner, une demande n\'ouvre qu\'un seul ticket.';
  if (s.delayDays !== null && !(Number.isInteger(s.delayDays) && s.delayDays >= 1 && s.delayDays <= 90)) out.delai = 'Le délai va de 1 à 90 jours ouvrés.';
  return out;
}

// What the overview found wrong (utils/catalogAdmin.js): what to say, and the part to open
export const PROBLEMS = {
  subject: ['Le sujet du ticket n\'existe plus.', 'ticket'], team: ['Une équipe n\'existe plus.', 'ticket'], tasks: ['Le modèle de tâches n\'existe plus.', 'taches'],
  sla: ['L\'objectif SLA n\'existe plus ou est désactivé.', 'delai'], approver: ['La personne qui donne l\'accord n\'est plus dans l\'équipe.', 'accord'],
  managers: ['Aucun responsable d\'organisation ne peut recevoir la demande d\'accord : elle suit son cours sans accord.', 'accord'],
  organizations: ['Les organisations choisies n\'existent plus : personne ne le voit.', 'acces'], field: ['Un champ personnalisé à remplir n\'existe plus.', 'questions'],
  mail: ['Le formulaire ouvert à tous reste fermé : l\'envoi d\'e-mails de l\'instance n\'est pas configuré.', 'acces'],
};
// Offered, waiting, or withdrawn
export const stateOf = s => (s.active ? (s.draft ? 'changed' : 'on') : s.publishedAt ? 'off' : 'draft');
export const STATES = { on: ['Publié', 'bg-emerald-500/10 text-emerald-400'], changed: ['Brouillon à publier', 'bg-amber-500/10 text-amber-400'], draft: ['Brouillon', 'bg-amber-500/10 text-amber-400'], off: ['Retiré', 'bg-overlay/6 text-ink-3'] };
