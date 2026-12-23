import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, CircleCheckBig, Download, Loader2, Undo2 } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { INPUT } from '../../components/ObjectPicker';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import { translateText } from '../../i18n';
import { ask } from '../../utils/ask';
import { fmtDate } from '../../utils/format';
import { withIcon } from '../../utils/assets';
import { Change, WORDS } from './History';

// Parc → Importer, exporter (v19.4, utils/assetImport.js): the file, its columns, what it will do line
// by line, and only then the writing. The imports done stay below, and can be undone.
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const MAX = 4 * 1024 * 1024;
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); };
const TARGETS = { type: 'Type', name: 'Nom', status: 'Statut', serial: 'N° de série', location: 'Lieu', organization: 'Organisation', contact: 'Propriétaire (adresse e-mail)', warranty: 'Fin de garantie', support: 'Fin du support éditeur', licence: 'Échéance de licence', seats: 'Sièges', cost: 'Coût', loanable: 'Se prête', notes: 'Notes' };
const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');

// UTF-8, else the older encoding of spreadsheets (Windows-1252)
async function textOf(file) {
  if (file.size > MAX) throw new Error('Fichier trop lourd : 4 Mo au plus');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) throw new Error('C\'est un classeur : enregistre-le d\'abord au format CSV');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}
function template(types) {
  const labels = [...new Set(types.flatMap(t => t.fields.map(f => f.label)))];
  const cells = ['type', 'nom', 'statut', 'numero_de_serie', 'lieu', 'organisation', 'contact', ...labels, 'garantie_jusquau', 'cout', 'notes'];
  const q = v => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const url = URL.createObjectURL(new Blob([`\ufeff${cells.map(q).join(';')}\r\n${q(types[0]?.name || '')};PC-COMPTA-07${';'.repeat(cells.length - 2)}\r\n`], { type: 'text/csv;charset=utf-8' }));
  Object.assign(document.createElement('a'), { href: url, download: 'parc-modele.csv' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const STEPS = ['Le fichier', 'Les colonnes', 'L\'aperçu'];
const Steps = ({ at }) => (
  <ol className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs" aria-label="Étapes de l'import">
    {STEPS.map((s, i) => <li key={s} aria-current={i === at ? 'step' : undefined} className={`inline-flex items-center gap-1.5 ${i === at ? 'font-semibold text-ink-1' : 'text-ink-3'}`}><span aria-hidden="true" className={`grid size-5 place-items-center rounded-full text-[11px] ${i < at ? 'bg-emerald-500/15 text-emerald-400' : i === at ? 'bg-primary text-white' : 'bg-overlay/8'}`}>{i < at ? <Check size={11} /> : i + 1}</span><span>{s}</span></li>)}
  </ol>
);

function FileStep({ csv, setCsv, name, setName, types, busy, next }) {
  const pick = async e => { const f = e.target.files?.[0]; if (!f) return; try { setCsv(await textOf(f)); setName(f.name); } catch (err) { toast.error(err.message); e.target.value = ''; } };
  return (
    <form className="space-y-3" onSubmit={e => { e.preventDefault(); next(); }}>
      <p className="text-xs text-ink-3">Un fichier CSV, une ligne par élément, 5 000 au plus. Rien n'est écrit avant l'aperçu.</p>
      <input type="file" accept=".csv,.txt,.tsv,text/csv" aria-label="Fichier CSV à importer" onChange={pick} className="block max-w-full text-xs text-ink-3" />
      <textarea value={csv} onChange={e => { setCsv(e.target.value); setName(''); }} rows={6} placeholder={'type;nom;numero_de_serie;lieu\nPortable;PC-COMPTA-07;SN-123;Bât. A'} aria-label="Éléments à importer (CSV)" className={`${INPUT} font-mono`} />
      <div className="flex flex-wrap gap-1.5">
        <button type="submit" disabled={busy || !csv.trim()} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Continuer</button>
        <button type="button" onClick={() => template(types)} className={SECONDARY}><Download size={12} aria-hidden="true" />Télécharger un modèle</button>
        {name && <span className="self-center text-xs text-ink-3" translate="no">{name}</span>}
      </div>
    </form>
  );
}

const TypeSelect = ({ types, value, onChange, label }) => (
  <select aria-label={label} value={value || ''} onChange={e => onChange(Number(e.target.value) || null)} className={`${INPUT} max-w-64`}><option value="">Choisir…</option>{types.map(t => <option key={t.id} value={t.id} translate="no">{withIcon({ typeIcon: t.icon, name: t.name })}</option>)}</select>
);
function ColumnsStep({ plan, mapping, setMapping, options, setOptions, types, busy, next, back }) {
  const fields = [...new Map(types.flatMap(t => t.fields.map(f => [`field:${norm(f.label)}`, f.label]))).entries()];
  const targetOf = c => mapping[c.header] ?? c.target, used = plan.columns.map(targetOf).filter(Boolean);
  const twice = used.filter((t, i) => used.indexOf(t) !== i), noType = !used.includes('type'), noName = !used.includes('name');
  return (
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); next(); }}>
      <p className="text-xs text-ink-3">{`${plan.total} ligne(s) lues. Vérifie à quoi correspond chaque colonne.`}</p>
      <ul className="divide-y divide-overlay/5 rounded-xl border border-overlay/8">
        {plan.columns.map(c => (
          <li key={c.header} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2">
            <div className="min-w-0 flex-1 basis-40 text-xs"><p translate="no" className="font-medium text-ink-1 wrap-anywhere">{c.header || '—'}</p>{c.sample && <p className="text-ink-3 wrap-anywhere"><span>Exemple :</span> <span translate="no">{c.sample}</span></p>}</div>
            <select aria-label={`Colonne ${c.header}`} value={targetOf(c)} onChange={e => setMapping({ ...mapping, [c.header]: e.target.value })} className={`${INPUT} w-full! sm:w-64!`}>
              <option value="">Ne pas importer</option>
              <optgroup label="Tous les éléments">{Object.entries(TARGETS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</optgroup>
              {fields.length > 0 && <optgroup label="Champs des types">{fields.map(([k, l]) => <option key={k} value={k} translate="no">{l}</option>)}</optgroup>}
            </select>
          </li>
        ))}
      </ul>
      {noType && <label className="block space-y-1 text-xs text-ink-2"><span>Aucune colonne ne dit le type. Tout importer comme :</span><TypeSelect types={types} label="Type de tous les éléments" value={options.typeId} onChange={v => setOptions({ ...options, typeId: v })} /></label>}
      {!noType && plan.unknownTypes.length > 0 && (
        <fieldset className="space-y-1.5 text-xs text-ink-2"><legend className="mb-1.5">Ces types du fichier n'existent pas ici. À quoi correspondent-ils ?</legend>
          {plan.unknownTypes.slice(0, 30).map(u => <div key={u} className="flex flex-wrap items-center gap-2"><span translate="no" className="basis-40 font-medium text-ink-1 wrap-anywhere">{u}</span><TypeSelect types={types} label={`Type pour ${u}`} value={options.types?.[u]} onChange={v => setOptions({ ...options, types: { ...options.types, [u]: v } })} /></div>)}
          <p className="text-ink-3">Sans choix, leurs lignes sont refusées.</p>
        </fieldset>
      )}
      {(used.includes('contact') || used.includes('organization')) && (
        <fieldset className="space-y-1.5 text-xs text-ink-2"><legend className="mb-1.5">Si le contact ou l'organisation d'une ligne n'existe pas dans Datick</legend>
          {[['skip', 'Refuser la ligne'], ['without', 'Importer l\'élément sans cette information']].map(([v, l]) => <label key={v} className="flex min-h-7 items-center gap-1.5"><input type="radio" name="inconnu" checked={(options.unknown || 'skip') === v} onChange={() => setOptions({ ...options, unknown: v })} className="accent-primary" />{l}</label>)}
        </fieldset>
      )}
      {noName && <p role="alert" className="text-xs text-red-400">Choisis la colonne qui donne le nom.</p>}
      {twice.length > 0 && <p className="text-xs text-amber-400">Deux colonnes vont au même endroit : la première remplie est gardée.</p>}
      <div className="flex flex-wrap gap-1.5"><button type="submit" disabled={busy || noName || (noType && !options.typeId)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Voir l'aperçu</button><button type="button" onClick={back} className={SECONDARY}>Retour</button></div>
    </form>
  );
}

const Diff = ({ c }) => (c.field ? <Change own label={c.field} from={c.from} to={c.to} />
  : Object.hasOwn(c, 'to') ? <Change label={WORDS[c.label] || c.label} name={c.label} from={c.from} to={c.to} /> : <span><span className="text-ink-3">{WORDS[c.label] || c.label}</span> <span>modifié</span></span>);
const GROUPS = [['create', 'À créer', 'created'], ['update', 'À modifier', 'updated'], ['same', 'Déjà à jour', 'same'], ['error', 'Refusées', 'errors']];
function PreviewStep({ plan, busy, write, back }) {
  const count = k => (k === 'errors' ? plan.errors.length : plan[k]);
  const [view, setView] = useState(() => (GROUPS.find(([, , k]) => count(k)) || GROUPS[0])[0]);
  const rows = plan.rows[view], total = count(GROUPS.find(g => g[0] === view)[2]), writes = plan.created + plan.updated;
  return (
    <div className="space-y-3">
      <div role="group" aria-label="Ce que fera l'import" className="flex flex-wrap gap-1.5">
        {GROUPS.map(([id, label, k]) => <button key={id} type="button" aria-pressed={id === view} onClick={() => setView(id)} className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs ${id === view ? 'border-primary/50 bg-primary/10 font-medium text-ink-1' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}><span>{label}</span> <span className={`tabular-nums ${id === 'error' && count(k) ? 'font-semibold text-red-400' : ''}`}>{count(k)}</span></button>)}
      </div>
      {rows.length === 0 ? <p className="text-sm text-ink-3">Aucune ligne.</p> : (
        <ul className="max-h-112 divide-y divide-overlay/5 overflow-y-auto rounded-xl border border-overlay/8" tabIndex={0} aria-label="Lignes du fichier">
          {rows.map(r => (
            <li key={r.line} className="flex flex-wrap gap-x-3 gap-y-0.5 px-3 py-2 text-xs">
              <span className="w-16 shrink-0 text-ink-3">{`Ligne ${r.line}`}</span>
              <div className="min-w-0 flex-1 basis-48 space-y-0.5">
                <p className="wrap-anywhere">{r.id ? <Link to={`/parc/${r.id}`} target="_blank" translate="no" className="font-medium text-primary-light hover:underline">{withIcon(r)}</Link> : <span translate="no" className="font-medium text-ink-1">{withIcon(r) || '—'}</span>}{r.typeName && <> <span className="text-ink-3" translate="no">{r.typeName}</span></>}{r.serial && <> <span className="font-mono text-ink-3" translate="no">{r.serial}</span></>}</p>
                {r.error && <p className="text-red-400">{r.error}</p>}
                {r.sameAs && <p className="text-ink-3">{`Le même élément que la ligne ${r.sameAs} : il est complété.`}</p>}
                {r.changes?.length > 0 && <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-ink-1">{r.changes.map((c, i) => <Diff key={i} c={c} />)}</p>}
                {r.warnings?.map(w => <p key={w} className="text-amber-400">{w}</p>)}
              </div>
            </li>
          ))}
        </ul>
      )}
      {total > rows.length && rows.length > 0 && <p className="text-xs text-ink-3">{`Les ${rows.length} premières lignes sur ${total}.`}</p>}
      <p className="text-xs text-ink-3">Une case vide ne change rien. Les lignes refusées ne bloquent pas les autres.</p>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={write} disabled={busy || !writes} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{writes ? `Importer ${writes} ligne(s)` : 'Rien à importer'}</button>
        <button type="button" onClick={back} disabled={busy} className={SECONDARY}>Retour</button>
      </div>
    </div>
  );
}

function Wizard({ types, onDone }) {
  const [step, setStep] = useState(0), [busy, setBusy] = useState(false);
  const [csv, setCsv] = useState(''), [name, setName] = useState('');
  const [plan, setPlan] = useState(null), [mapping, setMapping] = useState({}), [options, setOptions] = useState({});
  const [done, setDone] = useState(null), title = useRef(null);
  useLeaveGuard(step > 0 && !done);
  // The next step is read from its start, by the keyboard too
  const go = n => { setStep(n); setTimeout(() => title.current?.focus(), 0); };
  const look = async (n, body) => { setBusy(true); try { const { data } = await api.post('/assets/import/preview', { csv, ...body }); setPlan(data); go(n); } catch (err) { failed(err); } finally { setBusy(false); } };
  const chosen = () => Object.fromEntries(plan.columns.map(c => [c.header, mapping[c.header] ?? c.target]));
  const write = async () => {
    setBusy(true);
    try { const { data } = await api.post('/assets/import', { csv, mapping: chosen(), options, fileName: name }); setDone(data); onDone(); } catch (err) { failed(err); } finally { setBusy(false); }
  };
  const again = () => { setStep(0); setCsv(''); setName(''); setPlan(null); setMapping({}); setOptions({}); setDone(null); };
  if (done) return (
    <div role="status" className="space-y-2">
      <p className="flex items-center gap-2 text-sm font-medium text-ink-1"><CircleCheckBig size={17} className="text-emerald-400" aria-hidden="true" /><span>{`${done.created} créé(s), ${done.updated} mis à jour`}</span></p>
      {done.errors.length > 0 && <div className="text-xs text-amber-400"><p>{`${done.errors.length} ligne(s) refusée(s)`}</p><ul className="max-h-40 overflow-y-auto" tabIndex={0} aria-label="Lignes refusées">{done.errors.slice(0, 100).map(x => { const [, n, why] = /^Ligne (\d+) : ([\s\S]*)$/.exec(x) || [null, '', x]; return <li key={x}>{n && <><span>{`Ligne ${n}`}</span> · </>}<span>{why}</span></li>; })}</ul></div>}
      <div className="flex flex-wrap gap-1.5">{done.importId && <Link to={`/parc?import=${done.importId}`} className={PRIMARY}>Voir ces éléments</Link>}<button type="button" onClick={again} className={SECONDARY}>Importer un autre fichier</button></div>
    </div>
  );
  return (
    <div className="space-y-4">
      <Steps at={step} />
      <h3 ref={title} tabIndex={-1} className="sr-only">{STEPS[step]}</h3>
      {step === 0 && <FileStep {...{ csv, setCsv, name, setName, types, busy }} next={() => { setMapping({}); setOptions({}); look(1, {}); }} />}
      {step === 1 && <ColumnsStep {...{ plan, mapping, setMapping, options, setOptions, types, busy }} next={() => look(2, { mapping: chosen(), options })} back={() => go(0)} />}
      {step === 2 && <PreviewStep plan={plan} busy={busy} write={write} back={() => go(1)} />}
    </div>
  );
}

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
  const load = () => api.get('/assets/imports').then(r => setImports(r.data.imports || [])).catch(() => {});
  useEffect(() => { load(); }, []);
  const changed = () => { load(); onDone(); };
  return (
    <div className="max-w-3xl space-y-4">
      {canWrite && <section className={`${CARD} space-y-3`} aria-label="Importer">
        <h2 className="text-sm font-semibold text-ink-1">Importer</h2>
        {types.length ? <Wizard types={types} onDone={changed} /> : <p className="text-xs text-ink-3">Choisis d'abord les types d'éléments à suivre.</p>}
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
