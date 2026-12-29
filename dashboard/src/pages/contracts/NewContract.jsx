import React, { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../../api';
import { useAuth } from '../../App';
import { translateText } from '../../i18n';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import EditorPage from '../../components/EditorPage';
import ContractForm, { EMPTY, KIND_LABELS, useContractChoices } from '../../components/contracts/ContractForm';
import { CARD, FIELD } from '../../components/sla/shared';
import { day } from './shared';

// A new contract (v23.4): from a start, said in plain words beside before it exists
const yearEnd = from => { const d = new Date(`${from}T12:00:00`); d.setFullYear(d.getFullYear() + 1); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); };
const STARTS = [
  { id: 'heures', title: 'Un forfait d\'heures', text: 'Le temps passé sur ses tickets est décompté.', name: 'Forfait d\'heures', over: { kind: 'hours', quotaHours: 40 } },
  { id: 'tickets', title: 'Un nombre de tickets', text: 'Chaque ticket ouvert pendant le contrat compte pour un.', name: 'Forfait de tickets', over: { kind: 'tickets', quota: 50 } },
  { id: 'illimite', title: 'Une assistance illimitée', text: 'Rien n\'est décompté : seules les dates sont suivies.', name: 'Assistance illimitée', over: { kind: 'unlimited' } },
];
const make = s => { const e = EMPTY(); return { ...e, name: translateText(s.name), endsOn: yearEnd(e.startsOn), autoRenew: true, ...s.over }; };

function Summary({ c, org }) {
  const line = 'text-sm text-ink-2 wrap-anywhere';
  return (
    <div className={`${CARD} space-y-2`}>
      <p className="font-semibold text-ink-1 wrap-anywhere" translate="no">{c.name || '—'}</p>
      <p className={line}>{org ? <span translate="no">{org}</span> : <span className="text-ink-3">Organisation à choisir</span>}</p>
      <p className={line}>{c.kind === 'hours' ? `${Number(c.quotaHours) || 0} h de travail` : c.kind === 'tickets' ? `${Number(c.quota) || 0} ticket(s)` : KIND_LABELS.unlimited}</p>
      {c.startsOn && <p className={line}>{c.endsOn ? `Du ${day(c.startsOn)} au ${day(c.endsOn)}` : `À partir du ${day(c.startsOn)}, sans fin`}</p>}
      {c.kind !== 'unlimited' && <p className={line}>{Number(c.alertPercent) > 0 ? `Les fondateurs et le responsable du client sont prévenus à ${c.alertPercent} %.` : 'Personne n\'est prévenu de la consommation.'}</p>}
      {c.endsOn && <p className={line}>{c.autoRenew ? 'À la fin, le même contrat repart pour la même durée.' : Number(c.alertDays) > 0 ? `Rappel ${c.alertDays} jour(s) avant la fin.` : 'Aucun rappel avant la fin.'}</p>}
    </div>
  );
}

export default function NewContract() {
  const { user } = useAuth(), navigate = useNavigate(), [params] = useSearchParams(), ctx = useContractChoices();
  const [orgs, setOrgs] = useState(null), [org, setOrg] = useState(params.get('organisation') || ''), [start, setStart] = useState(STARTS[0]), [draft, setDraft] = useState(() => make(STARTS[0])), [first, setFirst] = useState(() => make(STARTS[0])), [done, setDone] = useState(false);
  useEffect(() => { api.get('/organizations').then(r => setOrgs(Array.isArray(r.data) ? r.data : [])).catch(() => setOrgs([])); }, []);
  useLeaveGuard(!done && JSON.stringify(draft) !== JSON.stringify(first));
  if (!(user?.role === 'fondateur' || user?.permissions?.includes('manage_settings'))) return <Navigate to="/contrats" replace />;
  const choose = s => { const f = make(s); setStart(s); setFirst(f); setDraft(f); };
  const save = async body => {
    try {
      const { contracts } = (await api.post(`/organizations/${org}/contracts`, body)).data;
      setDone(true); toast.success('Contrat créé');
      navigate(`/contrats/${Math.max(...contracts.map(c => c.id))}`);
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  return (
    <EditorPage list="/contrats" listLabel="Contrats" title="Nouveau contrat" said previewLabel="Ce que dit ce contrat" preview={<Summary c={draft} org={orgs?.find(o => String(o.id) === org)?.name} />}>
      <fieldset className={CARD}><legend className="float-left mb-3 w-full text-sm font-semibold text-ink-1">Un départ</legend>
        <div className="clear-both grid gap-2 sm:grid-cols-3">
          {STARTS.map(s => (
            <label key={s.id} className={`flex cursor-pointer gap-2.5 rounded-xl border p-3 has-focus-visible:outline-2 ${start === s ? 'border-primary bg-primary/8' : 'border-overlay/8 hover:border-overlay/20'}`}>
              <input type="radio" name="depart" checked={start === s} onChange={() => choose(s)} className="mt-0.5 shrink-0 accent-primary" />
              <span className="min-w-0"><span className="block text-xs font-semibold text-ink-1">{s.title}</span><span className="block text-xs text-ink-3">{s.text}</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <section className={`${CARD} space-y-3`}>
        <label className="block space-y-1 text-xs text-ink-3"><span className="block">Organisation</span>
          <select value={org} onChange={e => setOrg(e.target.value)} className={`${FIELD} w-full`}><option value="">À choisir</option>{(orgs || []).map(o => <option key={o.id} value={o.id} translate="no">{o.name}</option>)}</select></label>
        {orgs?.length === 0 && <p className="text-xs text-amber-400">Aucune organisation : crée-la d'abord dans Clients → Organisations.</p>}
        <ContractForm key={start.id} initial={first} {...ctx} notes onDraft={setDraft} onSave={save} onCancel={() => { setDone(true); navigate('/contrats'); }} saveLabel="Créer le contrat" disabled={!org} />
      </section>
    </EditorPage>
  );
}
