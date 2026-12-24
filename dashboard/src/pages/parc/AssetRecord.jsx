import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Ellipsis, HandHelping, Loader2, LogOut, MonitorCog, QrCode, Trash2, Undo2, Wrench, X } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { AssetLoans } from '../../components/AssetLoans';
import AssetMap from '../../components/AssetMap';
import { AssetSightings } from '../../components/AssetSources';
import ContractsPanel from '../../components/ContractsPanel';
import { Popover } from '../../components/FilterChips';
import ObjectPicker, { INPUT, searchAssets, searchPeople, searchTickets } from '../../components/ObjectPicker';
import { FieldProperty, PickProperty, TextProperty } from '../../components/PropertyFields';
import RecordPage, { PRIMARY, Property, SECONDARY, TextBlock } from '../../components/RecordPage';
import { uiLocale } from '../../i18n';
import { ASSET_RELATIONS, ASSET_STATUS, REPAIR_OUTCOME, RETIRE_REASONS, STATUS_OPTIONS, printLabels, soon, untilText } from '../../utils/assets';
import { confirmToast } from '../../utils/confirmToast';
import { fmtDay } from '../../utils/format';
import { HandOver, RepairEnd, RepairStart, Retire } from './Gestures';
import History, { Life, lifeOf } from './History';

// The page of an element of the inventory (v15.3): read first, one value changed at a time. v19.4: who has
// it, its tickets, its dates, its links and its life are read at once; one gesture open at a time
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const TITLE = 'text-sm font-semibold text-ink-1';
const ITEM = 'w-full flex items-center gap-2 text-left px-2.5 py-2 rounded-lg text-xs text-ink-2 hover:bg-overlay/6 hover:text-ink-1';
const TONE = { in_use: 'text-emerald-300 border-emerald-500/25 bg-emerald-500/8', in_stock: 'text-sky-300 border-sky-500/25 bg-sky-500/8', maintenance: 'text-amber-300 border-amber-500/25 bg-amber-500/8', retired: 'text-ink-3 border-overlay/10 bg-overlay/4' };
export const AssetStatus = ({ of }) => <span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold whitespace-nowrap ${TONE[of] || TONE.retired}`}>{ASSET_STATUS[of] || of}</span>;
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };

function Seats({ a, act, canEdit }) {
  const [kind, setKind] = useState('person');
  const over = a.assignments.length > a.seats;
  const give = async x => {
    const d = await act(api.post(`/assets/${a.id}/assignments`, kind === 'asset' ? { kind: 'asset', ref: x.id } : x.contactId ? { kind: 'contact', ref: x.contactId } : { kind: 'staff', ref: x.staffId }));
    if (d) { if (d.over) toast.error('Plus de sièges attribués que la licence n\'en compte'); else toast.success('Siège attribué'); }
  };
  return (
    <section className={`${CARD} space-y-2`} aria-label="Sièges de la licence">
      <h2 className={`text-sm font-semibold ${over ? 'text-red-400' : 'text-ink-1'}`}>{`Sièges : ${a.assignments.length} utilisé(s) sur ${a.seats}${over ? ' — dépassé' : ` · ${a.seats - a.assignments.length} libre(s)`}`}</h2>
      <ul className="divide-y divide-overlay/5">
        {a.assignments.map(x => (
          <li key={x.id} className="flex items-center gap-3 py-2 text-sm">
            {x.kind === 'asset' ? <Link to={`/parc/${x.ref}`} translate="no" className="text-ink-1 hover:text-primary-light">{x.label}</Link> : <span className="text-ink-1" translate="no">{x.label}</span>}
            <span className="text-xs text-ink-3">{{ contact: 'Contact', staff: 'Staff', asset: 'Élément' }[x.kind]}</span>
            {canEdit && <button type="button" onClick={() => act(api.delete(`/assets/${a.id}/assignments/${x.id}`))} aria-label={`Retirer le siège de « ${x.label} »`} className="tap ml-auto text-ink-4 hover:text-red-400"><X size={13} /></button>}
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className="flex flex-wrap gap-1.5 max-w-xl">
          <select value={kind} onChange={e => setKind(e.target.value)} aria-label="Attribuer à" className={`${INPUT} w-40!`}><option value="person">Une personne</option><option value="asset">Un élément du parc</option></select>
          <div className="flex-1 min-w-48"><ObjectPicker key={kind} search={kind === 'asset' ? searchAssets(a.id) : searchPeople(true)} label="Attribuer un siège" placeholder={kind === 'asset' ? 'Nom ou n° de série' : 'Nom ou adresse e-mail'} onPick={x => x && give(x)} /></div>
        </div>
      )}
    </section>
  );
}

function Relations({ a, act, canEdit, version }) {
  const [kind, setKind] = useState('depends_on');
  const remove = r => { const [from, to] = r.direction === 'out' ? [a.id, r.id] : [r.id, a.id]; act(api.delete(`/assets/${from}/relations/${to}/${r.kind}`).then(() => api.get(`/assets/${a.id}`)), 'Relation retirée'); };
  return (
    <>
      <AssetMap assetId={a.id} version={version} />
      <section className={`${CARD} space-y-3`}>
        {canEdit && (
          <div className="flex flex-wrap gap-1.5 max-w-xl">
            <select value={kind} onChange={e => setKind(e.target.value)} aria-label="Relation" className={`${INPUT} w-40!`}>{Object.entries(ASSET_RELATIONS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
            <div className="flex-1 min-w-48"><ObjectPicker search={searchAssets(a.id)} label="Relier un élément" placeholder="Nom ou n° de série de l'élément" onPick={x => x && act(api.post(`/assets/${a.id}/relations`, { to: x.id, kind }), 'Éléments reliés')} /></div>
          </div>
        )}
        {a.relations.length === 0 && <p className="text-sm text-ink-3">Aucune relation. Relie ce dont il dépend, ce sur quoi il est installé ou ce dont il fait partie : une panne se suit alors d'un élément à l'autre.</p>}
        <ul className="divide-y divide-overlay/5">
          {a.relations.map(r => (
            <li key={`${r.direction}-${r.id}-${r.kind}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <span className="text-xs text-ink-3 w-28 shrink-0">{ASSET_RELATIONS[r.kind]?.[r.direction === 'out' ? 0 : 1]}</span>
              <Link to={`/parc/${r.id}`} translate="no" className="min-w-0 text-ink-1 hover:text-primary-light wrap-anywhere">{r.name}</Link>
              <span className="text-xs text-ink-3" translate="no">{r.typeName}</span>
              {canEdit && <button type="button" onClick={() => remove(r)} aria-label={`Retirer la relation avec « ${r.name} »`} className="tap ml-auto text-ink-4 hover:text-red-400"><X size={13} /></button>}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Linked({ a, reload, canEdit }) {
  const { tickets = [], problems = [], changes = [] } = a.linked || {};
  const change = (p, ok) => p.then(() => { toast.success(ok); return reload(); }).catch(failed);
  const list = (title, rows, to, name) => rows.length > 0 && (
    <section className={CARD}>
      <h2 className={TITLE}>{title}</h2>
      <ul className="mt-1 divide-y divide-overlay/5 text-sm">{rows.map(x => <li key={x.id} className="py-2"><Link to={`${to}/${x.id}`} className="text-ink-1 hover:text-primary-light" translate="no">{`#${x.id} ${x[name] || ''}`}</Link></li>)}</ul>
    </section>
  );
  return (
    <>
      <section className={`${CARD} space-y-3`}>
        {canEdit && <div className="max-w-md"><ObjectPicker search={searchTickets} label="Relier un ticket" placeholder="Relier un ticket : numéro, sujet ou personne" onPick={t => t && change(api.post(`/assets/links/ticket/${t.id}`, { assetId: a.id }), 'Ticket relié')} /></div>}
        {tickets.length === 0 && <p className="text-sm text-ink-3">Aucun ticket relié.</p>}
        <ul className="divide-y divide-overlay/5">
          {tickets.map(t => (
            <li key={t.id} className="flex items-center gap-3 py-2 text-sm">
              <Link to={`/tickets/${t.id}`} translate="no" className="min-w-0 flex-1 truncate text-ink-1 hover:text-primary-light">{`#${t.id} ${t.subject || ''}`}</Link>
              <span className={`text-xs ${t.status === 'open' ? 'text-emerald-300' : 'text-ink-3'}`}>{t.status === 'open' ? 'Ouvert' : 'Fermé'}</span>
              {canEdit && <button type="button" onClick={() => change(api.delete(`/assets/links/ticket/${t.id}/${a.id}`), 'Ticket détaché')} aria-label={`Détacher le ticket #${t.id}`} title="Détacher" className="tap text-ink-4 hover:text-red-400"><X size={13} /></button>}
            </li>
          ))}
        </ul>
      </section>
      {list('Problèmes', problems, '/problemes', 'title')}
      {list('Changements', changes, '/changements', 'title')}
    </>
  );
}

// What one wants to know first (v19.4): who has it, what is wrong with it, what ends, whether it is still there
function Fact({ label, children, sub, tone = 'text-ink-1' }) {
  return <div className="rounded-2xl border border-overlay/6 bg-surface-card px-4 py-3 min-w-0"><dt className="text-[11px] text-ink-3">{label}</dt><dd className={`mt-0.5 text-sm font-semibold wrap-anywhere ${tone}`}>{children}{sub && <span className="block text-xs font-normal text-ink-3">{sub}</span>}</dd></div>;
}
function Facts({ a, open }) {
  const day = d => fmtDay(String(d).slice(0, 10));
  const end = [['Garantie', a.warrantyEndsOn], ['Support éditeur', a.supportEndsOn], ['Licence', a.licenceExpiresOn]].filter(([, d]) => d).sort((x, y) => x[1].localeCompare(y[1]))[0];
  const seen = a.sightings?.[0], tickets = open.length;
  const spent = (a.cost || 0) + (a.repairs || []).reduce((n, r) => n + (r.cost || 0), 0);
  return (
    <dl aria-label="En bref" className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))]">
      <Fact label="Entre les mains de" tone={a.loan?.late ? 'text-red-400' : a.loan || a.ownerContactId ? 'text-ink-1' : 'text-ink-3'}
        sub={a.loan ? (a.loan.late ? `à rendre depuis le ${fmtDay(a.loan.dueOn)}` : `à rendre le ${fmtDay(a.loan.dueOn)}`) : a.ownerContactId ? <><span>depuis le</span> <time>{day(a.ownerSince || a.createdAt)}</time></> : a.ownerOrgName ? <span translate="no">{a.ownerOrgName}</span> : null}>
        {a.loan ? <span translate="no">{a.loan.person || '—'}</span> : a.ownerContactName ? <span translate="no">{a.ownerContactName}</span> : 'Personne'}
      </Fact>
      <Fact label="Tickets ouverts" sub={open[0] && <Link to={`/tickets/${open[0].id}`} translate="no" className="block truncate hover:text-primary-light">{`#${open[0].id} ${open[0].subject || ''}`}</Link>}>{tickets || 'Aucun'}</Fact>
      <Fact label="Prochaine échéance" tone={end && a.status !== 'retired' && soon(end[1]) ? 'text-amber-400' : end ? 'text-ink-1' : 'text-ink-3'} sub={end && <><span>{end[0]}</span>, <span>{untilText(end[1])}</span></>}>{end ? fmtDay(end[1]) : 'Aucune'}</Fact>
      {seen ? <Fact label="Vu par une source" sub={<span translate="no">{seen.source}</span>}>{day(seen.seenAt)}</Fact>
        : a.createdAt && <Fact label="Dans le parc depuis">{day(a.createdAt)}</Fact>}
      {spent > 0 && <Fact label="Coût total" sub={a.repairs?.some(r => r.cost) ? 'achat et réparations' : 'achat'}>{spent.toLocaleString(uiLocale())}</Fact>}
    </dl>
  );
}
// Its state when it is not simply in use: in repair, or out of the inventory, and the way back
function State({ a, canEdit, open, patch }) {
  const r = a.repair;
  if (a.status === 'maintenance') return (
    <section aria-label="Réparation en cours" className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-500/25 bg-amber-500/5 px-4 py-3">
      <Wrench size={17} className="shrink-0 text-amber-400" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-56 text-xs text-ink-2">
        <p className="text-sm font-semibold text-ink-1">{r ? <><span>En réparation :</span> <span translate="no">{r.reason}</span></> : 'En maintenance'}</p>
        <p>{r?.provider && <><span translate="no">{r.provider}</span> · </>}{(r?.sentOn || a.statusSince) && <><span>depuis le</span> <time>{fmtDay(String(r?.sentOn || a.statusSince).slice(0, 10))}</time></>}{r?.expectedOn && <> · <span className={r.late ? 'text-red-400' : undefined}>{`retour prévu le ${fmtDay(r.expectedOn)}`}</span></>}{r?.reference && <> · <span translate="no">{r.reference}</span></>}{r?.ticketId && <> · <Link to={`/tickets/${r.ticketId}`} className="text-primary-light underline">{`#${r.ticketId}`}</Link></>}</p>
      </div>
      {canEdit && !r && <button type="button" onClick={() => open('repair')} className={SECONDARY}>Décrire la réparation</button>}
      {canEdit && <button type="button" onClick={() => open('back')} className={PRIMARY}>Retour de réparation</button>}
    </section>
  );
  if (a.status === 'retired') return (
    <section aria-label="Sorti du parc" className="flex flex-wrap items-center gap-3 rounded-2xl border border-overlay/10 bg-overlay/4 px-4 py-3">
      <LogOut size={17} className="shrink-0 text-ink-3" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-56 text-xs text-ink-2"><p className="text-sm font-semibold text-ink-1">{a.retiredReason ? <><span>Sorti du parc :</span> <span>{RETIRE_REASONS[a.retiredReason] || a.retiredReason}</span></> : 'Sorti du parc'}</p>
        <p>{a.retiredOn && <><span>le</span> <time>{fmtDay(a.retiredOn)}</time></>}{a.retiredNote && <> · <span translate="no">{a.retiredNote}</span></>}</p></div>
      {canEdit && <button type="button" onClick={() => patch({ status: 'in_stock' })} className={SECONDARY}>Remettre dans le parc</button>}
    </section>
  );
  return null;
}
const Card = ({ title, more, children }) => <section className={CARD}><div className="flex items-baseline justify-between gap-3"><h2 className={TITLE}>{title}</h2>{more}</div>{children}</section>;
const Tab = ({ to, children }) => <Link to={`?onglet=${to}`} replace className="py-1 text-xs text-primary-light hover:underline whitespace-nowrap">{children}</Link>;

export default function AssetRecord({ id, types, orgs, can, onChanged }) {
  const navigate = useNavigate();
  const [a, setA] = useState(null);
  const [gesture, setGesture] = useState(null); // hand | repair | back | retire
  const [version, setVersion] = useState(0); // the map and the loans are read again
  const canEdit = can('reply_ticket');
  const reload = () => api.get(`/assets/${id}`).then(r => { setA(r.data); setVersion(n => n + 1); });
  useEffect(() => { let live = true; api.get(`/assets/${id}`).then(r => { if (live) setA(r.data); }).catch(() => { if (live) setA(false); }); return () => { live = false; }; }, [id]);
  if (a === null) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" /></div>;
  if (!a) return <div className="p-6 space-y-2"><p className="text-sm text-ink-3">Élément introuvable.</p><Link to="/parc" className="text-xs text-primary-light underline">Retour à la liste</Link></div>;
  // The answers of some actions leave out the links: those on the screen stay
  const act = async (prom, ok) => { try { const { data } = await prom; setA(x => ({ ...x, ...data })); setVersion(n => n + 1); if (ok) toast.success(ok); return data; } catch (err) { return failed(err); } };
  const patch = body => act(api.patch(`/assets/${id}`, body), 'Enregistré');
  const set = k => (canEdit ? v => patch({ [k]: v === '' ? null : v }) : undefined);
  const number = k => (canEdit ? v => patch({ [k]: v === '' ? null : Number(v) }) : undefined);
  const remove = async () => {
    if (!await confirmToast(`Supprimer « ${a.name} » et son historique ? Pour un matériel vendu, perdu ou recyclé, « Sortir du parc » garde sa fiche.`)) return;
    try { await api.delete(`/assets/${id}`); onChanged(); navigate('/parc'); } catch (err) { failed(err); }
  };
  const type = types.find(t => t.id === a.typeId);
  const linked = a.linked || { tickets: [], problems: [], changes: [] };
  const taken = a.loan || a.ownerContactId, usable = !['maintenance', 'retired'].includes(a.status);
  const end = (label, key) => <TextProperty label={label} type="date" value={a[key]} display={a[key] && <span className={soon(a[key]) ? 'text-amber-400' : undefined}>{fmtDay(a[key])}</span>} onSave={set(key)} />;
  const openTickets = linked.tickets.filter(t => t.status === 'open'), life = lifeOf(a);

  const Form = { hand: HandOver, repair: RepairStart, back: RepairEnd, retire: Retire }[gesture];

  const overview = (
    <>
      <Facts a={a} open={openTickets} />
      {type?.fields.length > 0 && (
        <section className={CARD}>
          <h2 className={TITLE}>Caractéristiques</h2>
          <div className="mt-2 grid gap-x-8 gap-y-1 md:grid-cols-2">{type.fields.map(f => <FieldProperty key={f.key} field={f} value={a.fields[f.key]} onSave={canEdit ? v => patch({ fields: { [f.key]: v } }) : undefined} />)}</div>
        </section>
      )}
      <TextBlock title="Notes" value={a.notes} onSave={canEdit ? v => patch({ notes: v }) : undefined} placeholder="Ce que l'équipe doit savoir sur cet élément." />
      <div className="grid gap-4 md:grid-cols-2 items-start">
        <Card title="Tickets ouverts" more={<Tab to="tickets">Tous les tickets</Tab>}>
          {openTickets.length ? <ul className="mt-1 divide-y divide-overlay/5 text-sm">{openTickets.slice(0, 4).map(t => <li key={t.id} className="py-1.5"><Link to={`/tickets/${t.id}`} translate="no" className="text-ink-1 hover:text-primary-light wrap-anywhere">{`#${t.id} ${t.subject || ''}`}</Link></li>)}</ul> : <p className="mt-1 text-sm text-ink-3">Aucun ticket ouvert.</p>}
        </Card>
        <Card title="Ses liens" more={<Tab to="relations">Voir la carte</Tab>}>
          {a.relations.length || a.licences?.length ? (
            <ul className="mt-1 divide-y divide-overlay/5 text-sm">
              {a.relations.slice(0, 4).map(r => <li key={`${r.direction}-${r.id}-${r.kind}`} className="flex flex-wrap items-baseline gap-x-2 py-1.5"><span className="text-xs text-ink-3">{ASSET_RELATIONS[r.kind]?.[r.direction === 'out' ? 0 : 1]}</span><Link to={`/parc/${r.id}`} translate="no" className="text-ink-1 hover:text-primary-light wrap-anywhere">{r.name}</Link></li>)}
              {(a.licences || []).slice(0, 4).map(l => <li key={`l${l.id}`} className="flex flex-wrap items-baseline gap-x-2 py-1.5"><span className="text-xs text-ink-3">Licence</span><Link to={`/parc/${l.id}?onglet=garantie`} translate="no" className="text-ink-1 hover:text-primary-light wrap-anywhere">{l.name}</Link></li>)}
            </ul>
          ) : <p className="mt-1 text-sm text-ink-3">Relié à rien.</p>}
        </Card>
      </div>
      <AssetSightings sightings={a.sightings} />
      {life.length > 0 && <section aria-label="Derniers événements" className="space-y-2"><div className="flex items-baseline justify-between gap-3"><h2 className={TITLE}>Derniers événements</h2><Tab to="activite">Tout l'historique</Tab></div><Life list={life.slice(0, 5)} /></section>}
    </>
  );
  const warranty = (
    <>
      <section className={CARD}>
        <h2 className={TITLE}>Garantie et licence</h2>
        <div className="mt-2 grid gap-x-8 gap-y-1 md:grid-cols-2">
          {end('Fin de garantie', 'warrantyEndsOn')}
          {end('Fin du support éditeur', 'supportEndsOn')}
          <TextProperty label="Coût" type="number" value={a.cost} onSave={number('cost')} />
          {end('Échéance de licence', 'licenceExpiresOn')}
          <TextProperty label="Sièges (licence)" type="number" value={a.seats} onSave={number('seats')} />
        </div>
      </section>
      {a.repairs?.length > 0 && (
        <Card title="Réparations">
          <ul className="mt-1 divide-y divide-overlay/5 text-sm">
            {a.repairs.map(r => (
              <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2">
                <span className="text-ink-1 wrap-anywhere" translate="no">{r.reason}</span>
                <span className="text-xs text-ink-3">{r.provider && <><span translate="no">{r.provider}</span> · </>}{fmtDay(r.sentOn)}{r.returnedOn && ` → ${fmtDay(r.returnedOn)}`}{r.ticketId && <> · <Link to={`/tickets/${r.ticketId}`} className="text-primary-light underline">{`#${r.ticketId}`}</Link></>}</span>
                <span className="ml-auto text-xs text-ink-2"><span>{r.returnedOn ? REPAIR_OUTCOME[r.outcome] : 'En cours'}</span>{r.cost !== null && <> · <span className="tabular-nums">{r.cost.toLocaleString(uiLocale())}</span></>}</span>
                {r.note && <span className="w-full text-xs text-ink-3 wrap-anywhere" translate="no">{r.note}</span>}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {a.seats !== null && a.seats !== undefined && <Seats a={a} act={act} canEdit={canEdit} />}
      {a.ownerOrgId && can('manage_settings') && <section className={CARD}><p className="text-xs text-ink-3 mb-2">Contrats de l'organisation propriétaire de l'élément.</p><ContractsPanel orgId={a.ownerOrgId} /></section>}
    </>
  );
  return (
    <RecordPage list="/parc" listLabel="Parc" icon={MonitorCog} title={a.name} maxTitle={150} onTitle={canEdit ? v => patch({ name: v }) : undefined} badge={<AssetStatus of={a.status} />}
      subtitle={<><span translate="no">{`${a.typeIcon ? `${a.typeIcon} ` : ''}${a.typeName}`}</span> · <span>{`élément #${a.id}`}</span></>}
      actions={<>
        {canEdit && taken && <button type="button" onClick={() => act(api.post(`/assets/${id}/take-back`), 'Retour enregistré')} className={PRIMARY}><Undo2 size={13} aria-hidden="true" />Rendre</button>}
        {canEdit && !a.loan && usable && <button type="button" onClick={() => setGesture('hand')} className={taken ? SECONDARY : PRIMARY}><HandHelping size={13} aria-hidden="true" />Remettre</button>}
        {canEdit && !a.loan && usable && <button type="button" onClick={() => setGesture('repair')} className={SECONDARY}><Wrench size={13} aria-hidden="true" />Mettre en réparation</button>}
        <Popover label="Autres actions" buttonLabel="Autres actions" className={SECONDARY} button={<Ellipsis size={15} aria-hidden="true" />}>
          {close => <div className="p-1 space-y-0.5">
            <button type="button" onClick={() => { close(); printLabels({ ids: id }); }} className={ITEM}><QrCode size={13} aria-hidden="true" />Étiquette</button>
            {canEdit && a.status !== 'retired' && <button type="button" onClick={() => { close(); setGesture('retire'); }} className={ITEM}><LogOut size={13} aria-hidden="true" />Sortir du parc</button>}
            {canEdit && <button type="button" onClick={() => { close(); remove(); }} className={`${ITEM} hover:text-red-400`}><Trash2 size={13} aria-hidden="true" />Supprimer</button>}
          </div>}
        </Popover>
      </>}
      banner={Form ? <Form key={gesture} a={a} act={act} onDone={() => setGesture(null)} /> : <State a={a} canEdit={canEdit} open={setGesture} patch={patch} />}
      tabs={[
        { id: 'apercu', label: 'Aperçu', content: overview },
        { id: 'tickets', label: 'Tickets', count: linked.tickets.length + linked.problems.length + linked.changes.length, content: <Linked a={a} reload={reload} canEdit={canEdit} /> },
        { id: 'relations', label: 'Relations', count: a.relations.length, content: <Relations a={a} act={act} canEdit={canEdit} version={version} /> },
        ...(a.loanable || a.loan ? [{ id: 'prets', label: 'Prêts', content: <div className={CARD}><AssetLoans key={version} assetId={id} onChanged={reload} /></div> }] : []),
        { id: 'garantie', label: 'Garantie et contrats', content: warranty },
        { id: 'activite', label: 'Activité', content: <History key={version} a={a} /> },
      ]}
      side={<>
        <Property label="Statut" value={a.status} options={STATUS_OPTIONS} onChange={canEdit ? v => { if (v === 'retired') setGesture('retire'); else if (v === 'maintenance') setGesture('repair'); else patch({ status: v }); } : undefined} />
        {a.loan && <Property label="Prêté à"><span translate="no">{a.loan.person || '—'}</span><span className={`block ${a.loan.late ? 'text-red-400' : 'text-ink-3'}`}>{a.loan.late ? `à rendre depuis le ${fmtDay(a.loan.dueOn)}` : `à rendre le ${fmtDay(a.loan.dueOn)}`}</span></Property>}
        <PickProperty label="Propriétaire" value={a.ownerContactId ? { id: a.ownerContactId, name: a.ownerContactName } : null} to={a.ownerIdentity ? `/profils/${encodeURIComponent(a.ownerIdentity)}` : null} search={searchPeople(false)} placeholder="Nom ou adresse e-mail"
          onPick={canEdit ? x => patch({ ownerContactId: x ? x.contactId : null }) : undefined} />
        <Property label="Organisation" value={a.ownerOrgId} options={[{ value: '', label: 'Aucune' }, ...orgs.map(o => ({ value: o.id, label: o.name }))]} onChange={canEdit ? v => patch({ ownerOrgId: v ? Number(v) : null }) : undefined} />
        <TextProperty label="Lieu" value={a.location} max={200} onSave={set('location')} />
        <TextProperty label="N° de série" value={a.serial} max={100} onSave={set('serial')} />
        <Property label="Type" value={a.typeId} options={types.map(t => ({ value: t.id, label: t.name }))} onChange={canEdit ? v => patch({ typeId: Number(v) }) : undefined} />
        <label className="flex items-start gap-2 pt-3 border-t border-overlay/6 text-xs text-ink-2"><input type="checkbox" checked={a.loanable} disabled={!canEdit} onChange={e => patch({ loanable: e.target.checked })} className="accent-primary mt-0.5" />Se prête (réservations, remise et retour)</label>
      </>} />
  );
}
