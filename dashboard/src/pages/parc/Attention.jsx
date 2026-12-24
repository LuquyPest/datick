import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, BellOff, CalendarClock, CircleCheckBig, Copy, EyeOff, FileText, HandHelping, KeyRound, Loader2, Package, Radio, ShieldAlert, UserRoundX, Users, Wrench } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { Popover } from '../../components/FilterChips';
import { INPUT } from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { inDays, untilText } from '../../utils/assets';
import { fmtDate, fmtDay } from '../../utils/format';
import { HandOver, RepairEnd, Retire } from './Gestures';

// Parc → À traiter (v19.4, utils/assetAttention.js): what waits for someone, by subject, each line with
// what settles it on the spot. A line can be set aside: it comes back when its value changes.
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };
const end = word => x => <><span>{word}</span> <span className="tabular-nums">{fmtDay(x.on)}</span>, <span>{untilText(x.on)}</span></>;
const since = x => (x.since ? <><span>depuis le</span> <time>{fmtDay(String(x.since).slice(0, 10))}</time></> : null);
const DATE_KEY = { warranty: 'warrantyEndsOn', support: 'supportEndsOn', licence: 'licenceExpiresOn' };
export const KINDS = {
  loan_late: { label: 'Prêts en retard', icon: HandHelping, late: true, text: x => <><span translate="no">{x.person}</span> · {end('à rendre le')(x)}</> },
  loan_due: { label: 'Prêts à remettre', icon: HandHelping, text: x => <><span translate="no">{x.person}</span> · {end('réservé à partir du')(x)}</> },
  repair: { label: 'Réparations qui traînent', icon: Wrench, late: true, text: x => <>{x.note && <><span translate="no">{x.note}</span> · </>}{x.on ? end('retour prévu le')(x) : <><span>En maintenance</span> {since(x)}</>}</> },
  licence: { label: 'Licences qui finissent', icon: KeyRound, text: end('fin le') },
  seats: { label: 'Sièges dépassés', icon: Users, late: true, text: x => `${x.used} sièges attribués pour ${x.limit} achetés` },
  warranty: { label: 'Garanties qui finissent', icon: ShieldAlert, text: end('fin le') },
  support: { label: 'Supports qui finissent', icon: CalendarClock, text: end('fin le') },
  contract: { label: 'Contrats à revoir', icon: FileText, text: x => <>{x.quota && <span>Presque consommé</span>}{x.quota && x.on && ' · '}{x.on && end('fin le')(x)}</> },
  stock: { label: 'Stocks bas', icon: Package, text: x => `il en reste ${x.used}, seuil ${x.limit}` },
  owner: { label: 'Sans propriétaire', icon: UserRoundX, text: x => <><span>En service, chez personne</span> {since(x)}</> },
  unseen: { label: 'Plus vus', icon: EyeOff, text: x => <><span>Vu par une source pour la dernière fois le</span> <time>{fmtDay(String(x.since).slice(0, 10))}</time></> },
  serial: { label: 'Même n° de série', icon: Copy, text: x => <><span>N° de série</span> <span translate="no" className="font-mono">{x.note}</span></> },
  source: { label: 'Sources en panne', icon: Radio, late: true, text: x => <span>{x.note}</span> },
};
const whereOf = x => (x.assetId ? `/parc/${x.assetId}${{ seats: '?onglet=garantie', loan_late: '?onglet=prets', loan_due: '?onglet=prets' }[x.kind] || ''}`
  : x.kind === 'contract' ? `/organisations/${x.orgId}` : x.kind === 'stock' ? `/parc?vue=consommables&ouvrir=${x.ref}` : '/parc?vue=sources');
const ways = [{ days: 30, label: 'Me le redire dans 30 jours' }, { days: null, label: 'Ne plus le signaler' }];

// One value to give, on one line
function Ask({ label, ok, onDone, send, ...input }) {
  const [v, setV] = useState(input.value || '');
  return (
    <form className="flex flex-wrap items-end gap-1.5" onSubmit={e => { e.preventDefault(); send(v); }}>
      <label className="text-[11px] text-ink-3">{label}<input autoFocus required {...input} value={v} onChange={e => setV(e.target.value)} className={`${INPUT} mt-0.5`} /></label>
      <button type="submit" disabled={!v} className={PRIMARY}>{ok}</button><button type="button" onClick={onDone} className={SECONDARY}>Annuler</button>
    </form>
  );
}
// What settles a line: [the button, the small form it opens, or the request it sends]
const SETTLE = {
  loan_late: ['Rendu', null, x => api.post(`/assets/loans/${x.ref}/return`, {})], loan_due: ['Remettre', null, x => api.post(`/assets/loans/${x.ref}/out`)],
  repair: ['Retour de réparation', RepairEnd], owner: ['Remettre à quelqu\'un', HandOver], unseen: ['Sortir du parc', Retire],
  ...Object.fromEntries(Object.entries(DATE_KEY).map(([kind, key]) => [kind, ['Nouvelle date', function NewDate({ a, act, onDone }) {
    return <Ask label="Nouvelle date de fin" type="date" min={inDays(1)} ok="Enregistrer la date" onDone={onDone} send={async v => await act(api.patch(`/assets/${a.id}`, { [key]: v }), 'Date enregistrée') && onDone()} />;
  }]])),
  stock: ['Ajouter au stock', function Refill({ x, act, onDone }) {
    return <Ask label="Quantité reçue" type="number" min="1" ok="Ajouter" onDone={onDone} send={async v => await act(api.post(`/consumables/${x.ref}/moves`, { delta: Number(v) }), 'Stock mis à jour') && onDone()} />;
  }],
};

function Row({ x, canWrite, open, setOpen, reload }) {
  const k = KINDS[x.kind], Icon = k.icon, id = `${x.kind}-${x.ref}`, [action, Form, send] = SETTLE[x.kind] || [];
  const [a, setA] = useState(null); // the element, read when a form needs it
  const act = async (p, ok) => { try { const { data } = await p; toast.success(ok); reload(); return data || true; } catch (err) { return failed(err); } };
  const start = async () => {
    if (send) { act(send(x), 'Fait'); return; }
    if (open) { setOpen(null); return; }
    if (x.assetId) { try { setA((await api.get(`/assets/${x.assetId}`)).data); } catch (err) { failed(err); return; } }
    setOpen(id);
  };
  const aside = (days, close) => { close(); act(api.post(`/assets/attention/${x.kind}/${x.ref}/aside`, { days }), 'Mis de côté'); };
  return (
    <li className="px-4 py-3 space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Icon size={17} className={`shrink-0 ${k.late || (x.on && x.on < inDays(0)) ? 'text-red-400' : 'text-amber-400'}`} aria-hidden="true" />
        <div className="min-w-0 flex-1 basis-48">
          <Link to={whereOf(x)} translate="no" className="text-sm font-semibold text-ink-1 hover:text-primary-light hover:underline wrap-anywhere">{`${x.icon ? `${x.icon} ` : ''}${x.name}`}</Link>
          <p className="text-xs text-ink-3">{x.detail && x.kind !== 'source' && <><span translate="no">{x.detail}</span> · </>}{k.text(x)}</p>
        </div>
        {canWrite && <div className="flex flex-wrap items-center gap-1.5">
          {action && <button type="button" onClick={start} aria-expanded={Form ? open : undefined} aria-label={`${action} : ${x.name}`} className={SECONDARY}>{action}</button>}
          <Popover label="Mettre de côté" buttonLabel={`Mettre de côté : ${x.name}`} className={SECONDARY} button={<BellOff size={13} aria-hidden="true" />}>
            {close => <div className="p-1">{ways.map(w => <button key={w.label} type="button" onClick={() => aside(w.days, close)} className="block w-full rounded-lg px-2.5 py-2 text-left text-xs text-ink-2 hover:bg-overlay/6 hover:text-ink-1">{w.label}</button>)}<p className="px-2.5 py-1.5 text-[11px] text-ink-3">La ligne revient aussi dès que sa valeur change.</p></div>}
          </Popover>
        </div>}
      </div>
      {open && Form && <Form x={x} a={a} act={act} onDone={() => setOpen(null)} />}
    </li>
  );
}

function Group({ kind, items, total, all, ...rest }) {
  return (
    <section aria-label={KINDS[kind].label} className="space-y-2">
      <h2 className="flex items-baseline gap-2 text-sm font-semibold text-ink-1"><span>{KINDS[kind].label}</span> <span className="text-xs font-normal text-ink-3 tabular-nums">{total}</span></h2>
      <ul className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5">{items.map(x => <Row key={x.ref} x={x} open={rest.opened === `${x.kind}-${x.ref}`} {...rest} />)}</ul>
      {total > items.length && (all ? <button type="button" onClick={all} className={SECONDARY}>Voir la suite</button> : <Link to={`/parc?vue=a-traiter&quoi=${kind}`} className="inline-block py-1 text-xs text-primary-light hover:underline">{`Voir les ${total}`}</Link>)}
    </section>
  );
}

function Aside({ canWrite, reload }) {
  const [items, setItems] = useState(null);
  const load = () => api.get('/assets/attention/aside').then(r => setItems(r.data.items || [])).catch(() => setItems([]));
  useEffect(() => { load(); }, []);
  const back = async x => { try { await api.delete(`/assets/attention/${x.kind}/${x.ref}/aside`); load(); reload(); } catch (err) { failed(err); } };
  if (!items) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!items.length) return <p className="text-sm text-ink-3">Rien n'est mis de côté.</p>;
  return (
    <ul className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5">
      {items.filter(x => KINDS[x.kind]).map(x => (
        <li key={`${x.kind}-${x.ref}`} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-xs text-ink-3">
          <div className="min-w-0 flex-1 basis-48"><Link to={whereOf(x)} translate="no" className="text-sm font-semibold text-ink-1 hover:text-primary-light">{x.name}</Link>
            <p><span>{KINDS[x.kind].label}</span> · {KINDS[x.kind].text(x)}</p>
            <p><span translate="no">{x.by}</span> · <time>{fmtDate(x.asideAt)}</time>{x.until && <> · <span>{`jusqu'au ${fmtDay(x.until)}`}</span></>}</p></div>
          {canWrite && <button type="button" onClick={() => back(x)} aria-label={`Signaler de nouveau : ${x.name}`} className={SECONDARY}>Signaler de nouveau</button>}
        </li>
      ))}
    </ul>
  );
}

const TAB = on => `inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs border ${on ? 'border-primary/50 bg-primary/10 text-ink-1 font-medium' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`;
export default function Attention({ data, reload, canWrite }) {
  const [params] = useSearchParams();
  const [opened, setOpen] = useState(null);
  const [page, setPage] = useState(null); // the whole of one subject
  const what = params.get('quoi') || '', known = Object.hasOwn(KINDS, what);
  useEffect(() => {
    if (!known) { setPage(null); return undefined; }
    let live = true;
    api.get(`/assets/attention/${what}`).then(r => { if (live) setPage(r.data); }).catch(() => { if (live) setPage({ kind: what, total: 0, items: [] }); });
    return () => { live = false; };
  }, [what, data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  const groups = data.groups.filter(g => KINDS[g.kind]), shared = { canWrite, reload, opened, setOpen };
  const next = () => api.get(`/assets/attention/${what}`, { params: { offset: page.items.length } }).then(r => setPage(p => ({ ...p, items: [...p.items, ...r.data.items] }))).catch(failed);
  return (
    <div className="space-y-5">
      {(groups.length > 0 || data.aside > 0) && <nav aria-label="Sujets à traiter" className="flex flex-wrap gap-1.5">
        <Link to="/parc?vue=a-traiter" aria-current={!what ? 'true' : undefined} className={TAB(!what)}><span>Tout</span> <span className="tabular-nums">{data.total}</span></Link>
        {groups.map(g => <Link key={g.kind} to={`/parc?vue=a-traiter&quoi=${g.kind}`} aria-current={g.kind === what ? 'true' : undefined} className={TAB(g.kind === what)}><span>{KINDS[g.kind].label}</span> <span className="tabular-nums">{g.total}</span></Link>)}
        {data.aside > 0 && <Link to="/parc?vue=a-traiter&quoi=cote" aria-current={what === 'cote' ? 'true' : undefined} className={TAB(what === 'cote')}><span>Mis de côté</span> <span className="tabular-nums">{data.aside}</span></Link>}
      </nav>}
      {what === 'cote' ? <Aside canWrite={canWrite} reload={reload} />
        : known ? (!page || page.kind !== what ? <Loader2 size={16} className="animate-spin text-ink-4" /> : page.total ? <Group {...page} all={next} {...shared} /> : <Done />)
          : groups.length ? groups.map(g => <Group key={g.kind} {...g} {...shared} />) : <Done />}
    </div>
  );
}
const Done = () => <div className="rounded-2xl border border-overlay/6 bg-surface-card px-6 py-10 text-center text-sm text-ink-3"><CircleCheckBig size={20} className="mx-auto mb-2 text-emerald-400" aria-hidden="true" /><p>Rien n'attend. Les échéances, les prêts, les réparations et les stocks à surveiller s'affichent ici.</p></div>;

// Above the list: what waits, in one line
export function AttentionStrip({ data }) {
  const groups = (data?.groups || []).filter(g => KINDS[g.kind]);
  if (!groups.length) return null;
  return (
    <section aria-label="À traiter" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-amber-500/25 bg-amber-500/5 px-4 py-3">
      <Link to="/parc?vue=a-traiter" className="inline-flex items-center gap-2 text-sm font-semibold text-ink-1 hover:text-primary-light"><AlertTriangle size={16} className="text-amber-400" aria-hidden="true" /><span>{`${data.total} point(s) à traiter`}</span></Link>
      <ul className="flex flex-wrap gap-1.5">
        {groups.map(g => <li key={g.kind}><Link to={`/parc?vue=a-traiter&quoi=${g.kind}`} className="inline-flex items-center gap-1.5 rounded-lg border border-overlay/8 bg-surface-card px-2.5 py-1.5 text-xs text-ink-2 hover:text-ink-1 hover:border-overlay/20"><span>{KINDS[g.kind].label}</span> <span className="font-semibold tabular-nums text-ink-1">{g.total}</span></Link></li>)}
      </ul>
    </section>
  );
}
