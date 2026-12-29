// What the server refuses is written in French, for the dashboard, which translates it (dashboard/src/i18n). The
// buttons and commands of Discord say it in the language of the reader (v23.0): this list finds which text it is.
// A refusal nobody listed: « the action could not be done », never a French sentence in another language.
const inner = (L, e) => reason(L, e);
const RULES = [
  [/^Ticket fermé/, 'err.closed'],
  [/^Quelqu'un modifie ce ticket/, 'err.busy'],
  [/entre-temps$/, 'bar.changed'],
  [/^Ce changement de statut n'est pas prévu/, 'err.workflow'],
  [/^Ce changement de statut demande la permission « (.+) »$/, 'err.permission', (L, m) => ({ name: permission(L, m[1]) })],
  [/^Ce changement de statut demande qu'une personne/, 'err.assignee'],
  [/^Champ\(s\) à remplir avant ce changement de statut : (.+)$/, 'err.fields', (L, m) => ({ list: m[1].split('champ restreint').join(L('err.restrictedField')) })],
  [/^Aucune catégorie Discord n'est associée à « (.+) »/, 'err.noCategory', (L, m) => ({ name: stage(L, m[1]) })],
  [/^(Salon Discord|Catégorie Discord) introuvable$/, 'err.channel'],
  [/^Membre du staff introuvable/, 'err.person'],
  [/^Équipe introuvable$/, 'err.team'],
  [/^Un ticket confidentiel ne change pas d'équipe$/, 'err.confidential'],
  [/^Aucune équipe d'un niveau supérieur$/, 'err.noLevel'],
  [/^(Date invalide|Choisis une date dans le futur)$/, 'err.past'],
  [/^Un an au plus/, 'err.year'],
  [/^Ce ticket n'est pas en attente$/, 'err.notWaiting'],
  [/^Ce ticket est déjà résolu/, 'err.resolved'],
  [/^(Contenu requis|Contenu trop long|Écris la solution|Motif de l'escalade requis|Titre invalide)/, 'err.text'],
  [/^Tag introuvable$/, 'err.tag'],
  // Opening for a member, merging, splitting
  [/^Impossible d'ouvrir un ticket pour un bot/, 'err.bot'],
  [/^Tu ne peux pas ouvrir un ticket pour toi-même/, 'err.self'],
  [/^Plus de place pour un salon de ticket/, 'err.capacity'],
  [/^Impossible de fusionner un ticket avec lui-même$/, 'err.mergeSelf'],
  [/^Les deux tickets doivent être ouverts$/, 'err.mergeOpen'],
  [/^Les deux tickets doivent appartenir au même membre$/, 'err.mergeOwner'],
  [/^Seul un ticket ouvert peut être découpé$/, 'err.closed'],
  [/^Un ticket confidentiel ne se découpe pas$/, 'err.splitConfidential'],
  [/^Sujet du nouveau ticket requis$/, 'err.text'],
  [/^(Choisis au moins un message|Un des messages choisis n'appartient pas à ce ticket)$/, 'err.splitMessage'],
  [/^Tu n'as pas la permission de prendre un ticket$/, 'err.permission', L => ({ name: L('perm.claim_ticket') })],
  [/^Tu n'as pas la permission de fermer un ticket$/, 'err.permission', L => ({ name: L('perm.close_ticket') })],
  // Warnings of a macro (utils/macroActions.js)
  [/ : permission (\w+) manquante$/, 'err.permission', (L, m) => ({ name: L(`perm.${m[1]}`) })],
  [/^Fermeture : salon Discord introuvable$/, 'err.channel'],
];
const { STRINGS, translate } = require('./staffI18n');
// A permission or a built-in status, written in French by the server, in the reader's language
function permission(L, name) {
  const key = Object.entries(require('./workflow').LABELS).find(([, label]) => label === name)?.[0];
  return key && STRINGS[`perm.${key}`] ? L(`perm.${key}`) : name;
}
const stage = (L, name) => { const k = ['open', 'waiting', 'in_progress'].find(x => translate('fr', `stage.${x}`) === name); return k ? L(`stage.${k}`) : name; };

function reason(L, error) {
  const text = String(error || '');
  const status = /^Statut : (.+)$/.exec(text);
  if (status) return `${L('card.stage')} : ${inner(L, status[1])}`;
  for (const [re, key, vars] of RULES) { const m = re.exec(text); if (m) return L(key, vars?.(L, m)); }
  return L('err.other');
}
// On its own line: a capital, a full stop
function refusal(L, error) {
  const s = reason(L, error);
  return `❌ ${s.charAt(0).toUpperCase()}${s.slice(1)}${/[.!?:)]$/.test(s) ? '' : '.'}`;
}
module.exports = { reason, refusal };
