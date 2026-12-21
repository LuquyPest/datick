import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import TicketDetail from './TicketDetail';
import { panesOf, panesUrl, placeNextTo, TICKET_DRAG_TYPE, MAX_PANES } from '../utils/ticketPanes';

// v12.1: one ticket, or up to four side by side like windows. A tab of the tab bar dragged onto a
// window opens its ticket next to it (in its place when there are four already); each window can
// be closed or shown alone. Without dragging: « Ouvrir à côté » on a tab (WCAG 2.5.7).
const GRID = { 1: '', 2: 'lg:grid-cols-2', 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-2 lg:grid-rows-2' };

function DropZone({ full, onDrop }) {
  const [over, setOver] = useState(false);
  return (
    <div onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); const id = Number(e.dataTransfer.getData(TICKET_DRAG_TYPE)); if (id) onDrop(id); }}
      className={`absolute inset-0 z-50 hidden lg:flex items-center justify-center p-6 border-2 border-dashed rounded-xl transition-colors
                  ${over ? 'bg-primary/15 border-primary' : 'bg-base/40 border-primary/40'}`}>
      <span className="rounded-lg bg-surface-card border border-overlay/10 px-4 py-2 text-sm font-medium text-ink-1 shadow-card">
        {full ? 'Déposer ici pour remplacer cette fenêtre' : 'Déposer ici pour ouvrir à côté'}
      </span>
    </div>
  );
}

export default function TicketWorkspace() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const panes = panesOf(id, location.search);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const on = e => setDragging(!!e.detail);
    window.addEventListener('datick:ticket-drag', on);
    return () => window.removeEventListener('datick:ticket-drag', on);
  }, []);

  const go = list => navigate(panesUrl(list, location.search));
  const drop = target => dropped => { setDragging(false); go(placeNextTo(panes, target, dropped)); };

  if (panes.length <= 1) {
    return (
      <div className="relative flex flex-1 min-h-0 min-w-0">
        <TicketDetail key={panes[0]} />
        {dragging && <DropZone full={false} onDrop={drop(panes[0])} />}
      </div>
    );
  }
  return (
    <div className={`grid flex-1 min-h-0 min-w-0 gap-px bg-overlay/8 ${GRID[panes.length]}`}>
      {panes.map((p, i) => (
        <section key={p} data-pane={p} aria-label={`Ticket #${p}`}
          className={`relative min-h-0 min-w-0 bg-base flex ${i > 0 ? 'hidden lg:flex' : ''}`}>
          <TicketDetail embeddedId={p} pane onClose={() => go(panes.filter(x => x !== p))} onMaximize={() => go([p])} />
          {dragging && <DropZone full={panes.length >= MAX_PANES} onDrop={drop(p)} />}
        </section>
      ))}
    </div>
  );
}
