import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import api from '../api';
import { STR } from '../i18n/member';
import { Shell } from './portal/shell';
import { TicketView } from './portal/ticket';

// One request followed by its link (v14.9, /suivi/<space>/<ticket>#<secret>, utils/followLinks.js):
// no sign-in, and nothing but this ticket. The secret is taken off the address bar at once.
export default function FollowTicket() {
  const { guildId, ticketId } = useParams();
  const [secret] = useState(() => window.location.hash.slice(1));
  const [state, setState] = useState(null); // null: checking, true, or what is wrong
  useEffect(() => {
    let gone = false;
    if (secret) window.history.replaceState(window.history.state, '', window.location.pathname);
    // Without the secret (page loaded again): the session may still hold it
    const asked = secret ? api.post('/member/follow', { guildId, ticketId: Number(ticketId), secret }) : api.get(`/member/tickets/${guildId}/${ticketId}`);
    asked.then(() => { if (!gone) setState(true); }).catch(err => { if (!gone) setState((secret && err.response?.data?.error) || STR.follow.invalid); });
    return () => { gone = true; };
  }, [guildId, ticketId, secret]);
  return (
    <Shell me={null}>
      {state === null ? <div className="flex justify-center py-16"><Loader2 className="animate-spin text-ink-4" /></div>
        : state === true ? <TicketView guildId={guildId} ticketId={ticketId} me={{ email: true }} followed />
          : <div className="py-16 text-center space-y-2"><p role="alert" className="text-sm text-ink-1">{state}</p><p className="text-sm text-ink-3">{STR.follow.invalidHint}</p><Link to="/espace" className="text-sm text-primary-light underline">{STR.follow.signIn}</Link></div>}
    </Shell>
  );
}
