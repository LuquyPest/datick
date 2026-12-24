import React from 'react';
import { Link } from 'react-router-dom';
import Badge from '../Badge';
import { Highlight, SOURCE_LABEL } from '../MessageSearch';
import { fmtDate } from '../../utils/format';
import { SEARCH_TYPES } from '../../utils/searchTypes';

const Mark = ({ text, terms }) => <span translate="no"><Highlight text={String(text)} terms={terms} /></span>;

function TicketLine({ x, terms }) {
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-40 flex-1 text-sm text-ink-1 wrap-anywhere"><span className="text-ink-3 tabular-nums">{`#${x.id}`}</span> {x.subject ? <Mark text={x.subject} terms={terms} /> : <span>Sans sujet</span>}</span>
        {x.priority && x.priority !== 'normal' && <Badge label={x.priority} variant={x.priority} />}<Badge label={x.status} variant={x.status} />
      </span>
      <span className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-ink-3 wrap-anywhere"><Mark text={x.owner} terms={terms} />{x.at && <time>{fmtDate(x.at, { dateStyle: 'short' })}</time>}
        {x.field && <span className="text-ink-2"><span translate="no">{x.field.label}</span> : <Mark text={x.field.value} terms={terms} /></span>}</span>
      {x.match && (
        <span className="mt-1.5 block border-l-2 border-overlay/10 pl-2.5">
          <span className="block text-sm text-ink-2 wrap-anywhere"><Mark text={x.match.snippet} terms={terms} /></span>
          <span className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-ink-3"><span>{SOURCE_LABEL[x.match.source] || x.match.source}</span><span translate="no">{x.match.author_tag}</span><time>{fmtDate(x.match.created_at, { dateStyle: 'short', timeStyle: 'short' })}</time>{x.hits > 1 && <span>{`${x.hits} messages correspondent`}</span>}</span>
        </span>
      )}
    </>
  );
}

function OtherLine({ type, x, terms }) {
  const T = SEARCH_TYPES[type], detail = T.detail?.(x);
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-2"><span className="min-w-40 flex-1 text-sm text-ink-1 wrap-anywhere"><Mark text={T.title(x)} terms={terms} /></span>
        {type === 'contacts' && <span className="text-[11px] text-ink-3">{`${x.tickets} ticket(s), dont ${x.open} ouvert(s)`}</span>}
        {type === 'articles' && !x.published && <span className="rounded-md border border-overlay/10 px-1.5 py-0.5 text-[11px] text-ink-2">Non publié</span>}
      </span>
      {(detail || x.category) && <span className="mt-0.5 block text-[11px] text-ink-3 wrap-anywhere"><Mark text={detail || x.category} terms={terms} /></span>}
      {x.excerpt && <span className="mt-1 block text-xs text-ink-2 wrap-anywhere"><Mark text={x.excerpt} terms={terms} /></span>}
    </>
  );
}

// One result. onOpen: the search is worth keeping, it led somewhere
export default function Hit({ type, x, terms, onOpen }) {
  const T = SEARCH_TYPES[type], Icon = T.icon;
  return (
    <li className="flex flex-wrap items-start gap-1">
      <Link data-hit to={T.to(x)} onClick={onOpen} className="flex min-w-0 grow basis-56 items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-overlay/4 focus-visible:bg-overlay/4">
        <Icon size={15} className="mt-0.5 shrink-0 text-ink-3" aria-hidden="true" />
        <span className="min-w-0 flex-1">{type === 'tickets' || type === 'messages' ? <TicketLine x={x} terms={terms} /> : <OtherLine type={type} x={x} terms={terms} />}</span>
      </Link>
      {type === 'organizations' && <Link to={`/tickets?organization=${x.id}`} onClick={onOpen} className="shrink-0 self-center rounded-lg px-2 py-1.5 text-xs text-primary-light hover:underline">Ses tickets</Link>}
    </li>
  );
}
