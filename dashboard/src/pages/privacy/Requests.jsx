import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Loader2, Plus } from 'lucide-react';
import api from '../../api';
import DataList from '../../components/DataList';
import Folds from '../../components/Fold';
import { PRIMARY } from '../../components/RecordPage';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import { Field, FIELD } from '../../components/planning/shared';
import { HOME, KIND, LatePill, ORIGIN, STATE, StatePill, Who, day, left } from './shared';

// The requests of people about their data (v23.5): what waits first, the one that ends the soonest on top.
// The view is in the address (?vue=…), with the search and the filters of the list
const VIEWS = [
  ['', 'À traiter', r => r.state === 'open', 'open'], ['bientot', 'Bientôt dépassées', r => r.soon, 'soon'], ['depassees', 'Dépassées', r => r.state === 'open' && r.late, 'late'],
  ['sans-personne', 'Sans personne', r => r.state === 'open' && !r.assigneeId, 'nobody'], ['terminees', 'Terminées', r => r.state !== 'open', 'closed'], ['toutes', 'Toutes', () => true, 'all'],
];
const EMPTY = {
  '': 'Aucune demande à traiter. Quand quelqu\'un demande à voir, corriger ou effacer ses données, note-le ici : l\'échéance est suivie.', bientot: 'Aucune échéance proche.', depassees: 'Aucune échéance dépassée.',
  'sans-personne': 'Chaque demande a quelqu\'un.', terminees: 'Aucune demande terminée.', toutes: 'Aucune demande pour l\'instant.',
};
const COLUMNS = [
  { id: 'number', label: 'Demande', text: r => `n° ${r.id}`, sort: r => r.id, render: r => <span>{`n° ${r.id}`}</span> },
  { id: 'kind', label: 'Nature', text: r => KIND[r.kind][0] },
  { id: 'who', label: 'Personne', text: r => r.subjectName || '', render: r => <Who r={r} className="wrap-anywhere" /> },
  { id: 'state', label: 'Suivi', text: r => STATE[r.state][0], render: r => <span className="inline-flex flex-wrap gap-1"><StatePill r={r} /><LatePill r={r} soon={r.soon} /></span> },
  { id: 'received', label: 'Reçue le', text: r => r.receivedOn, render: r => <span className="tabular-nums">{day(r.receivedOn)}</span> },
  { id: 'due', label: 'Échéance', text: r => r.dueOn, render: r => <span className="inline-block"><span className="tabular-nums">{day(r.dueOn)}</span>{r.state === 'open' && <span className="block text-ink-3">{left(r)}</span>}</span> },
  { id: 'assignee', label: 'Personne en charge', text: r => r.assignee || '', render: r => (r.assignee ? <span translate="no">{r.assignee}</span> : <span className="text-ink-3">Personne</span>) },
  { id: 'origin', label: 'Origine', text: r => ORIGIN[r.origin], off: true },
];

function Settings({ saved, onSaved }) {
  const [s, setS] = useState(saved), [busy, setBusy] = useState(false);
  useEffect(() => setS(saved), [saved]);
  const dirty = ['memberRequests', 'alertDays'].some(k => String(s[k]) !== String(saved[k]));
  useLeaveGuard(dirty);
  const save = async () => {
    setBusy(true);
    const pick = v => ({ memberRequests: v.memberRequests, alertDays: v.alertDays });
    try { onSaved((await api.put('/privacy/settings', { ...pick(s), expected: pick(saved) })).data); toast.success('Réglages enregistrés'); }
    catch (err) {
      const now = err.response?.status === 409 && err.response.data?.conflict?.current;
      if (now) onSaved(now);
      toast.error(now ? 'Ces réglages ont changé entre-temps : la page montre ceux de maintenant' : err.response?.data?.error || 'Erreur');
    }
    setBusy(false);
  };
  return (
    <div className="space-y-3">
      <label className="flex items-start gap-2 text-sm text-ink-1"><input type="checkbox" checked={s.memberRequests} onChange={e => setS(x => ({ ...x, memberRequests: e.target.checked }))} className="mt-1 accent-primary" />
        <span><span className="block">Une personne peut faire sa demande depuis son espace client</span><span className="block text-xs text-ink-3">Une page « Mes données » s'ajoute à son espace, quelques minutes après l'enregistrement. Elle y suit ses demandes.</span></span></label>
      <div className="max-w-xs"><Field label="Prévenir combien de jours avant l'échéance" hint="Les fondateurs sont prévenus, puis encore une fois si elle est dépassée.">
        <input type="number" min={0} max={30} value={s.alertDays} onChange={e => setS(x => ({ ...x, alertDays: e.target.value }))} className={`${FIELD} w-24`} /></Field></div>
      <button type="button" onClick={save} disabled={busy || !dirty || s.alertDays === ''} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Enregistrer</button>
    </div>
  );
}

export default function Requests() {
  const [params] = useSearchParams(), [data, setData] = useState(null);
  useEffect(() => { api.get('/privacy/requests').then(r => setData(Array.isArray(r.data?.requests) ? r.data : false)).catch(() => setData(false)); }, []);
  const [id, label, match] = VIEWS.find(([v]) => v === (params.get('vue') || '')) || VIEWS[0], all = data?.requests;
  const rows = useMemo(() => all && all.filter(match), [all, match]);
  const filters = useMemo(() => [
    { id: 'nature', label: 'Nature', options: Object.entries(KIND).map(([value, [l]]) => ({ value, label: l })), match: (r, v) => r.kind === v },
    { id: 'charge', label: 'Personne en charge', options: (data?.founders || []).map(f => ({ value: String(f.id), label: f.name })), match: (r, v) => String(r.assigneeId) === v },
  ], [data?.founders]);
  if (data === false) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="min-w-0 max-w-2xl flex-1 basis-60 text-sm text-ink-3">Qui a demandé quoi, pour quand, et ce qui a été répondu. L'échéance est comptée à un mois. C'est un aide-mémoire, pas un avis juridique.</p>
        <Link to={`${HOME}/demandes/nouvelle`} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouvelle demande</Link>
      </div>
      <nav aria-label="Vues des demandes" className="flex flex-wrap gap-1.5">
        {VIEWS.map(([v, l, , n]) => (
          <Link key={v} to={v ? `${HOME}?partie=demandes&vue=${v}` : `${HOME}?partie=demandes`} aria-current={v === id ? 'page' : undefined}
            className={`rounded-full border px-3 py-1 text-xs ${v === id ? 'border-primary bg-primary/8 text-ink-1' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}><span>{l}</span>{' '}<span className="inline-block min-w-3 text-ink-3 tabular-nums">{data ? data.counts[n] : ''}</span></Link>
        ))}
      </nav>
      <DataList key={id} id="privacy" label={label} rows={rows} columns={COLUMNS} filters={filters} href={r => `${HOME}/demandes/${r.id}`} defaultSort={['terminees', 'toutes'].includes(id) ? 'received:desc' : 'due:asc'} searchLabel="Rechercher une demande" empty={EMPTY[id]} />
      {data && <Folds items={[{ id: 'reglages', title: 'Alertes et espace client', summary: data.settings.memberRequests ? 'Demandes ouvertes aux clients' : 'Demandes notées par l\'équipe seulement', content: <Settings saved={data.settings} onSaved={settings => setData(d => ({ ...d, settings }))} /> }]} />}
    </div>
  );
}
