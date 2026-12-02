import React, { useEffect, useState } from 'react';
import { Loader2, Save, PlugZap, ScrollText } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';

// Instance → Santé → Journal vers un SIEM (v11, utils/siem.js): the journal of every space and of the
// instance, sent as it comes in syslog (RFC 5424, TCP or TLS) or to a signed webhook
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';

export default function InstanceSiemCard({ className = '' }) {
  const [s, setS] = useState(null);
  const [secret, setSecret] = useState('');
  const [ca, setCa] = useState('');
  const [busy, setBusy] = useState('');
  useEffect(() => { api.get('/instance/siem').then(r => setS(r.data)).catch(() => {}); }, []);
  if (!s || typeof s.enabled !== 'boolean') return null;
  const set = (k, v) => setS(x => ({ ...x, [k]: v }));
  const act = async (what, fn) => { setBusy(what); try { await fn(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } setBusy(''); };
  const save = () => act('save', async () => {
    const { data } = await api.put('/instance/siem', { enabled: s.enabled, mode: s.mode, host: s.host, port: Number(s.port), tls: s.tls, url: s.url, spaces: s.spaces, instance: s.instance, secret, ca });
    setS(data); setSecret(''); setCa('');
    toast.success('Journal vers un SIEM enregistré');
  });
  const test = () => act('test', async () => { await api.post('/instance/siem/test'); toast.success('Événement de test envoyé'); });
  return (
    <div className={className}>
      <h2 className="text-sm font-semibold text-ink-1 mb-1 inline-flex items-center gap-2"><ScrollText size={15} aria-hidden="true" />Journal vers un SIEM</h2>
      <p className="text-xs text-ink-3 mb-3">Chaque événement du journal des espaces et de l'instance part au fil de l'eau (relevé chaque minute) vers ton SIEM : syslog RFC 5424 en TCP ou TLS, ou un webhook signé (HMAC-SHA256). Si le SIEM ne répond pas, rien n'est perdu : l'envoi reprend où il s'était arrêté. L'activation part de maintenant.</p>
      <div className="space-y-2 max-w-3xl">
        <label className="flex items-center gap-2 text-sm text-ink-1"><input type="checkbox" checked={s.enabled} onChange={e => set('enabled', e.target.checked)} className="accent-primary" />Envoyer le journal</label>
        <div role="radiogroup" aria-label="Format" className="flex gap-4 text-xs text-ink-2">
          {[['syslog', 'Syslog (RFC 5424)'], ['webhook', 'Webhook signé']].map(([v, label]) => (
            <label key={v} className="inline-flex items-center gap-1.5"><input type="radio" name="siem-mode" checked={s.mode === v} onChange={() => set('mode', v)} className="accent-primary" />{label}</label>
          ))}
        </div>
        {s.mode === 'syslog' ? (
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="block text-xs text-ink-3 sm:col-span-2">Hôte<input value={s.host} onChange={e => set('host', e.target.value)} placeholder="siem.example.com" className={`${INPUT} mt-1`} /></label>
            <label className="block text-xs text-ink-3">Port<input type="number" min={1} max={65535} value={s.port} onChange={e => set('port', e.target.value)} className={`${INPUT} mt-1`} /></label>
            <label className="flex items-center gap-2 text-xs text-ink-2 sm:col-span-3"><input type="checkbox" checked={s.tls} onChange={e => set('tls', e.target.checked)} className="accent-primary" />Chiffré (TLS, certificat du serveur vérifié)</label>
            {s.tls && (
              <label className="block text-xs text-ink-3 sm:col-span-3">Autorité de certification propre (PEM, facultatif)
                <textarea value={ca} onChange={e => setCa(e.target.value)} rows={2} placeholder={s.caSet ? '•••••• (enregistrée, laisser vide pour garder)' : '-----BEGIN CERTIFICATE-----'} className={`${INPUT} mt-1 font-mono`} />
              </label>
            )}
          </div>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block text-xs text-ink-3">Adresse (https://…)<input value={s.url} onChange={e => set('url', e.target.value)} className={`${INPUT} mt-1`} /></label>
            <label className="block text-xs text-ink-3">Secret de signature (16 caractères au moins)
              <input type="password" autoComplete="new-password" value={secret} onChange={e => setSecret(e.target.value)} placeholder={s.secretSet ? '•••••• (enregistré, laisser vide pour garder)' : ''} className={`${INPUT} mt-1`} />
            </label>
            <p className="text-[11px] text-ink-4 sm:col-span-2">En-têtes : <code>X-Datick-Timestamp</code> et <code>X-Datick-Signature: sha256=HMAC(secret, timestamp + "." + corps)</code>.</p>
          </div>
        )}
        <div className="flex gap-4 text-xs text-ink-2">
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={s.spaces} onChange={e => set('spaces', e.target.checked)} className="accent-primary" />Journal des espaces</label>
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={s.instance} onChange={e => set('instance', e.target.checked)} className="accent-primary" />Journal de l'instance</label>
        </div>
        {s.lastError && <p role="alert" className="text-xs text-red-400">{`Dernier échec (${fmtDate(s.lastError.at)}) : ${s.lastError.message}`}</p>}
        {s.lastSentAt && !s.lastError && <p className="text-xs text-ink-4">{`Dernier envoi : ${fmtDate(s.lastSentAt)}`}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={save} disabled={!!busy} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white inline-flex items-center gap-1.5 disabled:opacity-50">
            {busy === 'save' ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Save size={12} aria-hidden="true" />}Enregistrer
          </button>
          <button type="button" onClick={test} disabled={!!busy} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:bg-overlay/4 inline-flex items-center gap-1.5 disabled:opacity-50">
            {busy === 'test' ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <PlugZap size={12} aria-hidden="true" />}Envoyer un événement de test
          </button>
        </div>
      </div>
    </div>
  );
}
