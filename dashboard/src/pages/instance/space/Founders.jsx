import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Trash2, UserPlus } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../../api';
import { confirmToast } from '../../../utils/confirmToast';
import { fmtDate } from '../../../utils/format';
import { PRIMARY } from '../../../components/RecordPage';

// Founders of a space's dashboard; the owner of the instance can appoint new ones by Discord ID
export default function Founders({ space, onChange }) {
  const [founders, setFounders] = useState(null), [discordId, setDiscordId] = useState(''), [saving, setSaving] = useState(false);
  const load = useCallback(() => api.get(`/instance/guilds/${space.id}/founders`).then(r => setFounders(r.data)).catch(err => { toast.error(err.response?.data?.error || 'Erreur chargement'); setFounders(false); }), [space.id]);
  useEffect(() => { load(); }, [load]);
  const done = () => { load(); onChange(); };
  const remove = async f => {
    if (!await confirmToast(`Retirer ${f.username || f.user_id} des fondateurs ?`)) return;
    try { await api.delete(`/instance/guilds/${space.id}/founders/${f.user_id}`); toast.success(`${f.username || f.user_id} n'est plus fondateur`); done(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const add = async e => {
    e.preventDefault();
    const id = discordId.trim();
    if (!/^\d{17,20}$/.test(id)) { toast.error('ID Discord invalide (17 à 20 chiffres)'); return; }
    setSaving(true);
    try {
      const r = await api.post(`/instance/guilds/${space.id}/founders`, { discordId: id });
      toast.success(`${r.data.username} est maintenant fondateur`);
      if (!r.data.isMember) toast(`⚠️ ${r.data.username} n'est pas membre du serveur Discord`, { duration: 6000 });
      setDiscordId(''); done();
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setSaving(false);
  };
  const tag = 'text-[11px] px-1.5 py-0.5 rounded-md border';
  return (
    <div className="space-y-4">
      <p className="text-xs text-ink-3">Les fondateurs règlent l'espace et nomment son équipe. Il en reste toujours au moins un.</p>
      {founders === null ? <Loader2 size={16} className="animate-spin text-ink-4" /> : !founders?.length ? <p className="rounded-2xl border border-overlay/6 bg-surface-card px-4 py-6 text-center text-sm text-ink-3">{founders ? 'Aucun fondateur' : 'Indisponible.'}</p> : (
        <ul className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5">
          {founders.map(f => (
            <li key={f.user_id} className="flex flex-wrap items-center gap-2 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink-1 wrap-anywhere" translate="no">{f.username || f.user_id}</p>
                <p className="text-xs text-ink-3"><span className="font-mono" translate="no">{f.user_id}</span> · <span>{f.last_login ? `Dernière connexion : ${fmtDate(f.last_login)}` : 'Jamais connecté'}</span></p>
              </div>
              {f.isInviter && <span className={`${tag} text-indigo-300 bg-indigo-500/10 border-indigo-500/20`}>Invitant</span>}
              {f.isOwner && <span className={`${tag} text-amber-300 bg-amber-500/10 border-amber-500/20`}>Propriétaire</span>}
              {founders.length > 1 && <button type="button" onClick={() => remove(f)} title="Retirer des fondateurs" aria-label={`Retirer ${f.username || f.user_id} des fondateurs`} className="tap p-1.5 rounded-md text-ink-4 hover:text-red-400 hover:bg-red-400/10"><Trash2 size={14} /></button>}
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-2">
        <label htmlFor="guilds-1" className="block text-sm font-semibold text-ink-1">Ajouter un fondateur (ID Discord)</label>
        <p className="text-xs text-ink-3">La personne reçoit un message privé qui lui dit comment se connecter.</p>
        <div className="flex flex-wrap gap-2">
          <input id="guilds-1" value={discordId} onChange={e => setDiscordId(e.target.value)} placeholder="123456789012345678" inputMode="numeric" maxLength={20} className="flex-1 min-w-48 px-3 py-2 rounded-lg bg-surface border border-overlay/8 text-sm text-ink-1 font-mono" />
          <button type="submit" disabled={saving || !discordId.trim()} className={PRIMARY}>{saving ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} aria-hidden="true" />}Ajouter</button>
        </div>
      </form>
    </div>
  );
}
