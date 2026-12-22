import React, { useEffect, useState } from 'react';
import { Building2, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { STR, memberLocale } from '../../i18n/member';
import api from '../../api';
import { fmt } from './shell';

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

// « Mon organisation » (v8): contracts, inventory and history of the organisations whose tickets the
// member may read — one block per organisation of each space
export function OrgPage({ orgs }) {
  const O = STR.orgPage;
  if (!orgs) return <Loader2 className="animate-spin text-ink-4" />;
  const day = d => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString(memberLocale) : '—');
  const box = 'bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-2';
  return (
    <div className="space-y-6">
      {orgs.map(({ guild, org }) => (
        <section key={`${guild.id}-${org.id}`} className="space-y-3" aria-label={org.name}>
          <h1 className="text-lg font-bold text-ink-1 flex items-center gap-2"><Building2 size={18} className="text-primary-light" aria-hidden="true" /><span translate="no">{org.name}</span><span className="text-xs font-normal text-ink-4" translate="no">{guild.name}</span></h1>
          {org.admin && <OrgContacts guildId={guild.id} org={org} />}
          {org.canRead !== false && (<>
          <p className="text-xs text-ink-3">{`${org.stats.open} ${O.open} · ${org.stats.closed90} ${O.closed90}${org.stats.avgHours != null ? ` · ${O.avg.replace('{h}', org.stats.avgHours)}` : ''}`}</p>
          <div className={box}>
            <h2 className="text-sm font-semibold text-ink-2">{O.contracts}</h2>
            {org.contracts.length === 0 ? <p className="text-xs text-ink-4">{O.noContract}</p> : (
              <ul className="space-y-1.5">
                {org.contracts.map((c, i) => (
                  <li key={i} className="text-xs flex flex-wrap items-center gap-2">
                    <span className="text-ink-1 font-medium" translate="no">{c.name}</span>
                    <span className={c.state === 'active' ? 'text-emerald-400' : 'text-ink-4'}>{c.state === 'active' ? O.current : c.state === 'upcoming' ? O.upcoming : O.ended}</span>
                    <span className="text-ink-3">{`${day(c.startsOn)} → ${day(c.endsOn)}`}</span>
                    {c.kind === 'unlimited' ? <span className="text-ink-3">{STR.contractUnlimited}</span> : (
                      <span className="flex items-center gap-1.5 text-ink-3">{O.used.replace('{used}', c.kind === 'hours' ? `${Math.round(c.used * 10) / 10} h` : c.used).replace('{quota}', c.kind === 'hours' ? `${c.quota} h` : c.quota)}
                        <span className="inline-block w-20 h-1.5 rounded bg-overlay/8 overflow-hidden" aria-hidden="true"><span className={`block h-full ${c.percent >= 100 ? 'bg-red-400' : c.percent >= 80 ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${Math.min(100, c.percent || 0)}%` }} /></span>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className={box}>
            <h2 className="text-sm font-semibold text-ink-2">{O.assets}</h2>
            {org.assets.length === 0 ? <p className="text-xs text-ink-4">{O.noAsset}</p> : (
              <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={O.assets}>
                <table className="w-full text-xs">
                  <thead><tr className="text-left text-ink-4"><th className="py-1 pr-3 font-medium">{O.type}</th><th className="py-1 pr-3 font-medium"><span className="sr-only">{O.assets}</span></th><th className="py-1 pr-3 font-medium">{O.status}</th><th className="py-1 pr-3 font-medium">{O.serial}</th><th className="py-1 font-medium">{O.location}</th></tr></thead>
                  <tbody>{org.assets.map(a => <tr key={a.id} className="border-t border-overlay/6"><td className="py-1 pr-3 text-ink-3" translate="no">{a.type}</td><td className="py-1 pr-3 text-ink-1" translate="no">{a.name}</td><td className="py-1 pr-3 text-ink-2">{O.assetStatus[a.status] || a.status}</td><td className="py-1 pr-3 text-ink-3" translate="no">{a.serial || '—'}</td><td className="py-1 text-ink-3" translate="no">{a.location || '—'}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </div>
          <div className={box}>
            <h2 className="text-sm font-semibold text-ink-2">{O.history}</h2>
            {org.tickets.length === 0 ? <p className="text-xs text-ink-4">{O.noTicket}</p> : (
              <ul className="divide-y divide-overlay/6">
                {org.tickets.map(t => (
                  <li key={t.id} className="py-1.5 text-xs flex flex-wrap items-center gap-2">
                    <Link to={`/espace/${guild.id}/${t.id}`} className="text-ink-1 hover:underline">{`#${t.id} ${t.subject || ''}`}</Link>
                    <span className="text-ink-4">{STR.orgBy.replace('{name}', t.by || '—')}</span>
                    <span className="ml-auto text-ink-4">{`${fmt(t.createdAt)}${t.closedAt ? ` → ${fmt(t.closedAt)}` : ''}`}</span>
                    <span className={t.status === 'open' ? 'text-sky-400' : 'text-ink-3'}>{t.status === 'open' ? STR.status.received : STR.status.closed}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          </>)}
        </section>
      ))}
    </div>
  );
}
