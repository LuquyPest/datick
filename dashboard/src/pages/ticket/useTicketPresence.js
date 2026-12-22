import { useEffect, useState } from 'react';
import api from '../../api';

// Who else has the ticket open, who is writing
export default function useTicketPresence({ user, ticketId }) {
  // Colleagues writing in this ticket right now: userId -> { username, mode, at }
  const [typers, setTypers] = useState({});
  useEffect(() => {
    const t = setInterval(() => setTypers(prev => {
      const fresh = Object.fromEntries(Object.entries(prev).filter(([, v]) => Date.now() - v.at < 8000));
      return Object.keys(fresh).length === Object.keys(prev).length ? prev : fresh;
    }), 2000);
    return () => clearInterval(t);
  }, []);

  // Presence: heartbeat every 20 s while the page is open, departure signal when leaving
  const [viewers, setViewers] = useState([]);
  useEffect(() => {
    if (!ticketId) return;
    let alive = true;
    const beat = () => api.post(`/tickets/${ticketId}/presence`).then(r => { if (alive) setViewers(Array.isArray(r.data?.viewers) ? r.data.viewers : []); }).catch(() => {});
    // keepalive: still delivered while the tab closes (custom header kept, unlike sendBeacon)
    const leave = () => fetch(`/api/tickets/${ticketId}/presence`, {
      method: 'POST', keepalive: true, credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ leave: true }),
    }).catch(() => {});
    beat();
    const t = setInterval(beat, 20000);
    window.addEventListener('pagehide', leave);
    return () => { alive = false; clearInterval(t); window.removeEventListener('pagehide', leave); leave(); setViewers([]); };
  }, [ticketId]);
  const otherViewers = viewers.filter(v => v.userId !== user?.id);

  return { typers, setTypers, setViewers, otherViewers };
}
