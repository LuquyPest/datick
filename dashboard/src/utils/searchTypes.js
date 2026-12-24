import { BookOpen, Boxes, Building2, MessageSquare, Package, Ticket, Users } from 'lucide-react';

// v21.1: what the search finds (utils/globalSearch.js), for the palette and the search page: its name in the
// plural, its name on a line of the palette, its icon, where a line leads, its title and what goes beside it
export const SEARCH_TYPES = {
  tickets: { label: 'Tickets', icon: Ticket, to: x => `/tickets/${x.id}` },
  messages: { label: 'Messages', icon: MessageSquare, to: x => `/tickets/${x.id}${x.match ? `?note=${x.match.id}` : ''}` },
  contacts: { label: 'Contacts', kind: 'Contact', icon: Users, to: x => `/profils/${encodeURIComponent(x.id)}`, title: x => x.name || x.email || x.id, detail: x => [x.name && x.email, x.organization].filter(Boolean).join(' · ') },
  articles: { label: 'Articles', kind: 'Article', icon: BookOpen, to: x => `/faq/${x.id}`, title: x => x.question },
  organizations: { label: 'Organisations', kind: 'Organisation', icon: Building2, to: x => `/organisations/${x.id}`, title: x => x.name, detail: x => x.parent },
  assets: { label: 'Parc', kind: 'Parc', icon: Package, to: x => `/parc/${x.id}`, title: x => x.name, detail: x => [x.type, x.serial, x.location].filter(Boolean).join(' · ') },
  objects: { label: 'Objets', kind: 'Objet', icon: Boxes, to: x => `/objets/${x.id}`, title: x => x.name, detail: x => x.type },
};
export const searchable = q => q.length >= 2 || /^#?\d+$/.test(q);
export const countOf = g => `${g.total}${g.capped ? '+' : ''}`;
