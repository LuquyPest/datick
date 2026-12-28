// What the board shows (v22.4): its columns, its lines, what the cards say, what is folded. Kept in the address
// (?groupe=&lignes=&cartes=&repli=&plis=), in this browser and, as the same text, in the saved views (« board »).
export const GROUPS = [['stage', 'Statut'], ['assignee', 'Personne'], ['team', 'Équipe'], ['priority', 'Priorité']];
export const ROWS = [['assignee', 'Personne'], ['team', 'Équipe'], ['priority', 'Priorité'], ['organization', 'Organisation']];
export const CARDS = [['priority', 'Priorité'], ['subject', 'Sujet'], ['people', 'Personnes assignées'], ['sla', 'Délai'], ['since', 'Depuis quand dans la colonne'], ['team', 'Équipe'], ['organization', 'Organisation'], ['tags', 'Tags'], ['last', 'Dernier message']];
export const DEFAULT_CARDS = ['priority', 'subject', 'people', 'sla', 'since'];
export const NOBODY = { assignee: 'Non attribués', team: 'Sans équipe', organization: 'Sans organisation' };
export const PRIO = {
  low:    { label: 'Faible', color: 'sky', cls: 'bg-sky-500/10 text-sky-400 border border-sky-500/20' },
  normal: { label: 'Normal', color: 'amber', cls: 'bg-amber-500/10 text-amber-400 border border-amber-500/20' },
  urgent: { label: 'Urgent', color: 'rose', cls: 'bg-red-500/10 text-red-400 border border-red-500/20' },
};
export const KEYS = ['groupe', 'lignes', 'cartes', 'repli', 'plis'];
const KEPT = 'kanbanGroup', KEPT_REST = 'kanbanDisplay';
const has = (list, k) => list.some(([x]) => x === k), list = v => (v ? v.split(',').filter(Boolean) : []);

// From the address, or from a saved view
export function read(p) {
  const group = has(GROUPS, p.get('groupe')) ? p.get('groupe') : 'stage', rows = p.get('lignes');
  const cards = p.has('cartes') ? list(p.get('cartes')).filter(k => has(CARDS, k)) : DEFAULT_CARDS;
  return { group, rows: has(ROWS, rows) && rows !== group ? rows : '', cards, folded: list(p.get('repli')), closed: list(p.get('plis')) };
}
// Always with its columns: the same address shows the same board to someone else
export function written(d) {
  const same = d.cards.length === DEFAULT_CARDS.length && DEFAULT_CARDS.every(k => d.cards.includes(k));
  return { groupe: d.group, ...(d.rows ? { lignes: d.rows } : {}), ...(same ? {} : { cartes: d.cards.join(',') }), ...(d.folded.length ? { repli: d.folded.join(',') } : {}), ...(d.rows && d.closed.length ? { plis: d.closed.join(',') } : {}) };
}
// A saved view holds 300 characters: what is folded is left out before anything else
export function forView(d) {
  const text = x => new URLSearchParams(written(x)).toString();
  return text(d).length <= 300 ? text(d) : text({ ...d, folded: [], closed: [] });
}
export function atStart(params) {
  let group = null, rest = '';
  try { group = localStorage.getItem(KEPT); rest = localStorage.getItem(KEPT_REST) || ''; } catch { /* storage unavailable */ }
  if (KEYS.some(k => params.has(k))) return read(params);
  const p = new URLSearchParams(rest); if (group) p.set('groupe', group);
  return read(p);
}
export function keep(d) {
  try { localStorage.setItem(KEPT, d.group); localStorage.setItem(KEPT_REST, new URLSearchParams(written(d)).toString()); } catch { /* storage unavailable */ }
}
// Two views show the same board, whatever is folded
export const sameLook = (a, b) => { const f = t => { const d = read(new URLSearchParams(t)); return JSON.stringify([d.group, d.rows, [...d.cards].sort()]); }; return f(a) === f(b); };
