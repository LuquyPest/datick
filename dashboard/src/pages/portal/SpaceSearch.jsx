import React, { useRef, useState } from 'react';
import { PortalSearch } from '../../components/PortalHome';
import api from '../../api';

// The search above the list of tickets (v15.5): services and articles of the member's spaces, loaded
// when the field is used. Both come already filtered for this member (web/routes/memberPortal.js).
const MAX_SPACES = 8;
export default function SpaceSearch() {
  const [found, setFound] = useState(null);
  const asked = useRef(false);
  const load = async () => {
    if (asked.current) return;
    asked.current = true;
    const get = (path, pick) => api.get(path).then(r => { const l = pick(r.data); return Array.isArray(l) ? l : []; }).catch(() => []);
    const guilds = (await get('/member/guilds', d => d)).slice(0, MAX_SPACES), many = guilds.length > 1;
    const lists = await Promise.all(guilds.map(async g => {
      const mark = l => l.map(x => (many ? { ...x, space: { id: g.id, name: g.name } } : x));
      const [services, articles] = await Promise.all([get(`/member/guilds/${g.id}/catalog`, d => d?.services), get(`/member/guilds/${g.id}/faq`, d => d)]);
      return { services: mark(services), articles: mark(articles) };
    }));
    setFound({ guildId: many ? null : guilds[0]?.id, services: lists.flatMap(l => l.services), articles: lists.flatMap(l => l.articles) });
  };
  return <div className="@container"><PortalSearch services={found?.services || []} articles={found?.articles || []} guildId={found?.guildId} space={found?.guildId} loading={!found} onFocus={load} /></div>;
}
