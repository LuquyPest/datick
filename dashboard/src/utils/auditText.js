import { fmtDate } from './format';

// What a line of the journal says, in words (pages/Audit.jsx); the name of its target when it is known
export const STAGE = { open: 'Ouvert', waiting: 'En attente', in_progress: 'En cours' }; // + custom statuses (pages/Audit.jsx)
const PRIORITY = { low: 'Faible', normal: 'Normale', urgent: 'Urgente' };

const who = row => row.target_name || row.target_id;
const quote = s => (s ? `« ${s} »` : '');
const arrow = (a, b) => `${a ?? '—'} → ${b ?? '—'}`;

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
    case 'config_update':   return `Champs : ${Object.keys(d).join(', ')}`;
    case 'newsletter_send': return `${d.subject ? `${d.subject} · ` : ''}${d.sent} envoyé(s), ${d.failed} échec(s)`;
    case 'tag_merge':       return `${d.name} → ${d.into} · ${d.tickets} ticket(s)`;
    default:
      return Object.entries(d).filter(([, v]) => v != null && v !== '')
        .map(([k, v]) => `${k} : ${Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ');
  }
}
