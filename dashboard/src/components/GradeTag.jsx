import React from 'react';
import { X } from 'lucide-react';

// The colour on a dot, the name in a readable colour: any colour can be chosen for a grade
export default function GradeTag({ grade, onRemove }) {
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs text-ink-1 border border-overlay/10 bg-overlay/4">
      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: grade.color }} aria-hidden="true" /><span translate="no">{grade.name}</span>
      {onRemove && <button type="button" aria-label={`Retirer le grade « ${grade.name} »`} onClick={() => onRemove(grade)} className="tap text-ink-3 hover:text-red-400"><X size={11} /></button>}
    </span>
  );
}
