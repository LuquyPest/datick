import React, { useEffect, useState } from 'react';
import { Bell, BellOff, Building2, FileCheck2, HelpCircle, House, Inbox, Languages, LogOut, Plus, Ticket } from 'lucide-react';
import { Link } from 'react-router-dom';
import { MEMBER_LANG, MEMBER_LANGS, STR, memberLocale, setMemberLang } from '../../i18n/member';
import api from '../../api';
import { privacyHref } from '../../utils/privacy';
import { readableText } from '../../utils/color';
import { useInstanceInfo } from '../../hooks/useInstanceInfo';

// The frame of the member space: header, tabs, language, look of the space (pages/MemberPortal.jsx)

export const fmt = d => (d ? new Date(d).toLocaleString(memberLocale, { dateStyle: 'medium', timeStyle: 'short' }) : '—');

export const INPUT = 'w-full bg-surface border border-overlay/8 rounded-xl px-3 py-2 text-sm text-ink-1 placeholder-ink-4 focus:outline-hidden focus:border-primary/50';

export function GuildIcon({ guild, size = 'w-7 h-7' }) {
  const src = guild.logo || guild.icon;
  return src
    ? <img src={src} alt="" className={`${size} rounded-lg object-cover`} />
    : <span className={`${size} rounded-lg bg-primary/20 text-primary-light text-xs font-bold flex items-center justify-center`}>{guild.name?.[0] || '?'}</span>;
}

// Server colours: accent of the buttons and of the banner on that server's pages
export const accent = guild => (guild?.color ? { background: guild.color, color: readableText(guild.color) } : undefined);

export function GuildBanner({ guild }) {
  if (!guild) return null;
  return (
    <div className="rounded-2xl border border-overlay/6 bg-surface-card overflow-hidden">
      <div className="h-1.5" style={{ background: guild.color || 'var(--color-primary)' }} />
      <div className="flex items-center gap-3 p-4">
        <GuildIcon guild={guild} size="w-10 h-10" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink-1">{guild.name}</p>
          {guild.welcome && <p className="text-xs text-ink-2 mt-0.5 whitespace-pre-wrap">{guild.welcome}</p>}
        </div>
      </div>
    </div>
  );
}

// v11: browser notification when the support replies (utils/memberPush.js)
export function urlKey(b64) {
  const s = (b64 + '='.repeat((4 - b64.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(window.atob(s), c => c.charCodeAt(0));
}

export function PushToggle() {
  const supported = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window;
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!supported) return;
    api.get('/member/push/key').then(() => setAvailable(true)).catch(() => {});
    navigator.serviceWorker.getRegistration('/sw.js').then(r => r?.pushManager.getSubscription()).then(s => setOn(!!s)).catch(() => {});
  }, [supported]);
  if (!supported || !available) return null;
  const toggle = async () => {
    setBusy(true);
    try {
      if (!on && await Notification.requestPermission() !== 'granted') return; // asked first: Safari wants it right after the click
      const reg = await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (on && existing) {
        await api.post('/member/push/unsubscribe', { endpoint: existing.endpoint });
        await existing.unsubscribe();
        setOn(false);
      } else {
        const { data } = await api.get('/member/push/key');
        const sub = existing || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlKey(data.publicKey) });
        await api.post('/member/push/subscribe', sub.toJSON());
        setOn(true);
      }
    } catch { /* refused or unavailable */ } finally { setBusy(false); }
  };
  const label = on ? STR.pushOff : STR.pushOn;
  return (
    <button onClick={toggle} disabled={busy} aria-label={label} title={label} aria-pressed={on}
      className={`p-1.5 rounded-lg hover:bg-overlay/6 ${on ? 'text-primary-light' : 'text-ink-3 hover:text-ink-1'}`}>
      {on ? <Bell size={14} /> : <BellOff size={14} />}
    </button>
  );
}

export function Shell({ me, onLogout, children, hasOrg = false, hasHome = false, hasData = false, wide = false, brand = null }) {
  const info = useInstanceInfo();
  const width = wide ? 'max-w-6xl' : 'max-w-3xl';
  const list = hasHome ? '/espace/tickets' : '/espace'; // v14: with a home page, the tickets have their own address
  const path = window.location.pathname;
  return (
    <div data-no-translate lang={MEMBER_LANG} className="min-h-screen bg-base">
      <header className="border-b border-overlay/6 bg-surface/60">
        <div className={`${width} mx-auto px-4 py-3 flex items-center gap-3`}>
          {brand ? <GuildIcon guild={brand} /> : <Ticket size={18} className="text-primary-light" />}
          <Link to="/espace" className="text-sm font-bold text-ink-1" translate={brand ? 'no' : undefined}>{brand?.name || STR.title}</Link>
          {me && <div className={me.viaDashboard ? 'ml-auto' : 'ml-auto -mr-1'}><PushToggle /></div>}
          {me && !me.viaDashboard && (
            <div className="flex items-center gap-2.5">
              {me.avatar && <img src={`https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.webp?size=32`} alt="" className="w-6 h-6 rounded-full" />}
              <span className="text-xs text-ink-2 hidden sm:inline">{me.username}</span>
              <button onClick={onLogout} aria-label={STR.logout} title={STR.logout}
                className="p-1.5 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/6"><LogOut size={14} /></button>
            </div>
          )}
        </div>
      </header>
      {me && (
        <nav className={`${width} mx-auto px-4 pt-4 flex flex-wrap gap-1`} aria-label={STR.title}>
          {[...(hasHome ? [['/espace', STR.homePage.tab, House]] : []), [list, STR.tabs.tickets, Inbox], ['/espace/nouveau', STR.tabs.new, Plus], ['/espace/aide', STR.tabs.help, HelpCircle], ...(hasOrg ? [['/espace/organisation', STR.tabs.org, Building2]] : []), ...(hasData ? [['/espace/mes-donnees', STR.myData.tab, FileCheck2]] : [])].map(([to, label, Icon]) => {
            const active = to === list ? !/^\/espace\/(nouveau|aide|organisation|mes-donnees)/.test(path) && !(hasHome && path === '/espace') : to === '/espace' ? path === to : path.startsWith(to);
            return (
              <Link key={to} to={to} aria-current={active ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium ${active ? 'bg-primary/15 text-primary-light' : 'text-ink-3 hover:text-ink-1'}`}>
                <Icon size={13} /> {label}
              </Link>
            );
          })}
        </nav>
      )}
      <main className={`${width} mx-auto px-4 py-6`}>{children}</main>
      <footer className={`${width} mx-auto px-4 pb-8 flex flex-wrap items-center justify-center gap-4`}>
        <a href={privacyHref(info)} className="text-xs text-ink-3 underline hover:text-ink-1">{STR.privacy}</a>
        <label className="inline-flex items-center gap-1.5 text-xs text-ink-3">
          <Languages size={12} aria-hidden="true" />
          <select value={MEMBER_LANG} onChange={e => setMemberLang(e.target.value)} aria-label={STR.language}
            className="bg-transparent text-xs text-ink-2 border border-overlay/8 rounded-md px-1.5 py-0.5">
            {MEMBER_LANGS.map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
          </select>
        </label>
      </footer>
    </div>
  );
}
