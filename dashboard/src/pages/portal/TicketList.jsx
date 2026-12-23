import React, { useEffect, useState } from 'react';
import { GuildIcon, fmt } from './shell';
import { Inbox, Loader2, Plus, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import PortalLegal, { usePortalHead } from '../../components/PortalLegal';
import { STR, memberLocale } from '../../i18n/member';
import SpaceSearch from './SpaceSearch';
import { StatusBadge } from './ticket';
import Todo from './Todo';
import api from '../../api';

// The tickets of the member, space by space (pages/MemberPortal.jsx)

// The contract of their organisation (v7): its balance, when the organisation shares its tickets
export function GuildContract({ guildId }) {
  const [c, setC] = useState(null);
  useEffect(() => { api.get(`/member/guilds/${guildId}/contract`).then(r => setC(r.data?.contract || null)).catch(() => setC(null)); }, [guildId]);
  if (!c) return null;
  const h = m => Math.round(m / 6) / 10;
  const text = c.kind === 'unlimited' ? STR.contractUnlimited
    : c.kind === 'hours' ? STR.contractHours.replace('{left}', h(c.remaining)).replace('{total}', h(c.quota))
      : STR.contractTickets.replace('{left}', c.remaining).replace('{total}', c.quota);
  return (
    <div className="rounded-xl border border-overlay/6 bg-surface-card px-3 py-2 text-xs text-ink-2">
      <span className="font-semibold text-ink-1">{STR.contractTitle}</span>{` · ${c.name} · ${text}`}{c.endsOn ? ` · ${STR.contractUntil.replace('{date}', new Date(`${c.endsOn}T12:00:00`).toLocaleDateString(memberLocale))}` : ''}
      {c.quota ? <div className="h-1.5 rounded-full bg-overlay/6 overflow-hidden mt-1.5" aria-hidden="true"><div className="h-full bg-primary" style={{ width: `${Math.min(100, c.percent || 0)}%` }} /></div> : null}
    </div>
  );
}

export function TicketList({ me }) {
  const [groups, setGroups] = useState(null);
  useEffect(() => { api.get('/member/tickets').then(r => setGroups(Array.isArray(r.data) ? r.data : [])).catch(() => setGroups([])); }, []);
  usePortalHead(groups?.length === 1 ? groups[0].guild : null, STR.title);
  if (!groups) return <div className="flex justify-center py-16"><Loader2 className="animate-spin text-ink-4" /></div>;
  if (!groups.length) return (
    <div className="space-y-6">
    <SpaceSearch />
    <Todo groups={groups} />
    <div className="text-center py-12 space-y-2">
      <Inbox size={28} className="mx-auto text-ink-4" />
      <p className="text-sm text-ink-2">{STR.none}</p>
      <p className="text-xs text-ink-4">{me?.email ? STR.noneHintWeb : STR.noneHint}</p>
      <Link to="/espace/nouveau" className="inline-flex items-center gap-1.5 mt-2 px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold"><Plus size={14} /> {STR.tabs.new}</Link>
    </div>
    </div>
  );
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-ink-1">{STR.title}</h1>
        <p className="text-sm text-ink-3 mt-0.5">{STR.subtitle}</p>
      </div>
      <Todo groups={groups} />
      <SpaceSearch />
      {groups.map(({ guild, tickets, orgTickets = [] }) => (
        <section key={guild.id} className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-1 border-l-4 pl-2" style={{ borderColor: guild.color || 'transparent' }}><GuildIcon guild={guild} />{guild.name}</h2>
          {orgTickets.length > 0 && <GuildContract guildId={guild.id} />}
          {[[STR.list.open, tickets.filter(t => t.status !== 'closed')], [STR.list.closed, tickets.filter(t => t.status === 'closed')]].map(([title, list]) => list.length > 0 && (
            <div key={title} className="space-y-2">
              <h3 className="text-xs font-semibold text-ink-3 pt-1">{title.replace('{n}', list.length)}</h3>
              <ul className="space-y-2">
                {list.map(t => (
                  <li key={t.id}>
                    <Link to={`/espace/${guild.id}/${t.id}`}
                      className="block bg-surface-card border border-overlay/6 rounded-2xl p-4 hover:border-overlay/12 transition-colors">
                      <div className="flex flex-wrap items-start gap-3">
                        <div className="min-w-0 flex-1 basis-40">
                          <p className="text-sm font-medium text-ink-1 truncate">
                            <span className="font-mono text-ink-4 mr-1.5">#{t.id}</span>{t.subject || '—'}
                          </p>
                          <p className="text-[11px] text-ink-4 mt-1">
                            {STR.opened} {fmt(t.created_at)}{t.closed_at ? ` · ${STR.closed} ${fmt(t.closed_at)}` : ''}
                            {t.participant && <span className="ml-1.5 inline-flex items-center gap-1"><Users size={10} />{STR.participant}</span>}
                          </p>
                        </div>
                        <StatusBadge ticket={t} />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {/* The tickets of their organisation (v5.3), read only */}
          {orgTickets.length > 0 && (
            <div className="space-y-2 pt-2">
              <h3 className="text-xs font-semibold text-ink-3">{STR.orgTitle}</h3>
              <ul className="space-y-2">
                {orgTickets.map(t => (
                  <li key={t.id}>
                    <Link to={`/espace/${guild.id}/${t.id}`} className="block bg-surface-card border border-overlay/6 rounded-2xl p-4 hover:border-overlay/12 transition-colors">
                      <div className="flex flex-wrap items-start gap-3">
                        <div className="min-w-0 flex-1 basis-40">
                          <p className="text-sm font-medium text-ink-1 truncate"><span className="font-mono text-ink-4 mr-1.5">#{t.id}</span>{t.subject || '—'}</p>
                          <p className="text-[11px] text-ink-4 mt-1">{STR.orgBy.replace('{name}', t.requester || '—')} · {STR.opened} {fmt(t.created_at)}</p>
                        </div>
                        <StatusBadge ticket={t} />
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <PortalLegal guild={guild} className="pt-1" />
        </section>
      ))}
    </div>
  );
}
