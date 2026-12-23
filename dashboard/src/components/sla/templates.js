// v19.0: ready-made starts for the time limits. Each opens the page of a new objective, a table or a new
// calendar already written; nothing exists before it is saved. needs: a criterion the space must choose
// (« À compléter »), without which the objective would take every ticket.
// t: translates the names, which become what the person has written.
const NONE = { priorities: [], types: [], subjects: [], channels: [], organizations: [] };
const level = (objective, percent, more = {}) => ({ objective, percent, notify: true, raisePriority: false, alertChannel: false, teamId: null, followerIds: [], ...more });
const objective = (name, more) => ({ name, ttoMinutes: null, nrtMinutes: null, ttrMinutes: null, businessHours: true, active: true, escalations: [], ...more, conditions: { ...NONE, ...more.conditions } });
const H = 60;

// The table « Délais par priorité », filled in: business hours of 9 a day
const line = (tto, ttr) => ({ ttoMinutes: tto, nrtMinutes: null, ttrMinutes: ttr, businessHours: true });
export const TABLES = {
  courant: { urgent: line(H, 8 * H), normal: line(4 * H, 27 * H), low: line(9 * H, 45 * H), all: line(9 * H, 45 * H) },
  serre: { urgent: line(15, 4 * H), normal: line(H, 9 * H), low: line(4 * H, 27 * H), all: line(4 * H, 27 * H) },
  souple: { urgent: line(4 * H, 18 * H), normal: line(9 * H, 45 * H), low: line(18 * H, 90 * H), all: line(18 * H, 90 * H) },
};

export const FAMILIES = [['base', 'Pour commencer'], ['objectif', 'Un objectif à part'], ['equipe', 'Dans l\'équipe']];
export const TEMPLATES = [
  { id: 'courant', family: 'base', icon: 'table', title: 'Délais courants par priorité', text: 'Urgente : 1 h pour répondre, 8 h pour résoudre. Les autres : plus de temps.', href: '/reglages/objectifs-sla?modele=courant' },
  { id: 'serre', family: 'base', icon: 'gauge', title: 'Délais serrés', text: 'Urgente : 15 min pour répondre, 4 h pour résoudre. Pour une équipe toujours présente.', href: '/reglages/objectifs-sla?modele=serre' },
  { id: 'souple', family: 'base', icon: 'leaf', title: 'Délais souples', text: 'Urgente : 4 h pour répondre, 2 jours pour résoudre. Pour une petite équipe.', href: '/reglages/objectifs-sla?modele=souple' },
  { id: 'nuit', family: 'objectif', icon: 'siren', title: 'Incidents urgents, jour et nuit', text: 'Compté en continu, avec trois niveaux d\'escalade.',
    make: t => objective(t('Incidents urgents'), { ttoMinutes: 30, ttrMinutes: 4 * H, businessHours: false, conditions: { priorities: ['urgent'], types: ['incident'] }, escalations: [level('tto', 50), level('ttr', 75), level('ttr', 100, { alertChannel: true })] }) },
  { id: 'clients', family: 'objectif', icon: 'building', title: 'Clients à part', text: 'Des délais plus courts pour certaines organisations.', needs: 'organizations',
    make: t => objective(t('Clients prioritaires'), { ttoMinutes: H, nrtMinutes: 2 * H, ttrMinutes: 9 * H, escalations: [level('ttr', 75)] }) },
  { id: 'direct', family: 'objectif', icon: 'message', title: 'Messageries en direct', text: 'Une réponse en quelques minutes sur WhatsApp, Messenger, Instagram, Telegram et SMS.',
    make: t => objective(t('Messageries'), { ttoMinutes: 10, nrtMinutes: 15, conditions: { channels: ['whatsapp', 'messenger', 'instagram', 'telegram', 'sms'] }, escalations: [level('tto', 100)] }) },
  { id: 'sujet', family: 'objectif', icon: 'tag', title: 'Un sujet sensible', text: 'La paie, un blocage de compte : tout le monde est prévenu à mi-chemin.', needs: 'subjects',
    make: t => objective(t('Sujet sensible'), { ttoMinutes: 2 * H, ttrMinutes: 9 * H, escalations: [level('ttr', 50), level('ttr', 100, { raisePriority: true })] }) },
  { id: 'suivi', family: 'objectif', icon: 'reply', title: 'Répondre à chaque message', text: 'Aucun demandeur n\'attend plus de 4 h ouvrées une réponse à son dernier message.',
    make: t => objective(t('Réponses suivies'), { ttoMinutes: 4 * H, nrtMinutes: 4 * H, ttrMinutes: 45 * H, escalations: [level('nrt', 100)] }) },
  { id: 'interne', family: 'equipe', icon: 'users', title: 'Délai interne d\'une équipe', text: 'Le temps dont une équipe dispose une fois que le ticket lui arrive.', href: '/reglages/objectifs-sla?choisir=equipe#delais-internes' },
];
export const templateOf = id => TEMPLATES.find(x => x.id === id && x.make) || null;

const week = (ranges, saturday = [], sunday = []) => ({ mon: ranges, tue: ranges, wed: ranges, thu: ranges, fri: ranges, sat: saturday, sun: sunday });
const timezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';
const calendar = (name, hours) => ({ name, timezone: timezone(), hours, closed: [], outsideReply: false, outsideText: '' });
export const CALENDARS = [
  { id: 'bureau', title: 'Heures de bureau', text: 'Du lundi au vendredi, de 9 h à 18 h.', make: t => calendar(t('Heures de bureau'), week([['09:00', '18:00']])) },
  { id: 'pause', title: 'Avec une pause à midi', text: 'Du lundi au vendredi, de 9 h à 12 h et de 14 h à 18 h.', make: t => calendar(t('Horaires du support'), week([['09:00', '12:00'], ['14:00', '18:00']])) },
  { id: 'samedi', title: 'Samedi matin compris', text: 'De 8 h à 19 h en semaine, et le samedi de 9 h à 12 h.', make: t => calendar(t('Horaires étendus'), week([['08:00', '19:00']], [['09:00', '12:00']])) },
  { id: 'continu', title: 'Jour et nuit', text: 'Ouvert en permanence, sauf les jours fermés que tu ajoutes.', make: t => calendar(t('Jour et nuit'), week([['00:00', '24:00']], [['00:00', '24:00']], [['00:00', '24:00']])) },
];
export const calendarOf = id => CALENDARS.find(x => x.id === id) || null;
