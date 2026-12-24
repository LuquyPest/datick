import { AppWindow, Camera, CircleDot, Contact, GitBranch, KeyRound, Mail, MessageCircle, MessagesSquare, Phone, Puzzle, Radio, Send, Smartphone, SquareKanban, Users, Webhook } from 'lucide-react';

// What the space is connected to (v20.3, utils/integrations.js on the server): names, states and
// reasons, said the same way on every page
export const KINDS = {
  email: { name: 'E-mail', icon: Mail }, whatsapp: { name: 'WhatsApp', brand: true, icon: MessageCircle }, messenger: { name: 'Messenger', brand: true, icon: MessageCircle },
  instagram: { name: 'Instagram', brand: true, icon: Camera }, telegram: { name: 'Telegram', brand: true, icon: Send }, sms: { name: 'SMS', icon: Smartphone },
  phone: { name: 'Téléphonie', icon: Phone }, widget: { name: 'Widget web', icon: AppWindow }, slack: { name: 'Slack', brand: true, icon: MessagesSquare },
  teams: { name: 'Microsoft Teams', brand: true, icon: Users }, github: { name: 'GitHub', brand: true, icon: GitBranch }, gitlab: { name: 'GitLab', brand: true, icon: CircleDot },
  jira: { name: 'Jira', brand: true, icon: SquareKanban }, crm: { name: 'CRM', icon: Contact }, monitoring: { name: 'Supervision', icon: Radio },
  webhook: { name: 'Webhook de l\'espace', icon: Webhook }, extension: { name: 'Extension', icon: Puzzle }, api: { name: 'Clés API', icon: KeyRound },
};
export const GROUPS = [['requesters', 'Pour les demandeurs'], ['team', 'Pour l\'équipe'], ['data', 'Entre logiciels']];
export const STATES = {
  failed: ['En échec', 'bg-red-500/10 text-red-400'], watch: ['À regarder', 'bg-amber-500/10 text-amber-400'], ok: ['Fonctionne', 'bg-emerald-500/10 text-emerald-400'],
  waiting: ['Aucun échange encore', 'bg-sky-500/10 text-sky-400'], paused: ['En pause', 'bg-overlay/6 text-ink-3'], off: ['Pas branché', 'bg-overlay/6 text-ink-3'],
};
export const RESULTS = { ok: ['Passé', 'bg-emerald-500/10 text-emerald-400'], failed: ['Échec', 'bg-red-500/10 text-red-400'], refused: ['Refusé', 'bg-amber-500/10 text-amber-400'], waiting: ['En attente', 'bg-sky-500/10 text-sky-400'], cancelled: ['Annulé', 'bg-overlay/6 text-ink-3'] };
export const WHAT = { message: 'Message', call: 'Appel', ticket: 'Ticket ouvert', notification: 'Notification', action: 'Ticket pris', issue: 'Issue', sync: 'Synchronisation', card: 'Fiche du demandeur', alert: 'Alerte', event: 'Événement', read: 'Lecture de la boîte', test: 'Vérification' };
// The step of the page where it is repaired, when it is always the same one
export const REASONS = {
  auth: ['Les clés sont refusées', 'Elles ont changé ou expiré : reprends-les chez le service, puis vérifie.', 'cles'],
  forbidden: ['Le service refuse cette action', 'Le compte n\'a pas le droit demandé : élargis ses droits chez le service, puis vérifie.', 'cles'],
  gone: ['Introuvable chez le service', 'L\'adresse, le numéro ou le projet n\'existe plus : corrige-le ici.', 'cles'],
  limit: ['Trop d\'appels', 'Le service limite les appels : ça reprend tout seul après un moment.'],
  size: ['Message trop volumineux', 'Le service refuse cette taille : envoie un lien à la place du fichier.'],
  recipient: ['Destinataire refusé', 'Cette adresse ou ce numéro n\'existe pas, ou refuse le message : demande-en un autre.'],
  window: ['Plus de 24 heures', 'Meta n\'accepte une réponse que dans les 24 heures après le dernier message de la personne.'],
  timeout: ['Pas de réponse à temps', 'Le service est lent ou arrêté : vérifie son état, puis réessaie.'],
  unreachable: ['Injoignable', 'L\'adresse est fausse, ou le service est arrêté : vérifie-la, puis réessaie.', 'cles'],
  tls: ['Certificat refusé', 'Le certificat du service est expiré ou n\'est pas reconnu : renouvelle-le de son côté.'],
  signature: ['Signature refusée', 'Le secret n\'est pas le même des deux côtés : recopie-le chez le service.', 'cles'],
  address: ['Adresse refusée', 'Il faut une adresse https publique, celle que donne le service.', 'cles'],
  off: ['Coupé', 'Ce branchement a été coupé avant l\'envoi.'],
  format: ['Contenu illisible', 'Le format envoyé n\'est pas celui attendu : compare-le à l\'exemple de la page.'],
  server: ['Le service est en panne', 'Il a répondu par une erreur : attends, puis réessaie.'],
  rejected: ['Demande refusée', 'Le service n\'accepte pas ce qui lui est envoyé : vérifie les réglages.', 'cles'],
  stale: ['Boîte plus lue depuis une heure', 'Vérifie la connexion à la boîte : les e-mails attendent dedans.', 'verifier'],
  instanceMail: ['Le formulaire est indisponible', 'Il a besoin de l\'e-mail de l\'instance, à régler par la personne qui l\'administre.'],
  stopped: ['Coupé après 10 livraisons abandonnées', 'Corrige l\'adresse ou le service, puis remets le webhook en service.'],
  other: ['Échec', 'Vérifie les réglages, puis relance un essai.'],
};
export const NOTES = {
  mailLate: [n => `${n} e-mail(s) en attente d'envoi`, 'Le serveur d\'envoi ne les a pas encore pris : ils repartent tout seuls.', 'envoi'],
  quarantine: [n => `${n} e-mail(s) en quarantaine`, 'À libérer ou à supprimer : ils n\'ont pas ouvert de ticket.', 'quarantaine'],
  deliveries: [n => `${n} livraison(s) en attente`, 'Le webhook n\'a pas répondu : elles repartent toutes seules.'],
  keys: [n => `${n} clé(s) expire(nt) bientôt`, 'Renouvelle-les avant que l\'outil qui s\'en sert ne s\'arrête.'],
};
// What is to look at, in words: { title, fix, step }
export function trouble(x) {
  const r = x.problem && (REASONS[x.problem.reason] || REASONS.other);
  if (r) return { title: r[0], fix: r[1], step: r[2], at: x.problem.at };
  const n = x.note && NOTES[x.note.code];
  return n ? { title: n[0](x.note.n), fix: n[1], step: n[2] } : null;
}
export const withStep = (href, step) => (step ? `${href}${href.includes('?') ? '&' : '?'}etape=${step}` : href);
