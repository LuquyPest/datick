import React, { useState } from 'react';
import { Loader2, X } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';
import useDialog from '../hooks/useDialog';

// Instance → Serveurs → Restaurer (v8): a space backup (.datick) replaces every table of this space.
// v11: or an archive taken from a scheduled backup's destination (this space's, or the instance's)
export default function SpaceRestoreModal({ guild, onClose, onDone }) {
  const [source, setSource] = useState('file');
  const [from, setFrom] = useState('instance');
  const [remote, setRemote] = useState(null); // { archives } | { error }
  const [name, setName] = useState('');
  const [space, setSpace] = useState(guild.guild_id);
  const [file, setFile] = useState(null);
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const dialogRef = useDialog(onClose, { busy });
  const [result, setResult] = useState(null);
  const input = 'w-full bg-surface border border-overlay/8 rounded-xl px-3 py-2 text-sm text-ink-1';
  const loadRemote = async f => {
    setFrom(f); setRemote(null); setName('');
    try { const { data } = await api.get('/instance/backup/remote', { params: { from: f } }); setRemote(data); setName(data.archives[0]?.name || ''); }
    catch (err) { setRemote({ error: err.response?.data?.error || 'Destination injoignable' }); }
  };
  const picked = remote?.archives?.find(a => a.name === name);
  const restore = async () => {
    setBusy(true);
    try {
      let data;
      if (source === 'remote') {
        ({ data } = await api.post(`/instance/guilds/${guild.guild_id}/restore-remote`, { from, name, space: picked?.kind === 'instance' ? space : undefined, passphrase: pass || undefined, confirm: guild.guild_id }, { timeout: 0 }));
      } else {
        const fd = new FormData();
        fd.append('passphrase', pass);
        fd.append('file', file);
        ({ data } = await api.post(`/instance/guilds/${guild.guild_id}/restore`, fd, { timeout: 0 }));
      }
      setResult(data);
      toast.success('Espace restauré');
      onDone?.();
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return (
    <div ref={dialogRef} className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Restaurer une sauvegarde">
      <div className="w-full max-w-md bg-surface-card border border-overlay/8 rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-ink-1">Restaurer une sauvegarde — <span translate="no">{guild.guild_name}</span></h2>
          <button onClick={onClose} aria-label="Fermer" className="p-1 text-ink-3 hover:text-ink-1"><X size={14} /></button>
        </div>
        {result ? (
          <div className="space-y-2 text-sm text-ink-2">
            <p>{`${result.rows} ligne(s) dans ${result.tables} table(s) et ${result.files} fichier(s) restaurés.`}</p>
            {result.from?.createdAt && <p className="text-xs text-ink-4">{`Sauvegarde du ${fmtDate(result.from.createdAt)}${result.from.name ? `, espace « ${result.from.name} »` : ''}${result.from.appVersion ? `, Datick ${result.from.appVersion}` : ''}.`}</p>}
            <button onClick={onClose} className="px-4 py-2 rounded-xl bg-primary text-white text-sm font-semibold">Fermer</button>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-sm text-ink-3">Toutes les données de cet espace sont remplacées par celles de la sauvegarde, d'un coup (l'espace passe en maintenance le temps de l'opération). Venue d'un autre espace, elle en reprend aussi les réglages Discord, à revoir ensuite.</p>
            <div role="radiogroup" aria-label="Origine de la sauvegarde" className="flex gap-4 text-xs text-ink-2">
              <label className="inline-flex items-center gap-1.5"><input type="radio" name="restore-source" checked={source === 'file'} onChange={() => setSource('file')} className="accent-primary" />Un fichier</label>
              <label className="inline-flex items-center gap-1.5"><input type="radio" name="restore-source" checked={source === 'remote'} onChange={() => { setSource('remote'); if (!remote) loadRemote(from); }} className="accent-primary" />Depuis la destination (S3, SFTP)</label>
            </div>
            {source === 'file' ? (
              <input type="file" accept=".datick,application/octet-stream" onChange={e => setFile(e.target.files?.[0] || null)} aria-label="Fichier de sauvegarde" className="text-xs text-ink-2" />
            ) : (
              <div className="space-y-2">
                <select value={from} onChange={e => loadRemote(e.target.value)} aria-label="Sauvegarde planifiée" className={input}>
                  <option value="instance">Sauvegarde de l'instance</option>
                  <option value={guild.guild_id}>Sauvegarde planifiée de cet espace</option>
                </select>
                {!remote && <p className="text-xs text-ink-4 inline-flex items-center gap-1.5"><Loader2 size={12} className="animate-spin" aria-hidden="true" />Lecture de la destination…</p>}
                {remote?.error && <p className="text-xs text-red-400">{remote.error}</p>}
                {remote?.archives && (remote.archives.length ? (
                  <select value={name} onChange={e => setName(e.target.value)} aria-label="Archive" className={`${input} font-mono text-xs`}>
                    {remote.archives.map(a => <option key={a.name} value={a.name}>{`${a.at ? fmtDate(a.at) : a.name} — ${a.kind === 'instance' ? 'instance' : `espace ${a.guildId}`}`}</option>)}
                  </select>
                ) : <p className="text-xs text-ink-4">Aucune archive à cette destination.</p>)}
                {picked?.kind === 'instance' && (
                  <label className="block text-xs text-ink-3">Espace de l'archive à reprendre (identifiant)
                    <input value={space} onChange={e => setSpace(e.target.value.trim())} className={`${input} mt-1 font-mono`} translate="no" />
                  </label>
                )}
              </div>
            )}
            <input type="password" autoComplete="off" value={pass} onChange={e => setPass(e.target.value)} placeholder={source === 'remote' ? 'Phrase de passe (vide : celle de la sauvegarde planifiée)' : 'Phrase de passe de la sauvegarde'} aria-label="Phrase de passe de la sauvegarde" className={input} />
            <label className="block text-xs text-ink-3">Pour confirmer, recopie le nom de l'espace : <strong className="text-ink-2" translate="no">{guild.guild_name}</strong>
              <input value={confirm} onChange={e => setConfirm(e.target.value)} className={`${input} mt-1`} />
            </label>
            <button onClick={restore} disabled={busy || (source === 'file' ? !file || !pass : !name) || confirm.trim() !== guild.guild_name} className="px-4 py-2 rounded-xl bg-red-600/15 text-red-300 border border-red-600/30 text-sm font-semibold disabled:opacity-50 inline-flex items-center gap-2">
              {busy && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}Restaurer
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
