import React, { useRef, useState } from 'react';
import { ArrowRight, Download, Upload, Loader2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { confirmToast } from '../utils/confirmToast';
import { FIELD_LABELS, useFormatter } from './ConfigHistory';
import { KIND, SECTION } from './TestSpace';
import { PRIMARY, SECONDARY } from './RecordPage';

const SECTION_LABELS = {
  grades: 'grades', tags: 'tags', forms: 'formulaires', panels: 'panels', fields: 'champs',
  faq: 'entrées de FAQ', templates: 'modèles', subjectRules: 'règles par sujet', rules: 'règles automatiques', procedures: 'procédures', stages: 'statuts', teams: 'équipes', objectTypes: 'types d\'objets', homePages: 'page d\'accueil des clients', config: 'paramètres',
};

// Export / import of the server configuration (merge by name, nothing deleted). v20.4: what the file
// would change is listed first, element by element (POST /config/import/preview)
const NONE = { channels: [], categories: [], roles: [], grades: [] };
export default function ConfigTransfer() {
  const fileRef = useRef(null);
  const [withIds, setWithIds] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(null); // { data, from, items }
  const fmt = useFormatter(NONE);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    let data;
    try { data = JSON.parse(await file.text()); } catch { return toast.error('Fichier JSON illisible'); }
    setBusy(true); setSeen(null);
    try { setSeen({ data, ...(await api.post('/config/import/preview', { data })).data }); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const write = async () => {
    const { data } = seen;
    if (!await confirmToast(`Importer la configuration${data.guildName ? ` de « ${data.guildName} »` : ''} ? Les éléments de même nom seront mis à jour, rien ne sera supprimé.`)) return;
    setBusy(true);
    try {
      const { data: res } = await api.post('/config/import', { data, includeDiscordIds: withIds });
      const summary = Object.entries(res.report).map(([k, v]) => `${SECTION_LABELS[k] || k} : ${v.created ? `${v.created} créé(s)` : ''}${v.created && v.updated ? ', ' : ''}${v.updated ? `${v.updated} mis à jour` : ''}`).join(' · ');
      setSeen(null);
      toast.success(`Import terminé — ${summary || 'rien à importer'}. Recharge la page pour voir les paramètres.`, { duration: 9000 });
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <a href="/api/config/export" className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-ink-1 border border-overlay/8 hover:bg-overlay/5">
          <Download size={13} /> Exporter (JSON)
        </a>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onFile} />
        <button type="button" onClick={() => fileRef.current?.click()} disabled={busy}
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-ink-1 border border-overlay/8 hover:bg-overlay/5 disabled:opacity-50">
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} Importer…
        </button>
        <label className="flex items-center gap-1.5 text-[11px] text-ink-3">
          <input type="checkbox" checked={withIds} onChange={e => setWithIds(e.target.checked)} />
          Reprendre aussi les salons et rôles Discord (même serveur uniquement)
        </label>
      </div>
      {seen && (
        <section aria-label="Ce que le fichier changerait" className="rounded-xl border border-overlay/8 p-3 space-y-3 text-xs">
          <p role="status" className="text-sm text-ink-1">{seen.items.length ? `${seen.items.length} élément(s) à ajouter ou à mettre à jour` : 'Rien à changer : cet espace est déjà ainsi.'}</p>
          {seen.items.length > 0 && <div className="max-h-80 overflow-y-auto space-y-3" tabIndex={0} role="region" aria-label="Éléments du fichier">
            {[...new Set(seen.items.map(i => i.section))].map(section => (
              <div key={section}><h4 className="font-semibold text-ink-2 mb-1">{SECTION[section] || section}</h4>
                <ul className="space-y-1">{seen.items.filter(i => i.section === section).map(i => (
                  <li key={i.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-ink-1 wrap-anywhere" translate={section === 'config' ? undefined : 'no'}>{section === 'config' ? FIELD_LABELS[i.name] || i.name : i.name}</span>
                    {section === 'config' ? <span className="inline-flex flex-wrap items-center gap-1.5"><span className="text-ink-3 line-through break-all">{fmt(i.name, i.before)}</span><ArrowRight size={11} className="text-ink-4 shrink-0" aria-hidden="true" /><span className="text-ink-1 break-all">{fmt(i.name, i.after)}</span></span>
                      : <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-semibold ${KIND[i.kind][1]}`}>{KIND[i.kind][0]}</span>}
                  </li>))}</ul></div>
            ))}</div>}
          <p className="text-ink-3">Rien n'est supprimé. La double authentification exigée, les secrets, les salons et les rôles Discord ne sont pas dans cette liste.</p>
          <div className="flex flex-wrap gap-2">
            {(seen.items.length > 0 || withIds) && <button type="button" onClick={write} disabled={busy} className={PRIMARY}>Importer la configuration</button>}
            <button type="button" onClick={() => setSeen(null)} disabled={busy} className={SECONDARY}>Annuler</button>
          </div>
        </section>
      )}
    </div>
  );
}
