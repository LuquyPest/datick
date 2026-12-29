import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import api from '../../api';
import { privacyHref } from '../../utils/privacy';
import { useInstanceInfo } from '../../hooks/useInstanceInfo';
import { STR, memberLocale } from '../../i18n/member';
import { GuildPicker, useGuilds } from './guilds';
import { INPUT } from './shell';

// « Mes données » (v23.5): a member asks something about their data, and follows it. Shown only for the spaces
// that offer it (Réglages → Données personnelles); the answer is given by a person, nothing is done by itself
const KINDS = ['access', 'rectification', 'erasure', 'objection', 'restriction', 'portability'];
const day = d => new Date(`${d}T12:00:00`).toLocaleDateString(memberLocale, { dateStyle: 'long' });
const TONE = { open: 'bg-sky-500/10 text-sky-400', answered: 'bg-emerald-500/10 text-emerald-400', refused: 'bg-overlay/6 text-ink-2', withdrawn: 'bg-overlay/6 text-ink-2' };

function One({ r }) {
  const D = STR.myData;
  return (
    <li className="space-y-1.5 rounded-2xl border border-overlay/6 bg-surface-card p-4 text-sm text-ink-2">
      <div className="flex flex-wrap items-center gap-2"><h3 className="min-w-0 font-semibold text-ink-1 wrap-anywhere">{D.kinds[r.kind][0]}</h3><span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${TONE[r.state]}`}>{D.states[r.state]}</span></div>
      <p className="text-xs text-ink-3">{D.sent.replace('{date}', day(r.receivedOn))}{r.state === 'open' && ` · ${D.due.replace('{date}', day(r.dueOn))}`}{r.answeredOn && ` · ${D.answered.replace('{date}', day(r.answeredOn))}`}</p>
      {r.message && <p className="whitespace-pre-wrap wrap-anywhere">{r.message}</p>}
      {r.extensionReason && <p className="wrap-anywhere"><span className="text-ink-3">{D.extended}</span> {r.extensionReason}</p>}
      {r.answer && <div className="rounded-xl bg-primary/8 p-3"><p className="text-xs text-ink-3">{D.answer}</p><p className="whitespace-pre-wrap wrap-anywhere text-ink-1">{r.answer}</p></div>}
      {r.state !== 'open' && r.state !== 'withdrawn' && !r.answer && <p className="text-xs text-ink-3">{D.elsewhere}</p>}
    </li>
  );
}

export default function MyData() {
  const D = STR.myData, info = useInstanceInfo(), { guilds, guildId, setGuildId } = useGuilds(), offered = guilds?.filter(g => g.dataRequests);
  const id = offered?.some(g => g.id === guildId) ? guildId : offered?.[0]?.id;
  const [data, setData] = useState(null), [kind, setKind] = useState('access'), [message, setMessage] = useState(''), [busy, setBusy] = useState(false), [said, setSaid] = useState(null);
  const url = `/member/guilds/${id}/privacy`;
  useEffect(() => {
    if (!id) return undefined;
    let live = true;
    setData(null); setSaid(null);
    api.get(url).then(r => live && setData(r.data?.requests ? r.data : false)).catch(() => live && setData(false));
    return () => { live = false; };
  }, [id, url]);
  if (guilds && !id) return <p className="text-sm text-ink-3">{D.off}</p>;
  if (!guilds || data === null) return <div className="flex justify-center py-16"><Loader2 className="animate-spin text-ink-4" /></div>;
  if (!data) return <p role="alert" className="text-sm text-ink-3">{D.failed}</p>;
  if (!data.on) return <p className="text-sm text-ink-3">{D.off}</p>;
  const running = data.requests.some(r => r.kind === kind && r.state === 'open');
  const send = async e => {
    e.preventDefault(); setBusy(true); setSaid(null);
    try { setData((await api.post(url, { kind, message })).data); setMessage(''); setSaid({ ok: true, text: D.done }); } catch (err) { setSaid({ ok: false, text: err.response?.data?.error || D.failed }); }
    setBusy(false);
  };
  return (
    <div className="space-y-6">
      <div><h1 className="text-lg font-bold text-ink-1">{D.title}</h1><p className="mt-1 text-sm text-ink-3">{D.intro}{' '}<a href={privacyHref(info)} className="underline hover:text-ink-1">{STR.privacy}</a></p></div>
      <GuildPicker guilds={offered} guildId={id} setGuildId={setGuildId} />
      {data.requests.length > 0 && <section aria-labelledby="mes-demandes" className="space-y-2"><h2 id="mes-demandes" className="text-sm font-semibold text-ink-1">{D.mine}</h2><ul className="space-y-2">{data.requests.map(r => <One key={r.id} r={r} />)}</ul></section>}
      <form onSubmit={send} className="space-y-4 rounded-2xl border border-overlay/6 bg-surface-card p-4">
        <fieldset><legend className="mb-2 text-sm font-semibold text-ink-1">{D.what}</legend>
          <div className="space-y-2">{KINDS.map(k => (
            <label key={k} className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 ${kind === k ? 'border-primary bg-primary/8' : 'border-overlay/8'}`}>
              <input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} className="mt-1 shrink-0 accent-primary" />
              <span className="min-w-0"><span className="block text-sm font-medium text-ink-1">{D.kinds[k][0]}</span><span className="block text-xs text-ink-3">{D.kinds[k][1]}</span></span>
            </label>
          ))}</div>
        </fieldset>
        <label className="block"><span className="mb-1 block text-sm text-ink-2">{D.more}</span><textarea rows={4} maxLength={5000} value={message} onChange={e => setMessage(e.target.value)} className={INPUT} /></label>
        {running && <p className="text-xs text-amber-400">{D.running}</p>}
        <button type="submit" disabled={busy || running} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}{D.send}</button>
        <p role={said && !said.ok ? 'alert' : 'status'} className={`text-sm empty:hidden ${said?.ok ? 'text-emerald-400' : 'text-red-400'}`}>{said?.text}</p>
      </form>
    </div>
  );
}
