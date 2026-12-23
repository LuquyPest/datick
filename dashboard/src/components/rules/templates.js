// v18.2: ready-made starts for the automations. Each opens the page of a new rule already written, with
// blanks to fill in (« À compléter »); nothing exists before it is saved, nothing applies before it is
// turned on. What Datick already does with a setting of its own leads to that setting.
// t: translates the names and texts, which become what the person has written.
const reply = (t, text) => ({ type: 'reply', value: t(text) });
const wait = (what, minutes, then) => ({ type: 'wait', value: { for: what, minutes, businessHours: false, then } });
const rule = (t, name, over) => ({ name: t(name), triggers: ['created'], match: 'all', conditions: [], actions: [], elseActions: [], maxRuns: null, stop: false, active: false, ...over });
const is = (field, ...values) => ({ field, not: false, values });

export const FAMILIES = [['trier', 'Trier et attribuer'], ['relancer', 'Ne rien oublier'], ['enchainer', 'Enchaîner plusieurs étapes']];
export const TEMPLATES = [
  { id: 'equipe', family: 'trier', icon: 'users', title: 'Donner à la bonne équipe', text: 'Selon le sujet du ticket.',
    make: t => rule(t, 'Donner à la bonne équipe', { conditions: [is('subject')], actions: [{ type: 'team', value: '' }] }) },
  { id: 'urgences', family: 'trier', icon: 'flag', title: 'Repérer les urgences', text: 'Des mots du message montent la priorité et préviennent quelqu\'un.',
    make: t => rule(t, 'Repérer les urgences', { triggers: ['created', 'member_reply'], conditions: [is('text', t('urgent, bloqué, en panne'))], actions: [{ type: 'priority', value: 'urgent' }, { type: 'notify', value: [] }], maxRuns: 1 }) },
  { id: 'prioritaires', family: 'trier', icon: 'star', title: 'Clients prioritaires', text: 'Une priorité, un tag et une personne pour certains clients.',
    make: t => rule(t, 'Clients prioritaires', { conditions: [is('requester')], actions: [{ type: 'priority', value: 'urgent' }, { type: 'tagAdd', value: '' }, { type: 'assign', value: '' }] }) },
  { id: 'relance', family: 'relancer', icon: 'clock', title: 'Relancer le demandeur', text: 'Un message après 3 jours, quand le ticket est en attente de sa réponse.',
    make: t => rule(t, 'Relancer le demandeur', { triggers: ['time'], timer: { basis: 'last_staff', minutes: 4320, direction: 'after', businessHours: false }, conditions: [is('stage', 'waiting'), is('resolved', 'no')],
      actions: [reply(t, 'Bonjour, as-tu pu lire notre dernier message ? Réponds-nous ici pour que nous puissions continuer.')], maxRuns: 2 }) },
  { id: 'retard', family: 'relancer', icon: 'bell', title: 'Prévenir avant un retard', text: 'Quelqu\'un est averti 2 heures avant la fin du délai de résolution.',
    make: t => rule(t, 'Prévenir avant un retard', { triggers: ['time'], timer: { basis: 'ttr_due', minutes: 120, direction: 'before', businessHours: true }, actions: [{ type: 'notify', value: [] }] }) },
  { id: 'resolus', family: 'relancer', icon: 'lock', title: 'Fermer les tickets résolus', text: 'Un réglage déjà prévu : après quelques jours sans réponse du demandeur.', href: '/reglages/cloture' },
  { id: 'arrivee', family: 'enchainer', icon: 'split', title: 'Arrivée d\'un salarié', text: 'Le matériel à valider et les tâches de l\'équipe avancent ensemble, puis le demandeur est prévenu.',
    make: t => rule(t, 'Arrivée d\'un salarié', { conditions: [is('subject')], actions: [
      { type: 'parallel', value: { branches: [
        { name: t('Matériel'), actions: [{ type: 'approval', value: { approverId: '', reason: t('Matériel du nouveau salarié') } }, wait('approval', 10080, 'stop')] },
        { name: t('Accès'), actions: [{ type: 'tasks', value: '' }, wait('tasks', 20160, 'stop')] }] } },
      reply(t, 'Bonjour, tout est prêt pour l\'arrivée de ton collègue.')] }) },
  { id: 'validation', family: 'enchainer', icon: 'check', title: 'Demande à valider', text: 'La suite attend l\'accord d\'un responsable. S\'il refuse, la règle s\'arrête.',
    make: t => rule(t, 'Demande à valider', { conditions: [is('type', 'request')], actions: [{ type: 'approval', value: { approverId: '', reason: t('Accord pour cette demande') } }, wait('approval', 10080, 'stop'), reply(t, 'Bonjour, ta demande est acceptée. Nous nous en occupons.')] }) },
  { id: 'recurrent', family: 'enchainer', icon: 'repeat', title: 'Ticket récurrent', text: 'Un réglage déjà prévu : le même ticket ouvert chaque semaine ou chaque mois.', href: '/reglages/recurrents/nouveau' },
];
// v18.4: the escalation of a status, opened from its page (« statut » and « heures » in the address)
const STATUS = { id: 'statut', make: (t, p) => {
  const key = /^(open|waiting|in_progress|s_\d{1,9})$/.test(p?.get('statut') || '') ? p.get('statut') : 'waiting';
  const hours = Math.min(720, Math.max(1, parseInt(p?.get('heures'), 10) || 24));
  return rule(t, 'Statut qui dure trop longtemps', { triggers: ['time'], timer: { basis: 'stage', minutes: hours * 60, direction: 'after', businessHours: false }, conditions: [is('stage', key)], actions: [{ type: 'notify', value: [] }], maxRuns: 1 });
} };
export const templateOf = id => (id === STATUS.id ? STATUS : TEMPLATES.find(x => x.id === id && x.make) || null);
