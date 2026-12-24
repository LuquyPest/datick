import React from 'react';
import { PhoneIncoming, PhoneMissed, PhoneOutgoing, Voicemail } from 'lucide-react';

// The calls, in a list or alone (utils/telephony.js)
export const STATUS = { ringing: 'Sonne', answered: 'En communication', ended: 'Terminé', missed: 'Manqué', voicemail: 'Message vocal' };
export const DIRECTION = { in: 'Reçu', out: 'Émis' };
export const length = s => (s === null || s === undefined ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
export function CallIcon({ call, size = 15 }) {
  const I = call.status === 'voicemail' ? Voicemail : call.status === 'missed' ? PhoneMissed : call.direction === 'out' ? PhoneOutgoing : PhoneIncoming;
  return <I size={size} aria-hidden="true" className={`shrink-0 ${call.status === 'missed' || call.status === 'voicemail' ? 'text-amber-400' : 'text-ink-3'}`} />;
}
export const Who = ({ call }) => (call.name || call.phone ? <span translate="no">{call.name || call.phone}</span> : <span>Numéro masqué</span>);
export const Dial = ({ phone }) => phone && <a href={`tel:${phone}`} translate="no" className="tabular-nums whitespace-nowrap text-primary-light hover:underline">{phone}</a>;
