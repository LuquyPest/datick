import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileText, Plus, Trash2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { ask } from '../utils/ask';
import { saveOver } from '../utils/conflict';
import ContractForm, { EMPTY, KIND_LABELS, STATE_LABELS, contractBalance, editingOf, useContractChoices } from './contracts/ContractForm';

// Organisations → Contrats (v7, utils/contracts.js): blocks of hours, numbers of tickets or
// unlimited support, with their dates, SLA objective, alerts and renewal; consumption computed.
// v23.4: each one has its page (/contrats/:id); saved with the version read.
export { contractBalance };
export default function ContractsPanel({ orgId }) {
  const [data, setData] = useState(null);
  const { policies, calendars } = useContractChoices();
  const [editing, setEditing] = useState(null); // null | 'new' | contract id
  useEffect(() => {
    api.get(`/organizations/${orgId}/contracts`).then(r => setData(Array.isArray(r.data?.contracts) ? r.data : false)).catch(() => setData(false));
  }, [orgId]);
  if (!data) return null;
  const url = id => `/organizations/${orgId}/contracts${id ? `/${id}` : ''}`;
  const act = async p => { try { const d = (await p).data; if (Array.isArray(d?.contracts)) setData(d); setEditing(null); toast.success('Contrats enregistrés'); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold text-ink-3 inline-flex items-center gap-1"><FileText size={11} aria-hidden="true" />Contrats</p>
      {data.contracts.length === 0 && editing !== 'new' && <p className="text-xs text-ink-4">Aucun contrat.</p>}
      <ul className="space-y-1.5">
        {data.contracts.map(c => (editing === c.id ? (
          <li key={c.id}><ContractForm policies={policies} calendars={calendars} initial={editingOf(c)}
            onSave={b => act(saveOver(version => api.put(url(c.id), { ...b, version }), c.version, async () => (await api.get(url())).data.contracts.find(x => x.id === c.id)?.version, 'Ce contrat a été modifié entre-temps. Enregistrer quand même ce que tu as écrit ?'))} onCancel={() => setEditing(null)} /></li>
        ) : (
          <li key={c.id} className="rounded-xl border border-overlay/6 px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setEditing(c.id)} translate="no" className="font-medium text-ink-1 hover:underline wrap-anywhere text-left">{c.name}</button>
              <span className="text-ink-4">{`${KIND_LABELS[c.kind]} · ${STATE_LABELS[c.state]} · ${c.startsOn}${c.endsOn ? ` → ${c.endsOn}` : ''}${c.autoRenew ? ' · renouvelé' : ''}`}</span>
              <Link to={`/contrats/${c.id}`} aria-label={`Ouvrir la fiche du contrat « ${c.name} »`} className="ml-auto inline-flex min-h-6 items-center gap-1 text-primary-light hover:underline">Fiche<ArrowRight size={11} aria-hidden="true" /></Link>
              <button type="button" onClick={async () => await ask(`Supprimer le contrat « ${c.name} » ?`) && act(api.delete(`/organizations/${orgId}/contracts/${c.id}`))} aria-label={`Supprimer le contrat « ${c.name} »`} className="tap text-ink-4 hover:text-red-400"><Trash2 size={12} /></button>
            </div>
            {c.slaPolicyId && <p className="mt-1 text-[11px] text-ink-3">{`Objectif SLA : ${policies.find(p => p.id === c.slaPolicyId)?.name || `#${c.slaPolicyId}`}`}</p>}
            {c.quota !== null && (
              <div className="mt-1.5">
                <p className={`text-[11px] ${c.percent >= 100 ? 'text-red-400' : 'text-ink-3'}`}>{contractBalance(c)}</p>
                <div className="h-1.5 rounded-full bg-overlay/6 overflow-hidden mt-0.5" role="progressbar" aria-label={`Consommation du contrat « ${c.name} »`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, c.percent || 0)}>
                  <div className={`h-full ${c.percent >= 100 ? 'bg-red-500' : c.percent >= c.alertPercent ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, c.percent || 0)}%` }} />
                </div>
              </div>
            )}
          </li>
        )))}
      </ul>
      {editing === 'new'
        ? <ContractForm policies={policies} calendars={calendars} initial={EMPTY()} onSave={b => act(api.post(`/organizations/${orgId}/contracts`, b))} onCancel={() => setEditing(null)} />
        : <button type="button" onClick={() => setEditing('new')} className="text-[11px] text-ink-3 hover:text-ink-1 inline-flex items-center gap-1"><Plus size={11} /> Nouveau contrat</button>}
    </div>
  );
}
