import React from 'react';
import Badge from '../../components/Badge';
import { FileText, User } from 'lucide-react';
import { STAGE_CLS as STAGE_COLOR_CLS } from '../../hooks/useStages';
import { createPortal } from 'react-dom';
import { fmtDate } from '../../utils/format';

// What the pieces of the ticket list share (pages/Tickets.jsx)
/* ── Quick-filter pills config ────────────────────────────────── */
export const EMPTY_FILTERS = { status: '', priority: '', subject: '', stage: '', claimed: '', assignee: '', dateFrom: '', dateTo: '', tag: '', sla: '', field: '', fieldValue: '', following: '', team: '', type: '', organization: '', archived: '', match: '' };

// Operators of the search box (parsed by utils/searchQuery.js on the server)
export const SEARCH_HELP = [
  ['tag:VIP', 'avec ce tag (tag:"Très urgent" si espaces)'], ['de:pseudo', 'ouverts par ce membre (pseudo ou ID)'],
  ['avant:2026-10-01', 'créés avant cette date'], ['après:01/10/2026', 'créés à partir de cette date'],
  ['statut:attente', 'attente ou cours'], ['priorité:urgente', 'faible, normale ou urgente'],
  ['état:fermé', 'ouvert ou fermé'], ['assigné:moi', 'moi, personne ou un pseudo du staff'], ['sujet:"mot de passe"', 'dans le sujet'],
  // v12
  ['org:Acme', 'organisation et ses sous-organisations (org:aucune)'], ['équipe:N2', 'équipe (équipe:aucune)'],
  ['sla:dépassé', 'hors délai'], ['type:incident', 'incident ou demande'], ['champ:"Pays=France"', 'valeur d\'un champ personnalisé'],
  ['tag:VIP,Gold', 'l\'un ou l\'autre : virgules = OU'], ['-tag:VIP', 'sans : « - » devant un opérateur ou un mot = SAUF'],
];

/* ── Built-in views (the default one shows open tickets) ─────── */
export const BUILTIN_VIEWS = [
  { id: 'open',        label: 'Ouverts',       filters: { status: 'open' } },
  { id: 'mine',        label: 'Mes tickets',   filters: { status: 'open', assignee: 'me' } },
  { id: 'unassigned',  label: 'Non attribués', filters: { status: 'open', claimed: 'false' } },
  { id: 'following',   label: 'Suivis',        filters: { following: 'me' } },
  { id: 'waiting',     label: 'En attente',    filters: { status: 'open', stage: 'waiting' } },
  { id: 'in_progress', label: 'En cours',      filters: { status: 'open', stage: 'in_progress' } },
  { id: 'urgent',      label: 'Urgents',       filters: { status: 'open', priority: 'urgent' }, dot: 'bg-red-400' },
  { id: 'sla',         label: 'Hors délai',    filters: { status: 'open', sla: 'breached' }, dot: 'bg-red-400' },
  { id: 'closed',      label: 'Fermés',        filters: { status: 'closed' } },
  { id: 'all',         label: 'Tous',          filters: {} },
];

// Completed with the custom statuses of the space on each render (syncStages)
export const STAGE_LABELS = { open: 'Ouvert', waiting: 'En attente', in_progress: 'En cours' };
export const STAGE_CLS = { open: 'text-sky-300', waiting: 'text-amber-300', in_progress: 'text-emerald-300' };
export function syncStages(stages) {
  for (const k of Object.keys(STAGE_LABELS)) if (!stages.some(s => s.key === k)) { delete STAGE_LABELS[k]; delete STAGE_CLS[k]; }
  for (const st of stages) { STAGE_LABELS[st.key] = st.label; STAGE_CLS[st.key] = (STAGE_COLOR_CLS[st.color] || STAGE_COLOR_CLS.slate).text; }
}
export const assigneeNames = t => (t.assignees || []).map(a => a.username).join(', ');

/* ── Quick-view tooltip (apparaît après 1.5s de survol, suit la souris) ── */
export const POPUP_W = 320;
export const POPUP_H = 380;

export const MSG_SOURCE_STYLE = {
  user:    { dot: 'bg-violet-400', label: 'text-violet-300' },
  reply:   { dot: 'bg-primary',    label: 'text-primary-light' },
  discord: { dot: 'bg-indigo-400', label: 'text-indigo-300' },
  note:    { dot: 'bg-amber-400',  label: 'text-amber-300' },
};

export function QuickView({ ticket, x, y, messages }) {
  const left = x + 20 + POPUP_W > window.innerWidth  ? x - POPUP_W - 12 : x + 20;
  const top  = y + 20 + POPUP_H > window.innerHeight ? y - POPUP_H - 8  : y + 20;

  return createPortal(
    <div
      className="fixed z-50 w-[320px] bg-surface-elevated border border-overlay/12 rounded-2xl p-5
                 shadow-[0_16px_60px_rgba(0,0,0,0.8)] animate-fade-in pointer-events-none"
      style={{ left, top }}
    >
      {/* Header */}
      <div className="flex items-start gap-3 mb-4">
        <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/20
                        flex items-center justify-center shrink-0">
          <FileText size={13} className="text-primary-light" />
        </div>
        <div className="min-w-0">
          <p className="text-[10px] text-ink-4 font-mono">Ticket #{ticket.id}</p>
          <p className="text-sm font-semibold text-ink-1 mt-0.5 truncate">
            {ticket.subject || <span className="italic text-ink-4">Sans sujet</span>}
          </p>
        </div>
      </div>

      {/* Meta */}
      <div className="space-y-0 text-xs">
        <div className="flex items-center justify-between py-1.5 border-b border-overlay/4">
          <span className="text-ink-4 flex items-center gap-1.5"><User size={10} /> Utilisateur</span>
          <span className="text-ink-2 font-medium">{ticket.owner_tag}</span>
        </div>
        <div className="flex items-center justify-between py-1.5 border-b border-overlay/4">
          <span className="text-ink-4">Ouvert ou fermé</span>
          <Badge label={ticket.status} variant={ticket.status} />
        </div>
        <div className="flex items-center justify-between py-1.5 border-b border-overlay/4">
          <span className="text-ink-4">Priorité</span>
          <span className="flex items-center gap-1.5 text-ink-2">
            <span className={`w-1.5 h-1.5 rounded-full ${PRIORITY_DOT[ticket.priority] || 'bg-ink-4'}`} />
            {PRIORITY_LABELS[ticket.priority] || ticket.priority}
          </span>
        </div>
        {ticket.status === 'open' && (
          <div className="flex items-center justify-between py-1.5 border-b border-overlay/4">
            <span className="text-ink-4">Statut</span>
            <span className={STAGE_CLS[ticket.stage] || 'text-ink-2'}>{STAGE_LABELS[ticket.stage] || '—'}</span>
          </div>
        )}
        {ticket.assignees?.length > 0 && (
          <div className="flex items-center justify-between gap-3 py-1.5 border-b border-overlay/4">
            <span className="text-ink-4 shrink-0">Attribué à</span>
            <span className="text-emerald-400 font-medium truncate">{assigneeNames(ticket)}</span>
          </div>
        )}
        <div className="flex items-center justify-between py-1.5">
          <span className="text-ink-4">Créé le</span>
          <span className="text-ink-3 tabular-nums">
            {fmtDate(ticket.created_at, { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>
      </div>

      {/* Last 2 messages */}
      <div className="mt-3 pt-3 border-t border-overlay/6">
        <p className="text-[10px] text-ink-4 uppercase tracking-wider font-semibold mb-2">
          Derniers messages
        </p>
        {!messages ? (
          <div className="space-y-2">
            {[0,1].map(i => (
              <div key={i} className="h-9 rounded-xl bg-surface shimmer" />
            ))}
          </div>
        ) : messages.length === 0 ? (
          <p className="text-[11px] text-ink-4 italic">Aucun message</p>
        ) : (
          <div className="space-y-2">
            {messages.map((m, i) => {
              const s = MSG_SOURCE_STYLE[m.source] || MSG_SOURCE_STYLE.reply;
              return (
                <div key={i} className="bg-surface/60 border border-overlay/5 rounded-xl px-3 py-2">
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${s.dot}`} />
                    <span className={`text-[10px] font-semibold truncate ${s.label}`}>
                      {m.author_tag || 'Système'}
                    </span>
                    <span className="text-[10px] text-ink-4 ml-auto shrink-0 tabular-nums">
                      {fmtDate(m.created_at, { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-[11px] text-ink-3 leading-snug line-clamp-2 wrap-break-word">
                    {m.content || <span className="italic text-ink-4">—</span>}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>

    </div>,
    document.body
  );
}

export const PRIORITY_DOT = {
  low:    'bg-sky-400',
  normal: 'bg-amber-400',
  urgent: 'bg-red-400',
};
export const PRIORITY_LABELS = { low: 'Faible', normal: 'Normal', urgent: 'Urgent' };

export function slaInfo(lastMessageAt, createdAt, status) {
  if (status !== 'open') return null;
  const base = lastMessageAt || createdAt;
  if (!base) return null;
  const hours = (Date.now() - new Date(base).getTime()) / 3600000;
  if (hours < 4)  return null;
  if (hours < 24) return { label: `${Math.floor(hours)}h`, cls: 'text-amber-400', icon: true };
  const days = Math.floor(hours / 24);
  return {
    label: `${days}j`,
    cls: days >= 3 ? 'text-red-400' : 'text-amber-400',
    urgent: days >= 3,
  };
}
