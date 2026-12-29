import { lazy } from 'react';
import {
  UserRound, Rocket, Building2, Ticket, Zap, Hash, Users, Plug, Database, Server,
  Languages, MonitorSmartphone, Palette, CalendarClock, ToggleRight, BellRing, ListTree, Timer, CircleCheckBig, ClipboardList, TextCursorInput,
  Tags as TagsIcon, LayoutGrid, Sparkles, Workflow as WorkflowIcon, Repeat, FolderTree, Shield, SquareMousePointer, HeartPulse,
  UsersRound, KeyRound, UserPlus, Lock, Mail, AppWindow, MessageCircle, MessagesSquare, GitBranch, Siren, Puzzle, KeySquare,
  Archive, FileCheck2, Upload, History, UserSearch, Ban, Globe, LogIn, Activity, FlaskConical, Boxes, Phone, LayoutTemplate, ScrollText, Gauge, Target, Inbox, ListTodo, ArrowLeftRight, MailCheck, Eye } from 'lucide-react';

// Réglages (v10, conception/v10.md §3.3; v12: plus simple). Every settings page of the dashboard, by
// family. A page is made of blocks of the former Settings tabs (blocks: [tab, part]), or is an
// existing page (page), or, for the owner of the instance, a page of the Instance section (href).
// keywords feed the search; who may see a page follows the rights of its routes (unchanged). The ids
// of the former pages are kept, so links, bookmarks and the setup checklist still lead somewhere.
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
const GdprRegister = lazy(() => import('../pages/GdprRegister'));
const Members      = lazy(() => import('../pages/Members'));
const Blacklist    = lazy(() => import('../pages/Blacklist'));
const Health       = lazy(() => import('../pages/Health'));
const OutgoingMessages = lazy(() => import('../pages/OutgoingMessages'));
const SetupChecklist = lazy(() => import('../pages/settings/SetupChecklist'));
const PortalOverview = lazy(() => import('../pages/settings/PortalOverview'));
const PortalAccess = lazy(() => import('../pages/settings/PortalAccess'));
const ClientPages = lazy(() => import('../pages/settings/ClientPages'));
const PortalHomePage = lazy(() => import('../pages/settings/PortalHomePage'));
const ObjectTypes  = lazy(() => import('../pages/settings/ObjectTypes'));
const Workflow     = lazy(() => import('../pages/settings/Workflow'));
const Automations  = lazy(() => import('../pages/settings/Automations'));
const AutomationJournal = lazy(() => import('../pages/settings/AutomationJournal'));
const RuleTemplates = lazy(() => import('../pages/settings/RuleTemplates'));
const SlaOverview = lazy(() => import('../pages/settings/SlaOverview'));
const SlaObjectives = lazy(() => import('../pages/settings/SlaObjectives'));
const SlaTemplates = lazy(() => import('../pages/settings/SlaTemplates'));
const SlaCalendars = lazy(() => import('../pages/settings/SlaCalendars'));
const SlaTrial = lazy(() => import('../pages/settings/SlaTrial'));
const SlaHistory = lazy(() => import('../pages/settings/SlaHistory'));
const Integrations = lazy(() => import('../pages/settings/Integrations'));
const DataHealth   = lazy(() => import('../pages/settings/DataHealth'));
const Exchanges    = lazy(() => import('../pages/settings/Exchanges'));
const RulesEditor  = lazy(() => import('../components/RulesEditor'));
const Catalog      = lazy(() => import('../pages/settings/Catalog'));
const CatalogRequests = lazy(() => import('../pages/settings/CatalogRequests'));
const CatalogTemplates = lazy(() => import('../pages/settings/CatalogTemplates'));
const RecurringEditor = lazy(() => import('../components/RecurringEditor'));
const TaskTemplatesEditor = lazy(() => import('../components/TaskTemplatesEditor'));

// tabs: its pages share a header and tabs instead of the side menu (pages/SettingsHub.jsx)
// tone: the colour of the family's icon (text-*-400 is darkened by the light theme, index.css)
export const CATEGORIES = [
  { id: 'compte',       label: 'Mon compte',             description: 'Ton profil, ta connexion et tes préférences.', icon: UserRound, tone: 'sky' },
  { id: 'demarrer',     label: 'Bien démarrer',          description: 'Ce qui est prêt et ce qu\'il reste à régler.', icon: Rocket, tone: 'emerald' },
  { id: 'espace',       label: 'Mon espace',             description: 'Le nom, la langue et les fonctions de l\'espace.', icon: Building2, tone: 'violet' },
  { id: 'tickets',      label: 'Tickets',                description: 'Comment un ticket s\'ouvre, avance et se ferme.', icon: Ticket, tone: 'amber' },
  { id: 'sla',          label: 'SLA et horaires',        description: 'Les délais à tenir, les heures d\'ouverture et ce qui se passe en cas de retard.', icon: Gauge, tone: 'teal', tabs: true },
  { id: 'automatismes', label: 'Automatisations',        description: 'Ce qui se fait tout seul, sans action de l\'équipe.', icon: Zap, tone: 'orange', tabs: true },
  { id: 'services',     label: 'Catalogue et formulaires', description: 'Ce que les demandeurs peuvent demander, et ce qu\'on leur demande.', icon: LayoutGrid, tone: 'violet', tabs: true },
  { id: 'clients',      label: 'Espace client',          description: 'Ce que voient et font tes clients sur le web : connexion, apparence, page d\'accueil.', icon: MonitorSmartphone, tone: 'emerald', tabs: true },
  { id: 'discord',      label: 'Discord',                description: 'Les salons, les rôles et les boutons du serveur.', icon: Hash, tone: 'blue' },
  { id: 'equipe',       label: 'Équipe et sécurité',     description: 'Qui travaille dans l\'espace, avec quels droits, et comment on s\'y connecte.', icon: Users, tone: 'teal' },
  { id: 'integrations', label: 'Autres outils',          description: 'E-mail, site web, messageries et services à brancher.', icon: Plug, tone: 'rose' },
  { id: 'donnees',      label: 'Données et sauvegardes', description: 'Sauvegarder, importer, retrouver un changement, gérer les données des membres.', icon: Database, tone: 'sky' },
  { id: 'instance',     label: 'Instance',               description: 'Les réglages communs à tous les espaces de ce serveur.', icon: Server, tone: 'ink' },
];

export const TONES = {
  sky: 'bg-sky-500/12 text-sky-400', emerald: 'bg-emerald-500/12 text-emerald-400', violet: 'bg-violet-500/12 text-violet-400',
  amber: 'bg-amber-500/12 text-amber-400', orange: 'bg-orange-500/12 text-orange-400', blue: 'bg-blue-500/12 text-blue-400',
  teal: 'bg-teal-500/12 text-teal-400', rose: 'bg-rose-500/12 text-rose-400', ink: 'bg-overlay/6 text-ink-2',
};

const founder = { roles: ['fondateur'] };
const manage = { roles: ['fondateur'], perm: 'manage_settings' };
export const PAGES = [
  { id: 'profil', category: 'compte', label: 'Profil et connexion', description: 'Ton nom, ta photo, tes moyens de connexion, la double authentification, tes notifications et ta signature.', icon: UserRound, page: Profile, roles: ['nouveau', 'support', 'fondateur'], keywords: 'compte mot de passe 2fa double authentification signature notifications avatar langue thème' },

  { id: 'mise-en-route', category: 'demarrer', label: 'Mise en route', description: 'Ce qui est réglé et ce qui reste à faire, d\'après l\'état réel de l\'espace.', icon: Rocket, page: SetupChecklist, ...founder, keywords: 'démarrer installation checklist premiers pas' },

  { id: 'general', category: 'espace', label: 'Nom, langue et messages', description: 'L\'apparence du bot, la langue de ses messages, le nom des tickets et les messages de bienvenue et de fermeture.', icon: Languages, blocks: [['general', 'bot'], ['general', 'langue'], ['general', 'messages'], ['general', 'couleurs']], ...founder, keywords: 'nom langue bot apparence avatar pseudo préfixe bienvenue fermeture message couleur couleurs note' },
  { id: 'fonctions', category: 'espace', label: 'Fonctions facultatives', description: 'Les fonctions de l\'espace à activer ou non : espace client, notes internes, classement, rappels.', icon: ToggleRight, blocks: [['fonctions']], ...founder, keywords: 'activer veille ovh objectifs classement notes internes portail espace membre rappel' },
  { id: 'notifications', category: 'espace', label: 'Notifications', description: 'Ce que le bot envoie aux membres et à l\'équipe, et ses textes.', icon: BellRing, blocks: [['notifications']], ...founder, keywords: 'messages modèles textes alertes' },
  { id: 'messages-envoyes', category: 'espace', label: 'Messages envoyés', description: 'Tout ce que Datick écrit tout seul aux demandeurs et à l\'équipe : quand, par où, et avec quels mots.', icon: MailCheck, page: OutgoingMessages, ...founder, keywords: 'message texte modèle bienvenue fermeture variable langue aperçu essai personnaliser e-mail automatique' },

  { id: 'sujets', category: 'tickets', label: 'Sujets et priorités', description: 'Les sujets proposés à l\'ouverture, les types de tickets et le calcul de la priorité.', icon: ListTree, blocks: [['general', 'sujets'], ['general', 'types'], ['general', 'priorite']], ...founder, keywords: 'sujet catégorie sous-catégorie type incident demande priorité urgence impact matrice' },
  { id: 'tickets', category: 'tickets', label: 'Inactivité et limites', description: 'L\'inactivité, la réouverture et le nombre de tickets par jour.', icon: Timer, blocks: [['tickets', 'limites'], ['tickets', 'escalade'], ['tickets', 'statuts']], ...founder, keywords: 'inactivité escalade limite réouverture note basse délais' },
  { id: 'cloture', category: 'tickets', label: 'Fermeture et satisfaction', description: 'Comment un ticket se résout et se ferme, l\'enquête envoyée ensuite, et combien de temps le garder.', icon: CircleCheckBig, blocks: [['general', 'cloture'], ['tickets', 'enquete'], ['tickets', 'retention']], ...founder, keywords: 'résolution clôture fermeture enquête satisfaction note archive rétention' },
  { id: 'objets', category: 'tickets', label: 'Objets personnalisés', description: 'Ce que l\'équipe suit en plus des tickets : commandes, contrats, véhicules…', icon: Boxes, page: ObjectTypes, ...manage, keywords: 'objet commande contrat véhicule entité type champ' },
  { id: 'tags', category: 'tickets', label: 'Tags', description: 'Les étiquettes des tickets.', icon: TagsIcon, page: Tags, ...founder, keywords: 'étiquettes' },
  { id: 'ia', category: 'tickets', label: 'Aide de l\'IA', description: 'Les propositions de réponse de l\'IA et la recherche par le sens dans la base de connaissances.', icon: Sparkles, blocks: [['tickets', 'ia']], ...founder, keywords: 'ia intelligence artificielle réponse résumé recherche sens embeddings' },

  // v19.0
  { id: 'sla', category: 'sla', label: 'Vue d\'ensemble', description: 'Ce qui est tenu, dépassé ou près de l\'être, et ce qu\'il reste à régler.', icon: Gauge, page: SlaOverview, ...founder, keywords: 'sla objectif délai échéance retard dépassement tenu conformité' },
  { id: 'objectifs-sla', category: 'sla', label: 'Objectifs', description: 'Le temps que tu te donnes pour répondre et pour résoudre, et les délais internes des équipes.', icon: Target, page: SlaObjectives, ...founder, keywords: 'sla politique délai priorité prise en charge résolution réponse escalade ola interne équipe' },
  { id: 'modeles-sla', category: 'sla', label: 'Modèles', description: 'Des objectifs et des horaires déjà écrits, à ajuster.', icon: LayoutTemplate, page: SlaTemplates, ...founder, keywords: 'modèle exemple sla délai horaires' },
  { id: 'horaires', category: 'sla', label: 'Horaires', description: 'Les heures d\'ouverture, les jours fériés, et le message envoyé quand le support est fermé.', icon: CalendarClock, page: SlaCalendars, tab: 'horaires', ...founder, keywords: 'calendrier ouverture fermé fériés sla politique heures ouvrées' },
  { id: 'essai-sla', category: 'sla', label: 'Essai', description: 'Quel objectif et quelles échéances pour un ticket, et pourquoi.', icon: FlaskConical, page: SlaTrial, ...founder, keywords: 'tester essayer simuler sla échéance pourquoi' },
  { id: 'historique-sla', category: 'sla', label: 'Historique', description: 'Chaque dépassement et chaque escalade, avec sa justification.', icon: History, page: SlaHistory, ...founder, keywords: 'historique dépassement escalade retard justifier justification' },

  // v18.0
  // v18.0: the automations
  { id: 'automatisations', category: 'automatismes', label: 'Vue d\'ensemble', description: 'Tout ce que Datick fait tout seul, au même endroit.', icon: Zap, page: Automations, ...founder, keywords: 'automatisation automatique escalade délai inactivité récurrent relance sla' },
  { id: 'modeles', category: 'automatismes', label: 'Modèles', description: 'Des automatisations déjà écrites, à compléter.', icon: LayoutTemplate, page: RuleTemplates, ...founder, keywords: 'modèle exemple règle automatisation' },
  { id: 'regles', category: 'automatismes', label: 'Règles', description: 'Ce qui se passe tout seul à l\'ouverture, à une réponse ou quand le temps passe.', icon: Repeat, page: RulesEditor, tab: 'regles', ...founder, keywords: 'automatisation règle déclencheur' },
  { id: 'journal-automatisations', category: 'automatismes', label: 'Journal', description: 'Ce que chaque automatisation a fait, et pourquoi une règle a été ignorée.', icon: ScrollText, page: AutomationJournal, ...founder, keywords: 'journal passages historique échec ignoré automatisation' },
  { id: 'workflow', category: 'automatismes', label: 'Statuts et workflow', description: 'Les statuts, le temps permis dans chacun, l\'escalade et les changements permis de l\'un à l\'autre.', icon: WorkflowIcon, page: Workflow, ...manage, keywords: 'workflow transitions statuts étapes conditions circuit délai sla escalade couleur' },

  // v19.2: what one can ask for, and the questions asked; the views of before (?vue=…) still lead here
  { id: 'catalogue', category: 'services', label: 'Catalogue de services', description: 'Les services que les demandeurs peuvent demander, et ce que chacun reçoit.', icon: LayoutGrid, page: Catalog, tab: 'catalogue', ...founder, keywords: 'services demande formulaire catalogue publier brouillon' },
  { id: 'catalogue-demandes', category: 'services', label: 'Demandes reçues', description: 'Les demandes arrivées par le catalogue, et celles qui attendent quelqu\'un.', icon: Inbox, page: CatalogRequests, ...founder, keywords: 'demandes reçues catalogue accord prendre' },
  { id: 'catalogue-modeles', category: 'services', label: 'Modèles prêts à l\'emploi', description: 'Des services, des tâches et des tickets récurrents déjà écrits, à compléter.', icon: LayoutTemplate, page: CatalogTemplates, ...founder, keywords: 'modèle exemple arrivée départ matériel accès logiciel panne' },
  { id: 'recurrents', category: 'services', label: 'Tickets récurrents', description: 'Les tickets ouverts tout seuls à date fixe.', icon: Repeat, page: RecurringEditor, ...founder, keywords: 'récurrent périodique chaque semaine mois planifié' },
  { id: 'modeles-taches', category: 'services', label: 'Modèles de tâches', description: 'Des tâches ajoutées d\'un coup à un ticket.', icon: ListTodo, page: TaskTemplatesEditor, ...founder, keywords: 'tâches modèle liste étapes' },
  { id: 'formulaires', category: 'services', label: 'Formulaires d\'ouverture', description: 'Les questions posées à l\'ouverture d\'un ticket, sur Discord et sur le site.', icon: ClipboardList, page: Forms, ...founder, keywords: 'questions ouverture' },
  { id: 'champs', category: 'services', label: 'Champs personnalisés', description: 'Les champs ajoutés aux tickets.', icon: TextCursorInput, page: Fields, ...manage, keywords: 'champ personnalisé' },

  // v20.1: one family for the member space; « accueil-clients » keeps its address
  { id: 'espace-client', category: 'clients', label: 'Vue d\'ensemble', description: 'Où en est l\'espace client, comment on s\'y connecte et ce qui manque.', icon: LayoutGrid, page: PortalOverview, ...manage, keywords: 'portail espace membre client état connexion organisation' },
  { id: 'apparence-clients', category: 'clients', label: 'Accès et apparence', description: 'Qui entre, le nom, le logo, la couleur, les liens et les conditions, avec l\'aperçu à côté.', icon: Palette, page: PortalAccess, ...founder, keywords: 'portail logo couleur nom liens conditions confidentialité espace membre e-mail favicon' },
  { id: 'accueil-clients', category: 'clients', label: 'Page d\'accueil des clients', description: 'Ce que voit un client en arrivant : bandeau, recherche, demandes, articles, liens, pour tous ou par organisation.', icon: LayoutTemplate, page: PortalHomePage, ...manage, keywords: 'portail accueil bandeau personnaliser espace membre organisation blocs' },
  // v22.5: the pages opened by a link, each with an example
  { id: 'pages-clients', category: 'clients', label: 'Pages vues par les clients', description: 'Validation, signature, solution, enquête, secret, invitation… : ce que voit la personne qui ouvre un lien, sans en créer un vrai.', icon: Eye, page: ClientPages, ...manage, keywords: 'lien aperçu validation signature solution suivi enquête secret invité invitation formulaire mot de passe expiré' },

  { id: 'salons', category: 'discord', label: 'Salons et catégories', description: 'Où le bot crée les tickets, sous quelle forme, et où il publie ses journaux.', icon: FolderTree, blocks: [['tickets', 'discord'], ['salons', 'journaux'], ['salons', 'automatisation'], ['salons', 'stats']], ...founder, discord: true, keywords: 'catégorie salon journal fil threads format logs statistiques' },
  { id: 'panels', category: 'discord', label: 'Panels', description: 'Les messages à boutons qui ouvrent un ticket.', icon: SquareMousePointer, page: Panels, ...founder, discord: true, keywords: 'bouton message ouverture' },
  { id: 'sante', category: 'discord', label: 'Santé du serveur', description: 'Ce qui manque au bot sur le serveur Discord.', icon: HeartPulse, page: Health, ...manage, discord: true, keywords: 'permissions diagnostic' },

  { id: 'equipe', category: 'equipe', label: 'Équipe', description: 'Les membres du staff, leurs rôles et les invitations.', icon: UsersRound, page: Equipe, roles: ['fondateur'], perm: 'manage_users', keywords: 'staff invitation membre support fondateur équipes compétences' },
  { id: 'grades', category: 'equipe', label: 'Grades et permissions', description: 'Ce que chaque grade du staff peut faire.', icon: KeyRound, page: Grades, roles: ['fondateur'], perm: 'manage_grades', keywords: 'permission droits' },
  { id: 'roles', category: 'equipe', label: 'Accès par tag', description: 'Des groupes de personnes : un ticket qui porte leur tag n\'est vu que d\'elles et des fondateurs.', icon: Shield, page: Roles, ...founder, keywords: 'rôle groupe tag visibilité réserver confidentiel' },
  { id: 'invites', category: 'equipe', label: 'Accès invités', description: 'Les accès en lecture donnés à des personnes extérieures.', icon: UserPlus, page: GuestInvites, ...founder, keywords: 'invité externe lecture' },
  { id: 'acces', category: 'equipe', label: 'Connexion et sécurité', description: 'Qui entre dans le dashboard, la double authentification exigée, l\'inactivité et les secrets écrits dans les tickets.', icon: Lock, blocks: [['acces', 'roles'], ['acces', 'securite'], ['tickets', 'secrets']], ...founder, keywords: 'sécurité 2fa ip inactivité déconnexion rôles accès secret mot de passe masquer' },

  // v20.3: what is connected, in one list, then what was exchanged; each connection keeps its page
  { id: 'branchements', category: 'integrations', label: 'Vue d\'ensemble', description: 'Tout ce qui est branché sur l\'espace, son état réel et ce qui est à réparer.', icon: Plug, page: Integrations, ...founder, keywords: 'intégration branchement connexion état panne échec outils' },
  { id: 'echanges', category: 'integrations', label: 'Échanges', description: 'Ce que Datick a reçu et envoyé, et pourquoi un échange a échoué.', icon: ArrowLeftRight, page: Exchanges, ...founder, keywords: 'journal historique échange échec livraison webhook message' },
  { id: 'integrations', category: 'integrations', label: 'E-mail', description: 'Recevoir les tickets par e-mail et répondre par e-mail.', icon: Mail, blocks: [['integrations', 'email']], ...founder, keywords: 'email e-mail smtp imap boîte adresse quarantaine oauth' },
  { id: 'canaux', category: 'integrations', label: 'Messageries et SMS', description: 'Recevoir les tickets par messagerie et répondre par le même canal.', icon: MessageCircle, blocks: [['integrations', 'messaging']], ...founder, keywords: 'whatsapp messenger facebook instagram telegram sms twilio messagerie téléphone numéro bot meta' },
  { id: 'telephonie', category: 'integrations', label: 'Téléphonie', description: 'Recevoir les appels, voir qui appelle et ouvrir un ticket pour un appel manqué.', icon: Phone, blocks: [['integrations', 'telephonie']], ...founder, keywords: 'téléphone appel twilio standard 3cx asterisk voip messagerie vocale' },
  { id: 'widget', category: 'integrations', label: 'Widget web', description: 'Un formulaire et un chat en direct à mettre sur ton site.', icon: AppWindow, blocks: [['integrations', 'widget']], ...founder, keywords: 'site web formulaire intégrer chat en direct horaires couleur bouton' },
  { id: 'messageries', category: 'integrations', label: 'Slack et Teams', description: 'Suivre et traiter les tickets depuis Slack ou Microsoft Teams.', icon: MessagesSquare, blocks: [['integrations', 'chat']], ...founder, keywords: 'slack teams microsoft messagerie' },
  { id: 'outils', category: 'integrations', label: 'Jira, GitHub et CRM', description: 'Relier les tickets à Jira, GitHub, GitLab, HubSpot ou Salesforce.', icon: GitBranch, blocks: [['integrations', 'dev'], ['integrations', 'crm']], ...founder, keywords: 'jira github gitlab crm hubspot salesforce' },
  { id: 'supervision', category: 'integrations', label: 'Alertes de supervision', description: 'Ouvrir un ticket quand un outil de supervision envoie une alerte.', icon: Siren, blocks: [['integrations', 'supervision']], ...founder, keywords: 'supervision monitoring alerte prometheus grafana uptime' },
  { id: 'extensions', category: 'integrations', label: 'Extensions et webhooks', description: 'Les extensions installées et les adresses prévenues à chaque événement.', icon: Puzzle, blocks: [['integrations', 'extensions'], ['integrations', 'webhooks']], ...founder, keywords: 'extension webhook événement hmac' },
  { id: 'api', category: 'integrations', label: 'Clés API', description: 'Les clés de l\'API publique.', icon: KeySquare, page: ApiKeys, ...founder, keywords: 'api clé jeton' },

  { id: 'etat-donnees', category: 'donnees', label: 'État des données', description: 'Sauvegardes, imports, conservation, journal et fichiers : ce qui va, et ce qui attend une action.', icon: Activity, page: DataHealth, ...founder, keywords: 'santé vue d\'ensemble sauvegarde vérification stockage' },
  { id: 'sauvegarde', category: 'donnees', label: 'Sauvegardes', description: 'Télécharger une sauvegarde de l\'espace, en planifier une, ou transférer la configuration.', icon: Archive, blocks: [['sauvegarde', 'complete'], ['sauvegarde', 'planifiee'], ['sauvegarde', 'transfert']], ...founder, keywords: 'export archive s3 sftp restauration transfert' },
  { id: 'essai', category: 'donnees', label: 'Espace d\'essai', description: 'Tester des réglages dans une copie de l\'espace, puis appliquer ceux que tu gardes.', icon: FlaskConical, blocks: [['sauvegarde', 'essai']], ...founder, keywords: 'test essai copie bac à sable sandbox comparer appliquer' },
  { id: 'import', category: 'donnees', label: 'Importer', description: 'Reprendre les tickets d\'un autre outil ou d\'un autre bot.', icon: Upload, blocks: [['sauvegarde', 'import'], ['sauvegarde', 'bot']], ...founder, keywords: 'import zendesk freshdesk glpi osticket zammad csv json bot' },
  { id: 'historique', category: 'donnees', label: 'Historique des modifications', description: 'Qui a changé quel réglage, et revenir à l\'état d\'avant.', icon: History, blocks: [['sauvegarde', 'historique']], ...founder, keywords: 'historique journal modification annuler revenir' },
  { id: 'membres', category: 'donnees', label: 'Données des membres', description: 'Consulter, exporter ou effacer les données d\'un membre (RGPD).', icon: UserSearch, page: Members, ...founder, keywords: 'rgpd effacer exporter' },
  { id: 'registre', category: 'donnees', label: 'Registre des traitements', description: 'Ce que l\'espace fait des données personnelles, à remettre en cas de contrôle (RGPD).', icon: FileCheck2, page: GdprRegister, ...founder, keywords: 'rgpd registre traitement dpo' },
  { id: 'blacklist', category: 'donnees', label: 'Blacklist', description: 'Les personnes qui ne peuvent plus ouvrir de ticket.', icon: Ban, page: Blacklist, ...founder, keywords: 'bloquer bannir' },

  { id: 'instance-espaces', category: 'instance', label: 'Espaces', description: 'Le mode des espaces, et l\'espace de l\'instance.', icon: Globe, href: '/instance/guilds', owner: true, keywords: 'espace serveur mode' },
  { id: 'instance-connexion', category: 'instance', label: 'Connexion et organisations', description: 'Les moyens de connexion, les fournisseurs d\'identité des organisations, SAML, SCIM, LDAP.', icon: LogIn, href: '/instance/login', owner: true, keywords: 'sso saml oidc scim ldap entra okta organisations' },
  { id: 'instance-sante', category: 'instance', label: 'Santé et services', description: 'Mise à jour, sauvegardes, e-mail de l\'instance, antivirus, métriques, démonstration.', icon: Activity, href: '/instance/health', owner: true, keywords: 'antivirus clamav email smtp prometheus démo mise à jour' },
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
// Search: every word must appear in the label, the description, the keywords or the family
export function searchPages(pages, query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return pages;
  return pages.filter(p => {
    const hay = fold(`${p.label} ${p.description} ${p.keywords} ${CATEGORIES.find(c => c.id === p.category)?.label}`);
    return words.every(w => hay.includes(w));
  });
}

// The page a former Settings tab now leads to (/settings?tab=…): the page that holds its first block
export function tabPage(tab) {
  return PAGES.find(p => p.id === tab && (p.blocks || p.tab === tab))?.id || PAGES.find(p => p.blocks?.some(([t]) => t === tab))?.id || 'general';
}
export { Settings };
