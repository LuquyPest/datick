import React, { useState, useEffect, useRef } from 'react';
import LanguageToggle from './LanguageToggle';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { Rocket, Gavel, Activity,
  LayoutDashboard, Ticket, FileText, Settings, LogOut, Bot, ScrollText, ClipboardList,
  Kanban, Menu, X, Command, Sun, Moon,
  Search, TrendingUp, Mail, MessageSquareText, MessagesSquare, History, Clock, HelpCircle, ListTodo, Gauge, Megaphone, ListChecks, Contact, ChevronRight, Server, Radar, Building2, CalendarDays, Coins, Bug, GitPullRequestArrow, Layers, Inbox, Boxes, Phone,
 Smile, SquareCheckBig, FileClock } from 'lucide-react';
import { useAuth } from '../App';
import { useInstanceInfo } from '../hooks/useInstanceInfo';
import { useSSECtx } from '../context/SSEContext';
import { useSSE } from '../hooks/useSSE';
import { useTheme } from '../context/ThemeContext';
import { getDisplayPrefs, updateDisplayPrefs, useDisplayPrefs } from '../utils/displayPrefs';
import NotificationBell from './NotificationBell';
import RunningTimer from './RunningTimer';
import { AVAILABILITY } from '../utils/availability';
import CommandPalette from './CommandPalette';
import PinnedViews from './PinnedViews';
import GlobalShortcuts from './GlobalShortcuts';
import api from '../api';
import toast from 'react-hot-toast';

const HOME = { to: '/', label: 'Accueil', icon: LayoutDashboard, end: true, roles: ['support','fondateur'] };
// v10: every setting, in one place (pages/SettingsHub.jsx)
const SETTINGS = { to: '/reglages', label: 'Réglages', icon: Settings, roles: ['support','fondateur'] };

const NAV_GROUPS = [
  { id: 'support', label: 'Support', items: [
    { to: '/queue',       label: 'Ma file',      icon: ListTodo,        roles: ['support','fondateur'] },
    { to: '/tickets',     label: 'Tickets',      icon: Ticket,          roles: ['support','fondateur'] },
    { to: '/boite',       label: 'Boîte d\'équipe', icon: Inbox,        roles: ['support','fondateur'] },
    { to: '/kanban',      label: 'Kanban',       icon: Kanban,          roles: ['support','fondateur'] },
    { to: '/tous-mes-espaces', label: 'Tous mes espaces', icon: Layers, roles: ['support','fondateur'], multiSpace: true },
    { to: '/planning',    label: 'Planning',     icon: CalendarDays,    roles: ['support','fondateur'] },
    { to: '/chats',       label: 'Chats du site', icon: MessagesSquare, roles: ['support','fondateur'], feature: 'liveChat' },
    { to: '/taches',      label: 'Tâches',       icon: SquareCheckBig,  roles: ['support','fondateur'] }, // v23.4
    { to: '/appels',      label: 'Appels',       icon: Phone,           roles: ['support','fondateur'], feature: 'telephony' },
    { to: '/search',      label: 'Recherche',    icon: Search,          roles: ['support','fondateur'] },
    { to: '/messages',    label: 'Programmés',   icon: Clock,           roles: ['fondateur'], perm: 'reply_ticket' },
  ] },
  // v15.1: « Support » held eighteen pages; it keeps the tickets
  { id: 'clients', label: 'Clients', items: [
    { to: '/clients',     label: 'Vue d\'ensemble', icon: LayoutDashboard, roles: ['support','fondateur'] },
    { to: '/profils',     label: 'Contacts',      icon: Contact,         roles: ['support','fondateur'] },
    { to: '/organisations', label: 'Organisations', icon: Building2,     roles: ['support','fondateur'] },
    { to: '/contrats',    label: 'Contrats',      icon: FileClock,       roles: ['support','fondateur'] }, // v23.4
  ] },
  { id: 'services', label: 'Services', items: [
    { to: '/services',    label: 'Vue d\'ensemble', icon: Activity,     roles: ['support','fondateur'] },
    { to: '/incidents',   label: 'Incidents',    icon: Megaphone,       roles: ['fondateur'], perm: 'manage_settings' },
    { to: '/problemes',   label: 'Problèmes',    icon: Bug,             roles: ['support','fondateur'] },
    { to: '/changements', label: 'Changements',  icon: GitPullRequestArrow, roles: ['support','fondateur'] },
    { to: '/comite',      label: 'Comité des changements', icon: Gavel, roles: ['support','fondateur'] },
    { to: '/mises-en-production', label: 'Mises en production', icon: Rocket, roles: ['support','fondateur'] },
  ] },
  { id: 'materiel', label: 'Matériel', items: [
    { to: '/parc',        label: 'Parc',         icon: Server,          roles: ['support','fondateur'] },
    { to: '/objets',      label: 'Objets',       icon: Boxes,           roles: ['support','fondateur'], feature: 'objects' },
    { to: '/veille-ovh',  label: 'Veille OVH',   icon: Radar,           roles: ['support','fondateur'], discord: true, feature: 'ecoWatch' },
  ] },
  { id: 'suivi', label: 'Suivi', items: [
    { to: '/activite',    label: 'Mon activité', icon: Gauge,           roles: ['support','fondateur'] },
    { to: '/tableaux',    label: 'Tableaux',     icon: LayoutDashboard, roles: ['support','fondateur'] },
    { to: '/analytics',   label: 'Analytiques',  icon: TrendingUp,      roles: ['support','fondateur'] },
    { to: '/satisfaction', label: 'Satisfaction', icon: Smile,          roles: ['support','fondateur'] },
    { to: '/couts',       label: 'Coûts',        icon: Coins,           roles: ['fondateur'], perm: 'manage_costs' },
    { to: '/audit',       label: 'Journal',      icon: ClipboardList,   roles: ['fondateur'], perm: 'view_audit' },
    { to: '/login-logs',  label: 'Connexions',   icon: History,         roles: ['support','fondateur'] },
  ] },
  // v10: the settings live in Réglages (pages/SettingsHub.jsx); what is used day to day stays here
  { id: 'contenu', label: 'Contenu', items: [
    { to: '/faq',         label: 'FAQ',          icon: HelpCircle,      roles: ['support','fondateur'] },
    { to: '/modeles',     label: 'Modèles de réponse', icon: MessageSquareText, roles: ['fondateur'], perm: 'reply_ticket' },
    { to: '/procedures',  label: 'Procédures',   icon: ListChecks,      roles: ['fondateur'], perm: 'manage_settings' },
  ] },
  { id: 'admin', label: 'Administration', items: [
    { to: '/transcripts', label: 'Transcripts',  icon: FileText,        roles: ['fondateur'], perm: 'view_transcripts' },
    { to: '/newsletter',  label: 'Newsletter',   icon: Mail,            roles: ['fondateur'], discord: true },
    { to: '/patchnotes',  label: 'Patchnotes',   icon: ScrollText,      roles: ['fondateur'] },
    { to: '/instance',    label: 'Instance',     icon: Server,          owner: true },
  ] },
];

// v12 (ROADMAP 3.6): the open sections follow the account (utils/displayPrefs.js)
// The groups taken out of « Support » start open: nobody loses a page that was in sight
const readGroups = () => ({ support: true, clients: true, services: true, materiel: true, ...getDisplayPrefs().sidebarGroups });
const inGroup = (pathname, items) => items.some(i => pathname === i.to || pathname.startsWith(`${i.to}/`));

const ROLE_STYLES = {
  fondateur: { text: 'text-violet-300', bg: 'bg-violet-500/10 border border-violet-500/20', label: 'Fondateur' },
  support:   { text: 'text-emerald-300', bg: 'bg-emerald-500/10 border border-emerald-500/20', label: 'Support' },
  nouveau:   { text: 'text-amber-300',  bg: 'bg-amber-500/10 border border-amber-500/20',  label: 'Nouveau' },
};

const SSE_DOT = {
  connected:  { cls: 'bg-emerald-400', title: 'Connecté en temps réel' },
  connecting: { cls: 'bg-amber-400 animate-pulse', title: 'Connexion...' },
  error:      { cls: 'bg-red-400', title: 'Connexion perdue — reconnexion en cours' },
};

export default function Sidebar() {
  const { user, logout, sidebarOpen, setSidebarOpen, whatsNew } = useAuth();
  const info = useInstanceInfo();
  const { status } = useSSECtx() || { status: 'connecting' };
  const { theme, toggle: toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [cmdOpen, setCmdOpen]             = useState(false);
  const [unclaimedCount, setUnclaimedCount] = useState(0);

  /* fetch unclaimed count on mount + on SSE events */
  const fetchUnclaimed = () => {
    api.get('/dashboard/stats').then(r => setUnclaimedCount(r.data.unclaimedTickets || 0)).catch(() => {});
  };
  useEffect(() => { fetchUnclaimed(); }, []);
  // v23.2: visitors who are there and wait for an answer; asked again once after a burst of events,
  // and while somebody waits (a visitor who leaves says nothing). Nothing is asked without the chat
  const [chatsWaiting, setChatsWaiting] = useState(0);
  const chatTimer = useRef(null), liveChat = !!user?.liveChat;
  const fetchChats = () => { if (liveChat) api.get('/live-chats/count').then(r => setChatsWaiting(r.data.waiting || 0)).catch(() => {}); };
  const chatSoon = () => { if (!liveChat) return; clearTimeout(chatTimer.current); chatTimer.current = setTimeout(fetchChats, 800); };
  useEffect(() => { setChatsWaiting(0); fetchChats(); return () => clearTimeout(chatTimer.current); }, [liveChat, user?.guildId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!chatsWaiting) return undefined; const every = setInterval(fetchChats, 45000); return () => clearInterval(every); }, [chatsWaiting > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  useSSE({ new_ticket: fetchUnclaimed, ticket: () => { fetchUnclaimed(); chatSoon(); }, chat: chatSoon, resync: () => { fetchUnclaimed(); chatSoon(); } });

  const handleLogout = async () => {
    await logout();
    navigate('/login');
    toast.success('Déconnecté');
  };

  const avatarUrl = user?.avatar
    ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.webp?size=64`
    : null;

  const allowed = item => {
    if (item.owner) return !!user?.isOwner;
    if (item.multiSpace && user?.spaceMode === 'single') return false; // v10: one space, nothing to gather
    // Discord features: hidden in a space without a linked Discord server
    if (item.discord && user?.discord === false) return false;
    if (item.feature && !user?.[item.feature]) return false; // optional feature of the space
    const role = user?.role;
    if (item.perm) return role === 'fondateur' || user?.permissions?.includes(item.perm);
    return item.roles.includes(role);
  };
  const groups = NAV_GROUPS.map(g => ({ ...g, items: g.items.filter(allowed) })).filter(g => g.items.length);
  const { pathname } = useLocation();
  const [openGroups, setOpenGroups] = useState(readGroups);
  const accountGroups = useDisplayPrefs().sidebarGroups;
  useEffect(() => { if (accountGroups) setOpenGroups(o => ({ ...o, ...accountGroups })); }, [accountGroups]);
  const toggleGroup = (id) => {
    const next = !openGroups[id];
    setOpenGroups(o => ({ ...o, [id]: next }));
    updateDisplayPrefs({ sidebarGroups: { [id]: next } }).catch(() => {});
  };
  // The group of the page being shown opens by itself (and can still be folded)
  const activeGroup = groups.find(g => inGroup(pathname, g.items))?.id;
  useEffect(() => {
    if (activeGroup) setOpenGroups(o => (o[activeGroup] ? o : { ...o, [activeGroup]: true }));
  }, [activeGroup]);

  const roleStyle = ROLE_STYLES[user?.role] || ROLE_STYLES.nouveau;
  const [availability, setAvailability] = useState('available');
  useEffect(() => {
    if (!user?.guildId || user.role === 'nouveau') return;
    api.get('/profile/availability').then(r => setAvailability(r.data.availability)).catch(() => {});
  }, [user?.guildId, user?.role]);
  const changeAvailability = async (v) => {
    setAvailability(v);
    try { await api.put('/profile/availability', { availability: v }); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const dot = SSE_DOT[status] || SSE_DOT.connecting;

  const navItem = ({ to, label, icon: Icon, end }) => (
    <NavLink
      key={`${to}-${label}`}
      to={to}
      end={end}
      data-tour={`nav-${to}`}
      onClick={() => setSidebarOpen(false)}
    >
      {({ isActive }) => (
        <span className={`
          relative flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium
          transition-all duration-150 cursor-pointer group
          ${isActive
            ? 'bg-primary/10 text-ink-1'
            : 'text-ink-3 hover:text-ink-2 hover:bg-overlay/4'}
        `}>
          {isActive && (
            <span className="absolute left-0 h-5 w-[3px] bg-linear-to-b from-primary-light to-primary
                             rounded-r-full shadow-[0_0_10px_rgba(124,110,243,0.7)]" />
          )}
          <Icon
            size={15}
            className={`shrink-0 transition-colors ${
              isActive ? 'text-primary-light' : 'text-ink-4 group-hover:text-ink-3'
            }`}
          />
          <span className="truncate flex-1">{label}</span>
          {to === '/patchnotes' && whatsNew?.unseen?.length > 0 && (
            <span className="ml-auto shrink-0 px-1.5 h-[18px] rounded-full bg-primary/20 border border-primary/30 text-primary-light text-[10px] font-bold flex items-center" aria-label="Nouveautés non vues">
              Nouveau
            </span>
          )}
          {to === '/chats' && chatsWaiting > 0 && (
            <span className="ml-auto shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-sky-500/20 border border-sky-500/30 text-sky-300 text-[10px] font-bold flex items-center justify-center tabular-nums">
              <span aria-hidden="true">{chatsWaiting > 99 ? '99+' : chatsWaiting}</span><span className="sr-only">{`${chatsWaiting} en attente`}</span>
            </span>
          )}
          {/* Unclaimed badge on Tickets */}
          {to === '/tickets' && unclaimedCount > 0 && (
            <span className="ml-auto shrink-0 min-w-[18px] h-[18px] px-1
                             rounded-full bg-amber-500/20 border border-amber-500/30
                             text-amber-300 text-[10px] font-bold
                             flex items-center justify-center tabular-nums
                             shadow-[0_0_8px_rgba(245,158,11,0.25)]">
              {unclaimedCount > 99 ? '99+' : unclaimedCount}
            </span>
          )}
        </span>
      )}
    </NavLink>
  );

  /* ── keyboard shortcut ⌘K / Ctrl+K ──────────────────────────── */
  React.useEffect(() => {
    function handler(e) {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setCmdOpen(o => !o);
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  return (
    <>
      {/* Mobile hamburger button (outside sidebar) */}
      <button
        aria-label={sidebarOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
        aria-expanded={sidebarOpen}
        aria-controls="main-sidebar"
        className="fixed top-3 left-3 z-40 p-2 rounded-xl bg-surface-card border border-overlay/8
                   text-ink-3 hover:text-ink-1 transition-all lg:hidden shadow-card"
        onClick={() => setSidebarOpen(o => !o)}
      >
        {sidebarOpen ? <X size={16} aria-hidden="true" /> : <Menu size={16} aria-hidden="true" />}
      </button>

      <aside
        id="main-sidebar"
        role="navigation"
        aria-label="Navigation principale"
        className={`
          w-56 shrink-0 flex flex-col glass-dark border-r border-overlay/6
          transition-transform duration-200 ease-out
          fixed inset-y-0 left-0 z-40 lg:relative lg:translate-x-0
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}
        `}
      >

        {/* Logo */}
        <div className="flex items-center gap-3 px-4 py-4 border-b border-overlay/6">
          <div className="relative w-9 h-9 shrink-0">
            {info?.avatar ? (
              <img src={info.avatar} alt="" className="w-9 h-9 rounded-xl object-cover" />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-primary/15 flex items-center justify-center">
                <Bot size={17} className="text-primary-light" />
              </div>
            )}
            {/* SSE status dot */}
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2
                           border-base ${dot.cls}`}
              title={dot.title}
            />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-bold text-ink-1 leading-tight tracking-tight truncate" translate="no">{info?.name || 'Datick'}</p>
            <p className="text-[9px] text-primary-light font-semibold uppercase tracking-[0.15em]">
              Dashboard
            </p>
          </div>
          {/* ⌘K button */}
          <button
            onClick={() => setCmdOpen(true)}
            aria-label="Ouvrir la palette de commandes (⌘K)"
            data-tour="palette"
            title="Recherche (⌘K)"
            className="p-1.5 rounded-lg text-ink-4 hover:text-ink-1 hover:bg-overlay/6
                       transition-all shrink-0"
          >
            <Command size={13} aria-hidden="true" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-2 py-3 space-y-0.5 overflow-y-auto">
          {allowed(HOME) && navItem(HOME)}
          {allowed(SETTINGS) && navItem(SETTINGS)}
          {['support', 'fondateur'].includes(user?.role) && <PinnedViews onNavigate={() => setSidebarOpen(false)} />}
          {groups.map(g => {
            const open = !!openGroups[g.id];
            const ticketsBadge = !open && unclaimedCount > 0 && g.items.some(i => i.to === '/tickets');
            const newsBadge = !open && whatsNew?.unseen?.length > 0 && g.items.some(i => i.to === '/patchnotes');
            return (
              <div key={g.id} className="pt-2">
                <button type="button" onClick={() => toggleGroup(g.id)} aria-expanded={open}
                  className="w-full flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-4 hover:text-ink-2 transition-colors">
                  <ChevronRight size={11} aria-hidden="true" className={`shrink-0 transition-transform duration-150 ${open ? 'rotate-90' : ''}`} />
                  <span className="flex-1 min-w-0 wrap-anywhere text-left">{g.label}</span>
                  {ticketsBadge && <span className="min-w-[16px] h-4 px-1 rounded-full bg-amber-500/20 text-amber-300 text-[9px] font-bold flex items-center justify-center tabular-nums">{unclaimedCount > 99 ? '99+' : unclaimedCount}</span>}
                  {newsBadge && <span className="w-1.5 h-1.5 rounded-full bg-primary-light" aria-label="Nouveautés non vues" />}
                </button>
                {open && <div className="space-y-0.5 mt-0.5">{g.items.map(navItem)}</div>}
              </div>
            );
          })}
        </nav>

        <RunningTimer />

        {/* User footer */}
        <div className="px-2 pb-3 pt-2 border-t border-overlay/6">
          <div className="px-2.5 py-2.5 rounded-xl bg-overlay/3 border border-overlay/5">
          <div className="flex items-center gap-2.5">
            {/* Avatar — link to profile page */}
            <button
              onClick={() => { navigate('/profile'); setSidebarOpen(false); }}
              aria-label="Mon profil"
              data-tour="profile"
              title="Mon profil"
              className="relative shrink-0 rounded-full hover:ring-2 hover:ring-primary/50
                         transition-all focus:outline-hidden"
            >
              {avatarUrl ? (
                <img src={avatarUrl} alt="" className="w-8 h-8 rounded-full ring-1 ring-overlay/10" />
              ) : (
                <div className="w-8 h-8 rounded-full bg-linear-to-br from-violet-500 to-indigo-600
                                flex items-center justify-center text-xs font-bold text-white">
                  {user?.username?.[0]?.toUpperCase()}
                </div>
              )}
              <span className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-base ${AVAILABILITY[availability]?.dot || 'bg-emerald-400'}`} />
            </button>

            {/* Info — link to profile page, availability selector */}
            <div className="min-w-0 flex-1">
              <button
                onClick={() => { navigate('/profile'); setSidebarOpen(false); }}
                className="block max-w-full text-left hover:opacity-80 transition-opacity"
              >
                <p className="text-xs text-ink-1 truncate font-semibold leading-tight">{user?.username}</p>
                {user?.role && (
                  <span className={`inline-flex items-center text-[9px] font-bold uppercase tracking-wide
                                   px-1.5 py-0.5 rounded-md mt-0.5 ${roleStyle.bg} ${roleStyle.text}`}>
                    {roleStyle.label}
                  </span>
                )}
              </button>
              {user?.role !== 'nouveau' && (
                <select value={availability} onChange={e => changeAvailability(e.target.value)} data-tour="availability"
                  aria-label="Ma disponibilité" title="Ma disponibilité (visible quand on attribue un ticket)"
                  className="block mt-0.5 min-h-6 bg-transparent border border-transparent text-[10px] text-ink-3 hover:text-ink-1 cursor-pointer">
                  {Object.entries(AVAILABILITY).map(([v, av]) => <option key={v} value={v}>{av.label}</option>)}
                </select>
              )}
            </div>

          </div>

          {/* Actions on their own row: the name and role badge keep the whole width */}
          <div className="flex items-center justify-end gap-0.5 mt-2 pt-2 border-t border-overlay/5">
            <span data-tour="notifications" className="contents"><NotificationBell /></span>

            {/* Theme toggle */}
            <button
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
              title={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
              className="text-ink-4 hover:text-primary-light hover:bg-primary/10 p-1.5 rounded-lg
                         transition-all duration-150 shrink-0"
            >
              {theme === 'dark' ? <Sun size={13} aria-hidden="true" /> : <Moon size={13} aria-hidden="true" />}
            </button>

            <LanguageToggle />

            {/* Logout */}
            <button
              onClick={handleLogout}
              aria-label="Déconnexion"
              title="Déconnexion"
              className="text-ink-4 hover:text-red-400 hover:bg-red-400/10 p-1.5 rounded-lg
                         transition-all duration-150 shrink-0"
            >
              <LogOut size={13} aria-hidden="true" />
            </button>
          </div>
          </div>
        </div>
      </aside>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
      <GlobalShortcuts />
    </>
  );
}
