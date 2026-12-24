import React, { useEffect, useState } from 'react';
import { GuildIcon, INPUT } from './shell';
import { Inbox, Loader2, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import PortalLegal, { usePortalHead } from '../../components/PortalLegal';
import { STR, memberLocale } from '../../i18n/member';
import SpaceSearch from './SpaceSearch';
import { TicketRow } from './TicketRow';
import { isFresh, seenNow } from './seen';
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

// The finished ones wait behind a button past a few
const SHOWN = 5, SEARCH_FROM = 6;
const plain = v => String(v || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
function Group({ title, list, guild, seen, fold = false, org = false }) {
  const [all, setAll] = useState(false);
  if (!list.length) return null;
  const shown = fold && !all && list.length > SHOWN + 1 ? list.slice(0, SHOWN) : list;
  return (
    <div className="space-y-2">
      <h3 className="text-xs font-semibold text-ink-3 pt-1">{title.replace('{n}', list.length)}</h3>
      <ul className="space-y-2">{shown.map(t => <li key={t.id}><TicketRow guildId={guild.id} t={t} by={org ? t.requester : undefined} fresh={!org && isFresh(seen, guild.id, t)} /></li>)}</ul>
      {shown.length < list.length && <button type="button" onClick={() => setAll(true)} className="tap text-sm text-primary-light underline">{STR.news.more.replace('{n}', list.length - shown.length)}</button>}
    </div>
  );
}

export function TicketList({ me }) {
  const [groups, setGroups] = useState(null);
  const [q, setQ] = useState('');
  const [seen] = useState(seenNow);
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
  const count = groups.reduce((n, g) => n + g.tickets.length + (g.orgTickets?.length || 0), 0);
  const words = plain(q).split(/\s+/).filter(Boolean);
  const keep = list => (words.length ? list.filter(t => words.every(w => plain(`#${t.id} ${t.subject || ''} ${t.requester || ''}`).includes(w))) : list);
  const shown = groups.map(g => ({ ...g, tickets: keep(g.tickets), orgTickets: keep(g.orgTickets || []) }));
  const found = shown.reduce((n, g) => n + g.tickets.length + g.orgTickets.length, 0);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-ink-1">{STR.title}</h1>
        <p className="text-sm text-ink-3 mt-0.5">{STR.subtitle}</p>
      </div>
      <Todo groups={groups} />
      <SpaceSearch />
      {count >= SEARCH_FROM && <input value={q} onChange={e => setQ(e.target.value)} aria-label={STR.news.search} placeholder={STR.news.search} className={INPUT} />}
      <p role="status" className={words.length && !found ? 'text-sm text-ink-3' : 'sr-only'}>{words.length ? (found ? STR.homePage.found.replace('{n}', found) : STR.news.noMatch) : ''}</p>
      {shown.map(({ guild, tickets, orgTickets }, i) => (words.length && !tickets.length && !orgTickets.length ? null : (
        <section key={guild.id} className="space-y-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-1 border-l-4 pl-2" style={{ borderColor: guild.color || 'transparent' }}><GuildIcon guild={guild} />{guild.name}</h2>
          {groups[i].orgTickets?.length > 0 && <GuildContract guildId={guild.id} />}
          <Group title={STR.list.open} list={tickets.filter(t => t.status !== 'closed')} guild={guild} seen={seen} />
          <Group title={STR.list.closed} list={tickets.filter(t => t.status === 'closed')} guild={guild} seen={seen} fold={!words.length} />
          {/* The tickets of their organisation (v5.3), read only */}
          {orgTickets.length > 0 && <div className="pt-2"><Group title={STR.orgTitle} list={orgTickets} guild={guild} seen={seen} fold={!words.length} org /></div>}
          <PortalLegal guild={guild} className="pt-1" />
        </section>
      )))}
    </div>
  );
}
