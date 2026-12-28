import React, { memo, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRightLeft, Building2, Clock, MessageSquare, Users, UsersRound } from 'lucide-react';
import { Popover } from '../../components/FilterChips';
import SlaBadge from '../../components/SlaBadge';
import { fmtDate, fmtSpan } from '../../utils/format';
import { PRIO } from './display';

const LINE = 'flex items-center gap-1 text-[10px] text-ink-3 min-w-0';
const Named = ({ icon: Icon, children }) => <span className={LINE}><Icon size={10} className="shrink-0" aria-hidden="true" /><span translate="no" className="truncate">{children}</span></span>;
const Since = ({ icon: Icon, word, at }) => <span className={LINE} title={fmtDate(at)}><Icon size={10} className="shrink-0" aria-hidden="true" /><span>{word}</span> <span className="tabular-nums">{fmtSpan(Date.now() - new Date(at))}</span></span>;

// Where a ticket can go (keyboard, phone): its column, then its line. What the workflow refuses says why
function MoveMenu({ sections, ask, close, onMove }) {
  const [no, setNo] = useState(null);
  useEffect(() => { let live = true; ask().then(r => { if (live) setNo(r); }); return () => { live = false; }; }, [ask]);
  return (
    <div className="max-h-72 overflow-y-auto">
      {sections.map(s => (
        <div key={s.axis} role="group" aria-label={s.label}>
          <p className="px-2.5 py-1.5 text-xs text-ink-3">{s.label}</p>
          {s.targets.map(t => {
            const why = s.axis === 'col' ? no?.[t.key] : null;
            return (
              <button key={t.key} type="button" aria-disabled={!!why} onClick={() => { if (!why) { close(); onMove(s.axis, t.key); } }} className={`w-full text-left px-2.5 py-2 rounded-lg text-xs ${why ? 'text-ink-3 cursor-not-allowed' : 'text-ink-1 hover:bg-overlay/6'}`}>
                <span className="wrap-anywhere" translate={t.named ? 'no' : undefined}>{t.label}</span>{why && <span className="block text-[11px] text-ink-3">{why}</span>}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// act: what the board does, the same object from one drawing to the next: a card is drawn again only when it changes
function Card({ ticket, row, col, cards, movable, act }) {
  const shows = k => cards.includes(k), { teams, orgs } = act.names(), org = orgs.get(ticket.organization_id), team = teams.get(ticket.team_id);
  return (
    <article draggable={movable} onDragStart={movable ? e => act.start(e, ticket, { row, col }) : undefined} onDragEnd={movable ? act.end : undefined}
      className={`relative bg-surface border border-overlay/6 rounded-xl transition-all hover:border-overlay/12 hover:bg-surface-hover hover:shadow-card-hover group ${movable ? 'cursor-grab active:cursor-grabbing' : ''}`}>
      <Link to={`/tickets/${ticket.id}`} draggable={false} data-card={`${row === null ? '' : `${row}|`}${col}:${ticket.id}`} className="block p-3 space-y-2 rounded-xl">
        <span className="flex items-center gap-2 pr-7">
          <span className="text-xs text-ink-4 font-mono tabular-nums">#{ticket.id}</span>
          {shows('priority') && <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${(PRIO[ticket.priority] || PRIO.normal).cls}`}>{PRIO[ticket.priority]?.label || ticket.priority}</span>}
        </span>
        <span translate="no" className="block text-sm font-semibold text-ink-2 group-hover:text-ink-1 leading-snug transition-colors wrap-anywhere">{ticket.owner_tag}</span>
        {shows('subject') && ticket.subject && <span translate="no" className="block text-xs text-ink-3 truncate">{ticket.subject}</span>}
        {shows('people') && ticket.assignees?.length > 0 && <Named icon={Users}>{ticket.assignees.map(a => a.username).join(', ')}</Named>}
        {shows('team') && team && <Named icon={UsersRound}>{team}</Named>}
        {shows('organization') && org && <Named icon={Building2}>{org}</Named>}
        {shows('tags') && ticket.tags?.length > 0 && <span className="flex flex-wrap gap-1" translate="no">{ticket.tags.slice(0, 4).map(t => <span key={t.id} className="max-w-full truncate rounded-md bg-overlay/6 px-1.5 py-0.5 text-[10px] text-ink-2">{t.name}</span>)}{ticket.tags.length > 4 && <span className="text-[10px] text-ink-3">+{ticket.tags.length - 4}</span>}</span>}
        {shows('since') && ticket.since && <Since icon={Clock} word={ticket.status === 'closed' ? 'Fermé depuis' : 'Ici depuis'} at={ticket.since} />}
        {shows('last') && ticket.last_message_at && <Since icon={MessageSquare} word="Dernier message il y a" at={ticket.last_message_at} />}
        {shows('sla') && <SlaBadge sla={ticket.sla} />}
      </Link>
      {movable && <div className="absolute top-2 right-2"><Popover label={`Déplacer le ticket #${ticket.id}`} buttonLabel={`Déplacer le ticket #${ticket.id}`} button={<ArrowRightLeft size={13} aria-hidden="true" />} className="tap p-1 rounded-md text-ink-4 hover:text-ink-1 hover:bg-overlay/6">
        {close => <MoveMenu sections={act.sections({ row, col })} ask={act.refusals(ticket)} close={close} onMove={(axis, key) => act.move(ticket, { row, col }, axis === 'col' ? { row, col: key } : { row: key, col }, true)} />}
      </Popover></div>}
    </article>
  );
}
export default memo(Card);
