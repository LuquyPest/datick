// v12.1: tickets open side by side, like windows (pages/TicketWorkspace.jsx). The first one is the
// ticket of the address (/tickets/12), the others follow in « avec » (/tickets/12?avec=15,18):
// a reload or a shared link finds the same windows. 4 windows at most.
export const MAX_PANES = 4;
export const TICKET_DRAG_TYPE = 'text/x-datick-ticket';

export function panesOf(routeId, search) {
  const main = Number(routeId) || 0;
  const others = String(new URLSearchParams(search).get('avec') || '').split(',').map(Number)
    .filter(n => Number.isInteger(n) && n > 0 && n !== main);
  return [main, ...new Set(others)].filter(Boolean).slice(0, MAX_PANES);
}

// The address of a list of windows (the other parameters of the address stay)
export function panesUrl(list, search = '') {
  const [main, ...rest] = list;
  if (!main) return '/tickets';
  const q = new URLSearchParams(search);
  q.delete('onglet');
  if (rest.length) q.set('avec', rest.join(',')); else q.delete('avec');
  const qs = q.toString().replace(/%2C/g, ',');
  return `/tickets/${main}${qs ? `?${qs}` : ''}`;
}

// A ticket dragged from the tab bar: the windows show where it can be dropped
export const announceDrag = on => window.dispatchEvent(new CustomEvent('datick:ticket-drag', { detail: on }));

// Put a ticket next to another window (after it); with 4 windows already, it takes that window's place
export function placeNextTo(list, target, id) {
  const without = list.filter(x => x !== id);
  const i = without.indexOf(target);
  const at = i === -1 ? without.length : i + 1;
  if (without.length >= MAX_PANES) return without.map(x => (x === target ? id : x));
  return [...without.slice(0, at), id, ...without.slice(at)];
}
