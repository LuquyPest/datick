import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bar as Column, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import toast from 'react-hot-toast';
import { FileText, Loader2, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import api from '../../api';
import { ask } from '../../utils/ask';
import { saveOver } from '../../utils/conflict';
import { fmtDate, fmtDay } from '../../utils/format';
import Badge from '../../components/Badge';
import ChartData from '../../components/ChartData';
import RecordPage, { PRIMARY, Property, SECONDARY } from '../../components/RecordPage';
import ContractForm, { KIND_LABELS, contractBalance, editingOf, hours, useContractChoices } from '../../components/contracts/ContractForm';
import { CARD } from '../../components/sla/shared';
import RenewDialog from './RenewDialog';
import { Bar, Pills, day } from './shared';

// The record of a contract (v23.4): what is left, its use month by month, the tickets that make it up, what was
// done on it. No price, no bill.
const month = m => fmtDay(`${m}-15T12:00:00`, { month: 'short', year: '2-digit' });
const axis = { fontSize: 10, fill: 'var(--color-ink-3)' };
const FIELDS = { name: 'Nom', kind: 'Type', quota: 'Forfait', startsOn: 'Début', endsOn: 'Fin', slaPolicyId: 'Objectif SLA', calendarId: 'Horaires', alertPercent: 'Alerte de consommation', alertDays: 'Alerte avant la fin', autoRenew: 'Renouvelé à la fin' };
const TYPED = ['name', 'slaPolicyId', 'calendarId'];
const Gone = ({ children }) => <div className="p-6 space-y-2 text-sm text-ink-3"><p>{children}</p><Link to="/contrats" className="text-primary-light underline">Contrats</Link></div>;

function Use({ data }) {
  const { contract: c, months } = data, inHours = c.kind === 'hours';
  if (c.state === 'upcoming') return <p className="text-sm text-ink-3">{`Ce contrat commence le ${day(c.startsOn)} : rien n'est encore décompté.`}</p>;
  const amount = n => (inHours || c.kind === 'unlimited' ? hours(n) : `${n} ticket(s)`), timed = c.kind !== 'tickets';
  const rows = months.map(m => ({ ...m, value: timed ? Math.round(m.used / 6) / 10 : m.used }));
  const title = timed ? 'Heures passées par mois' : 'Tickets ouverts par mois';
  return (
    <>
      <section className={`${CARD} space-y-2`} aria-labelledby="contrat-reste">
        <h2 id="contrat-reste" className="text-sm font-semibold text-ink-1">Ce qui reste</h2>
        {c.quota === null ? <p className="text-sm text-ink-2">{`Assistance illimitée : ${amount(data.total || 0)} passées sur ses tickets, pour information.`}</p> : <>
          <p className="text-lg font-bold text-ink-1">{contractBalance(c)}</p>
          <Bar c={c} className="h-2 w-full" />
          <p className="text-xs text-ink-3"><span>{`Consommé : ${amount(c.used)}, ${c.percent} %`}</span>{c.used > c.quota && <> · <span className="text-red-400">{`${amount(c.used - c.quota)} de trop`}</span></>}</p>
          {data.runsOut && <p className="text-xs text-amber-400">{`À ce rythme, il sera épuisé vers le ${day(data.runsOut)}, avant sa fin.`}</p>}
        </>}
      </section>
      <section className={CARD} aria-labelledby="contrat-mois">
        <h2 id="contrat-mois" className="mb-3 text-sm font-semibold text-ink-1">{title}</h2>
        {rows.some(r => r.value > 0) ? <>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={rows} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
              <CartesianGrid stroke="var(--color-overlay)" strokeOpacity={0.06} vertical={false} />
              <XAxis dataKey="month" tickFormatter={month} tick={axis} axisLine={false} tickLine={false} minTickGap={12} /><YAxis allowDecimals={timed} tick={axis} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ fill: 'var(--color-overlay)', fillOpacity: 0.04 }} content={({ active, payload }) => (active && payload?.length ? <div className="rounded-lg border border-overlay/10 bg-surface-elevated px-3 py-2 text-xs shadow-card"><p className="text-ink-3">{month(payload[0].payload.month)}</p><p className="font-semibold text-ink-1">{amount(payload[0].payload.used)}</p></div> : null)} />
              <Column dataKey="value" fill="#6c5ce7" radius={[4, 4, 0, 0]} maxBarSize={36} />
            </BarChart>
          </ResponsiveContainer>
          <ChartData label={title} data={rows} x={['Mois', r => month(r.month)]} series={[['Consommé', r => amount(r.used)]]} />
        </> : <p className="text-sm text-ink-3">{timed ? 'Aucun temps noté pendant ce contrat.' : 'Aucun ticket ouvert pendant ce contrat.'}</p>}
      </section>
    </>
  );
}

function Tickets({ data }) {
  const { contract: c, tickets, hidden, ticketCount } = data;
  return (
    <>
      <p className="text-xs text-ink-3">{c.kind === 'tickets' ? 'Les tickets de l\'organisation, et de celles qui en dépendent, ouverts pendant le contrat.' : 'Les tickets de l\'organisation, et de celles qui en dépendent, sur lesquels du temps a été passé pendant le contrat.'}</p>
      {tickets.length > 0 ? (
        <ul className={`${CARD} divide-y divide-overlay/5 py-1!`}>
          {tickets.map(t => (
            <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm">
              <Link to={`/tickets/${t.id}`} translate="no" className="min-w-40 flex-1 wrap-anywhere text-ink-1 hover:text-primary-light">{`#${t.id} ${t.subject || ''}`}</Link>
              <span translate="no" className="max-w-40 truncate text-xs text-ink-3">{t.owner}</span><Badge variant={t.status} />
              <span className="w-20 text-right text-xs tabular-nums text-ink-2">{c.kind === 'tickets' ? fmtDay(t.createdAt) : hours(t.used)}</span>
            </li>
          ))}
        </ul>
      ) : !hidden && <p className="text-sm text-ink-3">Aucun ticket pour le moment.</p>}
      {ticketCount > tickets.length && <p className="text-xs text-ink-3">{`Les ${tickets.length} premiers sur ${ticketCount}.`}</p>}
      {hidden > 0 && <p className="text-xs text-ink-3">{`${hidden} autre(s) ticket(s) comptent dans ce contrat, mais tu n'y as pas accès.`}</p>}
    </>
  );
}

const Value = ({ field, value, kind }) => {
  if (value === null || value === '') return <span>rien</span>;
  if (TYPED.includes(field)) return <span translate="no">{value}</span>;
  return <span>{field === 'kind' ? KIND_LABELS[value] : field === 'quota' ? (kind === 'hours' ? hours(value) : `${value} ticket(s)`) : field === 'startsOn' || field === 'endsOn' ? day(value) : field === 'alertPercent' ? `${value} %` : field === 'alertDays' ? `${value} jour(s)` : field === 'autoRenew' ? (value ? 'oui' : 'non') : value}</span>;
};
function Said({ e }) {
  const d = e.detail || {}, units = d.changes?.find(c => c.field === 'units');
  if (e.kind === 'created') return 'Contrat créé';
  if (e.kind === 'renewed') return <><span>Contrat renouvelé :</span> <Link to={`/contrats/${d.to}`} className="text-primary-light underline">voir le suivant</Link></>;
  if (e.kind === 'renewal') return <><span>Créé en renouvelant le contrat précédent :</span> <Link to={`/contrats/${d.from}`} className="text-primary-light underline">le voir</Link></>;
  if (e.kind === 'alert') return d.percent !== undefined ? `Alerte envoyée : ${d.percent} % consommés` : `Alerte envoyée : fin dans ${d.days} jour(s)`;
  return <><span>Contrat modifié</span><ul className="mt-1 space-y-0.5 text-ink-2">{(d.changes || []).filter(c => c.field !== 'units').map(c => (
    <li key={c.field} className="wrap-anywhere"><span className="text-ink-3">{c.field === 'notes' ? 'Notes changées' : FIELDS[c.field] || c.field}</span>{c.field !== 'notes' && <> : <Value field={c.field} value={c.from} kind={units?.from} /> → <Value field={c.field} value={c.to} kind={units?.to} /></>}</li>))}</ul></>;
}

export default function ContractPage() {
  const { contractId } = useParams(), navigate = useNavigate(), ctx = useContractChoices();
  const [data, setData] = useState(null), [editing, setEditing] = useState(false), [renewing, setRenewing] = useState(false);
  const load = useCallback(() => api.get(`/contracts/${contractId}`).then(r => { const d = r.data?.contract ? r.data : false; setData(d); return d; }).catch(err => { setData(x => x || (err.response?.status === 404 ? 'none' : false)); return null; }), [contractId]);
  useEffect(() => { setData(null); setEditing(false); setRenewing(false); load(); }, [load]);
  if (data === null) return <div className="p-6"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (data === 'none') return <Gone>Contrat introuvable</Gone>;
  if (!data) return <Gone>Indisponible.</Gone>;
  const c = data.contract, manage = data.history !== null, url = `/organizations/${c.organizationId}/contracts/${c.id}`, MESSAGE = 'Ce contrat a été modifié entre-temps. Enregistrer quand même ce que tu as écrit ?';
  const save = async body => {
    try { await saveOver(version => api.put(url, { ...body, version }), c.version, async () => (await api.get(`/contracts/${c.id}`)).data.contract.version, MESSAGE); toast.success('Contrat enregistré'); setEditing(false); await load(); return true; } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); return false; }
  };
  const remove = async () => {
    if (!await ask(`Supprimer le contrat « ${c.name} » ?`)) return;
    try { await api.delete(url); toast.success('Contrat supprimé'); navigate('/contrats'); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const canRenew = manage && c.endsOn && !data.next;
  const tabs = [
    { id: 'consommation', label: 'Consommation', content: <Use data={data} /> },
    { id: 'tickets', label: 'Tickets', count: data.ticketCount ?? 0, content: <Tickets data={data} /> },
    ...(manage ? [{ id: 'historique', label: 'Historique', content: data.history.length ? (
      <ol className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5">
        {data.history.map(e => <li key={e.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 px-4 py-2.5 text-xs"><div className="min-w-0 flex-1 text-ink-1"><Said e={e} /></div><span className="text-ink-3">{e.auto ? 'Datick' : <span translate="no">{e.by}</span>}</span><time className="text-ink-3">{fmtDate(e.at)}</time></li>)}
      </ol>
    ) : <p className="text-sm text-ink-3">Rien pour le moment. L'historique commence à la v23.4.</p> }] : []),
  ];
  const Other = ({ x, label }) => x && <Property label={label}><Link to={`/contrats/${x.id}`} className="text-primary-light hover:underline"><span translate="no">{x.name}</span></Link><span className="block text-ink-3">{x.endsOn ? `${day(x.startsOn)} → ${day(x.endsOn)}` : day(x.startsOn)}</span></Property>;
  return (
    <>
      <RecordPage list="/contrats" listLabel="Contrats" icon={FileText} title={c.name} badge={<Pills c={c} />} subtitle={<Link to={`/organisations/${c.organizationId}`} translate="no" className="hover:text-primary-light">{c.organizationName}</Link>}
        actions={manage && <>
          <button type="button" onClick={remove} className={SECONDARY}><Trash2 size={13} aria-hidden="true" />Supprimer</button>
          <button type="button" onClick={() => setEditing(e => !e)} aria-expanded={editing} className={SECONDARY}><Pencil size={13} aria-hidden="true" />Modifier</button>
          {canRenew && <button type="button" onClick={() => setRenewing(true)} className={PRIMARY}><RefreshCw size={13} aria-hidden="true" />Renouveler</button>}
        </>}
        banner={editing && <ContractForm key={c.version} initial={editingOf(c)} {...ctx} notes onSave={save} onCancel={() => setEditing(false)} />}
        tabs={tabs} side={<>
          <Property label="Type">{KIND_LABELS[c.kind]}</Property>
          <Property label="Début">{day(c.startsOn)}</Property>
          <Property label="Fin">{c.endsOn ? <><span>{day(c.endsOn)}</span>{c.daysLeft !== null && <span className="block text-ink-3">{`dans ${c.daysLeft} jour(s)`}</span>}</> : 'Sans fin'}</Property>
          {c.endsOn && <Property label="À la fin">{data.next ? 'Déjà renouvelé' : c.autoRenew ? 'Renouvelé tout seul' : 'Rien de prévu'}</Property>}
          <Other x={data.previous} label="Contrat précédent" /><Other x={data.next} label="Contrat suivant" />
          <Property label="Objectif SLA">{data.sla ? <span translate="no">{data.sla}</span> : 'Aucun'}</Property>
          {data.calendar && <Property label="Horaires"><span translate="no">{data.calendar}</span></Property>}
          {c.quota !== null && <Property label="Prévenir à">{c.alertPercent ? `${c.alertPercent} %` : 'Jamais'}</Property>}
          {c.endsOn && <Property label="Avant la fin">{c.alertDays ? `${c.alertDays} jour(s)` : 'Jamais'}</Property>}
          {c.notes && <div className="space-y-1 text-xs"><p className="text-ink-3">Notes internes</p><p translate="no" className="whitespace-pre-wrap wrap-anywhere text-ink-1">{c.notes}</p></div>}
        </>} />
      {renewing && <RenewDialog contract={c} onClose={() => setRenewing(false)} onChanged={load} onDone={id => { setRenewing(false); navigate(`/contrats/${id}`); }} />}
    </>
  );
}
