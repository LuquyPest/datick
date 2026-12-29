import React from 'react';
import { labelOf } from './words';

// What deserves a look in the settings, in words (v22.0, utils/settingsAttention.js): what is wrong, what to do
// about it, and the way there. A code of the server without its words here is not shown.
const WORDS = {
  'channel-gone':    ['Un salon choisi n\'existe plus sur Discord', 'Rien n\'y est publié. Choisis-en un autre, ou « Désactivé ».', 'Choisir un salon'],
  'thread-place':    ['Aucun salon pour les fils de tickets', 'Les tickets sont des fils privés, mais le salon qui les reçoit n\'est pas choisi.', 'Choisir le salon'],
  'no-category':     ['Aucune catégorie pour les nouveaux tickets', 'Leurs salons sont créés hors de toute catégorie, en haut du serveur.', 'Choisir'],
  'no-role':         ['Aucun rôle Discord ne donne accès au support', 'Seules les personnes invitées dans le dashboard peuvent travailler ici.', 'Choisir les rôles'],
  'role-gone':       ['Un rôle choisi n\'existe plus sur Discord', 'Plus personne n\'entre par ce rôle. Retire-le, ou choisis-en un autre.', 'Vérifier les rôles'],
  'no-2fa':          ['La double authentification n\'est pas exigée', 'Un mot de passe volé suffit pour lire les tickets.', 'Régler'],
  'secrets-off':     ['Les secrets écrits dans les tickets ne sont pas signalés', 'Un mot de passe envoyé par un demandeur reste lisible par toute l\'équipe.', 'Régler'],
  'warning-late':    ['L\'avertissement partirait après la fermeture', 'Le ticket se ferme sans que personne n\'ait été prévenu. Donne à l\'avertissement un délai plus court.', 'Corriger'],
  'alert-late':      ['L\'alerte partirait après la fermeture', 'Le ticket urgent se ferme sans alerte. Donne à l\'alerte un délai plus court.', 'Corriger'],
  'no-subject':      ['Aucun sujet proposé', 'Les règles, les équipes et les délais par sujet n\'ont rien sur quoi s\'appuyer.', 'Ajouter'],
  'rule-subject':    ['Une règle vise un sujet qui n\'est plus proposé', 'Elle ne se déclenche plus pour les tickets ouverts avec un sujet de la liste.', 'Voir les règles'],
  'no-incident':     ['Aucun sujet n\'ouvre un incident', 'Les types sont activés, mais chaque nouveau ticket est une demande.', 'Choisir'],
  'never-closed':    ['Un ticket résolu sans réponse reste ouvert', 'Le délai de fermeture est à zéro : il faut le fermer à la main.', 'Régler'],
  'no-notification': ['Aucune notification active', 'Personne n\'est prévenu des nouveaux tickets ni des réponses.', 'Régler'],
  'privacy-late':    ['Une demande sur les données personnelles a dépassé son échéance', 'Une réponse est attendue sous un mois. Réponds, puis note-le dans la demande.', 'Voir les demandes'],
  'no-slack':        ['Des notifications partent vers Slack, qui n\'est pas branché', 'Elles se perdent. Branche Slack, ou retire ce canal.', 'Voir'],
  'no-teams':        ['Des notifications partent vers Teams, qui n\'est pas branché', 'Elles se perdent. Branche Teams, ou retire ce canal.', 'Voir'],
  'no-sms':          ['Des notifications partent par SMS, sans passerelle', 'Aucun SMS ne part. Le propriétaire de l\'instance règle la passerelle, ou retire ce canal.', 'Voir'],
};

// → what components/Waiting.jsx shows: items and their words
export function waitingOf(items) {
  const list = (items || []).filter(x => WORDS[x.code]).map(x => ({
    id: `${x.page}/${x.part}/${x.code}`, level: x.tone === 'broken' ? 'warn' : 'info', page: x.page, part: x.part,
    detail: x.fields?.length ? x.fields.map((f, i) => <React.Fragment key={f}>{i > 0 && ', '}<span>{labelOf(f)}</span></React.Fragment>) : x.names?.length ? <span translate="no">{x.names.join(', ')}</span> : null,
    word: [WORDS[x.code][0], WORDS[x.code][1], `/reglages/${x.page}?partie=${x.part}`, WORDS[x.code][2]],
  }));
  return { list, words: Object.fromEntries(list.map(x => [x.id, x.word])) };
}
