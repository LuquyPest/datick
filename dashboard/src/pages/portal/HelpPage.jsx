import React, { useEffect, useState } from 'react';
import { BookOpen, Loader2 } from 'lucide-react';
import { FaqList, PortalSearch } from '../../components/PortalHome';
import { GuildBanner } from './shell';
import { GuildPicker, useGuilds } from './guilds';
import { Link } from 'react-router-dom';
import PortalLegal, { usePortalHead } from '../../components/PortalLegal';
import { STR } from '../../i18n/member';
import api from '../../api';

// The help of the space, searched on the page (pages/MemberPortal.jsx)

export function HelpPage({ me }) {
  const { guilds, guildId, setGuildId } = useGuilds();
  const [entries, setEntries] = useState(null);
  const [services, setServices] = useState([]);
  const [searching, setSearching] = useState(false);
  usePortalHead(guilds?.find(g => g.id === guildId), STR.faqTitle);
  useEffect(() => {
    if (!guildId) return;
    setEntries(null);
    api.get(`/member/guilds/${guildId}/faq`).then(r => setEntries(r.data)).catch(() => setEntries([]));
    api.get(`/member/guilds/${guildId}/catalog`).then(r => setServices(Array.isArray(r.data?.services) ? r.data.services : [])).catch(() => setServices([]));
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
      <div className="@container"><PortalSearch key={guildId} services={services} articles={entries || []} guildId={guildId} space={guildId} loading={!entries} onQuery={setSearching} /></div>
      {searching ? null : !entries ? <Loader2 className="animate-spin text-ink-4 mx-auto" /> : entries.length ? <FaqList entries={entries} space={guildId} /> : <p className="text-sm text-ink-4">{STR.faqEmpty}</p>}
      <p className="text-sm text-ink-3 text-center pt-2">
        {STR.stillStuck} <Link to={`/espace/nouveau?guild=${guildId}`} className="text-primary-light underline">{STR.tabs.new}</Link>
      </p>
      <PortalLegal guild={guilds.find(g => g.id === guildId)} className="pt-2 border-t border-overlay/6" />
    </div>
  );
}
