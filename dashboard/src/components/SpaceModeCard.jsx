import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { confirmToast } from '../utils/confirmToast';

// Instance → Espaces (v10, utils/spaceMode.js): one space (the default) or several. Going to « one
// space » suspends the other spaces without deleting anything; going back gives them back.
export default function SpaceModeCard({ mode, onChange }) {
  const [keep, setKeep] = useState(mode?.guildId || mode?.spaces?.find(s => s.status === 'active')?.id || '');
  const [busy, setBusy] = useState(false);
  if (!mode || !Array.isArray(mode.spaces)) return null;
  const single = mode.mode === 'single';
  const others = mode.spaces.filter(s => s.id !== keep && s.status === 'active').length;
  const apply = async next => {
    if (next === 'single' && others && !await confirmToast(`${others} autre(s) espace(s) seront suspendus (rien n'est supprimé, le retour à plusieurs espaces les rend). Continuer ?`)) return;
    setBusy(true);
    try { const { data } = await api.put('/instance/space-mode', { mode: next, guildId: next === 'single' ? keep : null }); onChange(data); toast.success(next === 'single' ? 'Un seul espace' : 'Plusieurs espaces'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const name = mode.spaces.find(s => s.id === mode.guildId)?.name;
  return (
    <section className="glass-dark rounded-2xl border border-overlay/8 px-5 py-4 space-y-3" aria-labelledby="space-mode-title">
      <div>
        <h2 id="space-mode-title" className="text-sm font-semibold text-ink-1">Mode des espaces</h2>
        <p className="text-xs text-ink-3 mt-0.5">
          {single
            ? 'L\'instance sert un seul espace : on y entre directement après la connexion, et le bot ne sert qu\'un serveur Discord.'
            : 'L\'instance sert plusieurs espaces : chacun choisit le sien après la connexion.'}
        </p>
        {single && name && <p className="text-xs text-ink-2 mt-1"><span>Espace de l'instance</span> : <strong translate="no">{name}</strong></p>}
      </div>
      {single ? (
        <button type="button" onClick={() => apply('multi')} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:bg-overlay/4 disabled:opacity-50 inline-flex items-center gap-1.5">
          {busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Passer à plusieurs espaces
        </button>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <label className="block text-xs text-ink-3">Espace à garder
            <select value={keep} onChange={e => setKeep(e.target.value)} className="mt-1 block bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs">
              {mode.spaces.filter(s => s.status === 'active' || s.suspendedBySingle).map(s => <option key={s.id} value={s.id}>{s.name || s.id}</option>)}
            </select>
          </label>
          <button type="button" onClick={() => apply('single')} disabled={busy || !keep} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1.5">
            {busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Passer à un seul espace
          </button>
        </div>
      )}
    </section>
  );
}
