import { lazy } from 'react';

// Réglages (v10, conception/v10.md §3.3): every settings page of the dashboard, by category. A page
// is either a tab of Settings (tab), an existing page (page), or, for the owner of the instance, a
// page of the Instance section (href). keywords feed the search; who may see a page follows the
// rights of its routes (unchanged).
const Settings     = lazy(() => import('../pages/Settings'));
const Profile      = lazy(() => import('../pages/Profile'));
const Equipe       = lazy(() => import('../pages/Equipe'));
const Grades       = lazy(() => import('../pages/Grades'));
const Roles        = lazy(() => import('../pages/Roles'));
const Tags         = lazy(() => import('../pages/Tags'));
const Panels       = lazy(() => import('../pages/Panels'));
const Forms        = lazy(() => import('../pages/Forms'));
const Fields       = lazy(() => import('../pages/Fields'));
const ApiKeys      = lazy(() => import('../pages/ApiKeys'));
const GuestInvites = lazy(() => import('../pages/GuestInvites'));
const Members      = lazy(() => import('../pages/Members'));
const Blacklist    = lazy(() => import('../pages/Blacklist'));
const Health       = lazy(() => import('../pages/Health'));
const SetupChecklist = lazy(() => import('../pages/settings/SetupChecklist'));
const Workflow     = lazy(() => import('../pages/settings/Workflow'));

export const CATEGORIES = [
  { id: 'compte',       label: 'Mon compte' },
  { id: 'espace',       label: 'Espace' },
  { id: 'tickets',      label: 'Tickets' },
  { id: 'discord',      label: 'Discord' },
  { id: 'equipe',       label: 'Équipe et accès' },
  { id: 'integrations', label: 'Intégrations' },
  { id: 'donnees',      label: 'Données' },
  { id: 'instance',     label: 'Instance' },
];

const founder = { roles: ['fondateur'] };
export const PAGES = [
  { id: 'profil', category: 'compte', label: 'Profil et connexion', description: 'Ton nom, ta photo, tes moyens de connexion, la double authentification, tes notifications et ta signature.', page: Profile, roles: ['nouveau', 'support', 'fondateur'], keywords: 'compte mot de passe 2fa double authentification signature notifications avatar langue thème' },

  { id: 'mise-en-route', category: 'espace', label: 'Mise en route', description: 'Ce qui est réglé et ce qui reste à faire, d\'après l\'état réel de l\'espace.', page: SetupChecklist, ...founder, keywords: 'démarrer installation checklist premiers pas' },
  { id: 'general', category: 'espace', label: 'Général', description: 'Le nom et l\'apparence de l\'espace, la langue du bot, la résolution et la clôture des tickets.', tab: 'general', ...founder, keywords: 'nom langue bot apparence clôture résolution espace membre logo couleur' },
  { id: 'acces', category: 'espace', label: 'Accès et sécurité', description: 'Qui entre dans le dashboard, la double authentification exigée, les adresses autorisées, l\'inactivité.', tab: 'acces', ...founder, keywords: 'sécurité 2fa ip inactivité déconnexion webhooks' },
  { id: 'horaires', category: 'espace', label: 'Horaires', description: 'Les heures d\'ouverture, les jours fériés et les calendriers du support.', tab: 'horaires', ...founder, keywords: 'calendrier ouverture fermé fériés' },
  { id: 'notifications', category: 'espace', label: 'Notifications', description: 'Ce que le bot envoie aux membres et au staff, et ses textes.', tab: 'notifications', ...founder, keywords: 'messages modèles textes alertes' },
  { id: 'fonctions', category: 'espace', label: 'Fonctionnalités', description: 'Les fonctions facultatives de l\'espace, à activer ou non.', tab: 'fonctions', ...founder, keywords: 'activer veille ovh objectifs classement notes internes' },

  { id: 'tickets', category: 'tickets', label: 'Tickets', description: 'Sujets, types, priorités, étapes, délais (SLA) et inactivité des tickets.', tab: 'tickets', ...founder, keywords: 'sla délais étapes priorité sujets types inactivité escalade' },
  { id: 'catalogue', category: 'tickets', label: 'Catalogue de services', description: 'Les services que les demandeurs peuvent demander, et leurs formulaires.', tab: 'catalogue', ...founder, keywords: 'services demande formulaire' },
  { id: 'regles', category: 'tickets', label: 'Règles et automatismes', description: 'Ce qui se passe tout seul à l\'ouverture, à une réponse ou quand le temps passe.', tab: 'regles', ...founder, keywords: 'automatisation règle déclencheur' },
  { id: 'workflow', category: 'tickets', label: 'Workflow', description: 'Les changements de statut permis et leurs conditions (permission, personne assignée, champs à remplir).', page: Workflow, roles: ['fondateur'], perm: 'manage_settings', keywords: 'transitions statuts étapes conditions circuit' },
  { id: 'formulaires', category: 'tickets', label: 'Formulaires', description: 'Les questions posées à l\'ouverture d\'un ticket.', page: Forms, ...founder, keywords: 'questions ouverture' },
  { id: 'champs', category: 'tickets', label: 'Champs personnalisés', description: 'Les champs ajoutés aux tickets.', page: Fields, roles: ['fondateur'], perm: 'manage_settings', keywords: 'champ personnalisé' },
  { id: 'tags', category: 'tickets', label: 'Tags', description: 'Les étiquettes des tickets.', page: Tags, ...founder, keywords: 'étiquettes' },

  { id: 'salons', category: 'discord', label: 'Salons et catégories', description: 'Où le bot crée les tickets et publie ses journaux sur Discord.', tab: 'salons', ...founder, discord: true, keywords: 'catégorie salon journal fil threads' },
  { id: 'roles', category: 'discord', label: 'Rôles Discord', description: 'Les rôles Discord qui donnent accès au dashboard.', page: Roles, ...founder, discord: true, keywords: 'rôle support' },
  { id: 'panels', category: 'discord', label: 'Panels', description: 'Les messages à boutons qui ouvrent un ticket.', page: Panels, ...founder, discord: true, keywords: 'bouton message ouverture' },
  { id: 'sante', category: 'discord', label: 'Santé du serveur', description: 'Ce qui manque au bot sur le serveur Discord.', page: Health, roles: ['fondateur'], perm: 'manage_settings', discord: true, keywords: 'permissions diagnostic' },

  { id: 'equipe', category: 'equipe', label: 'Équipe', description: 'Les membres du staff, leurs rôles et les invitations.', page: Equipe, ...founder, keywords: 'staff invitation membre support fondateur équipes compétences' },
  { id: 'grades', category: 'equipe', label: 'Grades et permissions', description: 'Ce que chaque grade du staff peut faire.', page: Grades, roles: ['fondateur'], perm: 'manage_grades', keywords: 'permission droits' },
  { id: 'invites', category: 'equipe', label: 'Accès invités', description: 'Les accès en lecture donnés à des personnes extérieures.', page: GuestInvites, ...founder, keywords: 'invité externe lecture' },

  { id: 'integrations', category: 'integrations', label: 'Services branchés', description: 'E-mail, chat, CRM, Jira, GitHub, GitLab, supervision, extensions et webhooks.', tab: 'integrations', ...founder, keywords: 'email crm jira github gitlab slack teams supervision extensions webhook' },
  { id: 'api', category: 'integrations', label: 'Clés API', description: 'Les clés de l\'API publique.', page: ApiKeys, ...founder, keywords: 'api clé jeton' },

  { id: 'sauvegarde', category: 'donnees', label: 'Sauvegarde et import', description: 'Sauvegarde de l\'espace, sauvegarde planifiée, import depuis un autre outil, transfert de configuration.', tab: 'sauvegarde', ...founder, keywords: 'export import s3 sftp archive restauration zendesk' },
  { id: 'membres', category: 'donnees', label: 'Données des membres', description: 'Consulter, exporter ou effacer les données d\'un membre (RGPD).', page: Members, ...founder, keywords: 'rgpd effacer exporter' },
  { id: 'blacklist', category: 'donnees', label: 'Blacklist', description: 'Les personnes qui ne peuvent plus ouvrir de ticket.', page: Blacklist, ...founder, keywords: 'bloquer bannir' },

  { id: 'instance-espaces', category: 'instance', label: 'Espaces', description: 'Le mode des espaces, et l\'espace de l\'instance.', href: '/instance/guilds', owner: true, keywords: 'espace serveur mode' },
  { id: 'instance-connexion', category: 'instance', label: 'Connexion et organisations', description: 'Les moyens de connexion, les fournisseurs d\'identité des organisations, SAML, SCIM, LDAP.', href: '/instance/login', owner: true, keywords: 'sso saml oidc scim ldap entra okta organisations' },
  { id: 'instance-sante', category: 'instance', label: 'Santé et services', description: 'Mise à jour, sauvegardes, e-mail de l\'instance, antivirus, métriques, démonstration.', href: '/instance/health', owner: true, keywords: 'antivirus clamav email smtp prometheus démo mise à jour' },
];

// What this person may open
export function visiblePages(user) {
  return PAGES.filter(p => {
    if (p.owner) return !!user?.isOwner;
    if (p.discord && user?.discord === false) return false;
    if (user?.role === 'fondateur') return true;
    if (p.perm && user?.permissions?.includes(p.perm)) return true;
    return (p.roles || []).includes(user?.role);
  });
}

const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
// Search: every word must appear in the label, the description, the keywords or the category
export function searchPages(pages, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return pages;
  return pages.filter(p => {
    const hay = fold(`${p.label} ${p.description} ${p.keywords} ${CATEGORIES.find(c => c.id === p.category)?.label}`);
    return words.every(w => hay.includes(w));
  });
}

// Old addresses → new page
export const LEGACY = {
  '/settings': tab => `/reglages/${PAGES.some(p => p.tab === tab) ? PAGES.find(p => p.tab === tab).id : 'general'}`,
  '/profile': () => '/reglages/profil', '/equipe': () => '/reglages/equipe', '/grades': () => '/reglages/grades', '/roles': () => '/reglages/roles',
  '/tags': () => '/reglages/tags', '/panels': () => '/reglages/panels', '/forms': () => '/reglages/formulaires', '/fields': () => '/reglages/champs',
  '/api-keys': () => '/reglages/api', '/acces-invites': () => '/reglages/invites', '/members': () => '/reglages/membres', '/blacklist': () => '/reglages/blacklist',
  '/sante': () => '/reglages/sante',
};
export { Settings };
