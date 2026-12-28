import React, { useEffect, useState } from 'react';
import { EmailLinkLanding, LoginCard } from './portal/SignIn';
import { GuildPicker, useHomes } from './portal/guilds';
import { HelpPage } from './portal/HelpPage';
import { Loader2 } from 'lucide-react';
import { MEMBER_LANG, STR } from '../i18n/member';
import { NewTicket } from './portal/NewTicket';
import MyData from './portal/MyData';
import { OrgPage } from './portal/OrgPage';
import PortalHome from '../components/PortalHome';
import PortalLegal, { usePortalHead } from '../components/PortalLegal';
import { Shell } from './portal/shell';
import { StatusBadge, TicketView } from './portal/ticket';
import Todo from './portal/Todo';
import { TicketList } from './portal/TicketList';
import { newsOf } from './portal/TicketRow';
import api from '../api';
import { keepScan, readForm, readScan, setFormToOpen } from './portal/kept';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

// Member web space: a member signs in with Discord or with a link received by e-mail, then follows,
// answers and opens their own tickets (no staff data).
// In the six languages of the bot (i18n/member.js); the API answers in the same language.
api.defaults.headers.common['X-Member-Lang'] = MEMBER_LANG;

function HomePage({ guild, home, picker }) {
  const [data, setData] = useState(null);
  usePortalHead(guild, STR.homePage.tab);
  useEffect(() => {
    let gone = false;
    const get = (path, pick) => api.get(path).then(r => pick(r.data) || []).catch(() => []);
    setData(null);
    Promise.all([get(`/member/guilds/${guild.id}/catalog`, d => d?.services), get(`/member/guilds/${guild.id}/faq`, d => (Array.isArray(d) ? d : [])), get('/member/tickets', d => (Array.isArray(d) ? d : []))])
      .then(([services, articles, groups]) => { if (!gone) setData({ services, articles, groups, tickets: groups.find(x => x.guild.id === guild.id)?.tickets || [] }); });
    return () => { gone = true; };
  }, [guild.id]);
  if (!data) return <div className="flex justify-center py-16"><Loader2 className="animate-spin text-ink-4" /></div>;
  return (
    <div className="space-y-6">
      {picker}
      <Todo groups={data.groups} />
      <PortalHome page={home.page} ctx={{ guildId: guild.id, color: guild.color, status: home.status || null, badge: t => <StatusBadge ticket={t} />, news: t => newsOf(t), ...data }} />
      <PortalLegal guild={guild} className="pt-2 border-t border-overlay/6" />
    </div>
  );
}

export default function MemberPortal({ page }) {
  const { guildId, ticketId } = useParams();
  const [params] = useSearchParams();
  const [me, setMe] = useState(undefined);
  const navigate = useNavigate();
  // Coming from a scanned label: remember it; once signed in (which lands on /espace), back to the
  // opening of the ticket, once
  useState(() => {
    const code = params.get('element'), guild = params.get('guild');
    if (code && guild) keepScan({ code, guild, at: Date.now(), pending: true });
    if (page === 'nouveau' && guild && Number(params.get('service'))) setFormToOpen({ guild, service: Number(params.get('service')), at: Date.now() });
  });
  useEffect(() => {
    const wanted = me && readForm();
    if (wanted) {
      setFormToOpen(null);
      if (!page && !ticketId) { navigate(`/espace/nouveau?guild=${wanted.guild}&service=${wanted.service}`, { replace: true }); return; }
    }
    const s = me && readScan();
    if (!s?.pending) return;
    keepScan({ ...s, pending: false });
    if (!page && !ticketId) navigate(`/espace/nouveau?guild=${s.guild}`, { replace: true });
  }, [me]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    document.title = STR.title;
    api.get('/member/me').then(r => setMe(r.data)).catch(() => setMe(null));
  }, []);
  const logout = async () => { await api.post('/member/logout').catch(() => {}); window.location.href = '/espace'; };
  // v8: the organisations this member may follow, in every space (the tab shows only when there is one)
  const [orgs, setOrgs] = useState(null), [hasData, setHasData] = useState(false); // v23.5: a space takes the requests about one's data
  useEffect(() => {
    if (!me) return;
    (async () => {
      const guilds = await api.get('/member/guilds').then(r => (Array.isArray(r.data) ? r.data : r.data?.guilds || [])).catch(() => []);
      setHasData(guilds.some(g => g.dataRequests));
      const out = [];
      for (const g of guilds.slice(0, 20)) {
        const list = await api.get(`/member/guilds/${g.id}/organization`).then(r => (Array.isArray(r.data?.organizations) ? r.data.organizations : [])).catch(() => []);
        for (const org of list) out.push({ guild: { id: g.id, name: g.name }, org });
      }
      setOrgs(out);
    })();
  }, [me]);

  // v14: a home page arranged by the space, on /espace
  const homes = useHomes(me);
  const homeIds = Object.keys(homes?.homes || {});
  const homeId = homeIds.includes(params.get('guild')) ? params.get('guild') : homes?.guilds.find(g => homeIds.includes(g.id))?.id;
  const brand = homeId && (homes.guilds.length === 1 || (!page && !ticketId)) ? homes.guilds.find(g => g.id === homeId) : null;
  const onHome = !page && !ticketId && !!homeId;

  if (page === 'connexion') return <Shell me={null} onLogout={logout}><EmailLinkLanding /></Shell>;
  if (me === undefined) return <div data-no-translate className="min-h-screen bg-base flex items-center justify-center"><Loader2 className="animate-spin text-ink-4" /></div>;
  return (
    <Shell me={me} onLogout={logout} hasOrg={!!orgs?.length} hasData={hasData} hasHome={homeIds.length > 0} brand={brand} wide={onHome && homes.homes[homeId].page.width === 'wide'}>
      {!me ? <LoginCard error={params.get('error')} />
        : page === 'organisation' ? <OrgPage orgs={orgs} />
        : page === 'mes-donnees' ? <MyData />
        : page === 'nouveau' ? <NewTicket me={me} />
        : page === 'aide' ? <HelpPage me={me} />
        : guildId && ticketId ? <TicketView guildId={guildId} ticketId={ticketId} me={me} />
        : page === 'tickets' ? <TicketList me={me} />
        : !homes ? <div className="flex justify-center py-16"><Loader2 className="animate-spin text-ink-4" /></div>
        : onHome ? <HomePage key={homeId} guild={homes.guilds.find(g => g.id === homeId)} home={homes.homes[homeId]}
          picker={<GuildPicker guilds={homes.guilds.filter(g => homeIds.includes(g.id))} guildId={homeId} setGuildId={id => navigate(`/espace?guild=${id}`, { replace: true })} />} />
        : <TicketList me={me} />}
    </Shell>
  );
}
