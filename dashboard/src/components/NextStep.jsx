import React from 'react';
import { CircleCheck, Hourglass, Reply, UserRound } from 'lucide-react';
import { fmtMinutes } from './SlaBadge';
import { fmtDate } from '../utils/format';

// v20: what is expected on a ticket (utils/ticketNext.js), said the same way in the list, « Ma file »,
// the team inbox and the ticket page
const ago = d => fmtMinutes(Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 60000)));
export const isOurs = next => next?.type === 'reply' || next?.type === 'first';
export function nextText(next) {
  if (next.type === 'reply') return `Attend notre réponse depuis ${ago(next.since)}`;
  if (next.type === 'first') return `Attend une première réponse depuis ${ago(next.since)}`;
  if (next.type === 'requester') return `On attend le demandeur depuis ${ago(next.since)}`;
  if (next.type === 'snoozed') return `Mis en attente jusqu'au ${fmtDate(next.since, { dateStyle: 'medium', timeStyle: 'short' })}`;
  return 'Résolu : le demandeur doit confirmer';
}
const ICONS = { reply: Reply, first: Reply, requester: UserRound, snoozed: Hourglass, confirm: CircleCheck };

export default function NextStep({ next, className = 'text-[11px]' }) {
  const Icon = next && ICONS[next.type];
  if (!Icon) return null;
  return <span data-next={next.type} className={`inline-flex items-center gap-1 ${isOurs(next) ? 'font-semibold text-sky-300' : 'text-ink-3'} ${className}`}><Icon size={11} className="shrink-0" aria-hidden="true" /><span>{nextText(next)}</span></span>;
}
