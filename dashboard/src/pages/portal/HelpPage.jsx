import React, { useEffect, useState } from 'react';
import { BookOpen, Loader2, Search } from 'lucide-react';
import { FaqList } from '../../components/PortalHome';
import { GuildBanner, INPUT } from './shell';
import { GuildPicker, useGuilds } from './guilds';
import { Link } from 'react-router-dom';
import PortalLegal, { usePortalHead } from '../../components/PortalLegal';
import { STR } from '../../i18n/member';
import api from '../../api';

// The help of the space, searched on the page (pages/MemberPortal.jsx)

export const normTxt = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

export function HelpPage({ me }) {
  const { guilds, guildId, setGuildId } = useGuilds();
  const [entries, setEntries] = useState(null);
  const [query, setQuery] = useState('');
  usePortalHead(guilds?.find(g => g.id === guildId), STR.faqTitle);
  useEffect(() => {
    if (!guildId) return;
    setEntries(null);
    api.get(`/member/guilds/${guildId}/faq`).then(r => setEntries(r.data)).catch(() => setEntries([]));
  }, [guildId]);
  if (!guilds) return <div className="flex justify-center py-16"><Loader2 className="animate-spin text-ink-4" /></div>;
  if (!guilds.length) return <p className="text-sm text-ink-3 py-10 text-center">{me?.email ? STR.noGuildWeb : STR.noGuild}</p>;
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-ink-1">{STR.faqTitle}</h1>
      <GuildPicker guilds={guilds} guildId={guildId} setGuildId={setGuildId} />
      <GuildBanner guild={guilds.find(g => g.id === guildId)} />
      {guilds.find(g => g.id === guildId)?.kb && (
        <Link to={`/aide/${guildId}`} className="inline-flex items-center gap-1.5 text-sm text-primary-light underline"><BookOpen size={14} aria-hidden="true" /> {STR.kbLink}</Link>
      )}
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-4 pointer-events-none" />
        <input type="search" value={query} onChange={e => setQuery(e.target.value)} aria-label={STR.faqSearch} placeholder={STR.faqSearch} className={`${INPUT} pl-9`} />
      </div>
      {!entries ? <Loader2 className="animate-spin text-ink-4 mx-auto" /> : entries.length ? <FaqList entries={entries} query={query} /> : <p className="text-sm text-ink-4">{STR.faqEmpty}</p>}
      <p className="text-sm text-ink-3 text-center pt-2">
        {STR.stillStuck} <Link to={`/espace/nouveau?guild=${guildId}`} className="text-primary-light underline">{STR.tabs.new}</Link>
      </p>
      <PortalLegal guild={guilds.find(g => g.id === guildId)} className="pt-2 border-t border-overlay/6" />
    </div>
  );
}
