import React, { useEffect, useState } from 'react';
import { INPUT } from './shell';
import { STR } from '../../i18n/member';
import api from '../../api';
import { useSearchParams } from 'react-router-dom';

// The spaces a member may use, and the home pages they offer (pages/MemberPortal.jsx)

// Server picker shared by the help page and the opening form (?guild= keeps the choice)
export function useGuilds() {
  const [params, setParams] = useSearchParams();
  const [guilds, setGuilds] = useState(null);
  useEffect(() => { api.get('/member/guilds').then(r => setGuilds(Array.isArray(r.data) ? r.data : [])).catch(() => setGuilds([])); }, []);
  const guildId = params.get('guild') || guilds?.[0]?.id || '';
  const setGuildId = id => setParams(p => { const n = new URLSearchParams(p); n.set('guild', id); return n; }, { replace: true });
  return { guilds, guildId, setGuildId };
}

// The home pages of the spaces of this member (v14): { guilds, homes: { guildId: { page, status } } },
// or null while loading. A space without one keeps the list of tickets.
export function useHomes(me) {
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!me) return;
    (async () => {
      const guilds = await api.get('/member/guilds').then(r => (Array.isArray(r.data) ? r.data : [])).catch(() => []);
      const list = await Promise.all(guilds.slice(0, 20).map(g => api.get(`/member/guilds/${g.id}/home`).then(r => [g.id, r.data?.home]).catch(() => [g.id, null])));
      setState({ guilds, homes: Object.fromEntries(list.filter(([, h]) => Array.isArray(h?.page?.blocks))) });
    })();
  }, [me]);
  return state;
}

export function GuildPicker({ guilds, guildId, setGuildId }) {
  if (!guilds || guilds.length < 2) return null;
  return (
    <label className="block">
      <span className="text-sm text-ink-2 font-medium block mb-1">{STR.server}</span>
      <select value={guildId} onChange={e => setGuildId(e.target.value)} className={INPUT}>
        {guilds.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
      </select>
    </label>
  );
}
