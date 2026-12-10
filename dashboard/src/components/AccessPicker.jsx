import React from 'react';

// v12 (ROADMAP 2.6): who may see / change a custom field, or open a kept file.
// value: 'all' | 'staff' | 'grades' | 'founders'; gradeIds: the chosen grades (mode 'grades')
export const ACCESS_LABELS = {
  all: 'Tout le staff',
  staff: 'Staff seulement (pas le demandeur)',
  grades: 'Certains grades',
  founders: 'Fondateurs seulement',
};
export const FILE_ALL_LABEL = 'Staff et demandeur';

// Short text of a rule, with the names of its grades
export function accessSummary(mode, gradeIds, grades, allLabel = ACCESS_LABELS.all) {
  if (mode === 'grades') {
    const names = (gradeIds || []).map(id => grades.find(g => g.id === id)?.name).filter(Boolean);
    return names.length ? `${ACCESS_LABELS.grades} : ${names.join(', ')}` : ACCESS_LABELS.grades;
  }
  return mode === 'all' || !mode ? allLabel : ACCESS_LABELS[mode];
}

export default function AccessPicker({ legend, mode, gradeIds = [], grades = [], modes = ['all', 'grades', 'founders'], allLabel = ACCESS_LABELS.all, onChange }) {
  const toggle = id => onChange({ mode, gradeIds: gradeIds.includes(id) ? gradeIds.filter(x => x !== id) : [...gradeIds, id] });
  return (
    <fieldset className="space-y-1.5 min-w-0">
      <legend className="text-[11px] font-medium text-ink-2 mb-1">{legend}</legend>
      <select value={mode} onChange={e => onChange({ mode: e.target.value, gradeIds })} aria-label={legend}
        className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary/50">
        {modes.map(m => <option key={m} value={m}>{m === 'all' ? allLabel : ACCESS_LABELS[m]}</option>)}
      </select>
      {mode === 'grades' && (
        grades.length === 0
          ? <p className="text-[11px] text-ink-3">Aucun grade : crée-en depuis la page Grades.</p>
          : (
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {grades.map(g => (
                <label key={g.id} className="flex items-center gap-1.5 text-[11px] text-ink-2">
                  <input type="checkbox" checked={gradeIds.includes(g.id)} onChange={() => toggle(g.id)} /> {g.name}
                </label>
              ))}
            </div>
          )
      )}
    </fieldset>
  );
}
