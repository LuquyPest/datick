import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';

// Instance → Santé → IA (v12, utils/aiAssist.js): the provider of the writing help (owner of the instance)
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const errorOf = err => toast.error(err.response?.data?.error || 'Erreur');

export default function InstanceAiCard() {
  const [s, setS] = useState(null);
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  const show = d => { setS(d); setF({ provider: d.provider || '', model: d.model, url: d.url, dailyLimit: d.dailyLimit, token: '' }); };
  useEffect(() => { api.get('/instance/ai').then(r => show(r.data)).catch(() => setS(null)); }, []);
  if (!s || !('tokenSet' in s)) return null;
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const run = async fn => { setBusy(true); try { await fn(); } catch (err) { errorOf(err); } setBusy(false); };
  const save = () => run(async () => { show((await api.put('/instance/ai', { ...f, dailyLimit: Number(f.dailyLimit) || 200 })).data); toast.success('Fournisseur d\'IA enregistré'); });
  const test = () => run(async () => { const { data } = await api.post('/instance/ai/test', {}, { timeout: 150000 }); toast.success(`Le fournisseur répond (${data.model})`); });
  return (
    <section className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-2.5">
      <h2 className="text-sm font-semibold text-ink-1 inline-flex items-center gap-2"><Sparkles size={15} aria-hidden="true" />Aide par IA</h2>
      <p className="text-xs text-ink-3">Résumer un ticket, proposer une réponse, corriger un texte. Rien n'est envoyé tant qu'un espace ne l'a pas activée dans Réglages → Aide de l'IA. Les demandes sont facturées par le fournisseur.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <select value={f.provider || ''} onChange={e => setF(x => ({ ...x, provider: e.target.value, model: e.target.value === s.provider ? s.model : '', token: '' }))} aria-label="Fournisseur d'IA" className={INPUT}>
          <option value="">Aucun fournisseur</option><option value="anthropic">Claude (Anthropic)</option><option value="openai">Service compatible OpenAI (Mistral, Ollama…)</option>
        </select>
        {f.provider && <input type="number" min={1} max={10000} value={f.dailyLimit || 200} onChange={e => set('dailyLimit', e.target.value)} aria-label="Demandes au plus par jour et par espace" title="Demandes au plus par jour et par espace" className={INPUT} />}
        {f.provider === 'openai' && <input value={f.url || ''} onChange={e => set('url', e.target.value)} placeholder="https://api.mistral.ai/v1" aria-label="Adresse du service d'IA" className={INPUT} />}
        {f.provider && <input value={f.model || ''} onChange={e => set('model', e.target.value)} placeholder={f.provider === 'anthropic' ? 'claude-opus-5-5' : 'mistral-small-latest'} aria-label="Modèle" className={INPUT} />}
        {f.provider && <input type="password" autoComplete="off" value={f.token || ''} onChange={e => set('token', e.target.value)} aria-label="Clé d'API du fournisseur d'IA"
          placeholder={s.tokenSet && s.provider === f.provider ? 'Clé enregistrée (laisser vide pour la garder)' : f.provider === 'openai' ? 'Clé d\'API (facultative en local)' : 'Clé d\'API'} className={INPUT} />}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={save} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Enregistrer</button>
        {s.provider && <button type="button" onClick={test} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-ink-1 disabled:opacity-50">Tester la connexion</button>}
      </div>
    </section>
  );
}
