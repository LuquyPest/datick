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

// The same on the open ticket, from the messages on the screen: right after an answer leaves or arrives,
// without reading the ticket again. « next » (the server's) counts when no message says more
const TALK = new Set(['user', 'reply', 'scheduled']);
export function nextOf(ticket, notes) {
  if (!ticket || ticket.status !== 'open') return null;
  if (ticket.snoozed_until) return { type: 'snoozed', since: ticket.snoozed_until };
  const talk = notes.filter(n => TALK.has(n.source)), last = talk.at(-1);
  if (last?.source === 'user') return { type: talk.some(n => n.source !== 'user') ? 'reply' : 'first', since: last.created_at };
  if (ticket.resolved_at) return { type: 'confirm', since: ticket.resolved_at };
  return last ? { type: 'requester', since: last.created_at } : ticket.next || null;
}

export default function NextStep({ next, className = 'text-[11px]' }) {
  const Icon = next && ICONS[next.type];
  if (!Icon) return null;
  return <span data-next={next.type} className={`inline-flex items-center gap-1 ${isOurs(next) ? 'font-semibold text-sky-300' : 'text-ink-3'} ${className}`}><Icon size={11} className="shrink-0" aria-hidden="true" /><span>{nextText(next)}</span></span>;
}
