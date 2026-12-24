import React, { useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { PRIMARY, SECONDARY } from '../RecordPage';

// Profil → Identité: what the others see of me. The page keeps the draft, so that it survives a look
// at another part.
const FIELD = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary transition-colors';
export const draftOf = p => ({ bio: p.bio || '', bannerColor: p.bannerColor || '#6366f1', profilePictureUrl: p.profilePictureUrl || '' });

export default function Identity({ value, dirty, name, avatar, onChange, onSaved }) {
  const [busy, setBusy] = useState(false);
  const set = patch => onChange({ ...value, ...patch });
  const save = async e => {
    e.preventDefault(); setBusy(true);
    try { await api.patch('/profile', { ...value, bio: value.bio || null, profilePictureUrl: value.profilePictureUrl || null }); toast.success('Profil sauvegardé'); await onSaved(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur sauvegarde'); }
    setBusy(false);
  };
  return (
    <form onSubmit={save} className="space-y-4">
      <div className="flex items-start gap-3">
        {avatar ? <img src={avatar} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0 ring-1 ring-overlay/10" />
          : <span aria-hidden="true" translate="no" className="w-12 h-12 rounded-xl bg-linear-to-br from-violet-500 to-indigo-600 flex items-center justify-center text-sm font-bold text-white shrink-0">{name?.[0]?.toUpperCase()}</span>}
        <label className="flex-1 min-w-0 text-sm text-ink-2 font-medium">Photo de profil
          <input type="url" value={value.profilePictureUrl} onChange={e => set({ profilePictureUrl: e.target.value })} placeholder="https://cdn.discordapp.com/…" aria-describedby="photo-aide" maxLength={512} className={`${FIELD} mt-1 font-normal`} />
          <span id="photo-aide" className="block mt-1 text-xs font-normal text-ink-3">L'adresse d'une image déjà envoyée sur Discord. Vide : celle de ton compte Discord.</span>
        </label>
      </div>
      <label className="block text-sm text-ink-2 font-medium">Bio
        <textarea value={value.bio} onChange={e => set({ bio: e.target.value.slice(0, 160) })} rows={2} className={`${FIELD} mt-1 font-normal`} />
        <span className="block text-xs font-normal text-ink-3 text-right tabular-nums">{`${value.bio.length}/160`}</span>
      </label>
      <div>
        <label htmlFor="couleur-banniere" className="text-sm text-ink-2 font-medium block mb-1">Couleur de bannière</label>
        <div className="flex items-center gap-2">
          <input id="couleur-banniere" type="color" value={/^#[0-9a-f]{6}$/i.test(value.bannerColor) ? value.bannerColor : '#6366f1'} onChange={e => set({ bannerColor: e.target.value })} className="w-10 h-9 rounded-lg border border-overlay/8 bg-transparent cursor-pointer p-0.5 shrink-0" />
          <input type="text" value={value.bannerColor} onChange={e => set({ bannerColor: e.target.value })} pattern="#[0-9a-fA-F]{6}" placeholder="#6366f1" aria-label="Couleur de bannière (code)" className={`${FIELD} max-w-40 font-mono`} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !dirty} className={PRIMARY}>{busy ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Save size={14} aria-hidden="true" />}Sauvegarder</button>
        {dirty && <button type="button" onClick={() => onChange(null)} className={SECONDARY}>Annuler</button>}
      </div>
    </form>
  );
}
