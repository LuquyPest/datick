// v19.1 (conception/v19-rapports.md): the reports of the gallery, and the ready-made starts. No figure here:
// what a start holds is computed when it is opened. Also read by tests/integration/reports.js.
// rights: only the founders and the view_audit permission. period: false when the report has its own
export const GROUPS = [
  { id: 'activite', label: 'Activité', tabs: ['volume', 'compare', 'forecast'] },
  { id: 'qualite', label: 'Délais et qualité', tabs: ['sla', 'quality', 'reopens', 'survey'] },
  { id: 'equipe', label: 'Équipe', tabs: ['staff', 'time'] },
  { id: 'rapports', label: 'Rapports', tabs: ['reports', 'builder', 'weekly', 'monthly'] },
];
export const REPORTS = {
  volume: { label: 'Volume & Tendances', icon: 'volume', text: 'Combien de tickets arrivent et se ferment, à quelles heures et sur quels sujets.' },
  compare: { label: 'Comparaison', icon: 'compare', text: 'La période face à la précédente : ce qui monte, ce qui baisse.' },
  forecast: { label: 'Prévision', icon: 'forecast', text: 'Le nombre de tickets attendu dans les semaines à venir.', period: false },
  sla: { label: 'Vue SLA', icon: 'sla', text: 'Les délais tenus et dépassés, et les tickets ouverts en ce moment.' },
  quality: { label: 'Qualité', icon: 'quality', text: 'La première réponse, le respect des délais par statut et la satisfaction.' },
  reopens: { label: 'Réouvertures', icon: 'reopens', text: 'Les tickets fermés trop tôt, par sujet et par personne.' },
  survey: { label: 'Enquête de satisfaction', icon: 'survey', text: 'Le taux de réponse et les réponses à chaque question.' },
  staff: { label: 'Comparatif Staff', icon: 'staff', text: 'Les tickets, les fermetures et les notes de chaque membre du staff.' },
  time: { label: 'Temps passé', icon: 'time', text: 'Où va le temps : par personne, par sujet et par ticket.' },
  reports: { label: 'Rapports par groupe', icon: 'groups', text: 'Tous les chiffres d\'un coup, par équipe, organisation, sujet ou canal.' },
  builder: { label: 'Constructeur', icon: 'builder', text: 'Ton propre tableau : les lignes, les colonnes et les mesures de ton choix.' },
  weekly: { label: 'Rapport hebdomadaire', icon: 'week', text: 'Les 7 derniers jours, comme dans le message du lundi.', period: false, rights: true },
  monthly: { label: 'Rapport mensuel', icon: 'month', text: 'Un mois entier sur une page, à lire ici ou en PDF.', period: false, rights: true },
};
export const groupOf = tab => GROUPS.find(g => g.tabs.includes(tab));

// Tables of the builder already written
export const STARTS = [
  { id: 'charge', icon: 'staff', title: 'Qui porte la charge', text: 'Ouverts, fermés et encore ouverts par équipe, face à la période précédente.', days: 30, options: { rows: 'team', measures: ['opened', 'closed', 'stillOpen'], compare: true } },
  { id: 'delais-priorite', icon: 'sla', title: 'Les délais par priorité', text: 'Les urgents passent-ils vraiment devant ?', days: 30, options: { rows: 'priority', measures: ['opened', 'firstResponseMedianMin', 'resolutionMedianHours', 'ttoMetPct', 'ttrMetPct'] } },
  { id: 'mois', icon: 'month', title: 'Mois après mois', text: 'Le volume, les délais et la satisfaction sur un an.', days: 365, options: { rows: 'month', measures: ['opened', 'closed', 'resolutionMedianHours', 'avgRating'] } },
  { id: 'clients', icon: 'orgs', title: 'Ce que vit chaque organisation', text: 'Le volume, les délais tenus et la note, organisation par organisation.', days: 90, options: { rows: 'organization', measures: ['opened', 'resolutionMedianHours', 'ttrMetPct', 'avgRating', 'timeHours'] } },
  { id: 'jours', icon: 'week', title: 'Les jours les plus chargés', text: 'Quand arrive quoi : les catégories par jour de la semaine.', days: 90, options: { rows: 'weekday', cols: 'category', measures: ['opened'] } },
  { id: 'canaux', icon: 'channel', title: 'Par où arrivent les demandes', text: 'Chaque canal mois après mois.', days: 365, options: { rows: 'channel', cols: 'month', measures: ['opened'] } },
  { id: 'lents', icon: 'time', title: 'Les sujets qui traînent', text: 'Les plus longs à résoudre, et le temps qu\'ils prennent.', days: 90, options: { rows: 'subject', measures: ['stillOpen', 'resolutionMedianHours', 'resolutionP90Hours', 'timeHours'] } },
];
export const startOf = id => STARTS.find(x => x.id === id) || null;

// Scheduled reports already written: the addresses are left to choose
const schedule = (more, t = x => x) => ({ content: 'breakdown', options: null, by: 'team', days: 7, format: 'xlsx', frequency: 'weekly', weekday: 1, monthday: 1, time: '08:00', timezone: 'Europe/Paris', recipients: [], active: true, ...more, name: more.name ? t(more.name) : '' });
export const EMPTY_SCHEDULE = schedule({ name: '' });
export const SENDINGS = [
  { id: 'lundi', icon: 'week', title: 'Le point du lundi', text: 'La semaine passée par équipe, chaque lundi matin.', make: t => schedule({ name: 'Le point du lundi' }, t) },
  { id: 'direction', icon: 'month', title: 'Le rapport mensuel', text: 'Le PDF du mois écoulé, le 1er du mois.', make: t => schedule({ name: 'Rapport mensuel', content: 'monthly', format: 'pdf', frequency: 'monthly', days: 30 }, t) },
  { id: 'organisations', icon: 'orgs', title: 'Le bilan par organisation', text: 'Les 30 derniers jours de chaque organisation, chaque mois, dans un tableur.', make: t => schedule({ name: 'Bilan par organisation', by: 'organization', days: 30, frequency: 'monthly' }, t) },
  { id: 'delais', icon: 'sla', title: 'Les délais tenus', text: 'Par priorité, face à la semaine précédente, chaque vendredi en PDF.', make: t => schedule({ name: 'Délais tenus', content: 'builder', options: { rows: 'priority', cols: null, measures: ['opened', 'ttoMetPct', 'ttrMetPct', 'firstResponseMedianMin'], compare: true }, format: 'pdf', weekday: 5, time: '17:00' }, t) },
];
export const sendingOf = id => SENDINGS.find(x => x.id === id) || null;

// The address of a table of the builder, and back
export const builderHref = (o, { days = null, saved = null } = {}) => {
  const p = new URLSearchParams({ tab: 'builder', rows: o.rows, measures: [].concat(o.measures).join(',') });
  if (o.cols) p.set('cols', o.cols);
  if (o.compare) p.set('compare', '1');
  if (days) p.set('days', String(days));
  if (saved) p.set('saved', String(saved));
  return `/analytics?${p}`;
};
