// v20: replies ready to start from. Each opens the page of a new template already written; nothing exists
// before it is saved. t (translateText): the texts become what the person has written, in their language
const say = (t, ...parts) => parts.map(t).join('\n\n');
const HELLO = 'Bonjour {{username}},', BYE = '{{staff_name}}';
export const STARTS = [
  { id: 'pris-en-charge', title: 'Prise en charge', text: 'Dire que la demande est reçue et que quelqu\'un s\'en occupe.',
    make: t => ({ name: t('Prise en charge'), content: say(t, HELLO, 'Nous avons bien reçu ta demande et je m\'en occupe. Je reviens vers toi dès que j\'ai du nouveau.', BYE), actions: { assignSelf: true, stage: 'in_progress' } }) },
  { id: 'precisions', title: 'Demander des précisions', text: 'Poser les questions utiles, puis attendre la réponse.',
    make: t => ({ name: t('Demander des précisions'), content: say(t, HELLO, 'Pour avancer, peux-tu nous dire ce que tu faisais quand le problème est arrivé, et depuis quand ? Une capture d\'écran nous aiderait aussi.', BYE), actions: { assignSelf: true, stage: 'waiting' } }) },
  { id: 'relance', title: 'Relance', text: 'Rappeler une question restée sans réponse.',
    make: t => ({ name: t('Relance'), content: say(t, HELLO, 'As-tu pu lire notre dernier message ? Réponds-nous ici pour que nous puissions continuer.', BYE), actions: { stage: 'waiting' } }) },
  { id: 'solution', title: 'Proposer une solution', text: 'Donner la marche à suivre et demander si cela suffit.',
    make: t => ({ name: t('Proposer une solution'), content: say(t, HELLO, 'Voici ce que nous te proposons :', '1. ', 'Dis-nous si cela règle le problème.', BYE), actions: { stage: 'waiting' } }) },
  { id: 'cloture', title: 'Clôture', text: 'Conclure, puis fermer le ticket.',
    make: t => ({ name: t('Clôture'), content: say(t, HELLO, 'Tout est réglé de notre côté, nous fermons ce ticket. Tu peux nous réécrire si le problème revient.', BYE), actions: { close: true } }) },
];
