import React from 'react';
import ApprovalPanel from '../../components/ApprovalPanel';
import TasksPanel from '../../components/TasksPanel';
import FlowsPanel from '../../components/FlowsPanel';
import CostPanel from '../../components/CostPanel';
import { fmtDate } from '../../utils/format';
import TimeTracker from '../../components/TimeTracker';
import { SectionTitle } from './parts';

// « Tâches et temps » tab
export default function WorkTab({ help, stageList, user, can, ticket, staff, ticketId, loadTicket, tabCard }) {
  const { procedures, toggleStep } = help;

  return (
    <div role="tabpanel" id="panel-travail" aria-labelledby="tab-travail" className="grid gap-4 xl:grid-cols-2 items-start">
      {/* TEMPS PASSÉ */}
      <TimeTracker ticketId={ticketId} canTrack={can('reply_ticket')} open={ticket.status === 'open'} userId={user?.id}
        isFounder={user?.role === 'fondateur'} SectionTitle={SectionTitle} panelCard={tabCard} />
      {/* PROCÉDURES */}
      {procedures.map(proc => (
        <div key={proc.id} className={tabCard}>
          <SectionTitle>Procédure · {proc.title}</SectionTitle>
          <div className="flex items-center gap-2 mb-2.5" aria-label={`${proc.steps.filter(s => s.checked).length} étape(s) sur ${proc.total}`}>
            <span className="flex-1 h-1.5 rounded-full bg-overlay/8 overflow-hidden">
              <span className="block h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.round(100 * proc.steps.filter(s => s.checked).length / Math.max(1, proc.total))}%` }} />
            </span>
            <span className="text-[11px] text-ink-3 tabular-nums">{proc.steps.filter(s => s.checked).length}/{proc.total}</span>
          </div>
          <ul className="space-y-1.5">
            {proc.steps.map(step => (
              <li key={step.id}>
                <label className={`flex items-start gap-2 text-xs ${can('reply_ticket') && ticket.status === 'open' ? 'cursor-pointer' : ''}`}>
                  <input type="checkbox" checked={step.checked} disabled={!can('reply_ticket') || ticket.status !== 'open'}
                    onChange={() => toggleStep(proc, step)} className="mt-0.5 accent-emerald-500" />
                  <span className={`${step.checked ? 'text-ink-3 line-through' : 'text-ink-1'}`}>
                    {step.text}
                    {step.checked && step.checked_by_tag && <span className="block text-[10px] text-ink-4 no-underline">{step.checked_by_tag} · {fmtDate(step.checked_at)}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {/* RÈGLES QUI ATTENDENT (v14.7) */}
      <FlowsPanel ticketId={ticket.id} canStop={can('reply_ticket')} panelCard={tabCard} SectionTitle={SectionTitle} />
      {/* TÂCHES (v5.4) */}
      <TasksPanel ticketId={ticket.id} staff={staff} canEdit={can('reply_ticket') && ticket.status === 'open'} panelCard={tabCard} />
      {/* COÛT (v5.4) */}
      {(user?.role === 'fondateur' || user?.permissions?.includes('manage_costs')) && <CostPanel ticketId={ticket.id} panelCard={tabCard} />}
      {/* VALIDATION (v4.2) */}
      <ApprovalPanel ticketId={ticket.id} open={ticket.status === 'open'} me={user?.id} canAsk={can('reply_ticket')} isFounder={user?.role === 'fondateur'}
        stages={stageList} panelCard={tabCard} onChange={loadTicket} />
    </div>
  );
}
