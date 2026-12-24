import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FlaskConical, Loader2 } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { useAuth } from '../../App';
import { fmtDate } from '../../utils/format';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import Folds from '../../components/Fold';
import ObjectPicker, { INPUT, searchTickets } from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { Loading } from '../../components/boards/parts';
import { CostHeader, money, readAmount, span, writeAmount } from '../../components/costs';
import { Breakdown } from './TicketCost';

// The rates (v21.4): the one of the space, then by team, then by person; tried on the last 30 days before
// they are saved, and every change is kept. Founders write them; the permission of the costs reads them.
const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'CAD'];
const texts = m => Object.fromEntries(Object.entries(m || {}).map(([k, c]) => [k, writeAmount(c)]));
const draftOf = s => ({ currency: s.currency, space: s.defaultRateCents ? writeAmount(s.defaultRateCents) : '', fixed: s.fixedCents ? writeAmount(s.fixedCents) : '', teams: texts(s.teamRates), users: texts(s.userRates) });
const amounts = m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, readAmount(v)]).filter(([, c]) => c !== null));
const bodyOf = d => ({ currency: d.currency, defaultRateCents: readAmount(d.space) ?? 0, fixedCents: readAmount(d.fixed) ?? 0, teamRates: amounts(d.teams), userRates: amounts(d.users) });
const wrongIn = b => [b.defaultRateCents, b.fixedCents, ...Object.values(b.teamRates), ...Object.values(b.userRates)].some(Number.isNaN);
const same = (a, b) => JSON.stringify([a.currency, a.defaultRateCents, a.fixedCents, Object.entries(a.teamRates).sort(), Object.entries(a.userRates).sort()]) === JSON.stringify([b.currency, b.defaultRateCents, b.fixedCents, Object.entries(b.teamRates).sort(), Object.entries(b.userRates).sort()]);
const WHAT = { currency: 'Devise', default: 'Taux de l\'espace', fixed: 'Forfait par ticket' };

function Amount({ id, label, own, hint, value, onChange, readOnly, first }) {
  const bad = Number.isNaN(readAmount(value)), uid = `montant-${id}`;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-xs">
      <label htmlFor={uid} className="min-w-0 flex-1 basis-32 text-ink-1 wrap-anywhere"><span translate={own ? 'no' : undefined}>{label}</span>{hint && <span className="block text-ink-3">{hint}</span>}</label>
      <input id={uid} ref={first} inputMode="decimal" value={value} readOnly={readOnly} onChange={e => onChange(e.target.value)} placeholder="—" aria-invalid={bad || undefined} aria-describedby={bad ? `${uid}-faux` : undefined} className={`${INPUT} w-28! text-right tabular-nums ${bad ? 'border-red-500!' : ''}`} />
      {bad && <p id={`${uid}-faux`} className="w-full text-red-400">Un montant, par exemple 45 ou 45,50.</p>}
    </div>
  );
}

function Changes({ list, currency }) {
  const v = (x, c) => (c === null || c === undefined ? 'aucun' : x.what === 'currency' ? c : money(c, currency));
  return <ul className="text-xs text-ink-2 space-y-0.5">{list.map((x, i) => <li key={i} className="wrap-anywhere">{x.name ? <span translate="no">{x.name}</span> : <span>{WHAT[x.what] || (x.what === 'team' ? 'Équipe supprimée' : 'Personne partie')}</span>}{' : '}<span className="text-ink-3">{v(x, x.from)}</span>{' → '}<strong className="font-semibold text-ink-1">{v(x, x.to)}</strong></li>)}</ul>;
}

function Trial({ body, ready }) {
  const [ticket, setTicket] = useState(null), [got, setGot] = useState(null), [busy, setBusy] = useState(false);
  const written = JSON.stringify([body, ticket?.id || null]), now = useRef(written);
  now.current = written;
  const run = async () => {
    setBusy(true);
    // An answer about rates changed meanwhile is not shown
    try { const { data } = await api.post('/costs/settings/try', { settings: body, ticketId: ticket?.id }); if (now.current === written) setGot({ written, ...data }); else toast('Les taux ont changé pendant l\'essai : relance-le.'); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const r = got?.written === written ? got : null;
  return (
    <section aria-labelledby="essai-taux" className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3">
      <div><h2 id="essai-taux" className="text-sm font-semibold text-ink-1">Essayer avant d'enregistrer</h2><p className="text-xs text-ink-3">Les 30 derniers jours, recalculés avec les taux écrits ici. Rien n'est enregistré.</p></div>
      <ObjectPicker value={ticket} onPick={setTicket} search={searchTickets} label="Ticket à détailler (facultatif)" placeholder="Un ticket à détailler (facultatif)" />
      <button type="button" onClick={run} disabled={busy || !ready} className={SECONDARY}>{busy ? <Loader2 size={12} className="animate-spin" /> : <FlaskConical size={12} aria-hidden="true" />}Essayer ces taux</button>
      <div role="status" className="space-y-3">
        {got && !r && !busy && <p className="text-xs text-ink-3">Les taux ont changé depuis le dernier essai.</p>}
        {r && <>
          <dl className="grid grid-cols-2 gap-2 text-xs text-ink-3">
            <div><dt>Aujourd'hui</dt><dd className="text-lg font-bold text-ink-2 tabular-nums">{money(r.before.totalCents, r.currency.before)}</dd></div>
            <div><dt>Avec ces taux</dt><dd className="text-lg font-bold text-ink-1 tabular-nums">{money(r.after.totalCents, r.currency.after)}</dd></div>
          </dl>
          <p className="text-xs text-ink-2">{r.changed ? `${r.changed} ticket(s) sur ${r.read} changent de coût.` : 'Aucun ticket ne change de coût sur ces 30 jours.'}</p>
          {r.after.unratedSeconds > 0 && <p className="text-xs text-amber-400">{`${span(r.after.unratedSeconds)} resteraient sans taux.`}</p>}
          {[['Par personne', r.people], ['Tickets qui changent le plus', r.tickets]].map(([title, rows]) => rows.length > 0 && (
            <div key={title} className="text-xs"><h3 className="font-semibold text-ink-2">{title}</h3><ul>{rows.map(x => <li key={x.key} className="flex flex-wrap justify-between gap-x-3 py-1"><span className="min-w-0 wrap-anywhere text-ink-1" translate="no">{x.label}</span><span className="tabular-nums text-ink-3">{money(x.before, r.currency.before)}{' → '}<strong className="text-ink-1">{money(x.after, r.currency.after)}</strong></span></li>)}</ul></div>))}
          {r.ticket && <div className="space-y-2"><h3 className="text-xs font-semibold text-ink-2" translate="no">{ticket?.name}</h3><p className="text-xs text-ink-3">{`Aujourd'hui : ${money(r.ticket.before.totalCents, r.currency.before)}`}</p><Breakdown c={r.ticket.after} open={false} /></div>}
        </>}
      </div>
    </section>
  );
}

export default function CostRates() {
  const { user } = useAuth(), founder = user?.role === 'fondateur';
  const [params] = useSearchParams(), person = params.get('personne');
  const [saved, setSaved] = useState(null), [d, setD] = useState(null), [staff, setStaff] = useState([]), [teams, setTeams] = useState([]), [history, setHistory] = useState(null);
  const [open, setOpen] = useState(person ? 'users' : 'space'), [q, setQ] = useState(''), [busy, setBusy] = useState(false);
  const target = useRef(null), read = s => { setSaved(s); setD(draftOf(s)); };
  const past = () => api.get('/costs/settings/history').then(r => setHistory(Array.isArray(r.data?.history) ? r.data.history : [])).catch(() => setHistory(false));
  useEffect(() => {
    const list = u => api.get(u).then(r => (Array.isArray(r.data) ? r.data : [])).catch(() => []);
    Promise.all([api.get('/costs/settings').then(r => r.data), list('/tickets/staff'), list('/teams')]).then(([s, p, t]) => { setStaff(p); setTeams(t); read(s); }).catch(() => setSaved(false));
    past();
  }, []);
  const ready = !!d;
  useEffect(() => { if (ready && person) target.current?.focus(); }, [ready, person]);
  const body = useMemo(() => (d ? bodyOf(d) : null), [d]);
  const wrong = !!body && wrongIn(body), dirty = !!body && !!saved && (wrong || !same(body, bodyOf(draftOf(saved))));
  useLeaveGuard(dirty && !busy);
  if (saved === false) return <p role="alert" className="p-6 text-sm text-ink-3">Les taux ne répondent pas. Recharge la page.</p>;
  if (!d) return <Loading />;
  const save = async () => {
    setBusy(true);
    try { read((await api.put('/costs/settings', body)).data); past(); toast.success('Taux enregistrés'); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const rate = (k, id, v) => setD(x => ({ ...x, [k]: { ...x[k], [id]: v } }));
  const count = m => Object.values(m).filter(v => String(v).trim()).length;
  const people = [...staff.map(p => ({ id: String(p.user_id), name: p.username })), ...Object.entries(saved.people || {}).filter(([id]) => !staff.some(p => String(p.user_id) === id)).map(([id, name]) => ({ id, name, gone: true }))];
  const found = people.filter(p => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  const base = readAmount(d.space);
  const folds = [
    { id: 'space', title: 'Pour tout l\'espace', summary: base ? `${money(base, d.currency)} de l'heure` : 'Aucun taux : le temps des autres n\'est pas compté', content: (
      <div className="divide-y divide-overlay/5">
        <label className="flex items-center justify-between gap-3 py-1.5 text-xs text-ink-1"><span>Devise</span><select value={d.currency} disabled={!founder} onChange={e => setD({ ...d, currency: e.target.value })} className={`${INPUT} w-28!`}>{CURRENCIES.map(c => <option key={c}>{c}</option>)}</select></label>
        <Amount id="espace" label="Taux horaire de l'espace" hint="Quand ni la personne ni l'équipe n'ont le leur." value={d.space} readOnly={!founder} onChange={v => setD({ ...d, space: v })} />
        <Amount id="forfait" label="Forfait par ticket" hint="Ajouté une fois à chaque ticket ouvert." value={d.fixed} readOnly={!founder} onChange={v => setD({ ...d, fixed: v })} />
      </div>) },
    { id: 'teams', title: 'Par équipe', summary: `${count(d.teams)} équipe(s) avec leur taux`, content: teams.length ? <div className="divide-y divide-overlay/5"><p className="pb-2 text-xs text-ink-3">Passe avant le taux de l'espace. Vide : celui de l'espace.</p>{teams.map(t => <Amount key={t.id} id={`e${t.id}`} label={t.name} own value={d.teams[t.id] ?? ''} readOnly={!founder} onChange={v => rate('teams', t.id, v)} />)}</div> : <p className="text-xs text-ink-3">Aucune équipe.</p> },
    { id: 'users', title: 'Par personne', summary: `${count(d.users)} personne(s) avec leur taux`, content: (
      <div className="divide-y divide-overlay/5"><p className="pb-2 text-xs text-ink-3">Passe avant tous les autres. Vide : celui de l'équipe du ticket, sinon de l'espace.</p>
        {people.length > 8 && <div className="py-2"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Chercher une personne" aria-label="Chercher une personne" className={INPUT} /></div>}
        {found.map(p => <Amount key={p.id} id={`p${p.id}`} label={p.name} own hint={p.gone ? 'Ne fait plus partie du staff : son temps passé garde ce taux.' : null} first={p.id === person ? target : undefined} value={d.users[p.id] ?? ''} readOnly={!founder} onChange={v => rate('users', p.id, v)} />)}</div>) },
    { id: 'history', title: 'Changements précédents', summary: history?.length ? <><span>Le dernier :</span> <time>{fmtDate(history[0].at)}</time></> : 'Aucun pour le moment', content: !history ? <p className="text-xs text-ink-3">Indisponible.</p> : !history.length ? <p className="text-xs text-ink-3">L'historique commence au prochain enregistrement.</p> : (
      <ol className="divide-y divide-overlay/6">{history.map((h, i) => (
        <li key={h.id} className="py-2 space-y-1"><p className="flex flex-wrap items-center gap-x-2 text-xs text-ink-3"><time className="text-ink-1">{fmtDate(h.at)}</time>{h.by && <span translate="no">{h.by}</span>}{i === 0 ? <span className="ml-auto">En place</span> : founder && h.settings && <button type="button" onClick={() => { setD(draftOf(h.settings)); toast.success('Taux repris ici, à enregistrer'); }} className="ml-auto py-1 text-primary-light hover:underline">Reprendre ces taux</button>}</p><Changes list={h.changes} currency={h.settings?.currency} /></li>))}</ol>) },
  ];
  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-6xl">
      <CostHeader here="/couts/taux">
        {dirty && <span role="status" className="text-xs text-amber-400">Modifications non enregistrées</span>}
        {founder && <button type="button" onClick={save} disabled={busy || !dirty || wrong} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Enregistrer les taux</button>}
      </CostHeader>
      <p className="text-sm text-ink-3">Le premier taux trouvé est retenu : celui de la personne, sinon de l'équipe du ticket, sinon de l'espace. Un taux changé vaut aussi pour le temps déjà passé.</p>
      {!founder && <p className="text-xs text-ink-3">Tu peux lire les taux. Les fondateurs les changent.</p>}
      <div className={`grid gap-5 items-start ${founder ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]' : ''}`}>
        <Folds items={folds} open={open} onOpen={setOpen} />
        {founder && <Trial body={body} ready={!wrong} />}
      </div>
      <Link to="/couts" className="inline-block text-xs text-primary-light hover:underline">Voir le rapport</Link>
    </div>
  );
}
