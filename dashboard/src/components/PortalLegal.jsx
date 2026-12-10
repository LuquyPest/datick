import React, { useEffect } from 'react';
import { ExternalLink } from 'lucide-react';
import { STR } from '../i18n/member';

// Portal of a space (v12, utils/portalBranding.js): its links, terms of use and privacy policy, in
// the member space and the public knowledge base. The texts are the space's own (or its
// organisation's): never translated, rendered as plain text; addresses are https only (checked by
// the server, and again here before becoming a link).
const httpsUrl = u => (typeof u === 'string' && /^https:\/\/[^\s]+$/i.test(u) ? u : null);

function OutLink({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-ink-2 underline hover:text-ink-1">
      {children}<ExternalLink size={11} aria-hidden="true" /><span className="sr-only">{STR.portalOpensNew}</span>
    </a>
  );
}

function Legal({ label, doc }) {
  if (!doc) return null;
  const url = httpsUrl(doc.url);
  if (url) return <OutLink href={url}>{label}</OutLink>;
  if (typeof doc.text !== 'string' || !doc.text) return null;
  return (
    <details className="basis-full text-xs">
      <summary className="cursor-pointer text-ink-2 underline hover:text-ink-1 w-fit">{label}</summary>
      <div translate="no" className="mt-2 max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-overlay/6 bg-surface-card p-3 text-ink-2">{doc.text}</div>
    </details>
  );
}

// Links and legal notices of a space; nothing when the space set none
export default function PortalLegal({ guild, className = '' }) {
  const links = (Array.isArray(guild?.links) ? guild.links : []).filter(l => l && typeof l.label === 'string' && httpsUrl(l.url));
  const terms = guild?.terms && typeof guild.terms === 'object' ? guild.terms : null;
  const privacy = guild?.privacy && typeof guild.privacy === 'object' ? guild.privacy : null;
  if (!links.length && !terms && !privacy) return null;
  return (
    <nav aria-label={STR.portalLinks} className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${className}`}>
      {links.map((l, i) => <OutLink key={i} href={l.url}><span translate="no">{l.label}</span></OutLink>)}
      <Legal label={STR.portalTerms} doc={terms} />
      <Legal label={STR.portalPrivacy} doc={privacy} />
    </nav>
  );
}

// Tab title and icon of the page while it shows one space (restored when it leaves)
export function usePortalHead(guild, title) {
  const name = guild?.name || '';
  const favicon = typeof guild?.favicon === 'string' && guild.favicon.startsWith('data:image/') ? guild.favicon : null;
  useEffect(() => {
    if (!name) return undefined;
    const prevTitle = document.title;
    document.title = title ? `${title} · ${name}` : name;
    const link = document.querySelector('link[rel="icon"]');
    const prevHref = link?.getAttribute('href');
    if (link && favicon) link.setAttribute('href', favicon);
    return () => {
      document.title = prevTitle;
      if (link && favicon && prevHref) link.setAttribute('href', prevHref);
    };
  }, [name, favicon, title]);
}
