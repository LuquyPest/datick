import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Undo2 } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import CsvImport, { ColumnsStep, UnknownChoice, downloadTemplate, targetOf } from '../../components/CsvImport';
import { INPUT } from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { translateText } from '../../i18n';
import { ask } from '../../utils/ask';
import { fmtDate } from '../../utils/format';
import { withIcon } from '../../utils/assets';
import { Change, WORDS } from './History';

// Parc → Importer, exporter (v19.4, utils/assetImport.js): through the steps of
// components/CsvImport.jsx. The imports done stay below, and can be undone.
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); };
const TARGETS = { type: 'Type', name: 'Nom', status: 'Statut', serial: 'N° de série', location: 'Lieu', organization: 'Organisation', contact: 'Propriétaire (adresse e-mail)', warranty: 'Fin de garantie', support: 'Fin du support éditeur', licence: 'Échéance de licence', seats: 'Sièges', cost: 'Coût', loanable: 'Se prête', notes: 'Notes' };
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

function template(types) {
  const labels = [...new Set(types.flatMap(t => t.fields.map(f => f.label)))];
  downloadTemplate('parc-modele.csv', ['type', 'nom', 'statut', 'numero_de_serie', 'lieu', 'organisation', 'contact', ...labels, 'garantie_jusquau', 'cout', 'notes'], [types[0]?.name || '', 'PC-COMPTA-07']);
}
const example = 'type;nom;numero_de_serie;lieu\nPortable;PC-COMPTA-07;SN-123;Bât. A';

const TypeSelect = ({ types, value, onChange, label }) => (
  <select aria-label={label} value={value || ''} onChange={e => onChange(Number(e.target.value) || null)} className={`${INPUT} max-w-64`}><option value="">Choisir…</option>{types.map(t => <option key={t.id} value={t.id} translate="no">{withIcon({ typeIcon: t.icon, name: t.name })}</option>)}</select>
);
function Columns({ plan, mapping, setMapping, options, setOptions, types, ...step }) {
  const fields = [...new Map(types.flatMap(t => t.fields.map(f => [`field:${norm(f.label)}`, f.label]))).entries()];
  const used = plan.columns.map(c => targetOf(mapping, c)).filter(Boolean), noType = !used.includes('type');
  return (
    <ColumnsStep {...{ plan, mapping, setMapping, ...step }} ready={!noType || !!options.typeId} groups={[{ label: 'Tous les éléments', options: Object.entries(TARGETS) }, { label: 'Champs des types', own: true, options: fields }]}>
      {noType && <label className="block space-y-1 text-xs text-ink-2"><span>Aucune colonne ne dit le type. Tout importer comme :</span><TypeSelect types={types} label="Type de tous les éléments" value={options.typeId} onChange={v => setOptions({ ...options, typeId: v })} /></label>}
      {!noType && plan.unknownTypes.length > 0 && (
        <fieldset className="space-y-1.5 text-xs text-ink-2"><legend className="mb-1.5">Ces types du fichier n'existent pas ici. À quoi correspondent-ils ?</legend>
          {plan.unknownTypes.slice(0, 30).map(u => <div key={u} className="flex flex-wrap items-center gap-2"><span translate="no" className="basis-40 font-medium text-ink-1 wrap-anywhere">{u}</span><TypeSelect types={types} label={`Type pour ${u}`} value={options.types?.[u]} onChange={v => setOptions({ ...options, types: { ...options.types, [u]: v } })} /></div>)}
          <p className="text-ink-3">Sans choix, leurs lignes sont refusées.</p>
        </fieldset>
      )}
      {(used.includes('contact') || used.includes('organization')) && <UnknownChoice legend="Si le contact ou l'organisation d'une ligne n'existe pas dans Datick" keep="Importer l'élément sans cette information" options={options} setOptions={setOptions} />}
    </ColumnsStep>
  );
}

const Diff = ({ c }) => (c.field ? <Change own label={c.field} from={c.from} to={c.to} />
  : Object.hasOwn(c, 'to') ? <Change label={WORDS[c.label] || c.label} name={c.label} from={c.from} to={c.to} /> : <span><span className="text-ink-3">{WORDS[c.label] || c.label}</span> <span>modifié</span></span>);
const diffOf = r => r.changes?.length > 0 && <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-ink-1">{r.changes.map((c, i) => <Diff key={i} c={c} />)}</p>;

function Imports({ items, canWrite, reload }) {
  const undo = async i => {
    try {
      const { data: p } = await api.get(`/assets/imports/${i.id}/undo`);
      if (!p.removed) { toast.error('Rien à défaire : ses éléments ont changé depuis, ou sont déjà partis.'); return; }
      const words = [`Supprimer ${p.removed} élément(s) créés par cet import ?`, p.kept > 0 && `${p.kept} touché(s) depuis restent.`, p.updated > 0 && `${p.updated} modifié(s) par l'import gardent leurs valeurs.`].filter(Boolean);
      if (!await ask(words.map(translateText).join(' '), 'Défaire')) return;
      const { data } = await api.post(`/assets/imports/${i.id}/undo`); toast.success(`${data.removed} élément(s) supprimé(s)`); reload();
    } catch (err) { failed(err); }
  };
  if (!items.length) return null;
  return (
    <section className={`${CARD} space-y-2`} aria-label="Imports passés">
      <h2 className="text-sm font-semibold text-ink-1">Imports passés</h2>
      <ul className="divide-y divide-overlay/5">
        {items.map(i => (
          <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2 text-xs">
            <div className="min-w-0 flex-1 basis-48">
              <p className="text-ink-1"><time>{fmtDate(i.at)}</time>{i.fileName && <> · <span translate="no" className="wrap-anywhere">{i.fileName}</span></>}</p>
              <p className="text-ink-3"><span translate="no">{i.by}</span> · <span>{`${i.created} créé(s), ${i.updated} mis à jour`}</span>{i.errors > 0 && <> · <span>{`${i.errors} ligne(s) refusée(s)`}</span></>}</p>
              {i.undoneAt && <p className="text-amber-400"><AlertTriangle size={11} className="mr-1 inline" aria-hidden="true" /><span>{`Défait : ${i.removed} élément(s) supprimé(s)`}</span></p>}
            </div>
            <Link to={`/parc?import=${i.id}`} aria-label={`Voir les éléments de l'import du ${fmtDate(i.at)}`} className={SECONDARY}>Voir les éléments</Link>
            {canWrite && !i.undoneAt && i.still > 0 && <button type="button" onClick={() => undo(i)} aria-label={`Défaire l'import du ${fmtDate(i.at)}`} className={SECONDARY}><Undo2 size={12} aria-hidden="true" />Défaire</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Import({ types, canWrite, onDone }) {
  const [imports, setImports] = useState([]);
  const columns = useCallback(p => <Columns types={types} {...p} />, [types]);
  const load = () => api.get('/assets/imports').then(r => setImports(r.data.imports || [])).catch(() => {});
  useEffect(() => { load(); }, []);
  const changed = () => { load(); onDone(); };
  return (
    <div className="max-w-3xl space-y-4">
      {canWrite && <section className={`${CARD} space-y-3`} aria-label="Importer">
        <h2 className="text-sm font-semibold text-ink-1">Importer</h2>
        {types.length ? <CsvImport url="/assets/import" example={example} template={() => template(types)} columns={columns} href={id => `/parc/${id}`} diff={diffOf} onDone={changed}
          result={done => done.importId && <Link to={`/parc?import=${done.importId}`} className={PRIMARY}>Voir ces éléments</Link>} /> : <p className="text-xs text-ink-3">Choisis d'abord les types d'éléments à suivre.</p>}
      </section>}
      <section className={`${CARD} space-y-2`}>
        <h2 className="text-sm font-semibold text-ink-1">Exporter</h2>
        <p className="text-xs text-ink-3">Tout le parc, avec les champs de chaque type. Pour une partie seulement, filtre la liste puis utilise son bouton CSV.</p>
        <a href="/api/assets/export.csv" className={SECONDARY}>Exporter le parc (CSV)</a>
      </section>
      <Imports items={imports} canWrite={canWrite} reload={changed} />
    </div>
  );
}
