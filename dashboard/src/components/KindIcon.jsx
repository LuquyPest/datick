import React from 'react';
import { Camera, Globe, Mail, MessageCircle, MessageSquareText, Phone, Send } from 'lucide-react';

// Ways a contact reached the support: identities of utils/contacts.js
export const KIND = {
  discord: { label: 'Discord', icon: MessageCircle },
  email:   { label: 'E-mail',  icon: Mail },
  web:     { label: 'Web',     icon: Globe },
  whatsapp: { label: 'WhatsApp', icon: Phone },
  messenger: { label: 'Messenger', icon: MessageCircle },
  instagram: { label: 'Instagram', icon: Camera },
  telegram: { label: 'Telegram', icon: Send },
  sms:     { label: 'SMS',     icon: MessageSquareText },
  phone:   { label: 'Téléphone', icon: Phone },
};
export default function KindIcon({ kind, size = 11 }) {
  const k = KIND[kind] || KIND.discord;
  const I = k.icon;
  return <I size={size} aria-label={k.label} className="text-ink-4 shrink-0" />;
}
