import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CircleCheckBig, Download, Loader2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { withIcon } from '../utils/assets';
import { INPUT } from './ObjectPicker';
import { PRIMARY, SECONDARY } from './RecordPage';

// A CSV file brought in (v19.4 for the inventory, v22.4 for the custom objects): the file, its columns, what it
// will do line by line, and only then the writing. The server reads it the same way both times.
const MAX = 4 * 1024 * 1024;
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); };
export const targetOf = (mapping, c) => mapping[c.header] ?? c.target;

// UTF-8, else the older encoding of spreadsheets (Windows-1252)
async function textOf(file) {
  if (file.size > MAX) throw new Error('Fichier trop lourd : 4 Mo au plus');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) throw new Error('C\'est un classeur : enregistre-le d\'abord au format CSV');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}
// A file with the right columns, to fill
export function downloadTemplate(fileName, cells, first) {
  const q = v => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const url = URL.createObjectURL(new Blob([`\ufeff${cells.map(q).join(';')}\r\n${first.map(q).join(';')}${';'.repeat(cells.length - first.length)}\r\n`], { type: 'text/csv;charset=utf-8' }));
  Object.assign(document.createElement('a'), { href: url, download: fileName }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const STEPS = ['Le fichier', 'Les colonnes', 'L\'aperçu'];
const Steps = ({ at }) => (
  <ol className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs" aria-label="Étapes de l'import">
    {STEPS.map((s, i) => <li key={s} aria-current={i === at ? 'step' : undefined} className={`inline-flex items-center gap-1.5 ${i === at ? 'font-semibold text-ink-1' : 'text-ink-3'}`}><span aria-hidden="true" className={`grid size-5 place-items-center rounded-full text-[11px] ${i < at ? 'bg-emerald-500/15 text-emerald-400' : i === at ? 'bg-primary text-white' : 'bg-overlay/8'}`}>{i < at ? <Check size={11} /> : i + 1}</span><span>{s}</span></li>)}
  </ol>
);

function FileStep({ csv, setCsv, name, setName, busy, next, example, template }) {
  const pick = async e => { const f = e.target.files?.[0]; if (!f) return; try { setCsv(await textOf(f)); setName(f.name); } catch (err) { toast.error(err.message); e.target.value = ''; } };
  return (
    <form className="space-y-3" onSubmit={e => { e.preventDefault(); next(); }}>
      <p className="text-xs text-ink-3">Un fichier CSV, une ligne par élément, 5 000 au plus. Rien n'est écrit avant l'aperçu.</p>
      <input type="file" accept=".csv,.txt,.tsv,text/csv" aria-label="Fichier CSV à importer" onChange={pick} className="block max-w-full text-xs text-ink-3" />
      <textarea value={csv} onChange={e => { setCsv(e.target.value); setName(''); }} rows={6} placeholder={example} aria-label="Éléments à importer (CSV)" className={`${INPUT} font-mono`} />
      <div className="flex flex-wrap gap-1.5">
        <button type="submit" disabled={busy || !csv.trim()} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Continuer</button>
        <button type="button" onClick={template} className={SECONDARY}><Download size={12} aria-hidden="true" />Télécharger un modèle</button>
        {name && <span className="self-center text-xs text-ink-3" translate="no">{name}</span>}
      </div>
    </form>
  );
}

// groups: [{ label, own, options: [[target, label]] }] · name: the target that gives the name · children: what else
// has to be said before going on · ready: whether it has been
export function ColumnsStep({ plan, mapping, setMapping, groups, busy, ready = true, next, back, children }) {
  const used = plan.columns.map(c => targetOf(mapping, c)).filter(Boolean), twice = used.filter((t, i) => used.indexOf(t) !== i), noName = !used.includes('name');
  return (
    <form className="space-y-4" onSubmit={e => { e.preventDefault(); next(); }}>
      <p className="text-xs text-ink-3">{`${plan.total} ligne(s) lues. Vérifie à quoi correspond chaque colonne.`}</p>
      <ul className="divide-y divide-overlay/5 rounded-xl border border-overlay/8">
        {plan.columns.map(c => (
          <li key={c.header} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2">
            <div className="min-w-0 flex-1 basis-40 text-xs"><p translate="no" className="font-medium text-ink-1 wrap-anywhere">{c.header || '—'}</p>{c.sample && <p className="text-ink-3 wrap-anywhere"><span>Exemple :</span> <span translate="no">{c.sample}</span></p>}</div>
            <select aria-label={`Colonne ${c.header}`} value={targetOf(mapping, c)} onChange={e => setMapping({ ...mapping, [c.header]: e.target.value })} className={`${INPUT} w-full! sm:w-64!`}>
              <option value="">Ne pas importer</option>
              {groups.filter(g => g.options.length).map(g => <optgroup key={g.label} label={g.label}>{g.options.map(([k, l]) => <option key={k} value={k} translate={g.own ? 'no' : undefined}>{l}</option>)}</optgroup>)}
            </select>
          </li>
        ))}
      </ul>
      {children}
      {noName && <p role="alert" className="text-xs text-red-400">Choisis la colonne qui donne le nom.</p>}
      {twice.length > 0 && <p className="text-xs text-amber-400">Deux colonnes vont au même endroit : la première remplie est gardée.</p>}
      <div className="flex flex-wrap gap-1.5"><button type="submit" disabled={busy || noName || !ready} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Voir l'aperçu</button><button type="button" onClick={back} className={SECONDARY}>Retour</button></div>
    </form>
  );
}
// What to do of a contact or an organisation nobody knows
export const UnknownChoice = ({ legend, keep, options, setOptions }) => (
  <fieldset className="space-y-1.5 text-xs text-ink-2"><legend className="mb-1.5">{legend}</legend>
    {[['skip', 'Refuser la ligne'], ['without', keep]].map(([v, l]) => <label key={v} className="flex min-h-7 items-center gap-1.5"><input type="radio" name="inconnu" checked={(options.unknown || 'skip') === v} onChange={() => setOptions({ ...options, unknown: v })} className="accent-primary" />{l}</label>)}
  </fieldset>
);

const GROUPS = [['create', 'À créer', 'created'], ['update', 'À modifier', 'updated'], ['same', 'Déjà à jour', 'same'], ['error', 'Refusées', 'errors']];
// href(id): where one already there is · diff(line): what changes on it
function PreviewStep({ plan, busy, write, back, href, diff }) {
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
                <p className="wrap-anywhere">{r.id ? <Link to={href(r.id)} target="_blank" translate="no" className="font-medium text-primary-light hover:underline">{withIcon(r)}</Link> : <span translate="no" className="font-medium text-ink-1">{withIcon(r) || '—'}</span>}{r.typeName && <> <span className="text-ink-3" translate="no">{r.typeName}</span></>}{r.serial && <> <span className="font-mono text-ink-3" translate="no">{r.serial}</span></>}</p>
                {r.error && <p className="text-red-400">{r.error}</p>}
                {r.sameAs && <p className="text-ink-3">{`Le même élément que la ligne ${r.sameAs} : il est complété.`}</p>}
                {diff(r)}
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

// url: where it is sent (« /preview » : read only) · columns: the second step, given what it needs · example: the
// placeholder of the file · result(done): where to look afterwards
export default function CsvImport({ url, example, template, columns: Columns, href, diff, result, onDone }) {
  const [step, setStep] = useState(0), [busy, setBusy] = useState(false);
  const [csv, setCsv] = useState(''), [name, setName] = useState('');
  const [plan, setPlan] = useState(null), [mapping, setMapping] = useState({}), [options, setOptions] = useState({});
  const [done, setDone] = useState(null), title = useRef(null);
  useLeaveGuard(step > 0 && !done);
  // The next step is read from its start, by the keyboard too
  const go = n => { setStep(n); setTimeout(() => title.current?.focus(), 0); };
  const look = async (n, body) => { setBusy(true); try { const { data } = await api.post(`${url}/preview`, { csv, ...body }); setPlan(data); go(n); } catch (err) { failed(err); } finally { setBusy(false); } };
  const chosen = () => Object.fromEntries(plan.columns.map(c => [c.header, targetOf(mapping, c)]));
  const write = async () => {
    setBusy(true);
    try { const { data } = await api.post(url, { csv, mapping: chosen(), options, fileName: name }); setDone(data); onDone(); } catch (err) { failed(err); } finally { setBusy(false); }
  };
  const again = () => { setStep(0); setCsv(''); setName(''); setPlan(null); setMapping({}); setOptions({}); setDone(null); };
  if (done) return (
    <div role="status" className="space-y-2">
      <p className="flex items-center gap-2 text-sm font-medium text-ink-1"><CircleCheckBig size={17} className="text-emerald-400" aria-hidden="true" /><span>{`${done.created} créé(s), ${done.updated} mis à jour`}</span></p>
      {done.errors.length > 0 && <div className="text-xs text-amber-400"><p>{`${done.errors.length} ligne(s) refusée(s)`}</p><ul className="max-h-40 overflow-y-auto" tabIndex={0} aria-label="Lignes refusées">{done.errors.slice(0, 100).map(x => { const [, n, why] = /^Ligne (\d+) : ([\s\S]*)$/.exec(x) || [null, '', x]; return <li key={x}>{n && <><span>{`Ligne ${n}`}</span> · </>}<span>{why}</span></li>; })}</ul></div>}
      <div className="flex flex-wrap gap-1.5">{result(done)}<button type="button" onClick={again} className={SECONDARY}>Importer un autre fichier</button></div>
    </div>
  );
  return (
    <div className="space-y-4">
      <Steps at={step} />
      <h3 ref={title} tabIndex={-1} className="sr-only">{STEPS[step]}</h3>
      {step === 0 && <FileStep {...{ csv, setCsv, name, setName, busy, example, template }} next={() => { setMapping({}); setOptions({}); look(1, {}); }} />}
      {step === 1 && <Columns {...{ plan, mapping, setMapping, options, setOptions, busy }} next={() => look(2, { mapping: chosen(), options })} back={() => go(0)} />}
      {step === 2 && <PreviewStep plan={plan} busy={busy} write={write} href={href} diff={diff} back={() => go(1)} />}
    </div>
  );
}
