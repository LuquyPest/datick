// v19.2: ready-made starts for the catalogue. Each opens the page of a new service, schedule or list of
// tasks already written; nothing exists before it is saved. t: translates the texts, which become what the
// person has written. look: the parts of a service only the space can settle (its team, its tasks…)
let n = 0;
const q = (t, type, label, over = {}) => ({ key: `m${++n}`, type, label: t(label), required: false, showIf: null, ...over, choices: (over.choices || []).map(t), ...(over.help ? { help: t(over.help) } : {}) });
const must = { required: true };
const service = (t, name, icon, category, description, over = {}) => ({ name: t(name), icon, category: t(category), description: t(description), askMessage: true, ...over, template: { subject: null, type: 'request', priority: null, teamId: null, ...over.template } });

export const SERVICES = [
  { id: 'arrivee', icon: '👋', title: 'Arrivée d\'un salarié', text: 'Qui arrive, quand, et ce qu\'il lui faut. L\'accord du responsable d\'abord.', look: ['ticket', 'taches'], make: t => {
    const needs = q(t, 'multi', 'Ce qu\'il lui faut', { ...must, choices: ['Ordinateur', 'Téléphone', 'Adresse e-mail', 'Badge'] });
    return service(t, 'Arrivée d\'un salarié', '👋', 'Personnel', 'Préparer le poste et les accès d\'un nouveau collègue.', { orgApproval: true, delayDays: 5, fields: [
      q(t, 'step', 'La personne'), q(t, 'text', 'Prénom et nom', must), q(t, 'text', 'Poste occupé', must), q(t, 'date', 'Date d\'arrivée', must),
      q(t, 'step', 'Son matériel et ses accès'), needs, q(t, 'text', 'Logiciels à installer', { showIf: { key: needs.key, equals: needs.choices[0] } }), q(t, 'person', 'Même profil que')] });
  } },
  { id: 'depart', icon: '🚪', title: 'Départ d\'un salarié', text: 'La date, le matériel à rendre et ce que devient sa boîte e-mail.', look: ['ticket', 'taches'], make: t => service(t, 'Départ d\'un salarié', '🚪', 'Personnel', 'Fermer les accès et récupérer le matériel.', { orgApproval: true, delayDays: 3, fields: [
    q(t, 'person', 'Qui part', must), q(t, 'date', 'Dernier jour', must), q(t, 'multi', 'Matériel à rendre', { choices: ['Ordinateur', 'Téléphone', 'Badge'] }), q(t, 'radio', 'Sa boîte e-mail', { ...must, choices: ['Fermer', 'Transférer à un collègue'] })] }) },
  { id: 'materiel', icon: '💻', title: 'Demander du matériel', text: 'Un poste, un écran, un téléphone, avec la raison du besoin.', look: ['ticket'], make: t => {
    const kind = q(t, 'radio', 'Quel matériel', { ...must, choices: ['Ordinateur', 'Écran', 'Téléphone', 'Autre'] });
    return service(t, 'Demander du matériel', '💻', 'Matériel', 'Un poste, un écran, un téléphone…', { orgApproval: true, delayDays: 10, askMessage: false, fields: [kind, q(t, 'text', 'Précise le matériel', { ...must, showIf: { key: kind.key, equals: kind.choices[3] } }), q(t, 'textarea', 'Pour quel besoin', must), q(t, 'date', 'Souhaité pour le')] });
  } },
  { id: 'acces', icon: '🔑', title: 'Demander un accès', text: 'Une application ou un dossier partagé, pour soi ou un collègue.', look: ['ticket'], make: t => service(t, 'Demander un accès', '🔑', 'Accès', 'Une application, un dossier partagé, une boîte e-mail…', { orgApproval: true, delayDays: 2, askMessage: false, fields: [
    q(t, 'text', 'Application ou dossier', must), q(t, 'radio', 'Droits souhaités', { ...must, choices: ['Lecture', 'Modification'] }), q(t, 'person', 'Pour un collègue'), q(t, 'textarea', 'Pour quel besoin', must)] }) },
  { id: 'logiciel', icon: '🧩', title: 'Installer un logiciel', text: 'Le logiciel, le poste et la licence.', look: ['ticket'], make: t => service(t, 'Installer un logiciel', '🧩', 'Logiciels', 'Un logiciel à installer ou à mettre à jour.', { delayDays: 3, askMessage: false, fields: [
    q(t, 'text', 'Nom du logiciel', must), q(t, 'asset', 'Sur quel poste'), q(t, 'radio', 'Licence', { choices: ['Déjà achetée', 'À acheter', 'Gratuit', 'Je ne sais pas'] }), q(t, 'textarea', 'Pour quel besoin', must)] }) },
  { id: 'panne', icon: '🛠️', title: 'Signaler une panne', text: 'Ce qui ne marche plus, depuis quand, et si cela bloque le travail.', look: ['ticket', 'delai'], make: t => service(t, 'Signaler une panne', '🛠️', 'Assistance', 'Quelque chose ne marche plus.', { template: { type: 'incident' }, fields: [
    q(t, 'asset', 'Matériel concerné'), q(t, 'radio', 'Est-ce que cela bloque le travail ?', { ...must, choices: ['Non', 'Oui, pour moi', 'Oui, pour plusieurs personnes'] }), q(t, 'file', 'Photo ou capture d\'écran')] }) },
  { id: 'mot-de-passe', icon: '🔒', title: 'Mot de passe oublié', text: 'Le compte bloqué, et un numéro où rappeler.', look: ['ticket'], make: t => service(t, 'Mot de passe oublié', '🔒', 'Accès', 'Un compte bloqué ou un mot de passe perdu.', { delayDays: 1, askMessage: false, template: { type: 'incident' }, fields: [
    q(t, 'text', 'Compte ou application', must), q(t, 'phone', 'Numéro où te rappeler', must), q(t, 'info', 'Ne nous envoie jamais ton mot de passe', { help: 'Personne dans l\'équipe ne te le demandera.' })] }) },
  { id: 'question', icon: '💬', title: 'Poser une question', text: 'Une demande simple, sans formulaire long.', look: ['ticket'], make: t => service(t, 'Poser une question', '💬', 'Assistance', 'Une question sur un outil ou une procédure.', { delayDays: 2, fields: [q(t, 'text', 'Sur quel sujet')] }) },
];
export const RECURRING = [
  { id: 'sauvegardes', icon: '💾', title: 'Contrôle des sauvegardes', text: 'Chaque lundi à 9 h.', make: t => ({ name: t('Contrôle des sauvegardes'), content: t('Vérifier que les sauvegardes de la semaine sont complètes, et en restaurer une pour essai.'), frequency: 'weekly', weekday: 1, time: '09:00' }) },
  { id: 'mises-a-jour', icon: '🔄', title: 'Mises à jour des serveurs', text: 'Le 5 de chaque mois à 8 h.', make: t => ({ name: t('Mises à jour des serveurs'), content: t('Installer les mises à jour, redémarrer ce qui doit l\'être et noter ce qui reste.'), frequency: 'monthly', monthday: 5, time: '08:00' }) },
  { id: 'comptes', icon: '👥', title: 'Revue des comptes', text: 'Le 1er de chaque mois à 9 h.', make: t => ({ name: t('Revue des comptes'), content: t('Comparer les comptes ouverts avec la liste du personnel et fermer ceux qui ne servent plus.'), frequency: 'monthly', monthday: 1, time: '09:00' }) },
];
const list = (t, name, ...tasks) => ({ name: t(name), tasks: tasks.map(([title, dueInDays, over]) => ({ title: t(title), dueInDays, ...over })) });
export const TASKS = [
  { id: 'arrivee', icon: '👋', title: 'Préparer une arrivée', text: 'Compte, poste, badge, puis accueil.', make: t => list(t, 'Préparer une arrivée', ['Créer le compte et l\'adresse e-mail', 1], ['Préparer le poste', 3], ['Demander le badge', 3], ['Accueillir le salarié et vérifier ses accès', 5, { visible: true }]) },
  { id: 'depart', icon: '🚪', title: 'Préparer un départ', text: 'Accès, matériel, données.', make: t => list(t, 'Préparer un départ', ['Transférer la boîte e-mail et les dossiers', 1], ['Récupérer le matériel et le badge', 2], ['Fermer le compte et les accès', null, { after: 0, afterDays: 1 }]) },
  { id: 'materiel', icon: '💻', title: 'Fournir du matériel', text: 'De la commande à la remise.', make: t => list(t, 'Fournir du matériel', ['Vérifier le stock ou commander', 1], ['Préparer et ajouter au parc', null, { after: 0, afterDays: 4 }], ['Remettre au demandeur', null, { visible: true, after: 1, afterDays: 2 }]) },
];
export const templateOf = (kind, id) => kind.find(x => x.id === id) || null;
