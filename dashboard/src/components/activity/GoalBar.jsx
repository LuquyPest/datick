import React from 'react';

// The month's target: done, left, in words and as a bar
export default function GoalBar({ goal }) {
  const pct = Math.min(100, Math.round((goal.achieved / goal.target) * 100)), done = goal.achieved >= goal.target;
  return (
    <div className="space-y-1.5">
      <p className="flex flex-wrap items-baseline gap-x-2"><span className="text-2xl font-bold text-ink-1 tabular-nums">{goal.achieved}</span><span className="text-xs text-ink-3">{`sur ${goal.target} tickets traités`}</span><span className={`ml-auto text-xs font-medium ${done ? 'text-emerald-400' : 'text-ink-2'}`}>{done ? 'Objectif atteint' : `${pct} %`}</span></p>
      <div role="progressbar" aria-label="Objectif du mois" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className="h-2 rounded-full bg-overlay/8 overflow-hidden forced-colors:border">
        <div className={`h-full rounded-full ${done ? 'bg-emerald-500' : 'bg-primary'} forced-colors:bg-[Highlight]`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
