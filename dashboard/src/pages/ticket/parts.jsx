import React, { lazy } from 'react';
import { MessageSquare, Eye, ChevronDown, Link2, History, ListChecks, Mails } from 'lucide-react';
import { STAGE_CLS } from '../../hooks/useStages';
import { fmtDay } from '../../utils/format';

// Small pieces shared by the parts of a ticket
export const SIDE_MIN = 220, SIDE_MAX = 640, SIDE_DEFAULT = 340; // px, same bounds as the server (web/routes/profile.js)

// {{username}}, {{ticket_id}}… and the custom fields of the ticket ({{commande}}…)
export function hasVars(text) { return /\{\{[a-z][a-z0-9_]*\}\}/i.test(text); }

export function resolveVars(text, ticket, staffUsername) {
  const date = fmtDay();
  // v12 (ROADMAP 2.6): the variables of the fields this person may not see become empty
  const fieldValues = new Map([...(ticket?.masked_vars || []).map(v => [v, '']), ...(ticket?.fields || []).map(f => [f.variable, f.value ?? ''])]);
  return text
    .replace(/\{\{([a-z][a-z0-9_]*)\}\}/gi, (m, v) => (fieldValues.has(v.toLowerCase()) ? fieldValues.get(v.toLowerCase()) : m))
    .replace(/\{\{username\}\}/gi,   ticket?.owner_tag   ?? '')
    .replace(/\{\{ticket_id\}\}/gi,  String(ticket?.id   ?? ''))
    .replace(/\{\{date\}\}/gi,       date)
    .replace(/\{\{staff_name\}\}/gi, staffUsername        ?? '')
    .replace(/\{\{subject\}\}/gi,    ticket?.subject     ?? '');
}

export const PRIORITY_LABELS = { low: 'Faible', normal: 'Normal', urgent: 'Urgent' };
// The statuses of the space (built-in and custom), as buttons and options
export const stageOptions = stages => stages.map(st => ({ value: st.key, label: st.label, cls: (STAGE_CLS[st.color] || STAGE_CLS.slate).badge }));

export const PRIORITY_ACTIVE = {
  low:    'bg-sky-500/10 text-sky-400 border-sky-500/20',
  normal: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  urgent: 'bg-red-500/10 text-red-400 border-red-500/20',
};

/* ─── Sub-components ─────────────────────────────────────────── */
export function SectionTitle({ children }) {
  return (
    <p className="text-[11px] font-semibold text-ink-3 uppercase tracking-wide mb-2.5">{children}</p>
  );
}

export function InfoRow({ icon: Icon, label, value }) {
  if (!value) return null;
  return (
    <div className="flex items-start gap-2.5 py-2 border-b border-overlay/4 last:border-0">
      <div className="w-6 h-6 rounded-lg bg-overlay/4 flex items-center justify-center shrink-0 mt-0.5">
        <Icon size={11} className="text-ink-3" />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] text-ink-4 leading-tight font-medium">{label}</p>
        <p className="text-xs text-ink-2 mt-0.5 break-all">{value}</p>
      </div>
    </div>
  );
}

export function getBubbleAlign(source) {
  if (source === 'user') return 'left';
  if (source === 'system') return 'event';
  if (source === 'web')  return 'center';
  return 'right';
}

// Colleagues who have this ticket open right now (avatars, names on hover)
export function Viewers({ viewers }) {
  if (!viewers.length) return null;
  const names = viewers.map(v => v.username).join(', ');
  const label = `${names} ${viewers.length > 1 ? 'ont' : 'a'} aussi ce ticket ouvert`;
  return (
    <div className="flex items-center gap-1.5" title={label} aria-label={label} role="status">
      <Eye size={12} className="text-amber-400" />
      <div className="flex -space-x-1.5">
        {viewers.slice(0, 4).map(v => (
          v.avatar
            ? <img key={v.userId} src={`https://cdn.discordapp.com/avatars/${v.userId}/${v.avatar}.webp?size=32`} alt=""
                className="w-5 h-5 rounded-full ring-2 ring-base object-cover" />
            : <span key={v.userId} className="w-5 h-5 rounded-full ring-2 ring-base bg-primary/40 text-[9px] font-bold text-white flex items-center justify-center">
                {v.username?.[0]?.toUpperCase() || '?'}
              </span>
        ))}
      </div>
      <span className="text-[11px] text-amber-400 font-medium hidden sm:inline">
        {viewers.length === 1 ? viewers[0].username : `${viewers.length} collègues`}
      </span>
    </div>
  );
}

export const VisualEditor = lazy(() => import('../../components/VisualEditor')); // v12.3
export const STAFF_REPLY_SOURCES = new Set(['reply', 'scheduled', 'discord']);

export function DiscordAvatar({ authorId, authorAvatar, authorTag, gradient }) {
  const avatarUrl = authorId && authorAvatar
    ? `https://cdn.discordapp.com/avatars/${authorId}/${authorAvatar}.webp?size=64`
    : null;

  const base = 'w-8 h-8 rounded-full shadow-md shrink-0 mb-1';

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={authorTag || ''}
        className={`${base} object-cover`}
      />
    );
  }
  return (
    <div className={`${base} bg-linear-to-br ${gradient}
                     flex items-center justify-center text-xs font-bold text-white`}>
      {authorTag?.[0]?.toUpperCase() || '?'}
    </div>
  );
}

/* ─── Main component ─────────────────────────────────────────── */
// embeddedId: shown next to the ticket list (split view, Tickets page); onClose leaves it
// Links between tickets (v7, utils/ticketLinks.js): the relation seen from this ticket
export const LINK_RELATIONS = { related: 'Lié', duplicate_of: 'Doublon de', has_duplicate: 'A pour doublon', blocks: 'Bloque', blocked_by: 'Bloqué par', child: 'Enfant', parent: 'Parent' };
export const LINK_CHOICES = { related: 'Lié à', duplicate_of: 'Doublon de', blocks: 'Bloque', blocked_by: 'Bloqué par', child: 'Parent de', parent: 'Enfant de' };

// v12.1: a message of the conversation, by its origin: who wrote it, what they did (its colour: utils/messageColors.js)
export const MESSAGE_KIND = {
  user: { verb: 'a écrit', avatar: 'from-violet-500 to-violet-700' },
  reply: { verb: 'a répondu', avatar: 'from-primary to-indigo-600' },
  scheduled: { verb: 'a répondu', avatar: 'from-primary to-indigo-600' },
  discord: { verb: 'a écrit sur Discord', avatar: 'from-surface-hover to-surface-elevated' },
  web: { verb: 'a ajouté une note interne', avatar: '' },
};

export const DETAIL_TABS = [['conversation', 'Conversation', MessageSquare], ['travail', 'Tâches et temps', ListChecks], ['tiers', 'Tiers', Mails], ['liens', 'Liens', Link2], ['historique', 'Historique', History]];

// v12.1: a group of the right column (État, Demandeur…), that can be folded; hidden when it holds nothing
export function SideGroup({ id, icon: Icon, title, open, onToggle, children }) {
  return (
    <section aria-labelledby={`grp-${id}`} className="rounded-2xl border border-overlay/8 bg-surface-card shadow-card overflow-hidden has-[[data-group-body]:empty]:hidden">
      <h2 id={`grp-${id}`}>
        <button type="button" onClick={onToggle} aria-expanded={open} aria-controls={`grp-${id}-body`}
          className="w-full flex items-center gap-3 px-4 py-3 in-data-[density=compact]:py-2 text-sm font-semibold text-ink-1 hover:bg-overlay/3 transition-colors">
          <span className="w-7 h-7 rounded-lg bg-primary/10 text-primary-light flex items-center justify-center shrink-0" aria-hidden="true"><Icon size={14} /></span>
          <span className="flex-1 text-left">{title}</span>
          <ChevronDown size={15} className={`text-ink-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </h2>
      <div id={`grp-${id}-body`} data-group-body hidden={!open} className="border-t border-overlay/6 divide-y divide-overlay/6">{children}</div>
    </section>
  );
}

// v12.1: a property of the ticket in the right column: its name on the left, its value on the right
export function PropRow({ label, children }) {
  return (
    <div className="px-4 py-2.5 in-data-[density=compact]:py-1.5 grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 items-start">
      <span className="text-xs text-ink-3 pt-1.5">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
