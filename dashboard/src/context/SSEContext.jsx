import React, { createContext, useContext, useEffect, useRef, useState } from 'react';

const SSEContext = createContext(null);
export const useSSECtx = () => useContext(SSEContext);

const KNOWN_TYPES = [
  'ticket', 'new_ticket', 'note',
  'participant_add', 'participant_remove', 'connected', 'assigned', 'mention', 'typing', 'low_rating', 'reminder', 'availability',
  'note_update', 'presence', 'procedure', 'followed', 'stages', 'approval',
  'secret', // v12 (ROADMAP 4.10): a secret of a ticket was opened, received or erased
  'side', // v14.3: a conversation with a third party moved (utils/sideConversations.js)
  'chat', // v23.2: a live chat of the site starts, moves, is read, ends (utils/liveChat.js)
  'call', // v13: a phone call rings, is answered, ends (utils/telephony.js)
  'resync', // v12: events were missed and are no longer kept: reload the data
  'notif_sync', // v12 (ROADMAP 3.4): notifications read or removed in another tab
];

export function SSEProvider({ children }) {
  const [status, setStatus] = useState('connecting');
  const busRef = useRef(new EventTarget());

  useEffect(() => {
    let es = null;
    let retryTimer = null;
    let alive = true;
    // v12: the last event seen, sent back when a new stream opens, and the recent ids (an event
    // replayed and also received live is handled once; one arriving late is still handled)
    let lastId = null;
    const seen = new Set();

    function connect() {
      if (!alive) return;
      setStatus('connecting');
      es = new EventSource(lastId !== null ? `/api/events?lastEventId=${lastId}` : '/api/events');

      es.onopen = () => setStatus('connected');
      es.onerror = () => {
        setStatus('error');
        es.close();
        if (alive) retryTimer = setTimeout(connect, 5000);
      };

      KNOWN_TYPES.forEach(type => {
        es.addEventListener(type, (e) => {
          const id = Number(e.lastEventId);
          if (e.lastEventId && Number.isInteger(id)) {
            if (seen.has(id)) return;
            seen.add(id);
            if (seen.size > 1000) seen.delete(seen.values().next().value);
            if (lastId === null || id > lastId) lastId = id;
          }
          try {
            const detail = JSON.parse(e.data);
            busRef.current.dispatchEvent(new CustomEvent(type, { detail }));
          } catch {}
        });
      });
    }

    connect();

    return () => {
      alive = false;
      clearTimeout(retryTimer);
      if (es) es.close();
    };
  }, []);

  return (
    <SSEContext.Provider value={{ status, bus: busRef }}>
      {children}
    </SSEContext.Provider>
  );
}
