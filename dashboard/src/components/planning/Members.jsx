import React from 'react';

// The people and the teams of a shared planning
export default function Members({ staff, teams, userIds, teamIds, onChange }) {
  const flip = (list, v) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);
  const box = (key, on, toggle, label) => <label key={key} className="flex min-h-6 min-w-0 items-center gap-2"><input type="checkbox" checked={on} onChange={toggle} className="shrink-0 accent-primary" />{label}</label>;
  return (
    <div className="space-y-3 text-xs text-ink-2">
      {teams.length > 0 && <fieldset><legend className="mb-1 text-ink-3">Équipes</legend><div className="grid gap-x-4 gap-y-1 sm:grid-cols-2">{teams.map(t => box(t.id, teamIds.includes(t.id), () => onChange({ teamIds: flip(teamIds, t.id) }), <span translate="no" className="min-w-0 wrap-anywhere">{t.name}</span>))}</div></fieldset>}
      <fieldset><legend className="mb-1 text-ink-3">Personnes</legend><div className="grid max-h-64 gap-x-4 gap-y-1 overflow-y-auto sm:grid-cols-2">{staff.map(s => box(s.user_id, userIds.includes(s.user_id), () => onChange({ userIds: flip(userIds, s.user_id) }), <span translate="no" className="min-w-0 wrap-anywhere">{s.username}</span>))}</div></fieldset>
    </div>
  );
}
