import React from 'react';
import { Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { STR } from '../../i18n/member';
import { StatusBadge, stepsOf } from './ticket';
import { fmt } from './shell';

// A request in a list of the member space (v20.1): what it is about, where it stands, its latest news.

const N = STR.news;
export const newsOf = (t, org) => (t.last ? (t.last.from === 'support' ? N.support : org ? N.requester : N.client).replace('{date}', fmt(t.last.at)) : t.status === 'open' ? N.none : null);

// The steps as a line; the words are in the badge beside it
function Steps({ ticket }) {
  const p = ticket.status === 'open' && stepsOf(ticket);
  if (!p) return null;
  return <span className="flex gap-1 mt-2 max-w-48" aria-hidden="true">{p.steps.map((k, i) => <span key={k} className={`h-1 flex-1 rounded-full ${i < p.now ? 'bg-emerald-600' : i === p.now ? 'bg-primary' : 'bg-overlay/10'}`} />)}</span>;
}

// by: who opened it, for the tickets of the organisation
export function TicketRow({ guildId, t, by, fresh = false }) {
  const news = newsOf(t, by !== undefined);
  return (
    <Link to={`/espace/${guildId}/${t.id}`} className={`block bg-surface-card border rounded-2xl p-4 transition-colors ${fresh ? 'border-primary/50' : 'border-overlay/6 hover:border-overlay/12'}`}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-40">
          <p className="text-sm font-medium text-ink-1 truncate"><span className="font-mono text-ink-4 mr-1.5">#{t.id}</span>{t.subject || '—'}</p>
          {news && <p className={`text-xs mt-1 ${fresh ? 'text-ink-1 font-medium' : 'text-ink-2'}`}>{news}</p>}
          <p className="text-[11px] text-ink-4 mt-0.5">
            {by !== undefined && `${STR.orgBy.replace('{name}', by || '—')} · `}{STR.opened} {fmt(t.created_at || t.createdAt)}{t.closed_at || t.closedAt ? ` · ${STR.closed} ${fmt(t.closed_at || t.closedAt)}` : ''}
            {t.participant && <span className="ml-1.5 inline-flex items-center gap-1"><Users size={10} aria-hidden="true" />{STR.participant}</span>}
          </p>
          <Steps ticket={t} />
        </div>
        <span className="flex flex-wrap items-center gap-1.5">
          {fresh && <span className="px-2 py-0.5 rounded-md bg-primary text-white text-[11px] font-semibold">{N.fresh}</span>}
          <StatusBadge ticket={t} />
        </span>
      </div>
    </Link>
  );
}
