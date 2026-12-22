import React, { useEffect, useState } from 'react';
import { Loader2, RefreshCw, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';

// A WhatsApp template sent once the 24 hours are over (v14.9, utils/waTemplates.js): the approved ones
// of the WhatsApp Business account, the words to fill in, and what the person will read
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const keyOf = t => `${t.name}|${t.language}`;
const filled = (text, part, values) => text.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (all, k) => values[`${part}.${k}`]?.trim() || all);

export default function WhatsAppTemplate({ ticketId, onSent, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState('');
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);
  const load = fresh => api.get(`/tickets/${ticketId}/whatsapp-templates${fresh ? '?fresh=1' : ''}`)
    .then(r => { setData(r.data); setError(''); }).catch(err => { setData({ templates: [], left: 0 }); setError(err.response?.data?.error || 'Erreur'); });
  useEffect(() => { load(); }, [ticketId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <Loader2 size={14} className="animate-spin text-ink-4" />;
  const t = data.templates.find(x => keyOf(x) === picked);
  const ready = t && t.fields.every(f => values[`${f.part}.${f.key}`]?.trim());
  const send = async () => {
    setBusy(true);
    try { const r = await api.post(`/tickets/${ticketId}/whatsapp-template`, { name: t.name, language: t.language, values }); toast.success('Modèle envoyé'); onSent(r.data); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return (
    <section aria-label="Modèle WhatsApp" className="rounded-xl border border-overlay/8 bg-surface-card p-3 space-y-2.5">
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
      {!error && !data.templates.length && <p className="text-xs text-ink-3">Aucun modèle de texte approuvé par Meta sur ce compte.</p>}
      {data.templates.length > 0 && <label className="block text-[11px] font-semibold text-ink-3">Modèle approuvé
        <select value={picked} onChange={e => { setPicked(e.target.value); setValues({}); }} className={`${INPUT} mt-1 font-normal`}>
          <option value="">— Choisir —</option>
          {data.templates.map(x => <option key={keyOf(x)} value={keyOf(x)} translate="no">{`${x.name} (${x.language})`}</option>)}
        </select>
      </label>}
      {data.left > 0 && <p className="text-[11px] text-ink-4">{`${data.left} modèle(s) avec une image ou un bouton à compléter ne sont pas proposés ici.`}</p>}
      {t && <>
        {t.fields.length > 0 && <div className="grid gap-2 sm:grid-cols-2">{t.fields.map(f => (
          <label key={`${f.part}.${f.key}`} className="block text-[11px] font-semibold text-ink-3"><span>À la place de</span> <code translate="no">{`{{${f.key}}}`}</code>
            <input value={values[`${f.part}.${f.key}`] || ''} maxLength={500} onChange={e => setValues(v => ({ ...v, [`${f.part}.${f.key}`]: e.target.value }))} className={`${INPUT} mt-1 font-normal`} />
          </label>))}</div>}
        <div className="rounded-lg bg-overlay/4 p-2.5 text-xs text-ink-1 whitespace-pre-wrap wrap-break-word" translate="no">
          {t.header && <p className="font-semibold">{filled(t.header, 'header', values)}</p>}<p>{filled(t.body, 'body', values)}</p>{t.footer && <p className="text-ink-3">{t.footer}</p>}
        </div>
      </>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={!ready || busy} onClick={send} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1.5">{busy ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}Envoyer le modèle</button>
        <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-ink-1">Annuler</button>
        <button type="button" onClick={() => { setData(null); load(true); }} className="px-2 py-1.5 rounded-lg text-xs text-ink-3 hover:text-ink-1 inline-flex items-center gap-1.5"><RefreshCw size={12} />Relire la liste</button>
        <p className="text-[11px] text-ink-4">Meta facture les modèles envoyés.</p>
      </div>
    </section>
  );
}
