import React, { useState } from 'react';
import { AlertTriangle, Building2, CheckCircle, Clock, XCircle } from 'lucide-react';
import useDialog from '../../../hooks/useDialog';

// What the list and the page of a space share
export const STATUS = {
  active:    { label: 'Actif',    cls: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20', icon: CheckCircle },
  suspended: { label: 'Suspendu', cls: 'text-red-300 bg-red-500/10 border-red-500/20',             icon: XCircle },
  pending:   { label: 'En attente', cls: 'text-amber-300 bg-amber-500/10 border-amber-500/20',     icon: Clock },
};
export function StatusTag({ status }) {
  const st = STATUS[status] || STATUS.pending, Icon = st.icon;
  return <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap ${st.cls}`}><Icon size={11} aria-hidden="true" />{st.label}</span>;
}
export function SpaceIcon({ space, size = 'w-8 h-8' }) {
  const [err, setErr] = useState(false);
  if (space.icon && !err) return <img src={`https://cdn.discordapp.com/icons/${space.discord?.serverId || space.id}/${space.icon}.webp?size=64`} alt="" onError={() => setErr(true)} className={`${size} rounded-lg ring-1 ring-overlay/10 object-cover shrink-0`} />;
  return <span aria-hidden="true" className={`${size} rounded-lg bg-linear-to-br from-violet-500 to-indigo-600 flex items-center justify-center shrink-0`}><Building2 size={13} className="text-white" /></span>;
}

export function ConfirmModal({ message, onConfirm, onCancel, danger }) {
  const dialogRef = useDialog(onCancel);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4">
      <div ref={dialogRef} className="glass-dark rounded-2xl border border-overlay/8 p-6 w-full max-w-sm space-y-4 shadow-2xl">
        <div className="flex items-start gap-3">
          <AlertTriangle size={20} aria-hidden="true" className={danger ? 'text-red-400 shrink-0 mt-0.5' : 'text-amber-400 shrink-0 mt-0.5'} />
          <h2 className="text-sm font-normal text-ink-2 min-w-0 wrap-anywhere">{message}</h2>
        </div>
        <div className="flex flex-wrap gap-2 justify-end">
          <button type="button" onClick={onCancel} className="px-4 py-2 rounded-xl text-sm text-ink-3 hover:text-ink-1 hover:bg-overlay/5 transition-all">Annuler</button>
          <button type="button" onClick={onConfirm} className={`px-4 py-2 rounded-xl text-sm font-semibold text-white transition-all ${danger ? 'bg-red-600 hover:bg-red-500' : 'bg-amber-700 hover:bg-amber-600'}`}>Confirmer</button>
        </div>
      </div>
    </div>
  );
}
