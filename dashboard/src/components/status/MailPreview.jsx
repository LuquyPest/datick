import React from 'react';
import { Mail } from 'lucide-react';
import { BOX } from './words';

// The e-mail as it will leave, and to how many people (v23.3). Nothing has been sent while it is on screen.
export default function MailPreview({ p, off = false }) {
  const none = !p.online ? 'La page est coupée : personne n\'est prévenu.' : off ? 'Personne n\'est prévenu.' : !p.subscribers ? 'Aucun abonné ne suit ces services.' : null;
  return (
    <div className="space-y-1.5">
      <h4 className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-ink-1"><Mail size={13} aria-hidden="true" className="text-ink-3" /><span>E-mail aux abonnés</span>{!none && <span className="font-normal text-ink-2">{`${p.subscribers} abonné(s) le recevront`}</span>}</h4>
      {none ? <p className="text-xs text-ink-3">{none}</p>
        : <div className={`${BOX} space-y-1 text-xs`}><p className="font-semibold text-ink-1 wrap-anywhere" translate="no">{p.mail.subject}</p><p className="text-ink-2 whitespace-pre-wrap wrap-anywhere" translate="no">{p.mail.text}</p></div>}
    </div>
  );
}
