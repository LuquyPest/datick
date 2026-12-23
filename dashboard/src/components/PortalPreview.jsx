import React, { useState } from 'react';
import { Monitor, Plus, Smartphone } from 'lucide-react';
import { MEMBER_LANG, STR } from '../i18n/member';
import PortalLegal from './PortalLegal';
import { GuildBanner, GuildIcon, accent } from '../pages/portal/shell';
import { Progress } from '../pages/portal/ticket';
import { TicketRow } from '../pages/portal/TicketRow';

// v20.1: the member space beside its settings, made with the very pieces the client gets (pages/portal).
//   value: what is typed, plain names (name, logo, color, welcome, links, termsText…)
//   under: what applies where it says nothing (utils/portalView.js brand)
const https = u => /^https:\/\/\S+$/i.test(String(u || '').trim());
const hour = 36e5;
export function seenBy(value, under) {
  const v = k => value?.[k] || under?.[k] || null;
  // Terms and privacy go together, address and text: the first layer that says something wins
  const doc = k => { const own = value?.[`${k}Url`] || value?.[`${k}Text`] ? value : under; const url = own?.[`${k}Url`], text = own?.[`${k}Text`]; return url || text ? { url: https(url) ? url.trim() : null, text: text || null } : null; };
  const links = (value?.links?.length ? value.links : under?.links) || [];
  return { id: '0', name: v('name') || under?.spaceName || 'Datick', icon: under?.icon || null, logo: v('logo'), color: /^#[0-9a-f]{6}$/i.test(v('color') || '') ? v('color') : null, welcome: v('welcome'),
    links: links.filter(l => l?.label?.trim() && https(l.url)).map(l => ({ label: l.label.trim(), url: l.url.trim() })), terms: doc('terms'), privacy: doc('privacy') };
}

export default function PortalPreview({ value, under, note }) {
  const [phone, setPhone] = useState(false);
  const guild = seenBy(value, under), now = Date.now(), ago = h => new Date(now - h * hour).toISOString();
  const mine = { id: 128, subject: STR.homePage.sample, status: 'open', stage: 'in_progress', assigned: true, created_at: ago(26), last: { from: 'support', at: ago(2) } };
  const over = { id: 117, subject: STR.homePage.sample, status: 'closed', stage: 'open', assigned: true, created_at: ago(300), closed_at: ago(200), last: { from: 'support', at: ago(210) } };
  return (
    <section aria-label="Aperçu" className="min-w-0 space-y-2 xl:sticky xl:top-4">
      <div className="flex flex-wrap items-center gap-1">
        <h2 className="text-xs font-semibold text-ink-3 mr-auto">Tel que le client le voit</h2>
        {[[false, 'Ordinateur', Monitor], [true, 'Téléphone', Smartphone]].map(([v, label, Icon]) => (
          <button key={label} type="button" onClick={() => setPhone(v)} aria-pressed={phone === v} className={`tap inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs ${phone === v ? 'bg-primary/15 text-primary-light' : 'text-ink-3 hover:text-ink-1'}`}><Icon size={13} aria-hidden="true" /><span>{label}</span></button>
        ))}
      </div>
      <div className="rounded-2xl border border-overlay/8 bg-base p-3 sm:p-4">
        <div inert data-no-translate lang={MEMBER_LANG} className={`mx-auto space-y-4 ${phone ? 'max-w-80' : 'max-w-2xl'}`}>
          <div className="flex items-center gap-3 border-b border-overlay/6 pb-3"><GuildIcon guild={guild} /><span className="text-sm font-bold text-ink-1 min-w-0 truncate" translate="no">{guild.name}</span>
            <span style={accent(guild)} className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold whitespace-nowrap"><Plus size={13} aria-hidden="true" />{STR.tabs.new}</span></div>
          <GuildBanner guild={guild} />
          <Progress ticket={mine} />
          <div className="space-y-2"><TicketRow guildId="0" t={mine} fresh /><TicketRow guildId="0" t={over} /></div>
          <PortalLegal guild={guild} className="pt-1" />
        </div>
      </div>
      {note && <p className="text-xs text-ink-3">{note}</p>}
    </section>
  );
}
