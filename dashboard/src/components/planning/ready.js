// Shared plannings ready to use (v22.3): their hours to cover and a first typical week. Nothing is
// written before « Créer »; the names are said in the language of the person who creates them.
const line = (day, start, end, title) => ({ day, start, end, title, userId: null, skillId: null });
const WORK = [0, 1, 2, 3, 4];
export const READY = [
  { id: 'astreinte', title: 'Astreinte', text: 'Les soirs de semaine, et le week-end jour et nuit.', name: 'Astreinte', description: 'Soirs et week-ends', cover: 'none', maxHours: 0,
    slots: [...WORK.map(d => line(d, '18:00', '09:00', 'Astreinte de nuit')), line(5, '09:00', '09:00', 'Astreinte du samedi'), line(6, '09:00', '09:00', 'Astreinte du dimanche')] },
  { id: 'permanence', title: 'Permanence', text: 'Quelqu\'un à chaque heure d\'ouverture : une heure sans personne est signalée.', name: 'Permanence', description: 'Pendant les heures d\'ouverture', cover: 'space', maxHours: 40,
    slots: WORK.flatMap(d => [line(d, '09:00', '13:00', 'Permanence du matin'), line(d, '13:00', '18:00', 'Permanence de l\'après-midi')]) },
  { id: 'accueil', title: 'Accueil', text: 'Un poste tenu matin et après-midi, du lundi au vendredi.', name: 'Accueil', description: 'Accueil sur place', cover: 'none', maxHours: 40,
    slots: WORK.flatMap(d => [line(d, '08:30', '12:30', 'Accueil du matin'), line(d, '13:30', '17:30', 'Accueil de l\'après-midi')]) },
  { id: 'vide', title: 'Planning vide', text: 'Tu poses les créneaux un par un.', name: '', description: '', cover: 'none', maxHours: 40, slots: [] },
];
// Monday first, in the language of the page
export const dayName = (i, locale, weekday = 'long') => new Date(Date.UTC(2024, 0, 1 + i)).toLocaleDateString(locale, { weekday, timeZone: 'UTC' });
