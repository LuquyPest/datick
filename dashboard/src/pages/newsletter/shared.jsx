import React from 'react';
import { PILL } from '../../components/sla/shared';
import DiscordPreview from '../../components/DiscordPreview';
import { translateText } from '../../i18n';

// The messages to the team (v21.3, utils/newsletters.js)
export const HEADING = 'Message de la direction'; // what stands for a subject: written as is on Discord
export const MAX = 2000;
export const contentOf = m => `📢 **${m.subject?.trim() || HEADING}**\n\n${m.message.trim()}`;
export const titleOf = m => m.subject || translateText('Sans sujet');
export const STATUS = {
  scheduled: ['Programmé', 'bg-primary/10 text-primary-light'], sending: ['En cours d\'envoi', 'bg-amber-500/10 text-amber-400'],
  done: ['Envoyé', 'bg-emerald-500/10 text-emerald-400'], cancelled: ['Annulé', 'bg-overlay/6 text-ink-3'],
};
export const PERSON = {
  sent: ['Envoyé', 'text-emerald-400'], failed: ['Échec', 'text-red-400'], unsure: ['Incertain', 'text-amber-400'], waiting: ['En attente', 'text-ink-3'], sending: ['En cours', 'text-ink-3'], skipped: ['Pas envoyé', 'text-ink-3'],
};
export const WHY = {
  'no-discord': 'Son compte n\'a pas Discord.', closed: 'Ses messages privés sont fermés sur Discord.', unknown: 'Discord ne trouve plus ce compte.', other: 'Discord n\'a pas remis le message.',
};
export const State = ({ m }) => <span className={`${PILL} ${STATUS[m.status]?.[1] || ''}`}>{STATUS[m.status]?.[0] || m.status}</span>;
export function Bubble({ message }) {
  return (
    <div className="rounded-2xl border border-overlay/6 bg-surface-card p-4 flex items-start gap-3">
      <span aria-hidden="true" className="w-9 h-9 shrink-0 rounded-full bg-primary/15 text-primary-light flex items-center justify-center text-xs font-bold">B</span>
      <div className="min-w-0 flex-1 text-sm text-ink-1 wrap-anywhere">
        {message.message.trim() ? <div translate="no"><DiscordPreview text={contentOf(message)} /></div> : <p className="italic text-ink-3">Ton message apparaîtra ici</p>}
      </div>
    </div>
  );
}
