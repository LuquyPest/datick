import { fmtDate } from './format';
import { translateText } from '../i18n';
import { FIELD_LABELS } from '../components/ConfigHistory';
import { KIND_NAMES, SOURCE_NAMES } from './imports';

// What a line of the journal says, in words (pages/Audit.jsx); the name of its target when it is known
export const STAGE = { open: 'Ouvert', waiting: 'En attente', in_progress: 'En cours' }; // + custom statuses (pages/Audit.jsx)
const PRIORITY = { low: 'Faible', normal: 'Normale', urgent: 'Urgente' };

const who = row => row.target_name || row.target_id;
const quote = s => (s ? `« ${s} »` : '');
const arrow = (a, b) => `${a ?? '—'} → ${b ?? '—'}`;

// v20.4: the rest of the details in words too. A key with '' says only its value; one that is not here
// is shown as it was written, so that nothing is lost
const KEY = {
  name: '', title: '', label: '', question: '', subject: '', address: '', key: '', file: '', what: '', text: '', member: '', user: '', username: '',
  created: 'ajoutés', updated: 'mis à jour', skipped: 'déjà là', errors: 'refusés', count: 'nombre', sent: 'envoyés', failed: 'échecs', rows: 'lignes', files: 'fichiers', tables: 'tables', removed: 'retirés', applied: 'appliqués', tickets: 'tickets', imported: 'importés', deleted: 'supprimés', anonymized: 'anonymisés',
  enabled: 'activé', active: 'activé', on: 'activé', ok: 'réussi', auto: 'automatique', manual: 'à la main', scheduled: 'automatique', external: 'extérieur', all: 'tout', created_by: 'créé par', includeDiscordIds: 'avec les salons et rôles Discord',
  provider: 'outil', source: 'origine', target: 'destination', kind: 'type', channel: 'canal', mode: 'mode', months: 'mois', days: 'jours', hours: 'heures', keep: 'archives gardées', frequency: 'fréquence', size: 'taille', bytes: 'taille', language: 'langue', role: 'rôle', roles: 'rôles', permissions: 'permissions', added: 'ajouté', fields: 'champs', events: 'événements',
  reason: 'raison', error: 'erreur', note: 'note', comment: 'commentaire', decision: 'décision', status: 'statut', state: 'état', step: 'étape', from: 'de', to: 'à', before: 'avant', after: 'après', date: 'date', until: 'jusqu\'au', ip: 'IP', ips: 'adresses IP', host: 'site', email: 'e-mail', account: 'compte', approver: 'approbateur', team: 'équipe', event: 'événement', event_id: 'événement', problems: 'problèmes', items: 'éléments', rules: 'règles', version: 'version', format: 'format', description: 'description', currency: 'devise', stock: 'stock', alertAt: 'seuil', filters: 'filtres', userId: 'compte', guildId: 'espace', assignee: 'confiée à', done: 'traitée', delay: 'délai (min)', quotaMb: 'limite (Mo)', defaultMb: 'limite (Mo)',
};
const VALUE = { daily: 'chaque jour', weekly: 'chaque semaine', monthly: 'chaque mois', off: 'conservés', anonymize: 'anonymisés', delete: 'supprimés', manual: 'à la main', scheduled: 'planifiée', s3: 'S3', sftp: 'SFTP', support: 'support', fondateur: 'fondateur', open: 'ouvert', closed: 'fermé', approved: 'acceptée', rejected: 'refusée' };
const SPOKEN = new Set(['frequency', 'mode', 'kind', 'target', 'status', 'state', 'decision', 'role']);
const tr = s => translateText(s) || s;
const mb = n => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);
function sayValue(k, v) {
  if (typeof v === 'boolean') return tr(v ? 'oui' : 'non');
  if (Array.isArray(v)) return v.map(x => (x && typeof x === 'object' ? x.name || x.label || x.id || JSON.stringify(x) : k === 'fields' ? tr(FIELD_LABELS[x] || KEY[x] || x) : x)).join(', ');
  if (typeof v === 'object') return sayDetails(v, ', ');
  if ((k === 'size' || k === 'bytes') && Number(v) > 0) return mb(Number(v));
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(v)) return fmtDate(v, { dateStyle: 'medium', timeStyle: 'short' });
  if (k === 'source' && SOURCE_NAMES[v]) return SOURCE_NAMES[v];
  if (k === 'kind' && KIND_NAMES[v]) return tr(KIND_NAMES[v]);
  return SPOKEN.has(k) && VALUE[v] ? tr(VALUE[v]) : v;
}
export const sayDetails = (d, sep = ' · ') => (d && typeof d === 'object' ? Object.entries(d) : []).filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length))
  .map(([k, v]) => (KEY[k] === '' ? `${sayValue(k, v)}` : `${KEY[k] ? tr(KEY[k]) : k} : ${sayValue(k, v)}`)).join(sep);
// Settings: each one by its name, with its new value when it is short
const sayConfig = d => Object.entries(d).map(([k, v]) => {
  const label = tr(FIELD_LABELS[k] || k);
  if (v === null || v === '' || (Array.isArray(v) && !v.length)) return `${label} : ${tr('vidé')}`;
  if (typeof v === 'boolean') return `${label} : ${tr(v ? 'activé' : 'coupé')}`;
  if (typeof v === 'object' || String(v).length > 60 || /^\d{17,20}$/.test(String(v))) return label;
  return `${label} : ${v}`;
}).join(' · ');

// Where a line leads: the record it speaks of, when it has its own page
const PAGES = { faq: '/faq', field: '/reglages/champs', api_key: '/reglages/api', calendar: '/reglages/horaires', service: '/reglages/catalogue', guest: '/reglages/invites', guild_config: '/reglages/historique' };
const RECORDS = { asset: '/parc', change: '/changements', organization: '/organisations', newsletter: '/newsletter' };
export function targetHref(row) {
  if (row.ticket_id) return `/tickets/${row.ticket_id}`;
  if (row.action === 'helpdesk_import') return '/reglages/import?etape=historique';
  if (/^space_backup/.test(row.action)) return '/reglages/sauvegarde?etape=essai';
  if (/_delete$|_remove$/.test(row.action)) return null;
  if (RECORDS[row.target_type] && /^\d+$/.test(String(row.target_id || ''))) return `${RECORDS[row.target_type]}/${row.target_id}`;
  return PAGES[row.target_type] || null;
}

// Human-readable detail line for a journal entry.
export function describe(row) {
  const d = row.details && typeof row.details === 'object' ? row.details : {};
  switch (row.action) {
    case 'ticket_open':     return d.subject ? `Sujet : ${d.subject}` : '';
    case 'ticket_close':    return [d.reason && `Raison : ${d.reason}`, d.transcriptId && `transcript #${d.transcriptId}`].filter(Boolean).join(' · ');
    case 'ticket_reopen':   return d.reason ? `Raison : ${d.reason}` : '';
    case 'ticket_sla_justified': return d.reason ? `Raison : ${d.reason}` : '';
    case 'ticket_snooze':   return d.until ? `En attente jusqu'au ${fmtDate(d.until, { dateStyle: 'medium', timeStyle: 'short' })}` : '';
    case 'ticket_reply':    return `${d.anonymous ? '(anonyme) ' : ''}${quote(d.excerpt)}`;
    case 'ticket_note':
    case 'note_delete':     return [d.author && `de ${d.author}`, quote(d.excerpt)].filter(Boolean).join(' ');
    case 'note_edit':
    case 'reply_edit':      return arrow(quote(d.before), quote(d.after));
    case 'reply_retract':   return quote(d.excerpt);
    case 'ticket_open_staff': return [d.member && `Membre : ${d.member}`, d.subject && `sujet : ${d.subject}`, d.fromMessage && 'à partir de son message'].filter(Boolean).join(' · ');
    case 'health_alert':    return (d.problems || []).join(' · ');
    case 'ticket_assign':   return `Attribué à ${d.assignee || who(row)}`;
    case 'ticket_unassign': return `${d.assignee || who(row)} retiré`;
    case 'ticket_stage':    return arrow(STAGE[d.from] || d.from, STAGE[d.to] || d.to);
    case 'ticket_priority': return arrow(PRIORITY[d.from] || d.from, PRIORITY[d.to] || d.to);
    case 'ticket_rename':
    case 'ticket_subject':  return arrow(d.from, d.to);
    case 'ticket_rating':   return `${d.rating}/5${d.staff ? ` · staff : ${d.staff}` : ''}`;
    case 'ticket_escalation': return `Sans réponse depuis ${d.hours} h`;
    case 'participant_add':
    case 'participant_remove': return `Utilisateur ${who(row)}`;
    case 'ticket_tag_add':
    case 'ticket_tag_remove': return d.tag ? `Tag : ${d.tag}` : '';
    case 'scheduled_create':
    case 'scheduled_update': return `${d.send_at ? `Pour le ${fmtDate(d.send_at, { dateStyle: 'short', timeStyle: 'short' })} · ` : ''}${quote(d.excerpt)}`;
    case 'scheduled_delete':
    case 'scheduled_sent':  return quote(d.excerpt);
    case 'blacklist_add':   return [d.user, d.reason && `raison : ${d.reason}`, d.duration && d.duration !== 'permanent' && `durée : ${d.duration}`].filter(Boolean).join(' · ');
    case 'blacklist_remove': return d.user || who(row);
    case 'dashboard_login': return [d.role && `rôle : ${d.role}`, d.ip && `IP : ${d.ip}`].filter(Boolean).join(' · ');
    case 'staff_access_granted': return `${d.user || who(row)} · ${d.level === 'chief' ? 'chef support' : 'support'}`;
    case 'staff_access_revoked': return d.user || who(row);
    case 'founder_add':
    case 'founder_remove':  return d.username || who(row);
    case 'user_role_change': return `Utilisateur ${who(row)} → ${d.role}`;
    case 'grade_assign':
    case 'grade_remove':    return `${d.grade_name || ''} · utilisateur ${who(row)}`;
    case 'config_restore':
    case 'config_update':   return sayConfig(d);
    case 'newsletter_send': return `${d.subject ? `${d.subject} · ` : ''}${d.sent} envoyé(s), ${d.failed} échec(s)`;
    case 'newsletter_schedule': return [d.subject, fmtDate(d.send_at, { dateStyle: 'short', timeStyle: 'short' })].filter(Boolean).join(' · ');
    case 'newsletter_cancel': return `${d.subject ? `${d.subject} · ` : ''}${d.sent} envoyé(s), ${d.failed} échec(s)`;
    case 'newsletter_retry': return `${d.subject ? `${d.subject} · ` : ''}${d.count} personne(s)`;
    case 'tag_merge':       return `${d.name} → ${d.into} · ${d.tickets} ticket(s)`;
    default:
      return sayDetails(d);
  }
}
