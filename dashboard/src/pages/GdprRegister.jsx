import React, { useEffect, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../api';
import toast from 'react-hot-toast';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import useLeaveGuard from '../hooks/useLeaveGuard';

// Réglages → Registre des traitements (v8, utils/processingRegister.js; v16.5: its own page): generated from what
// is turned on in the space; the founder completes who is responsible, then downloads it
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';
const LABELS = [['controller', 'Responsable du traitement (organisme)'], ['address', 'Adresse'], ['dpo', 'Délégué à la protection des données (facultatif)'], ['contact', 'Contact pour l\'exercice des droits']];

export default function GdprRegister() {
  const [d, setD] = useState(null);
  const [f, setF] = useState(null);
  const load = () => api.get('/gdpr-register').then(r => { setD(r.data); setF(r.data.identity); }).catch(() => setD(false));
  useEffect(() => { load(); }, []);
  const dirty = !!d && JSON.stringify(f) !== JSON.stringify(d.identity);
  useLeaveGuard(dirty);
  if (d === null) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  if (!d) return <p className="p-6 text-sm text-ink-3">Indisponible.</p>;
  const save = async () => { try { await api.put('/gdpr-register', f); toast.success('Registre enregistré'); load(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  const download = async kind => {
    try {
      const r = await api.get(`/gdpr-register/export.${kind}`, { responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      const a = Object.assign(document.createElement('a'), { href: url, download: `registre-des-traitements.${kind}` });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch { toast.error('Erreur'); }
  };
  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1"><h1 className="text-xl font-bold text-ink-1">Registre des traitements (RGPD)</h1><p className="text-sm text-ink-3 mt-0.5">{`${d.activities} activité(s) de traitement, ${d.recipients} destinataire(s) ou service(s) tiers d'après les réglages de l'espace.`}</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => download('pdf')} className={SECONDARY}><Download size={13} aria-hidden="true" />PDF</button>
          <button type="button" onClick={() => download('md')} className={SECONDARY}><Download size={13} aria-hidden="true" />Markdown</button>
        </div>
      </div>
      <p className="text-sm text-ink-2">Généré d'après ce que l'espace utilise vraiment — canaux, services branchés, durées de conservation — et tenu à jour à chaque téléchargement. Complète le responsable et le contact, puis télécharge-le. Il décrit ce que fait l'outil : à relire avec le reste des traitements de l'organisme.</p>
      <section className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          {LABELS.map(([k, l]) => <label key={k} className="block space-y-1 text-xs text-ink-3"><span className="block">{l}</span><input value={f[k] || ''} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} maxLength={300} className={INPUT} /></label>)}
        </div>
        <label className="block space-y-1 text-xs text-ink-3"><span className="block">Notes ajoutées au registre</span><textarea value={f.notes || ''} onChange={e => setF(x => ({ ...x, notes: e.target.value }))} rows={4} maxLength={4000} className={INPUT} /></label>
        <button type="button" onClick={save} disabled={!dirty} className={PRIMARY}>Enregistrer</button>
        {dirty && <p className="text-xs text-ink-3">Le fichier téléchargé reprend ce qui est enregistré.</p>}
      </section>
      <Link to="/reglages/membres" className="text-sm text-primary-light hover:underline">Données d'une personne : lire, exporter, effacer</Link>
    </div>
  );
}
