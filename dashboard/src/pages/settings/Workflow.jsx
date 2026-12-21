import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Loader2, AlertTriangle } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';

// Workflow of the space (v12, ROADMAP 2.1): the status changes allowed, and their conditions.
// Off: every change is allowed (as before). Automatic moves (rules, snooze, approvals) are never held.
const PERM_LABELS = {
  view_tickets: 'Voir les tickets', claim_ticket: 'Prendre en charge', reply_ticket: 'Répondre', create_ticket: 'Créer des tickets',
  close_ticket: 'Fermer', manage_participants: 'Gérer les participants', view_transcripts: 'Voir les transcripts', manage_users: 'Gérer les membres',
  manage_grades: 'Gérer les grades', manage_settings: 'Paramètres', view_audit: 'Voir le journal', manage_rules: 'Gérer les règles', manage_costs: 'Gérer les coûts',
};
const field = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary/50';

export default function Workflow() {
  const [data, setData] = useState(null);
  const [enabled, setEnabled] = useState(false);
  const [rows, setRows] = useState([]);
  const [busy, setBusy] = useState(false);
  const apply = d => {
    setData(d);
    setEnabled(!!d.enabled);
    setRows((Array.isArray(d.transitions) ? d.transitions : []).map((t, i) => ({ ...t, key: i })));
  };
  useEffect(() => {
    api.get('/workflow').then(r => apply(r.data)).catch(err => { toast.error(err.response?.data?.error || 'Erreur chargement'); setData(false); });
  }, []);

  if (data === null) return <div className="p-6"><Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (data === false) return <p className="p-6 text-sm text-ink-3">Indisponible.</p>;
  const stages = Array.isArray(data.stages) ? data.stages : [];
  const fields = Array.isArray(data.fields) ? data.fields : [];
  const perms = Array.isArray(data.permissions) ? data.permissions : [];
  const label = k => (k === '*' ? 'N\'importe quel statut' : stages.find(s => s.key === k)?.label || k);
  const set = (key, patch) => setRows(l => l.map(r => (r.key === key ? { ...r, ...patch } : r)));
  const add = () => setRows(l => [...l, { key: Date.now(), from: 'open', to: stages.find(s => s.key !== 'open')?.key || 'open', permission: null, requireAssignee: false, requiredFields: [] }]);
  const save = async () => {
    setBusy(true);
    try {
      const { data: d } = await api.put('/workflow', { enabled, transitions: rows.map(({ key, ...t }) => t) });
      apply(d);
      toast.success('Workflow enregistré');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    finally { setBusy(false); }
  };
  const unreachable = Array.isArray(data.unreachable) ? data.unreachable : [];

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold text-ink-1">Workflow</h1>
        <p className="text-sm text-ink-3 mt-1">Les changements de statut permis et leurs conditions. Désactivé, tout changement est permis. Activé, un ticket ne passe d'un statut à un autre que par une transition déclarée ici, faite par le staff, une macro, la commande /moveticket ou l'API. Les règles automatiques, la mise en attente et les validations ne sont jamais bloquées.</p>
      </div>
      <label className="flex items-center gap-2 text-sm text-ink-1">
        <input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} className="accent-primary" />
        Appliquer le workflow
      </label>
      {enabled && unreachable.length > 0 && (
        <p role="status" className="flex items-start gap-2 text-xs text-amber-300 border border-amber-400/30 rounded-lg px-3 py-2">
          <AlertTriangle size={14} aria-hidden="true" className="shrink-0 mt-0.5" />
          <span>{`Statuts inaccessibles depuis « Ouvert » : ${unreachable.map(label).join(', ')}`}</span>
        </p>
      )}
      <div className="space-y-2">
        {rows.length === 0 && <p className="text-sm text-ink-3">Aucune transition.</p>}
        {rows.map(r => (
          <fieldset key={r.key} className="bg-surface-card border border-overlay/6 rounded-xl p-3 space-y-2">
            <legend className="sr-only">{`Transition ${label(r.from)} vers ${label(r.to)}`}</legend>
            <div className="flex flex-wrap items-center gap-2">
              <select value={r.from} onChange={e => set(r.key, { from: e.target.value })} aria-label="Depuis" className={field}>
                <option value="*">N'importe quel statut</option>
                {stages.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
              <span className="text-ink-3 text-xs" aria-hidden="true">→</span>
              <select value={r.to} onChange={e => set(r.key, { to: e.target.value })} aria-label="Vers" className={field}>
                {stages.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
              </select>
              <select value={r.permission || ''} onChange={e => set(r.key, { permission: e.target.value || null })} aria-label="Permission demandée" className={field}>
                <option value="">Aucune permission en plus</option>
                {perms.map(p => <option key={p} value={p}>{`Permission : ${PERM_LABELS[p] || p}`}</option>)}
              </select>
              <label className="flex items-center gap-1.5 text-xs text-ink-2">
                <input type="checkbox" checked={!!r.requireAssignee} onChange={e => set(r.key, { requireAssignee: e.target.checked })} className="accent-primary" />
                Quelqu'un d'assigné
              </label>
              <button type="button" onClick={() => setRows(l => l.filter(x => x.key !== r.key))} aria-label="Retirer la transition"
                className="ml-auto p-1.5 rounded-lg text-ink-3 hover:text-red-300 hover:bg-overlay/4"><Trash2 size={13} /></button>
            </div>
            {fields.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-2">
                <span className="text-ink-3">Champs à remplir :</span>
                {fields.map(f => (
                  <label key={f.id} className="flex items-center gap-1">
                    <input type="checkbox" className="accent-primary" checked={(r.requiredFields || []).includes(f.id)}
                      onChange={e => set(r.key, { requiredFields: e.target.checked ? [...(r.requiredFields || []), f.id] : (r.requiredFields || []).filter(x => x !== f.id) })} />
                    <span translate="no">{f.label}</span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={add} className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5"><Plus size={13} /> Ajouter une transition</button>
        <button type="button" onClick={save} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Enregistrer</button>
      </div>
    </div>
  );
}
