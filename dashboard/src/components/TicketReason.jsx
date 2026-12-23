import React from 'react';
import { AlertTriangle, Flame, Hourglass, MessageCircleWarning } from 'lucide-react';
import { fmtMinutes } from './SlaBadge';

// Why a ticket is high in the queue (utils/ticketQueue.js) — icon + text, never color alone
export default function TicketReason({ r }) {
  const map = {
    breached:       { icon: AlertTriangle,         cls: 'text-red-400',    text: `Hors délai (+${fmtMinutes(r.minutes)})` },
    warning:        { icon: Hourglass,             cls: 'text-amber-300',  text: `Délai : ${fmtMinutes(r.minutes)} restant(s)` },
    member_waiting: { icon: MessageCircleWarning,  cls: 'text-sky-300',    text: `Le membre attend depuis ${fmtMinutes(r.minutes)}` },
    urgent:         { icon: Flame,                 cls: 'text-red-300',    text: 'Urgent' },
  }[r.type];
  if (!map) return null;
  const Icon = map.icon;
  return <span className={`inline-flex items-center gap-1 text-[11px] font-medium ${map.cls}`}><Icon size={11} aria-hidden="true" />{map.text}</span>;
}
