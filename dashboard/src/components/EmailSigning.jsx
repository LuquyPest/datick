import React, { useEffect, useState } from 'react';
import { BadgeCheck, Copy, KeyRound, Loader2, Trash2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';
import { ask } from '../utils/ask';

const BTN = 'px-2.5 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-ink-1 disabled:opacity-50 inline-flex items-center gap-1.5';
const MAIN = 'px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50';
const copy = text => navigator.clipboard.writeText(text).then(() => toast.success('Copié'), () => toast.error('Copie impossible'));
const toBase64 = file => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(',')[1] || '');
  r.onerror = reject;
  r.readAsDataURL(file);
});

function DnsLine({ label, value }) {
  return (
    <div className="flex items-start gap-2">
      <span className="w-14 shrink-0 text-ink-4">{label}</span>
      <code translate="no" className="flex-1 min-w-0 break-all text-ink-1 max-h-24 overflow-y-auto" tabIndex={0}>{value}</code>
      <button type="button" onClick={() => copy(value)} aria-label={`Copier : ${label}`} title="Copier" className="tap text-ink-3 hover:text-ink-1"><Copy size={12} /></button>
    </div>
  );
}

// Réglages → Tickets par e-mail → Signature des e-mails (v12.4, utils/emailSigning.js)
export default function EmailSigning() {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(null); // { address, file, password }
  useEffect(() => { api.get('/email/signing').then(r => setD(Array.isArray(r.data?.domains) ? r.data : false)).catch(() => setD(false)); }, []);
  if (d === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!d) return null;
  const run = async (fn, ok) => {
    setBusy(true);
    try { setD((await fn()).data); if (ok) toast.success(ok); return true; } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); return false; } finally { setBusy(false); }
  };
  const send = async () => {
    const file = await toBase64(form.file).catch(() => '');
    if (await run(() => api.post('/email/signing/smime', { address: form.address, file, password: form.password }), 'Certificat enregistré')) setForm(null);
  };
  return (
    <fieldset className="space-y-3 border-t border-overlay/6 pt-3">
      <legend className="text-xs font-semibold text-ink-2 inline-flex items-center gap-1.5"><BadgeCheck size={13} aria-hidden="true" />Signature des e-mails</legend>

      <div className="space-y-2">
        <p className="text-xs font-semibold text-ink-2">DKIM : le domaine</p>
        <p className="text-xs text-ink-4">Prouve que tes e-mails viennent bien de ton domaine : ils arrivent moins souvent dans les indésirables. Inutile si ton serveur d'envoi signe déjà, comme Gmail ou Microsoft 365.</p>
        {!d.domains.length && <p className="text-xs text-ink-4">Règle d'abord l'adresse du support.</p>}
        {d.domains.map(x => (
          <div key={x.domain} className="rounded-lg border border-overlay/8 p-2.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink-1" translate="no">{x.domain}</span>
              {x.keys.some(k => k.active) ? <span className={x.keys.some(k => k.active && k.dnsOk === false) ? 'text-red-400' : 'text-emerald-400'}>{x.keys.some(k => k.active && k.dnsOk === false) ? 'Clé absente du DNS' : 'Signature active'}</span>
                : <span className="text-ink-4">{x.keys.length ? 'En attente du DNS' : 'Pas de signature'}</span>}
              {x.used && !x.keys.some(k => !k.active) && (
                <button type="button" disabled={busy} onClick={() => run(() => api.post('/email/signing/dkim', { domain: x.domain }))} className={`${BTN} ml-auto`}><KeyRound size={12} />{x.keys.length ? 'Changer la clé' : 'Créer une clé'}</button>
              )}
            </div>
            {x.keys.map(k => (
              <div key={k.id} className="space-y-1.5">
                {!k.active && <p className="text-ink-3">Ajoute cet enregistrement TXT dans le DNS du domaine, puis vérifie. La signature commence une fois l'enregistrement trouvé.</p>}
                <DnsLine label="Nom" value={k.record.name} />
                {(!k.active || k.dnsOk === false) && <DnsLine label="Valeur" value={k.record.value} />}
                <div className="flex flex-wrap items-center gap-2">
                  {(!k.active || k.dnsOk === false) && <button type="button" disabled={busy} onClick={() => run(() => api.post(`/email/signing/dkim/${k.id}/activate`), 'Signature DKIM active')} className={MAIN}>Vérifier et activer</button>}
                  <button type="button" disabled={busy} onClick={async () => await ask(k.active ? 'Arrêter de signer les e-mails de ce domaine ?' : 'Abandonner cette clé ?') && run(() => api.delete(`/email/signing/${k.id}`), 'Clé retirée')} className={BTN}><Trash2 size={12} />Retirer</button>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold text-ink-2">S/MIME : l'adresse</p>
        <p className="text-xs text-ink-4">Ajoute une signature que le logiciel du destinataire vérifie : elle montre qui a envoyé le message et qu'il n'a pas été modifié. Il faut un certificat fait pour l'adresse, délivré par une autorité de certification.</p>
        {d.addresses.map(a => (
          <div key={a.address} className="rounded-lg border border-overlay/8 p-2.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-ink-1" translate="no">{a.address}</span>
              {a.certificate
                ? <span className={a.certificate.expired ? 'text-red-400' : 'text-emerald-400'}>{a.certificate.expired ? 'Certificat expiré : les messages partent sans signature' : `Signé jusqu'au ${fmtDate(a.certificate.expiresAt, { dateStyle: 'medium' })}`}</span>
                : <span className="text-ink-4">Pas de certificat</span>}
              <span className="ml-auto flex gap-1.5">
                {a.used && form?.address !== a.address && <button type="button" disabled={busy} onClick={() => setForm({ address: a.address, file: null, password: '' })} className={BTN}>{a.certificate ? 'Remplacer' : 'Ajouter un certificat'}</button>}
                {a.certificate && <button type="button" disabled={busy} onClick={async () => await ask('Retirer ce certificat ? Les messages partiront sans signature S/MIME.') && run(() => api.delete(`/email/signing/${a.certificate.id}`), 'Certificat retiré')} aria-label={`Retirer le certificat de ${a.address}`} title="Retirer" className={BTN}><Trash2 size={12} /></button>}
              </span>
            </div>
            {a.certificate && <p className="text-ink-4"><span translate="no">{a.certificate.name}</span> · <span>délivré par</span> <span translate="no">{a.certificate.issuer}</span></p>}
            {form?.address === a.address && (
              <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto] items-end">
                <label className="text-ink-3">Fichier .p12 ou .pfx<input type="file" accept=".p12,.pfx" onChange={e => { const file = e.target.files?.[0] || null; setForm(f => ({ ...f, file })); }} className="block w-full mt-0.5 text-ink-2" /></label>
                <label className="text-ink-3">Mot de passe du fichier<input type="password" autoComplete="off" value={form.password} onChange={e => { const password = e.target.value; setForm(f => ({ ...f, password })); }} className="block w-full mt-0.5 bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 focus:outline-hidden focus:border-primary" /></label>
                <button type="button" disabled={busy || !form.file} onClick={send} className={MAIN}>Enregistrer</button>
                <button type="button" onClick={() => setForm(null)} className={BTN}>Annuler</button>
              </div>
            )}
          </div>
        ))}
      </div>
    </fieldset>
  );
}
