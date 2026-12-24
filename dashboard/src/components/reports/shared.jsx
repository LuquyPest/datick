import { Activity, Building2, CalendarDays, CalendarRange, Clock, GitCompareArrows, Inbox, RefreshCw, Shield, Star, Table2, Timer, TrendingUp, BarChart2, Users, SlidersHorizontal } from 'lucide-react';

// v19.1: the words and the marks shared by the gallery, the scheduled reports and their history
export const ICONS = { volume: BarChart2, compare: GitCompareArrows, forecast: TrendingUp, sla: Shield, quality: Star, reopens: RefreshCw, survey: Activity, staff: Users, time: Timer, groups: Table2, builder: SlidersHorizontal, week: CalendarDays, month: CalendarRange, orgs: Building2, channel: Inbox, clock: Clock };
export const canSchedule = user => user?.role === 'fondateur' || !!user?.permissions?.includes('view_audit');
export const BY = [['team', 'Par équipe'], ['category', 'Par catégorie'], ['subject', 'Par sujet'], ['channel', 'Par canal'], ['type', 'Par type'], ['organization', 'Par organisation'], ['assignee', 'Par personne'], ['priority', 'Par priorité']];
export const WEEKDAYS = [[1, 'Chaque lundi'], [2, 'Chaque mardi'], [3, 'Chaque mercredi'], [4, 'Chaque jeudi'], [5, 'Chaque vendredi'], [6, 'Chaque samedi'], [0, 'Chaque dimanche']];
export const rhythm = r => (r.frequency === 'weekly' ? WEEKDAYS.find(d => d[0] === r.weekday)?.[1] || 'Chaque semaine' : r.monthday > 1 ? `Le ${r.monthday} du mois` : 'Le 1er du mois');
export const contentOf = r => (r.content === 'monthly' ? 'Rapport mensuel' : r.content === 'builder' ? 'Tableau du constructeur' : BY.find(b => b[0] === r.by)?.[1] || 'Par équipe');
export const RESULT = { done: ['Envoyé', 'bg-emerald-500/10 text-emerald-400'], partial: ['Envoyé en partie', 'bg-amber-500/10 text-amber-400'], failed: ['Échec', 'bg-red-500/10 text-red-400'] };
export const REASON = {
  no_mail: 'L\'e-mail de l\'instance n\'est pas réglé', no_email: 'Le responsable n\'a pas d\'adresse e-mail confirmée', address: 'Adresse invalide', auth: 'Le serveur d\'e-mail refuse la connexion', refused: 'Adresse refusée par le serveur d\'e-mail',
  unreachable: 'Le serveur d\'e-mail ne répond pas', channel: 'Salon introuvable', discord: 'Discord a refusé le message', rights: 'Son auteur ne peut plus voir ce rapport', build: 'Le rapport n\'a pas pu être calculé', other: 'L\'envoi a échoué',
};
export const KIND = { scheduled: 'Rapport programmé', weekly: 'Rapport hebdomadaire', monthly: 'Rapport mensuel', org: 'Rapport d\'organisation' };
export const MODE = { auto: 'À sa date', manual: 'À la main', test: 'Essai' };
