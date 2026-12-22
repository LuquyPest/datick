import React, { useEffect, useState } from 'react';
import { ShieldCheck, Loader2 } from 'lucide-react';
import api from '../api';

// Analytiques → SLA → Conformité (v12, ROADMAP 2.3): objectives met, missed and justified over the
// tickets opened in a period (GET /api/analytics/sla-compliance). Rate = met / (met + missed − justified)
// v12 (ROADMAP 2.4): filtered and broken down by the contract that gave the objective
const INPUT = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const OBJECTIVES = [['tto', 'Prise en charge'], ['nrt', 'Prochaine réponse'], ['ttr', 'Résolution'], ['ola', 'Objectif interne (équipe)']];
const day = ms => new Date(ms).toISOString().slice(0, 10);
const pct = r => (r === null || r === undefined ? '—' : `${String(r).replace('.', ',')} %`);
const rateCls = r => (r === null || r === undefined ? 'text-ink-3' : r >= 95 ? 'text-emerald-300' : r >= 80 ? 'text-amber-300' : 'text-red-300');

function Row({ name, c, nameNoTranslate = false }) {
  if (!c) return null;
  return (
    <tr className="border-t border-overlay/6">
      <td className="py-1.5 pr-3 text-ink-2" translate={nameNoTranslate ? 'no' : undefined}>{name}</td>
      <td className="py-1.5 px-2 text-right tabular-nums text-ink-2">{c.met}</td>
      <td className="py-1.5 px-2 text-right tabular-nums text-ink-2">{c.missed}</td>
      <td className="py-1.5 px-2 text-right tabular-nums text-ink-2">{c.justified}</td>
      <td className={`py-1.5 pl-2 text-right tabular-nums font-semibold ${rateCls(c.rate)}`}>{pct(c.rate)}</td>
    </tr>
  );
}
function Table({ title, children }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={title}>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-ink-3 text-left">
            <th scope="col" className="py-1.5 pr-3 font-semibold">{title}</th>
            <th scope="col" className="py-1.5 px-2 font-semibold text-right">Tenus</th>
            <th scope="col" className="py-1.5 px-2 font-semibold text-right">Dépassés</th>
            <th scope="col" className="py-1.5 px-2 font-semibold text-right">Justifiés</th>
            <th scope="col" className="py-1.5 pl-2 font-semibold text-right">Conformité</th>
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export default function SlaCompliance() {
  const [from, setFrom] = useState(() => day(Date.now() - 29 * 864e5));
  const [to, setTo] = useState(() => day(Date.now()));
  const [policy, setPolicy] = useState('');
  const [team, setTeam] = useState('');
  const [contract, setContract] = useState('');
  const [contracts, setContracts] = useState([]);
  const [policies, setPolicies] = useState([]);
  const [teams, setTeams] = useState([]);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/sla-policies').then(r => setPolicies(Array.isArray(r.data?.policies) ? r.data.policies : [])).catch(() => {});
    api.get('/teams').then(r => setTeams(Array.isArray(r.data) ? r.data : [])).catch(() => {});
  }, []);
  useEffect(() => {
    setData(null); setError('');
    api.get('/analytics/sla-compliance', { params: { from, to, policy: policy || undefined, team: team || undefined, contract: contract || undefined } })
      .then(r => {
        if (Array.isArray(r.data?.contracts)) setContracts(r.data.contracts);
        setData(r.data?.objectives ? r.data : false);
      })
      .catch(err => { setData(false); setError(err.response?.data?.error || ''); });
  }, [from, to, policy, team, contract]);
  return (
    <section className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-3">
      <h3 className="text-sm font-semibold text-ink-2 inline-flex items-center gap-2"><ShieldCheck size={14} aria-hidden="true" />Conformité SLA</h3>
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
        <label className="inline-flex items-center gap-1">Du<input type="date" value={from} max={to} onChange={e => e.target.value && setFrom(e.target.value)} className={INPUT} /></label>
        <label className="inline-flex items-center gap-1">Au<input type="date" value={to} min={from} onChange={e => e.target.value && setTo(e.target.value)} className={INPUT} /></label>
        <select value={policy} onChange={e => setPolicy(e.target.value)} aria-label="Objectif SLA" className={INPUT}>
          <option value="">Tous les objectifs SLA</option>
          {policies.map(p => <option key={p.id} value={p.id} translate="no">{p.name}</option>)}
        </select>
        <select value={team} onChange={e => setTeam(e.target.value)} aria-label="Équipe" className={INPUT}>
          <option value="">Toutes équipes</option>
          {teams.map(t => <option key={t.id} value={t.id} translate="no">{t.name}</option>)}
        </select>
        {(contracts.length > 0 || contract) && (
          <select value={contract} onChange={e => setContract(e.target.value)} aria-label="Contrat" className={INPUT}>
            <option value="">Tous les contrats</option>
            {contracts.map(c => <option key={c.id} value={c.id} translate="no">{c.organization ? `${c.name} · ${c.organization}` : c.name}</option>)}
          </select>
        )}
      </div>
      {data === null ? <Loader2 size={16} className="animate-spin text-ink-4" />
        : data === false ? <p className="text-xs text-ink-3">{error || 'Indisponible.'}</p>
        : (
          <div className="space-y-4">
            <p className="text-xs text-ink-3">{`${data.tickets} ticket(s) avec un objectif`} · <span className={`font-semibold ${rateCls(data.all?.rate)}`}>{`Conformité : ${pct(data.all?.rate)}`}</span></p>
            {data.truncated && <p className="text-xs text-amber-300">Les 20 000 tickets les plus récents de la période seulement.</p>}
            <Table title="Objectif">
              {OBJECTIVES.map(([k, l]) => <Row key={k} name={l} c={data.objectives[k]} />)}
            </Table>
            {Array.isArray(data.byPolicy) && data.byPolicy.length > 1 && (
              <Table title="Par objectif SLA">{data.byPolicy.map(r => <Row key={r.id} name={r.name} c={r.all} nameNoTranslate />)}</Table>
            )}
            {Array.isArray(data.byContract) && data.byContract.some(r => r.id) && (
              <Table title="Par contrat">{data.byContract.map(r => <Row key={r.id || 0} name={r.name || 'Sans contrat'} c={r.all} nameNoTranslate={!!r.name} />)}</Table>
            )}
            {Array.isArray(data.byTeam) && data.byTeam.length > 1 && (
              <Table title="Par équipe">{data.byTeam.map(r => <Row key={r.id || 0} name={r.name || 'Sans équipe'} c={r.all} nameNoTranslate={!!r.name} />)}</Table>
            )}
            <p className="text-[11px] text-ink-3">Conformité = tenus ÷ (tenus + dépassés − justifiés). Un dépassement justifié (fiche du ticket → Historique SLA) ne compte pas contre l'équipe.</p>
            {Array.isArray(data.byContract) && data.byContract.some(r => r.id) && <p className="text-[11px] text-ink-3">Par contrat : le contrat en vigueur à l'ouverture du ticket qui a fourni son objectif ; l'objectif interne d'équipe n'y est pas compté.</p>}
          </div>
        )}
    </section>
  );
}
