import React, { useEffect, useState } from 'react';
import { Loader2, Puzzle, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { confirmToast } from '../../utils/confirmToast';

// Instance → Extensions (v14.6, utils/extensionCatalog.js): what the spaces are offered
export default function Extensions() {
  const [items, setItems] = useState(null);
  const [src, setSrc] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/instance/extensions').then(r => setItems(r.data.items)).catch(() => setItems([])); }, []);
  const act = async (p, ok) => {
    setBusy(true);
    try { const r = await p; setItems(r.data.items); toast.success(ok); return true; } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); return false; } finally { setBusy(false); }
  };
  const add = async () => { const v = src.trim(); if (await act(api.post('/instance/extensions', /^https:\/\//.test(v) ? { manifestUrl: v } : { manifest: v }), 'Extension ajoutée au catalogue')) setSrc(''); };
  const remove = i => confirmToast(`Retirer « ${i.name} » du catalogue ? Les espaces qui l'ont installée la gardent.`, () => act(api.delete(`/instance/extensions/${i.id}`), 'Extension retirée du catalogue'));
  return (
    <div className="p-6 space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-ink-1">Catalogue d'extensions</h1>
        <p className="text-sm text-ink-3 mt-1">Les extensions que tu ajoutes ici sont proposées à tous les espaces. Leurs fondateurs les installent en un clic, après avoir vu ce qu'elles demandent.</p>
      </div>
      <div className="bg-surface-card border border-overlay/6 rounded-2xl overflow-hidden">
        {items === null ? <Loader2 size={16} className="animate-spin text-ink-4 m-5" /> : items.length === 0
          ? <p className="text-sm text-ink-4 text-center py-10">Aucune extension dans le catalogue</p>
          : (
            <ul className="divide-y divide-overlay/6">
              {items.map(i => (
                <li key={i.id} className="px-5 py-4 flex items-start gap-3">
                  <Puzzle size={16} className="mt-0.5 shrink-0 text-primary-light" aria-hidden="true" />
                  <div className="flex-1 min-w-0 space-y-1">
                    <p className="text-sm font-semibold text-ink-1 break-words" translate="no">{`${i.name}${i.version ? ` ${i.version}` : ''}`}</p>
                    {i.description && <p className="text-xs text-ink-3 break-words" translate="no">{i.description}</p>}
                    <p className="text-[11px] text-ink-4 break-words"><span>{`Ajoutée le ${fmtDate(i.addedAt, { dateStyle: 'short' })}`}</span>{i.hosts.length > 0 && <> · <span translate="no">{i.hosts.join(', ')}</span></>}{i.permissions.length > 0 && <> · <span translate="no">{i.permissions.join(', ')}</span></>}</p>
                  </div>
                  <button type="button" disabled={busy} onClick={() => remove(i)} aria-label={`Retirer « ${i.name} » du catalogue`} title="Retirer" className="tap p-1.5 rounded-lg text-ink-4 hover:text-red-400 hover:bg-red-400/10"><Trash2 size={14} /></button>
                </li>
              ))}
            </ul>
          )}
      </div>
      <div className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-3">
        <label htmlFor="cat-src" className="text-sm font-semibold text-ink-2 block">Ajouter une extension</label>
        <p className="text-xs text-ink-3">Colle son manifeste (JSON) ou son adresse https. Le même nom remplace la version du catalogue ; les espaces gardent celle qu'ils ont installée.</p>
        <textarea id="cat-src" value={src} onChange={e => setSrc(e.target.value)} rows={5} placeholder="https://extension.example.com/manifest.json" className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-xs font-mono" />
        <button type="button" disabled={busy || !src.trim()} onClick={add} className="px-3 py-2 rounded-lg text-sm font-semibold bg-primary text-white disabled:opacity-50">Ajouter</button>
      </div>
    </div>
  );
}
