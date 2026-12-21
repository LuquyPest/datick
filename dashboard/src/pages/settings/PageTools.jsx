import React, { useRef } from 'react';
import { Download, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import ConfigHistory from '../../components/ConfigHistory';
import { PAGE_FIELDS } from './fields';

// Under a page of Réglages (v11): its own history (restore limited to its fields) and the export /
// import of its settings alone. An import only fills the page: nothing is saved until « Sauvegarder ».
export default function PageTools({ tab, fields: own = null, cfg, setCfg, channels, categories, roles, grades, onRestored, historyKey }) {
  const fileRef = useRef(null);
  const fields = own || PAGE_FIELDS[tab] || [];
  if (!fields.length || !cfg) return null;
  const exportPage = () => {
    const data = { format: 'datick-settings-page', version: 1, page: tab, fields: Object.fromEntries(fields.map(k => [k, cfg[k] ?? null])) };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `datick-reglages-${tab}.json` });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  const importPage = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data?.format !== 'datick-settings-page' || typeof data.fields !== 'object') throw new Error('format');
      const picked = Object.fromEntries(Object.entries(data.fields).filter(([k]) => fields.includes(k)));
      if (!Object.keys(picked).length) return toast.error('Ce fichier ne contient aucun réglage de cette page');
      setCfg(c => ({ ...c, ...picked }));
      toast.success(`${Object.keys(picked).length} réglage(s) repris : vérifie puis enregistre`);
    } catch { toast.error('Fichier de réglages invalide'); }
  };
  return (
    <section className="space-y-3 border-t border-overlay/6 pt-5" aria-labelledby="page-tools-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="page-tools-title" className="text-sm font-semibold text-ink-1">Historique de cette page</h3>
        <div className="flex gap-2">
          <button type="button" onClick={exportPage} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:bg-overlay/4 inline-flex items-center gap-1.5"><Download size={12} aria-hidden="true" />Exporter cette page</button>
          <button type="button" onClick={() => fileRef.current?.click()} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:bg-overlay/4 inline-flex items-center gap-1.5"><Upload size={12} aria-hidden="true" />Importer</button>
          <input ref={fileRef} type="file" accept="application/json,.json" onChange={importPage} className="hidden" aria-label="Fichier de réglages à importer" />
        </div>
      </div>
      <ConfigHistory key={historyKey} fields={fields} channels={channels} categories={categories} roles={roles} grades={grades} onRestored={onRestored} />
    </section>
  );
}
