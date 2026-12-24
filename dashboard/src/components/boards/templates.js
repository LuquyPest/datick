// Boards ready to use (v21.4): each opens the editor already composed; nothing exists before it is saved.
// ask: what it is about, chosen once for all the blocks. t: translates the names, which become the person's.
const n = (metric, o = {}) => ({ kind: 'count', metric, filters: { days: 30, ...o } });
const of = (kind, o = {}, more = {}) => ({ kind, filters: { days: 30, ...o }, ...more });

export const TEMPLATES = [
  { id: 'journee', icon: 'sun', title: 'Ma journée', text: 'Ce que tu as en main, ce qui est en retard et ce qui attend une réponse.',
    blocks: () => [n('mine'), n('unassigned'), n('breached'), of('list', {}, { size: 2, limit: 10 }), n('waiting')] },
  { id: 'equipe', icon: 'users', title: 'Suivi d\'une équipe', text: 'La charge, les délais et le rythme d\'une équipe.', ask: 'team',
    blocks: () => [n('open'), n('unassigned'), n('breached'), of('chart'), of('sla'), of('list', {}, { size: 3, limit: 10 })] },
  { id: 'client', icon: 'building', title: 'Suivi d\'un client', text: 'Avant un point avec un client : ses demandes, ses délais, ses notes.', ask: 'organization',
    blocks: () => [n('open'), n('created'), n('closed'), of('chart', { days: 90 }), of('sla', { days: 90 }), of('satisfaction', { days: 90 }), of('list', {}, { size: 2, limit: 10 })] },
  { id: 'urgences', icon: 'flame', title: 'Urgences', text: 'Seulement ce qui est urgent : combien, à qui, depuis quand.',
    blocks: () => [n('open', { priority: 'urgent' }), n('unassigned', { priority: 'urgent' }), n('breached', { priority: 'urgent' }), of('list', { priority: 'urgent' }, { size: 3, limit: 25 })] },
  { id: 'qualite', icon: 'smile', title: 'Qualité du support', text: 'Les délais tenus, les notes et ce qui se règle du premier coup.',
    blocks: () => [of('sla'), of('satisfaction'), of('fcr'), of('chart', { days: 90 }, { size: 3 })] },
  { id: 'pannes', icon: 'siren', title: 'Pannes et demandes', text: 'Les incidents d\'un côté, les demandes de l\'autre.',
    blocks: t => [{ ...n('open', { type: 'incident' }), title: t('Incidents ouverts') }, { ...n('open', { type: 'request' }), title: t('Demandes ouvertes') }, n('breached', { type: 'incident' }), { ...of('chart', { type: 'incident' }), title: t('Incidents créés et fermés') }, of('sla', { type: 'incident' })] },
];
export const templateOf = id => TEMPLATES.find(x => x.id === id) || null;
