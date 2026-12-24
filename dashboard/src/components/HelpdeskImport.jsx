import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronRight, FlaskConical, Loader2, Upload } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { FIELDS, KINDS, KIND_NAMES, RESULT, SOURCES, SOURCE_NAMES, WHERE, WHY } from '../utils/imports';
import { fmtDate } from '../utils/format';
import { Steps } from './Connections';
import Pagination from './Pagination';
import { PRIMARY, SECONDARY } from './RecordPage';

// Réglages → Importer → Importer depuis un autre outil (v5.7, utils/helpdeskImport.js). v20.4: one step at a
// time — the file, its columns, what would be written line by line — and nothing is written before the last.
const INPUT = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-2 text-xs focus:outline-hidden focus:border-primary';
const PILL = 'inline-block px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap';
const MAX = 10 * 1024 * 1024;

const Counts = ({ r }) => (
  <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
    {[['À ajouter', r.created], ['À mettre à jour', r.updated], ['Déjà là', r.skipped], ['Refusées', r.refusedCount]].map(([label, n]) => (
      <div key={label} className="rounded-xl border border-overlay/8 px-3 py-2"><dt className="text-ink-3">{label}</dt><dd className={`text-lg font-semibold tabular-nums ${label === 'Refusées' && n ? 'text-red-400' : 'text-ink-1'}`}>{n}</dd></div>
    ))}
  </dl>
);
const Refused = ({ lines, total }) => (lines.length > 0 && (
  <div className="space-y-1.5 text-xs">
    <h5 className="font-semibold text-ink-1">Lignes refusées</h5>
    <ul className="max-h-48 overflow-y-auto space-y-1 text-ink-2" tabIndex={0} aria-label="Lignes refusées">{lines.map(x => <li key={x.line} className="flex gap-2"><span className="text-ink-3 tabular-nums w-20 shrink-0">{`Ligne ${x.line}`}</span><span>{WHY[x.why] || WHY.write}</span></li>)}</ul>
    {total > lines.length && <p className="text-ink-3">{`et ${total - lines.length} autre(s)`}</p>}
  </div>
));

// The first lines as they would be written here
function Preview({ rows, kind }) {
  const cols = { tickets: ['title', 'who', 'status', 'priority', 'organization', 'created'], contacts: ['title', 'who', 'organization'], organizations: ['title', 'domains'], articles: ['title', 'category'] }[kind];
  const LABEL = { title: kind === 'tickets' ? 'Sujet' : kind === 'articles' ? 'Titre' : 'Nom', who: kind === 'tickets' ? 'Demandeur' : 'E-mail', status: 'Statut', priority: 'Priorité', organization: 'Organisation', created: 'Créé le', domains: 'Domaines', category: 'Catégorie' };
  const SAID = { open: 'Ouvert', closed: 'Fermé', low: 'Faible', normal: 'Normale', urgent: 'Urgente' };
  const cell = (r, c) => (c === 'created' ? (r.created ? fmtDate(r.created) : '—') : ['status', 'priority'].includes(c) ? <span>{SAID[r[c]] || '—'}</span> : <span translate="no" className="wrap-anywhere">{r[c] || '—'}</span>);
  return (
    <div className="overflow-x-auto rounded-xl border border-overlay/8" tabIndex={0} role="region" aria-label="Aperçu des premières lignes">
      <table className="w-full text-xs"><thead><tr className="text-left text-[11px] text-ink-3 border-b border-overlay/8"><th scope="col" className="px-3 py-2 font-semibold">Ligne</th><th scope="col" className="px-3 py-2 font-semibold">Résultat</th>{cols.map(c => <th key={c} scope="col" className="px-3 py-2 font-semibold whitespace-nowrap">{LABEL[c]}</th>)}</tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.line} className="border-t border-overlay/5 text-ink-2"><td className="px-3 py-2 tabular-nums text-ink-3">{r.line}</td>
            <td className="px-3 py-2"><span className={`${PILL} ${RESULT[r.result][1]}`}>{RESULT[r.result][0]}</span></td>
            {cols.map(c => <td key={c} className="px-3 py-2 min-w-24">{cell(r, c)}</td>)}</tr>
        ))}</tbody></table>
    </div>
  );
}

// Each field and the column it is read from; what the file holds and nobody reads is said too
function Columns({ kind, analysis, mapping, onChange, disabled }) {
  const used = new Set(analysis.fields.map(f => (mapping[f.id] !== undefined ? mapping[f.id] : f.column)).filter(Boolean));
  const left = analysis.columns.filter(c => !used.has(c.name));
  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-3">Datick a reconnu les colonnes d'après leur nom. Corrige celles qui ne vont pas ; l'aperçu se refait aussitôt.</p>
      <ul className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        {analysis.fields.map(f => {
          const value = mapping[f.id] !== undefined ? mapping[f.id] : f.column || '';
          const sample = analysis.columns.find(c => c.name === value)?.sample;
          return (
            <li key={f.id} className="space-y-1">
              <label className="block text-xs text-ink-2"><span>{f.id === 'email' && kind !== 'tickets' ? 'E-mail' : FIELDS[f.id]}</span>{f.required && <span className="text-ink-3"> (obligatoire)</span>}
                <select value={value} disabled={disabled} onChange={e => onChange({ ...mapping, [f.id]: e.target.value })} className={`${INPUT} mt-1 w-full`}>
                  <option value="">Pas dans le fichier</option>
                  {analysis.columns.map(c => <option key={c.name} value={c.name} translate="no">{c.name}</option>)}
                </select>
              </label>
              {sample ? <p className="text-[11px] text-ink-3 truncate" translate="no">{sample}</p> : f.required && !value && <p className="text-[11px] text-amber-400">Sans cette colonne, chaque ligne est refusée.</p>}
            </li>
          );
        })}
      </ul>
      {left.length > 0 && <p className="text-xs text-ink-3 wrap-anywhere"><span>Colonnes laissées de côté :</span>{' '}<span translate="no">{left.map(c => c.name).join(', ')}</span></p>}
    </div>
  );
}

function History({ tick }) {
  const [d, setD] = useState(null);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  useEffect(() => { let on = true; api.get('/imports/runs', { params: { limit: 10, offset: (page - 1) * 10 } }).then(r => on && setD(r.data)).catch(() => on && setD({ rows: [], total: 0 })); return () => { on = false; }; }, [page, tick]);
  if (!d) return <p className="text-xs text-ink-3">Chargement…</p>;
  if (!d.rows.length) return <p className="text-xs text-ink-3">Aucun import pour l'instant.</p>;
  return (
    <div className="space-y-2">
      <ul className="divide-y divide-overlay/5 rounded-xl border border-overlay/8">
        {d.rows.map(r => (
          <li key={r.id} className="px-3 py-2 text-xs text-ink-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <time className="text-ink-3 tabular-nums">{fmtDate(r.at)}</time>
              <span className="font-medium text-ink-1"><span>{SOURCE_NAMES[r.source] || r.source}</span>{' · '}<span>{KIND_NAMES[r.kind]}</span></span>
              <span className="flex-1 min-w-40">{`${r.created} ajouté(s), ${r.updated} mis à jour, ${r.skipped} déjà là`}</span>
              {r.by && <span className="text-ink-3" translate="no">{r.by}</span>}
              {r.refused > 0 || r.error ? (
                <button type="button" aria-expanded={open === r.id} onClick={() => setOpen(o => (o === r.id ? null : r.id))} className="inline-flex items-center gap-1 text-red-400 hover:underline min-h-6">
                  {open === r.id ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}{r.error ? 'Arrêté' : `${r.refused} refusée(s)`}</button>
              ) : <span className={`${PILL} bg-emerald-500/12 text-emerald-400`}>Complet</span>}
            </div>
            {open === r.id && <div className="pt-2 space-y-2">{r.error && <p className="text-red-400">{r.error}</p>}<Refused lines={r.lines} total={r.refused} /></div>}
          </li>
        ))}
      </ul>
      <Pagination page={page} pages={Math.ceil(d.total / 10)} onChange={setPage} />
    </div>
  );
}

export default function HelpdeskImport() {
  const [source, setSource] = useState('');
  const [kind, setKind] = useState('tickets');
  const [file, setFile] = useState(null); // { name, text, format }
  const [mapping, setMapping] = useState({});
  const [update, setUpdate] = useState(false);
  const [seen, setSeen] = useState(null);  // the last dry run
  const [done, setDone] = useState(null);  // the import made
  const [busy, setBusy] = useState('');
  const [tick, setTick] = useState(0);
  const asked = useRef(0);
  const ldap = source === 'ldap';
  const what = ldap ? 'contacts' : kind;

  const call = (dryRun, over = {}) => {
    const v = { source, kind, file, mapping, update, ...over };
    return v.source === 'ldap' ? api.post('/imports/directory', { dryRun, update: v.update }, { timeout: 0 })
      : api.post('/imports', { source: v.source, kind: v.kind, format: v.file.format, text: v.file.text, mapping: v.mapping, dryRun, update: v.update }, { timeout: 0 });
  };
  // Read again after each choice: what is shown is what would be written
  const look = async (over = {}) => {
    const n = ++asked.current;
    setBusy('look'); setDone(null);
    try { const { data } = await call(true, over); if (n === asked.current) setSeen(data); }
    catch (err) { if (n === asked.current) { setSeen(null); toast.error(err.response?.data?.error || 'Erreur'); } }
    if (n === asked.current) setBusy('');
  };
  const restart = () => { asked.current++; setSeen(null); setDone(null); setMapping({}); setBusy(''); };
  const pickSource = v => { restart(); setSource(v); setFile(null); };
  const pickKind = v => { restart(); setKind(v); if (file) look({ kind: v, mapping: {} }); };
  const pickFile = async e => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > MAX) { toast.error('Fichier trop gros (10 Mo au plus : découpe l\'export)'); return; }
    restart();
    const next = { name: f.name, text: await f.text(), format: /\.(json|ndjson|jsonl)$/i.test(f.name) ? 'json' : 'csv' };
    setFile(next); look({ file: next, mapping: {} });
  };
  const remap = m => { setMapping(m); look({ mapping: m }); };
  const reupdate = v => { setUpdate(v); if (seen) look({ update: v }); };
  const write = async () => {
    setBusy('write');
    try { const { data } = await call(false); setDone(data); setSeen(null); toast.success(`${data.created} importé(s), ${data.updated} mis à jour, ${data.skipped} inchangé(s)`); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(''); setTick(t => t + 1);
  };

  const n = seen ? seen.created + seen.updated : 0;
  const missing = seen?.analysis && seen.analysis.fields.some(f => f.required && !(mapping[f.id] !== undefined ? mapping[f.id] : f.column));
  const loading = busy === 'look' && <p role="status" className="text-xs text-ink-3 inline-flex items-center gap-1.5"><Loader2 size={12} className="animate-spin" aria-hidden="true" />Lecture du fichier…</p>;
  const steps = [
    { id: 'origine', title: 'Choisir l\'outil d\'origine', done: !!source, hint: source ? SOURCE_NAMES[source] : null, body: (
      <div role="radiogroup" aria-label="Outil d'origine" className="flex flex-wrap gap-2">{SOURCES.map(([v, l]) => (
        <label key={v} className={`cursor-pointer rounded-lg border px-3 py-2 text-xs has-focus-visible:outline-2 has-focus-visible:outline-primary ${source === v ? 'border-primary bg-primary/10 text-ink-1' : 'border-overlay/8 text-ink-2 hover:text-ink-1'}`}><input type="radio" name="import-source" className="sr-only" checked={source === v} onChange={() => pickSource(v)} />{l}</label>
      ))}</div>) },
    ...(!source || ldap ? [] : [{ id: 'fichier', title: 'Donner le fichier exporté', done: !!file, hint: file?.name, body: <>
      <p className="text-xs text-ink-3">{WHERE[source]}</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-ink-2">Ce que contient le fichier<select value={kind} onChange={e => pickKind(e.target.value)} className={`${INPUT} mt-1 block`}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className={`${SECONDARY} cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-primary`}><Upload size={13} aria-hidden="true" />{file ? <span translate="no">{file.name}</span> : <span>Choisir le fichier</span>}<input type="file" accept=".csv,.json,.ndjson,.jsonl,.txt" onChange={pickFile} className="sr-only" /></label>
      </div>
      <p className="text-xs text-ink-3">10 Mo et 20 000 lignes au plus par fichier. Rien n'est encore écrit.</p></> },
    { id: 'colonnes', title: 'Vérifier les colonnes', done: !!done || (!!seen && !missing), hint: seen?.analysis ? `${seen.analysis.columns.length} colonne(s) dans le fichier` : null, body: <>{seen?.analysis ? <Columns kind={kind} analysis={seen.analysis} mapping={mapping} onChange={remap} disabled={busy === 'write'} /> : !busy && <p className="text-xs text-ink-3">Donne d'abord le fichier.</p>}{loading}</> }]),
    ...(!source ? [] : [{ id: 'apercu', title: 'Voir ce qui serait importé', done: !!done, hint: seen ? `${seen.rows} ligne(s) lue(s)` : null, body: <>
      {ldap && <><p className="text-xs text-ink-3">Les personnes de l'annuaire réglé dans Instance → Connexion (propriétaire de l'instance) deviennent des contacts, rattachés à leur organisation.</p>
        <button type="button" onClick={() => look()} disabled={!!busy} className={SECONDARY}><FlaskConical size={13} aria-hidden="true" />Essai à blanc</button></>}
      <label className="flex items-start gap-2 text-xs text-ink-2"><input type="checkbox" checked={update} disabled={!!busy} onChange={e => reupdate(e.target.checked)} className="accent-primary mt-0.5 shrink-0" />
        <span>Mettre à jour ce qui est déjà importé (noms, organisations, textes des articles ; pour un ticket, son statut et sa priorité seulement)</span></label>
      {loading}
      {seen && <div role="status" aria-busy={busy === 'look'} className="space-y-3"><Counts r={seen} /><Preview rows={seen.sample || []} kind={what} />{seen.rows > (seen.sample || []).length && <p className="text-xs text-ink-3">{`Aperçu des ${seen.sample.length} premières lignes.`}</p>}<Refused lines={seen.refused || []} total={seen.refusedCount || 0} /></div>}
      {!seen && !busy && !done && !ldap && <p className="text-xs text-ink-3">Donne d'abord le fichier.</p>}
      {seen && <button type="button" onClick={write} disabled={!!busy || !n} className={PRIMARY}>{busy === 'write' && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}{n ? `Importer ${n} ligne(s)` : 'Rien à importer'}</button>}</> }]),
    { id: 'historique', title: 'Imports précédents', optional: true, body: <History tick={tick} /> },
  ];
  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-3">Tickets avec leur conversation quand l'export l'a, contacts, organisations, articles (en brouillon). Un export déjà importé n'est pas repris deux fois.</p>
      <Steps steps={steps} label="Étapes de l'import" />
      {/* under the steps: they all close once the import is made */}
      {done && <p role="status" className="text-sm text-emerald-400">{`Import terminé : ${done.created} ajouté(s), ${done.updated} mis à jour, ${done.refusedCount} refusé(s).`}</p>}
      {done && <Link to={{ tickets: '/tickets', contacts: '/profils', organizations: '/organisations', articles: '/faq' }[what]} className={SECONDARY}>Voir le résultat</Link>}
    </div>
  );
}
