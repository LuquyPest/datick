import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import TicketDetail from '../pages/TicketDetail';
import Splitter from './Splitter';
import useDialog from '../hooks/useDialog';
import { updateDisplayPrefs, useDisplayPrefs } from '../utils/displayPrefs';

// v20: a ticket opened beside a list, without leaving it (tickets, « Ma file », team inbox). On a wide
// screen the list keeps its place on the left (its share is kept on the account); on a smaller one the
// ticket slides over it. « Afficher seul » opens its page.
//   <SplitList openId={id} onClose={…}>the list</SplitList>
const WIDE = '(min-width: 1280px)';
export function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia?.(WIDE).matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.(WIDE);
    if (!mq) return undefined;
    const on = e => setWide(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

function Over({ id, onClose, children }) {
  const ref = useDialog(onClose);
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section ref={ref} data-ticket-preview aria-label={`Ticket #${id}`} className="flex w-full max-w-3xl h-dvh bg-base border-l border-overlay/8">{children}</section>
    </div>
  );
}

export default function SplitList({ openId, onClose, children }) {
  const wide = useWide(), navigate = useNavigate(), box = useRef(null);
  const saved = useDisplayPrefs().panels?.ticketList || 46;
  const [pct, setPct] = useState(saved);
  useEffect(() => { setPct(saved); }, [saved]);
  const beside = wide && !!openId;
  const ticket = openId && <TicketDetail key={openId} embeddedId={openId} onClose={onClose} onMaximize={() => navigate(`/tickets/${openId}`)} />;
  return (
    <div ref={box} className={beside ? 'flex items-start' : ''}>
      <div data-list-pane style={beside ? { width: `${pct}%` } : undefined} className={`min-w-0 ${beside ? 'shrink-0 overflow-x-auto' : ''}`}>{children}</div>
      {beside && (
        <Splitter label="Largeur de la liste" value={pct} min={20} max={75} step={2} defaultValue={46}
          toValue={(dx, v) => v + (dx / (box.current?.clientWidth || window.innerWidth)) * 100}
          onChange={setPct} onCommit={p => updateDisplayPrefs({ panels: { ticketList: p } }).catch(() => {})} className="sticky top-0 h-screen" />
      )}
      {beside && <section data-ticket-preview aria-label={`Ticket #${openId}`} className="flex-1 min-w-0 sticky top-0 h-screen overflow-y-auto border-l border-overlay/6">{ticket}</section>}
      {!wide && openId && <Over id={openId} onClose={onClose}>{ticket}</Over>}
    </div>
  );
}
