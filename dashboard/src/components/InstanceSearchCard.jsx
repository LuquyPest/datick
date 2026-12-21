import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';

// Instance → Santé → Recherche par le sens (v12, utils/kbSemantic.js): the service that turns texts into
// vectors (owner of the instance). Saving tries it first.
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';

export default function InstanceSearchCard() {
  const [s, setS] = useState(null);
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  const show = d => { setS(d); setF({ url: d.url, model: d.model, dailyLimit: d.dailyLimit, token: '' }); };
  useEffect(() => { api.get('/instance/ai/search').then(r => show(r.data)).catch(() => setS(null)); }, []);
  if (!s || !('tokenSet' in s)) return null;
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const save = async body => {
    setBusy(true);
    try { show((await api.put('/instance/ai/search', body, { timeout: 60000 })).data); toast.success(body.url ? 'Service essayé et enregistré' : 'Service retiré'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return (
    <section className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-2.5">
      <h2 className="text-sm font-semibold text-ink-1 inline-flex items-center gap-2"><Search size={15} aria-hidden="true" />Recherche par le sens</h2>
      <p className="text-xs text-ink-3">Trouver un article de la base de connaissances même quand la question n'emploie pas les mêmes mots. Il faut un service compatible OpenAI qui propose des modèles d'« embeddings » (Mistral, OpenAI, Ollama…) ; Claude n'en propose pas. Rien n'est envoyé tant qu'un espace ne l'a pas activée dans Réglages → Aide de l'IA.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <input value={f.url || ''} onChange={e => set('url', e.target.value)} placeholder="https://api.mistral.ai/v1" aria-label="Adresse du service de recherche par le sens" className={INPUT} />
        <input value={f.model || ''} onChange={e => set('model', e.target.value)} placeholder="mistral-embed" aria-label="Modèle d'« embeddings »" className={INPUT} />
        <input type="password" autoComplete="off" value={f.token || ''} onChange={e => set('token', e.target.value)} aria-label="Clé d'API du service de recherche par le sens"
          placeholder={s.tokenSet ? 'Clé enregistrée (laisser vide pour la garder)' : 'Clé d\'API (facultative en local)'} className={INPUT} />
        <input type="number" min={1} max={100000} value={f.dailyLimit || ''} onChange={e => set('dailyLimit', e.target.value)} aria-label="Recherches au plus par jour et par espace" title="Recherches au plus par jour et par espace" className={INPUT} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => save({ ...f, dailyLimit: Number(f.dailyLimit) || 1000 })} disabled={busy || !f.url?.trim()} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Essayer et enregistrer</button>
        {s.url && <button type="button" onClick={() => save({ url: '' })} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-ink-1 disabled:opacity-50">Retirer le service</button>}
      </div>
    </section>
  );
}
