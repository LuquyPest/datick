import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Files, Loader2 } from 'lucide-react';
import api from '../api';
import { fmtDate } from '../utils/format';

// Files kept for each space (utils/fileStore.js, v12): room used, limit of each space, last cleaning
const size = b => (b >= 1073741824 ? `${(b / 1073741824).toFixed(1)} Go` : b >= 1048576 ? `${(b / 1048576).toFixed(1)} Mo` : b ? `${Math.max(1, Math.round(b / 1024))} Ko` : '0 Ko');
const INPUT = 'w-28 px-2 py-1 rounded-md bg-surface border border-overlay/8 text-xs text-ink-1';
const BTN = 'px-3 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:bg-overlay/4 disabled:opacity-50 inline-flex items-center gap-1.5';

function Space({ s, busy, onSave }) {
  const [v, setV] = useState(s.quotaMb ?? '');
  useEffect(() => { setV(s.quotaMb ?? ''); }, [s.quotaMb]);
  const percent = s.limitMb ? Math.round((100 * s.bytes) / (s.limitMb * 1048576)) : null;
  return (
    <tr className="border-t border-overlay/6">
      <td className="py-2 pr-3 text-ink-1 break-words" translate="no">{s.name}</td>
      <td className="py-2 pr-3 text-ink-2 whitespace-nowrap">{size(s.bytes)}<span className="block text-[11px] text-ink-4">{`${s.files} fichier(s)`}</span></td>
      <td className={`py-2 pr-3 whitespace-nowrap ${percent >= 100 ? 'text-red-400' : percent >= 80 ? 'text-amber-300' : 'text-ink-2'}`}>{percent === null ? 'Sans limite' : `${percent} % de ${s.limitMb} Mo`}</td>
      <td className="py-2">
        <form className="flex flex-wrap items-center gap-2" onSubmit={e => { e.preventDefault(); onSave(s.id, v === '' ? null : Number(v)); }}>
          <input type="number" min={0} max={1000000} value={v} onChange={e => setV(e.target.value)} placeholder="Défaut" aria-label={`Limite de ${s.name} (Mo)`} className={INPUT} />
          <button type="submit" disabled={busy || String(v) === String(s.quotaMb ?? '')} className={BTN}>Enregistrer</button>
        </form>
      </td>
    </tr>
  );
}

export default function InstanceStorageCard() {
  const [d, setD] = useState(null);
  const [def, setDef] = useState('0');
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const show = data => { setD(data); setDef(String(data.defaultMb)); };
  useEffect(() => { api.get('/instance/storage').then(r => show(r.data)).catch(() => {}); }, []);
  if (!d || !Array.isArray(d.spaces)) return null;
  const run = async (fn, ok) => {
    setBusy(true);
    try { const { data } = await fn(); show(data); toast.success(ok(data)); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const saveSpace = (id, quotaMb) => run(() => api.put(`/instance/storage/${id}`, { quotaMb }), () => 'Limite enregistrée');
  const total = d.spaces.reduce((n, s) => n + s.bytes, 0);
  const shown = all ? d.spaces : d.spaces.slice(0, 10);
  return (
    <div className="glass-dark rounded-2xl border border-overlay/8 px-5 py-4 space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-ink-1 inline-flex items-center gap-2"><Files size={14} aria-hidden="true" />Stockage des fichiers</h2>
        <p className="text-xs text-ink-3 mt-0.5">Pièces jointes des tickets et images de la base de connaissances. Une fois la limite atteinte, un nouveau fichier n'est plus gardé : son nom reste noté dans le ticket, et les fondateurs de l'espace sont prévenus (à 80 %, puis quand c'est plein).</p>
      </div>
      <p className="text-xs text-ink-2">
        <span>{`Total : ${size(total)}`}</span>
        {d.disk && <span className="text-ink-4"> · <span>{`${size(d.disk.freeBytes)} libres sur le disque`}</span></span>}
      </p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); run(() => api.put('/instance/storage', { defaultMb: Number(def) }), () => 'Limite enregistrée'); }}>
        <label className="block text-xs text-ink-3">Limite par défaut de chaque espace (Mo, 0 = aucune)
          <input type="number" min={0} max={1000000} value={def} onChange={e => setDef(e.target.value)} className={`${INPUT} mt-1 block`} />
        </label>
        <button type="submit" disabled={busy || def === '' || Number(def) === d.defaultMb} className={BTN}>Enregistrer</button>
      </form>
      {d.spaces.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead><tr className="text-ink-4">
              <th scope="col" className="pb-1 pr-3 font-medium">Espace</th><th scope="col" className="pb-1 pr-3 font-medium">Utilisé</th>
              <th scope="col" className="pb-1 pr-3 font-medium">Limite</th><th scope="col" className="pb-1 font-medium">Limite propre à l'espace (Mo)</th>
            </tr></thead>
            <tbody>{shown.map(s => <Space key={s.id} s={s} busy={busy} onSave={saveSpace} />)}</tbody>
          </table>
        </div>
      )}
      {d.spaces.length > 10 && <button onClick={() => setAll(a => !a)} className={BTN}>{all ? 'Réduire' : `Voir les ${d.spaces.length} espaces`}</button>}
      <div className="flex flex-wrap items-center gap-3 text-xs text-ink-3">
        <button onClick={() => run(() => api.post('/instance/storage/clean'), r => `Nettoyage terminé : ${r.report.files} fichier(s) effacé(s)`)} disabled={busy} className={BTN}>
          {busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Nettoyer les fichiers sans usage
        </button>
        {d.last ? (
          <span role="status">
            <span>{`Dernier nettoyage le ${fmtDate(d.last.at)} : ${d.last.files} fichier(s) effacé(s), ${size(d.last.bytes)}`}</span>
            {d.last.recovered > 0 && <span> · <span>{`${d.last.recovered} fichier(s) rendu(s) à leur espace`}</span></span>}
            {d.last.waiting > 0 && <span> · <span>{`${d.last.waiting} fichier(s) d'espaces supprimés, effacés après 30 jours`}</span></span>}
            {d.last.missing > 0 && <span className="text-amber-300"> · <span>{`${d.last.missing} fichier(s) introuvable(s) sur le disque`}</span></span>}
          </span>
        ) : <span>Le nettoyage passe aussi chaque nuit.</span>}
      </div>
    </div>
  );
}
