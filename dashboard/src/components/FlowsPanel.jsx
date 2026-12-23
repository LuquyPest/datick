import React, { useCallback, useEffect, useState } from 'react';
import { Check, CircleDot, Circle, Square } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { fmtDate } from '../utils/format';
import { ACTIONS } from './rules/shared';
import { ask } from '../utils/ask';

// « Tâches et temps »: the rules that wait on this ticket, step by step (v14.7, utils/ruleFlows.js)
const WAITING = { delay: 'Attendre un délai', reply: 'Attendre la réponse du demandeur', tasks: 'Attendre la fin des tâches', approval: 'Attendre la validation', side: 'Attendre la réponse du tiers' };
const STATUS = { running: ['En cours', 'text-sky-400'], done: ['Terminé', 'text-emerald-400'], stopped: ['Arrêté', 'text-ink-4'] };
const labelOf = s => (s.type === 'wait' ? WAITING[s.for] : s.type === 'parallel' ? 'En parallèle' : (ACTIONS.find(a => a[0] === s.type) || [])[1] || s.type);
const ICON = { done: [Check, 'text-emerald-400', 'Fait'], current: [CircleDot, 'text-sky-400', 'En cours'], todo: [Circle, 'text-ink-4', 'À venir'] };

function Steps({ list }) {
  return (
    <ol className="space-y-1">
      {list.map((s, i) => {
        const [Icon, color, said] = ICON[s.state];
        return (
          <li key={i} className="text-xs">
            <span className="flex items-start gap-1.5">
              <Icon size={12} className={`shrink-0 mt-0.5 ${color}`} aria-label={said} role="img" />
              <span className={s.state === 'todo' ? 'text-ink-4' : 'text-ink-2'}>{labelOf(s)}</span>
              {s.until && <span className="text-ink-4">{`jusqu'au ${fmtDate(s.until)}`}</span>}
            </span>
            {s.branches && (
              <div className="mt-1 ml-4 grid gap-2 sm:grid-cols-2">
                {s.branches.map((b, k) => <div key={k} className="rounded-lg border border-overlay/8 p-2 min-w-0"><p className="text-[11px] text-ink-3 mb-1 break-words">{b.name ? <span translate="no">{b.name}</span> : `Branche ${k + 1}`}</p><Steps list={b.steps} /></div>)}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export default function FlowsPanel({ ticketId, canStop, panelCard, SectionTitle }) {
  const [flows, setFlows] = useState([]);
  const load = useCallback(() => api.get(`/tickets/${ticketId}/flows`).then(r => setFlows(Array.isArray(r.data?.flows) ? r.data.flows : [])).catch(() => setFlows([])), [ticketId]);
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 60000); return () => clearInterval(t); }, [load]);
  if (!flows.length) return null;
  const stop = async f => {
    if (!await ask(`Arrêter la règle « ${f.rule} » sur ce ticket ? Les étapes à venir ne seront pas faites.`)) return;
    try { setFlows((await api.post(`/tickets/${ticketId}/flows/${f.id}/stop`)).data.flows); toast.success('Règle arrêtée sur ce ticket'); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  return (
    <div className={panelCard}>
      <SectionTitle>Automatisations</SectionTitle>
      <ul className="space-y-3">
        {flows.map(f => (
          <li key={f.id} className="space-y-1.5">
            <p className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-ink-1 break-words" translate="no">{f.rule}</span>
              <span className={STATUS[f.status][1]}>{STATUS[f.status][0]}</span>
              {f.reason && <span className="text-ink-4">{f.reason}</span>}
              <span className="text-ink-4">{fmtDate(f.startedAt)}</span>
              {f.status === 'running' && canStop && <button type="button" onClick={() => stop(f)} aria-label={`Arrêter la règle « ${f.rule} »`} className="ml-auto inline-flex items-center gap-1 min-h-6 text-ink-3 hover:text-red-400"><Square size={11} aria-hidden="true" />Arrêter</button>}
            </p>
            {f.status === 'running' && <Steps list={f.steps} />}
          </li>
        ))}
      </ul>
    </div>
  );
}
