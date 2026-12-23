import React, { useEffect, useRef, useState } from 'react';
import { Building2, Loader2 } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { STR, memberLocale } from '../../i18n/member';
import api from '../../api';
import { INPUT, fmt } from './shell';
import { TicketRow } from './TicketRow';

// The organisation of the member: its tickets, its contacts (pages/MemberPortal.jsx)

// v12 (ROADMAP 3.5): the delegated administrator of an organisation manages its contacts
export function OrgContacts({ guildId, org }) {
  const A = STR.orgAdmin;
  const [list, setList] = useState(null);
  const [form, setForm] = useState({ email: '', name: '', notify: true });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }
  const [confirm, setConfirm] = useState(null);
  const base = `/member/guilds/${guildId}/organization/contacts`;
  const load = () => api.get(base).then(r => setList((r.data.contacts || []).filter(c => c.organizationId === org.id))).catch(() => setList([]));
  useEffect(() => { load(); }, [guildId, org.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const fail = err => setMsg({ ok: false, text: err.response?.data?.error || A.failed });
  const add = async e => {
    e.preventDefault();
    setBusy(true); setMsg(null);
    try {
      const { data } = await api.post(base, { organizationId: org.id, email: form.email.trim(), name: form.name.trim(), notify: form.notify });
      setMsg({ ok: true, text: (data.notified ? A.addedMail : A.added).replace('{email}', data.contact.email) });
      setForm({ email: '', name: '', notify: form.notify });
      load();
    } catch (err) { fail(err); } finally { setBusy(false); }
  };
  const setManager = (c, on) => api.patch(`${base}/${c.id}`, { manager: on }).then(load).catch(fail);
  const remove = c => api.delete(`${base}/${c.id}`).then(() => { setMsg({ ok: true, text: A.removed.replace('{name}', c.name) }); setConfirm(null); load(); }).catch(fail);
  const field = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-1.5 text-xs focus:outline-hidden focus:border-primary';
  return (
    <div className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-ink-2">{A.title}</h2>
        <p className="text-xs text-ink-4 mt-0.5">{A.hint}</p>
      </div>
      <form onSubmit={add} className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-ink-3 flex flex-col gap-1">{A.email}
          <input type="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} className={`${field} w-56`} />
        </label>
        <label className="text-xs text-ink-3 flex flex-col gap-1">{A.name}
          <input value={form.name} maxLength={100} onChange={e => setForm({ ...form, name: e.target.value })} className={`${field} w-44`} />
        </label>
        <label className="text-xs text-ink-3 flex items-center gap-1.5 pb-1.5"><input type="checkbox" checked={form.notify} onChange={e => setForm({ ...form, notify: e.target.checked })} />{A.notify}</label>
        <button type="submit" disabled={busy || !form.email.trim()} className="px-3 py-1.5 rounded-lg text-xs font-medium bg-primary text-white disabled:opacity-50">{A.add}</button>
      </form>
      {msg && <p role="status" className={`text-xs ${msg.ok ? 'text-emerald-400' : 'text-red-400'}`}>{msg.text}</p>}
      {!list ? <Loader2 className="animate-spin text-ink-4" size={16} /> : list.length === 0 ? <p className="text-xs text-ink-4">{A.empty}</p> : (
        <>
          <p className="text-xs text-ink-4">{A.count.replace('{n}', list.length)}</p>
          <ul className="divide-y divide-overlay/6">
            {list.map(c => (
              <li key={c.id} className="py-2 text-xs flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-ink-1 font-medium" translate="no">{c.name}</span>
                {c.email && <span className="text-ink-3" translate="no">{c.email}</span>}
                {c.admin && <span className="px-1.5 rounded bg-primary/15 text-primary-light">{A.admin}</span>}
                {c.self && <span className="text-ink-4">({A.you})</span>}
                <span className="text-ink-4">{c.lastAt ? `${A.open.replace('{n}', c.open)} · ${fmt(c.lastAt)}` : A.never}</span>
                <span className="ml-auto flex items-center gap-3">
                  {org.portalVisibility === 'manager' && (
                    <label className="flex items-center gap-1.5 text-ink-2" title={A.managerHint}>
                      <input type="checkbox" checked={c.manager} disabled={c.self || c.admin} onChange={e => setManager(c, e.target.checked)} />{A.manager}
                    </label>
                  )}
                  {!c.self && !c.admin && (confirm === c.id
                    ? <button type="button" onClick={() => remove(c)} className="text-red-400 hover:underline">{A.confirm}</button>
                    : <button type="button" onClick={() => setConfirm(c.id)} className="text-ink-3 hover:text-ink-1">{A.remove}</button>)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const day = d => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString(memberLocale) : '—');
const BOX = 'bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-2';
const daysLeft = c => Math.ceil((new Date(`${String(c.endsOn).slice(0, 10)}T23:59:59`) - Date.now()) / 864e5);
const plain = v => String(v || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');

// What is left of a contract, and what should worry: said in words, the bar only repeats it
function Contract({ c }) {
  const O = STR.orgPage, G = STR.orgTabs, hours = c.kind === 'hours';
  const round = n => Math.round(n * 10) / 10;
  const amount = n => (hours ? G.hours.replace('{h}', round(n)) : G.ticketsLeft.replace('{n}', n));
  const active = c.state === 'active', days = active && c.endsOn ? daysLeft(c) : null;
  return (
    <div className="space-y-1.5">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ink-1 font-medium" translate="no">{c.name}</span>
        <span className={`text-xs ${active ? 'text-emerald-400' : 'text-ink-3'}`}>{active ? O.current : c.state === 'upcoming' ? O.upcoming : O.ended}</span>
        {active && c.kind !== 'unlimited' && c.percent >= 80 && <span className="text-xs px-1.5 rounded bg-amber-500/15 text-amber-400">{G.low}</span>}
        {days != null && days >= 0 && days <= 30 && <span className="text-xs px-1.5 rounded bg-amber-500/15 text-amber-400">{G.ending.replace('{n}', days)}</span>}
      </p>
      {c.kind === 'unlimited' ? <p className="text-xs text-ink-2">{STR.contractUnlimited}</p> : (<>
        <p className="text-xs text-ink-2">{active && <strong className="text-ink-1">{G.left.replace('{n}', amount(Math.max(0, c.remaining ?? c.quota - c.used)))}</strong>}{active && ' · '}{O.used.replace('{used}', hours ? `${round(c.used)} h` : c.used).replace('{quota}', hours ? `${c.quota} h` : c.quota)}</p>
        <span className="block max-w-80 h-1.5 rounded bg-overlay/8 overflow-hidden" aria-hidden="true"><span className={`block h-full ${c.percent >= 100 ? 'bg-red-400' : c.percent >= 80 ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${Math.min(100, c.percent || 0)}%` }} /></span>
      </>)}
      <p className="text-xs text-ink-3">{`${day(c.startsOn)} → ${day(c.endsOn)}`}</p>
    </div>
  );
}

const PAGE = 20;
function OrgTickets({ guild, org }) {
  const G = STR.orgTabs;
  const [state, setState] = useState('all');
  const [who, setWho] = useState('');
  const [q, setQ] = useState('');
  const [shown, setShown] = useState(PAGE);
  const people = [...new Set(org.tickets.map(t => t.by).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const words = plain(q).split(/\s+/).filter(Boolean);
  const list = org.tickets.filter(t => (state === 'all' || (state === 'open') === (t.status === 'open')) && (!who || t.by === who) && words.every(w => plain(`#${t.id} ${t.subject || ''}`).includes(w)));
  if (!org.tickets.length) return <p className="text-sm text-ink-3">{STR.orgPage.noTicket}</p>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div role="group" aria-label={G.state} className="flex gap-1">
          {[['all', G.any], ['open', G.open], ['closed', G.closed]].map(([v, label]) => <button key={v} type="button" aria-pressed={state === v} onClick={() => { setState(v); setShown(PAGE); }} className={`px-3 py-2 rounded-lg text-xs font-medium border ${state === v ? 'bg-primary/15 text-primary-light border-primary/40' : 'text-ink-2 border-overlay/10 hover:text-ink-1'}`}>{label}</button>)}
        </div>
        {people.length > 1 && <label className="text-xs text-ink-3 flex-1 min-w-36 max-w-60">{G.who}<select value={who} onChange={e => { setWho(e.target.value); setShown(PAGE); }} className={`${INPUT} mt-1`}><option value="">{G.everyone}</option>{people.map(p => <option key={p} value={p}>{p}</option>)}</select></label>}
        <input value={q} onChange={e => { setQ(e.target.value); setShown(PAGE); }} aria-label={G.search} placeholder={G.search} className={`${INPUT} flex-1 min-w-40 w-auto!`} />
      </div>
      <p role="status" className={list.length ? 'sr-only' : 'text-sm text-ink-3'}>{list.length ? G.ticketsLeft.replace('{n}', list.length) : STR.news.noMatch}</p>
      <ul className="space-y-2">{list.slice(0, shown).map(t => <li key={t.id}><TicketRow guildId={guild.id} t={t} by={t.by} /></li>)}</ul>
      {list.length > shown && <button type="button" onClick={() => setShown(n => n + PAGE)} className="tap text-sm text-primary-light underline">{STR.news.more.replace('{n}', list.length - shown)}</button>}
    </div>
  );
}

function Assets({ org }) {
  const O = STR.orgPage;
  if (!org.assets.length) return <p className="text-sm text-ink-3">{O.noAsset}</p>;
  return (
    <div className={`${BOX} overflow-x-auto`} tabIndex={0} role="region" aria-label={O.assets}>
      <table className="w-full text-xs">
        <thead><tr className="text-left text-ink-3"><th scope="col" className="py-1 pr-3 font-medium">{STR.orgTabs.name}</th><th scope="col" className="py-1 pr-3 font-medium">{O.type}</th><th scope="col" className="py-1 pr-3 font-medium">{O.status}</th><th scope="col" className="py-1 pr-3 font-medium">{O.serial}</th><th scope="col" className="py-1 font-medium">{O.location}</th></tr></thead>
        <tbody>{org.assets.map(a => <tr key={a.id} className="border-t border-overlay/6"><td className="py-2 pr-3 text-ink-1 font-medium" translate="no">{a.name}</td><td className="py-2 pr-3 text-ink-3" translate="no">{a.type}</td><td className="py-2 pr-3 text-ink-2">{O.assetStatus[a.status] || a.status}</td><td className="py-2 pr-3 text-ink-3" translate="no">{a.serial || '—'}</td><td className="py-2 text-ink-3" translate="no">{a.location || '—'}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

function Overview({ guild, org, onTickets }) {
  const G = STR.orgTabs, current = org.contracts.filter(c => c.state === 'active');
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {[[G.openNow, org.stats.open], [G.solved, org.stats.closed90], ...(org.stats.avgHours != null ? [[G.average, G.hours.replace('{h}', org.stats.avgHours)]] : [])].map(([k, v]) => (
          <div key={k} className="bg-surface-card border border-overlay/6 rounded-2xl p-3 flex flex-col-reverse justify-end"><dt className="text-xs text-ink-3">{k}</dt><dd className="text-xl font-bold text-ink-1">{v}</dd></div>
        ))}
      </dl>
      {current.length > 0 && <div className={BOX}><h2 className="text-sm font-semibold text-ink-2">{G.contract}</h2>{current.map((c, i) => <Contract key={i} c={c} />)}</div>}
      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-ink-2">{G.latest}</h2>
        {org.tickets.length === 0 ? <p className="text-sm text-ink-3">{STR.orgPage.noTicket}</p> : <ul className="space-y-2">{org.tickets.slice(0, 3).map(t => <li key={t.id}><TicketRow guildId={guild.id} t={t} by={t.by} /></li>)}</ul>}
        {org.tickets.length > 3 && <button type="button" onClick={onTickets} className="tap text-sm text-primary-light underline">{G.allTickets}</button>}
      </div>
    </div>
  );
}

// « Mon organisation » (v8, by tabs since v20.1): contracts, inventory and tickets of the
// organisations whose tickets the member may read, one organisation at a time
export function OrgPage({ orgs }) {
  const [params, setParams] = useSearchParams();
  const tabs = useRef([]);
  if (!orgs) return <div className="flex justify-center py-16"><Loader2 className="animate-spin text-ink-4" /></div>;
  if (!orgs.length) return <p className="text-sm text-ink-3">{STR.orgPage.noTicket}</p>;
  const key = o => `${o.guild.id}-${o.org.id}`, G = STR.orgTabs;
  const chosen = orgs.find(o => key(o) === params.get('org')) || orgs[0];
  const { guild, org } = chosen, reads = org.canRead !== false;
  const list = [...(reads ? [['resume', G.overview], ['tickets', G.tickets, org.tickets.length], ['contrats', G.contracts, org.contracts.length], ['parc', G.assets, org.assets.length]] : []), ...(org.admin ? [['contacts', G.contacts]] : [])];
  const tab = (list.find(([id]) => id === params.get('onglet')) || list[0])[0];
  const go = changes => setParams(p => { const n = new URLSearchParams(p); Object.entries(changes).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k))); return n; }, { replace: true });
  const onKey = (e, i) => {
    const to = { ArrowRight: (i + 1) % list.length, ArrowLeft: (i - 1 + list.length) % list.length, Home: 0, End: list.length - 1 }[e.key];
    if (to == null) return;
    e.preventDefault(); go({ onglet: list[to][0] }); tabs.current[to]?.focus();
  };
  return (
    <section className="space-y-4" aria-label={org.name}>
      {orgs.length > 1 && <label className="block text-sm text-ink-2 font-medium">{G.which}<select value={key(chosen)} onChange={e => go({ org: e.target.value, onglet: '' })} className={`${INPUT} mt-1`} translate="no">{orgs.map(o => <option key={key(o)} value={key(o)}>{o.org.name} · {o.guild.name}</option>)}</select></label>}
      <h1 className="text-xl font-bold text-ink-1 flex flex-wrap items-center gap-2"><Building2 size={18} className="text-primary-light" aria-hidden="true" /><span translate="no">{org.name}</span><span className="text-xs font-normal text-ink-3" translate="no">{guild.name}</span></h1>
      {list.length > 1 && <div role="tablist" aria-label={STR.orgPage.title} className="flex flex-wrap gap-1 border-b border-overlay/8">
        {list.map(([id, label, n], i) => <button key={id} ref={el => { tabs.current[i] = el; }} type="button" role="tab" id={`org-tab-${id}`} aria-controls="org-panel" aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onKeyDown={e => onKey(e, i)} onClick={() => go({ onglet: id })} className={`px-3 py-2 -mb-px text-sm font-medium border-b-2 ${tab === id ? 'border-primary text-ink-1' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>{label}{n > 0 && <span className="ml-1.5 text-xs text-ink-3">{n}</span>}</button>)}
      </div>}
      <div key={`${key(chosen)}-${tab}`} {...(list.length > 1 ? { role: 'tabpanel', id: 'org-panel', 'aria-labelledby': `org-tab-${tab}` } : {})}>
        {tab === 'resume' && <Overview guild={guild} org={org} onTickets={() => go({ onglet: 'tickets' })} />}
        {tab === 'tickets' && <OrgTickets guild={guild} org={org} />}
        {tab === 'contrats' && (org.contracts.length === 0 ? <p className="text-sm text-ink-3">{STR.orgPage.noContract}</p> : <ul className="space-y-2">{org.contracts.map((c, i) => <li key={i} className={BOX}><Contract c={c} /></li>)}</ul>)}
        {tab === 'parc' && <Assets org={org} />}
        {tab === 'contacts' && <OrgContacts guildId={guild.id} org={org} />}
      </div>
    </section>
  );
}
