import React, { useEffect, useState } from 'react';
import { Loader2, Save, Send, PlugZap } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';

// Paramètres → Sauvegarde → Sauvegarde planifiée (v9, utils/scheduledBackup.js): the same encrypted
// archive as the download, sent on its own to S3 or SFTP. Secrets are never sent back: an empty
// field keeps the stored one.
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const human = b => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(b / 1024))} Ko`);

// v11: also the backup of the whole instance (base « /instance/backup », Instance → Santé)
export default function ScheduledBackupCard({ base = '/space-backup/schedule', instance = false }) {
  const [s, setS] = useState(null);
  const [secrets, setSecrets] = useState({ s3: '', password: '', key: '', passphrase: '' });
  const [busy, setBusy] = useState('');
  const load = () => api.get(base).then(r => setS(r.data)).catch(() => {});
  useEffect(() => { load(); }, [base]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s || typeof s.enabled !== 'boolean') return null;
  const set = (k, v) => setS(x => ({ ...x, [k]: v }));
  const setIn = (group, k, v) => setS(x => ({ ...x, [group]: { ...x[group], [k]: v } }));
  const body = () => ({
    enabled: s.enabled, frequency: s.frequency, weekday: Number(s.weekday), hour: Number(s.hour), keep: Number(s.keep), target: s.target,
    s3: { ...s.s3, secret: secrets.s3 }, sftp: { ...s.sftp, port: Number(s.sftp.port), password: secrets.password, privateKey: secrets.key },
    passphrase: secrets.passphrase,
  });
  const act = async (what, fn) => {
    setBusy(what);
    try { await fn(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy('');
  };
  const save = () => act('save', async () => {
    const { data } = await api.put(base, body());
    setS(data); setSecrets({ s3: '', password: '', key: '', passphrase: '' });
    toast.success('Sauvegarde planifiée enregistrée');
  });
  const test = () => act('test', async () => { await api.post(`${base}/test`); toast.success('Destination joignable : fichier de test écrit puis supprimé'); });
  const run = () => act('run', async () => { const { data } = await api.post(`${base}/run`, {}, { timeout: 0 }); toast.success(`Sauvegarde envoyée (${human(data.size)})`); load(); });
  const field = (label, value, onChange, props = {}) => (
    <label className="block text-xs text-ink-3">{label}
      <input value={value ?? ''} onChange={e => onChange(e.target.value)} className={`${INPUT} mt-1`} {...props} />
    </label>
  );
  const secret = (label, k, isSet) => field(label, secrets[k], v => setSecrets(x => ({ ...x, [k]: v })),
    { type: 'password', autoComplete: 'new-password', placeholder: isSet ? '•••••• (enregistré, laisser vide pour garder)' : '' });
  return (
    <div className="space-y-3">
      {instance
        ? <p className="text-xs text-ink-3">Toute l'instance dans une seule archive chiffrée : la base commune (comptes, réglages de l'instance, journal) et chaque espace avec ses fichiers, envoyée à heure fixe vers un stockage S3 ou un serveur SFTP. Elle est écrite dans un fichier temporaire, envoyée puis effacée. N'importe quel espace de l'archive se restaure ensuite depuis Instance → Espaces.</p>
        : <p className="text-xs text-ink-3">La même archive chiffrée que le téléchargement ci-dessus, envoyée toute seule à heure fixe vers un stockage S3 ou un serveur SFTP. Elle est écrite dans un fichier temporaire, envoyée puis effacée : rien ne reste sur le serveur. Les plus anciennes sont supprimées au-delà du nombre gardé.</p>}
      <p className="text-[11px] text-amber-400">Pour chiffrer sans personne devant l'écran, le serveur garde la phrase de passe, scellée par la clé de l'instance. Choisis-en une propre à cette sauvegarde.</p>
      {s.passphraseKey && (
        <p className={`text-[11px] ${s.passphraseKey.env && (s.passphraseKey.sealed || !s.passphraseSet) ? 'text-emerald-400' : 'text-ink-4'}`}>
          {s.passphraseKey.env
            ? (s.passphraseKey.sealed || !s.passphraseSet ? 'Clé à part (BACKUP_PASSPHRASE_KEY) active : une copie de la base seule ne suffit pas à ouvrir les archives.' : 'BACKUP_PASSPHRASE_KEY est donnée : enregistre une fois pour sceller la phrase de passe avec elle.')
            : 'Pour qu\'une copie de la base seule ne suffise pas, donne une clé à part dans l\'environnement du serveur (BACKUP_PASSPHRASE_KEY).'}
        </p>
      )}
      <label className="flex items-center gap-2 text-sm text-ink-1">
        <input type="checkbox" checked={s.enabled} onChange={e => set('enabled', e.target.checked)} className="accent-primary" />
        Sauvegarder automatiquement
      </label>
      <div className="grid gap-2 grid-cols-2 sm:grid-cols-4 max-w-3xl">
        <label className="block text-xs text-ink-3">Fréquence
          <select value={s.frequency} onChange={e => set('frequency', e.target.value)} className={`${INPUT} mt-1`}>
            <option value="daily">Chaque jour</option><option value="weekly">Chaque semaine</option>
          </select>
        </label>
        {s.frequency === 'weekly' && (
          <label className="block text-xs text-ink-3">Jour
            <select value={s.weekday} onChange={e => set('weekday', e.target.value)} className={`${INPUT} mt-1`}>
              {DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
            </select>
          </label>
        )}
        <label className="block text-xs text-ink-3">{`Heure (${s.timezone})`}
          <select value={s.hour} onChange={e => set('hour', e.target.value)} className={`${INPUT} mt-1`}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{`${String(h).padStart(2, '0')} h`}</option>)}
          </select>
        </label>
        {field('Archives gardées', s.keep, v => set('keep', v), { type: 'number', min: 1, max: 365 })}
      </div>
      <div role="radiogroup" aria-label="Destination" className="flex gap-4 text-sm text-ink-1">
        {[['s3', 'S3 (AWS, Scaleway, OVHcloud, B2, MinIO…)'], ['sftp', 'SFTP']].map(([v, label]) => (
          <label key={v} className="inline-flex items-center gap-2"><input type="radio" name="backup-target" checked={s.target === v} onChange={() => set('target', v)} className="accent-primary" />{label}</label>
        ))}
      </div>
      {s.target === 's3' ? (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 max-w-3xl">
          {field('Adresse (https://…)', s.s3.endpoint, v => setIn('s3', 'endpoint', v), { placeholder: 'https://s3.fr-par.scw.cloud' })}
          {field('Région', s.s3.region, v => setIn('s3', 'region', v), { placeholder: 'fr-par' })}
          {field('Bucket', s.s3.bucket, v => setIn('s3', 'bucket', v))}
          {field('Préfixe (dossier)', s.s3.prefix, v => setIn('s3', 'prefix', v), { placeholder: 'datick' })}
          {field('Clé d\'accès', s.s3.accessKey, v => setIn('s3', 'accessKey', v), { autoComplete: 'off' })}
          {secret('Clé secrète', 's3', s.s3.secretSet)}
        </div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 max-w-3xl">
          {field('Hôte', s.sftp.host, v => setIn('sftp', 'host', v))}
          {field('Port', s.sftp.port, v => setIn('sftp', 'port', v), { type: 'number', min: 1, max: 65535 })}
          {field('Utilisateur', s.sftp.user, v => setIn('sftp', 'user', v), { autoComplete: 'off' })}
          {field('Dossier', s.sftp.path, v => setIn('sftp', 'path', v), { placeholder: 'sauvegardes' })}
          {secret('Mot de passe', 'password', s.sftp.passwordSet)}
          <label className="block text-xs text-ink-3 sm:col-span-2 lg:col-span-3">Empreinte de la clé du serveur (ssh-keygen -lf, SHA256:…)
            <input value={s.sftp.fingerprint} onChange={e => setIn('sftp', 'fingerprint', e.target.value)} className={`${INPUT} mt-1 font-mono`} translate="no" />
          </label>
          <label className="block text-xs text-ink-3 sm:col-span-2 lg:col-span-3">Clé privée (au lieu du mot de passe)
            <textarea value={secrets.key} onChange={e => setSecrets(x => ({ ...x, key: e.target.value }))} rows={3} className={`${INPUT} mt-1 font-mono`}
              placeholder={s.sftp.keySet ? '•••••• (enregistrée, laisser vide pour garder)' : '-----BEGIN OPENSSH PRIVATE KEY-----'} />
          </label>
        </div>
      )}
      <div className="max-w-xl">{secret('Phrase de passe des archives (12 caractères au moins)', 'passphrase', s.passphraseSet)}</div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={save} disabled={!!busy} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white inline-flex items-center gap-1.5 disabled:opacity-50">
          {busy === 'save' ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Save size={12} aria-hidden="true" />}Enregistrer
        </button>
        <button type="button" onClick={test} disabled={!!busy} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:bg-overlay/4 inline-flex items-center gap-1.5 disabled:opacity-50">
          {busy === 'test' ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <PlugZap size={12} aria-hidden="true" />}Tester la destination
        </button>
        <button type="button" onClick={run} disabled={!!busy || !s.passphraseSet} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:bg-overlay/4 inline-flex items-center gap-1.5 disabled:opacity-50">
          {busy === 'run' ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Send size={12} aria-hidden="true" />}Sauvegarder maintenant
        </button>
      </div>
      {s.runs?.length > 0 && (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Sauvegarde planifiée"><table className="w-full max-w-3xl text-xs">
          <caption className="text-left text-ink-4 mb-1">Derniers envois</caption>
          <thead><tr className="text-ink-4 text-left"><th scope="col" className="font-medium py-1">Date</th><th scope="col" className="font-medium">Type</th><th scope="col" className="font-medium">Résultat</th></tr></thead>
          <tbody>
            {s.runs.map(r => (
              <tr key={r.id} className="border-t border-overlay/5">
                <td className="py-1 text-ink-3 whitespace-nowrap">{fmtDate(r.started_at)}</td>
                <td className="text-ink-3">{r.kind === 'manual' ? 'À la main' : 'Planifiée'}</td>
                <td className={r.ok === 0 ? 'text-red-400' : 'text-ink-2'}>
                  {r.ok === null ? 'En cours' : r.ok ? <><span>Envoyée</span> · <span>{human(r.size || 0)}</span>{r.removed > 0 && <> · <span>{`${r.removed} ancienne(s) supprimée(s)`}</span></>}</> : <span translate="no">{r.error}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </div>
  );
}
