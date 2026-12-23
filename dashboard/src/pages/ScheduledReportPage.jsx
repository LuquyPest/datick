import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CalendarClock, Download, FileText, Loader2, Mail, Send, Trash2, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { useAuth } from '../App';
import { translateText } from '../i18n';
import { ask } from '../utils/ask';
import { fmtDate, fmtDay } from '../utils/format';
import useEditor from '../hooks/useEditor';
import EditorPage, { StateBadge } from '../components/EditorPage';
import { Panel, usePart } from '../components/EditorPart';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { INPUT } from '../components/ObjectPicker';
import { DIMENSIONS, MEASURES } from '../components/ReportBuilder';
import { CARD, FIELD, PILL, Part, TODO } from '../components/sla/shared';
import { EMPTY_SCHEDULE, builderHref, sendingOf } from '../components/reports/catalog';
import { BY, REASON, RESULT, WEEKDAYS, contentOf, rhythm } from '../components/reports/shared';

// Analytiques → Rapports programmés → one report, opened alone (v19.1): what it holds, when it leaves and to
// whom on the left; the part being set and the e-mail as it would leave now on the right (utils/scheduledReports.js)
const LIST = '/analytics?tab=scheduled';
const PARTS = { contenu: 'Ce qu\'il contient', rythme: 'Quand il part', destinataires: 'À qui il part' };
const LINK = <span className="block h-4 ml-6 w-px bg-overlay/25" aria-hidden="true" />;
const ZONES = (() => { try { return Intl.supportedValuesOf('timeZone'); } catch { return []; } })();
const MAIL = /^[^\s@]{1,64}@[^\s@]{1,253}\.[^\s@]{1,63}$/;
const FORMATS = [['xlsx', 'Tableur (XLSX)'], ['pdf', 'PDF'], ['csv', 'CSV']];
const TABLE = { rows: 'team', cols: null, measures: ['opened'], compare: false };
const contentBody = r => ({ content: r.content, options: r.content === 'builder' ? r.options : null, by: r.by, days: r.days, format: r.format });
const rhythmBody = r => ({ frequency: r.frequency, weekday: r.weekday, monthday: r.monthday, time: r.time, timezone: r.timezone });
const bodyOf = r => ({ name: r.name, active: r.active, ...contentBody(r), ...rhythmBody(r), recipients: r.recipients });
const word = (list, id) => list.find(x => x[0] === id)?.[1] || id;
const when = (d, timeZone) => { const o = { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }; try { return fmtDate(d, { ...o, timeZone }); } catch { return fmtDate(d, o); } };
const size = n => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} Ko` : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`);
const refusal = err => err.response?.data?.error || 'Erreur';

function Recipients({ value, onChange }) {
  const [text, setText] = useState(''), typed = text.split(/[\s,;]+/).filter(Boolean).map(x => x.toLowerCase()), wrong = typed.find(x => !MAIL.test(x));
  const add = () => { if (!typed.length || wrong) return; onChange([...new Set([...value, ...typed])].slice(0, 20)); setText(''); };
  return (
    <div className="space-y-3">
      {value.length > 0 && <ul className="space-y-1.5">{value.map(x => <li key={x} className="flex items-center gap-2 rounded-lg border border-overlay/8 px-2.5 py-1.5 text-xs text-ink-1"><span translate="no" className="flex-1 min-w-0 wrap-anywhere">{x}</span><button type="button" onClick={() => onChange(value.filter(y => y !== x))} aria-label={`Retirer « ${x} »`} className="tap text-ink-3 hover:text-red-400"><X size={13} aria-hidden="true" /></button></li>)}</ul>}
      <form onSubmit={e => { e.preventDefault(); add(); }} className="flex items-end gap-2">
        <label className="flex-1 space-y-1"><span className="block text-xs text-ink-3">Ajouter une adresse</span><input value={text} onChange={e => setText(e.target.value)} placeholder="direction@exemple.fr" autoComplete="off" className={INPUT} /></label>
        <button type="submit" disabled={!typed.length || !!wrong} className={SECONDARY}>Ajouter</button>
      </form>
      <p className="text-xs text-ink-3">Plusieurs adresses à la fois : sépare-les par une virgule. 20 au plus.</p>
    </div>
  );
}

// The e-mail and its file as they would leave now, computed by the server
function Preview({ form, id }) {
  const [d, setD] = useState(null), [refused, setRefused] = useState(''), [busy, setBusy] = useState('');
  const { recipients: _r, active: _a, ...body } = bodyOf(form), sent = { ...body, ...(id ? { id } : {}) }, asked = JSON.stringify(sent);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => api.post('/analytics/scheduled/preview', sent).then(r => { if (live) { setD(r.data?.file ? r.data : null); setRefused(r.data?.file ? '' : 'Indisponible.'); } }).catch(err => { if (live) { setD(null); setRefused(refusal(err)); } }), 400);
    return () => { live = false; clearTimeout(t); };
  }, [asked]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (what, fn) => { setBusy(what); try { await fn(); } catch (err) { toast.error(refusal(err)); } setBusy(''); };
  const download = () => run('file', async () => {
    const r = await api.post('/analytics/scheduled/preview/file', sent, { responseType: 'blob' }).catch(() => { throw new Error('file'); });
    const url = URL.createObjectURL(r.data), a = document.createElement('a');
    a.href = url; a.download = d.file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
  const test = () => run('test', async () => { const { data } = await api.post('/analytics/scheduled/test', sent); if (data.sent) toast.success(`Essai envoyé à ${data.to}`); else toast.error(REASON[data.reason] || REASON.other); });
  return (
    <section aria-labelledby="apercu-envoi" className={`${CARD} space-y-3`}>
      <h3 id="apercu-envoi" className="text-sm font-semibold text-ink-1">L'e-mail, s'il partait maintenant</h3>
      {refused && <p role="alert" className="text-xs text-ink-3">{refused}</p>}
      {!d && !refused && <Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" />}
      {d && <>
        <div className="rounded-xl border border-overlay/8 p-3 space-y-2 text-xs"><p translate="no" className="font-semibold text-ink-1 wrap-anywhere">{d.subject}</p><p translate="no" className="whitespace-pre-line text-ink-2 wrap-anywhere">{d.text}</p></div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-2"><FileText size={14} className="text-primary-light" aria-hidden="true" /><span translate="no" className="wrap-anywhere">{d.file.name}</span><span className="text-ink-3">{size(d.file.size)}</span>
          <button type="button" onClick={download} disabled={!!busy} className={`${SECONDARY} ml-auto`}>{busy === 'file' ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} aria-hidden="true" />}Ouvrir la pièce jointe</button></div>
        {d.period && <p className="text-xs text-ink-3">{`${fmtDay(d.period.from)} → ${fmtDay(d.period.to)} · ${d.total} ticket(s)`}</p>}
        {d.table && (d.table.rows.length ? (
          <div className="overflow-x-auto max-h-72" tabIndex={0} role="region" aria-label="Début de la pièce jointe"><table className="text-xs"><thead><tr className="text-left text-ink-3 border-b border-overlay/6">{d.table.header.map((h, i) => <th key={i} scope="col" translate="no" className="py-1.5 pr-3 font-medium min-w-20">{h}</th>)}</tr></thead>
            <tbody>{d.table.rows.map((r, i) => <tr key={i} className="border-b border-overlay/4 text-ink-2">{r.map((c, k) => <td key={k} translate="no" className={`py-1.5 pr-3 tabular-nums ${k ? '' : 'font-medium text-ink-1'}`}>{c === '' ? '—' : c}</td>)}</tr>)}</tbody></table></div>
        ) : <p className="text-xs text-ink-3">Aucun ticket sur la période</p>)}
        {d.table?.more > 0 && <p className="text-xs text-ink-3">{`${d.table.more} ligne(s) de plus dans le fichier`}</p>}
        {form.active && d.next.length > 0 && <div className="text-xs"><p className="text-ink-3">Les prochains envois</p><ul className="mt-1 text-ink-1">{d.next.map(n => <li key={n}><time>{when(n, form.timezone)}</time></li>)}</ul></div>}
        <button type="button" onClick={test} disabled={!!busy} className={SECONDARY}>{busy === 'test' ? <Loader2 size={12} className="animate-spin" /> : <Mail size={12} aria-hidden="true" />}M'envoyer un essai</button>
      </>}
    </section>
  );
}

// From the address: a ready-made start, or a report being read (« contenu »)
function startOf(params) {
  const ready = sendingOf(params.get('modele'));
  if (ready) return ready.make(translateText);
  const content = params.get('contenu');
  if (content === 'builder') {
    const rows = params.get('rows'), measures = (params.get('measures') || '').split(',').filter(m => MEASURES.some(x => x[0] === m));
    return { ...EMPTY_SCHEDULE, content, days: 30, options: { rows: DIMENSIONS.some(x => x[0] === rows) ? rows : 'team', cols: params.get('cols') || null, measures: measures.length ? measures : ['opened'], compare: params.get('compare') === '1' }, name: params.get('nom') || '' };
  }
  if (content === 'breakdown') return { ...EMPTY_SCHEDULE, days: 30, by: BY.some(b => b[0] === params.get('by')) ? params.get('by') : 'team' };
  return EMPTY_SCHEDULE;
}

function Schedule({ id }) {
  const navigate = useNavigate(), [params] = useSearchParams(), { user } = useAuth();
  const [start] = useState(() => (id === 'nouveau' ? startOf(params) : EMPTY_SCHEDULE));
  const ed = useEditor({ id, empty: start, bodyOf, missing: 'Rapport introuvable', read: () => api.get('/analytics/scheduled').then(r => (r.data?.reports || []).find(x => String(x.id) === id)) });
  const at = usePart('contenu', k => Object.hasOwn(PARTS, k || ''));
  const [last, setLast] = useState(undefined);
  const r = ed.form;
  if (ed.failed) return <p role="alert" className="p-6 text-sm text-ink-3">{ed.failed}</p>;
  if (!r) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const { isNew, busy, dirty, set } = ed, o = r.options || TABLE, shownLast = last === undefined ? ed.saved.last : last;
  const setO = patch => set({ options: { ...o, ...patch } });
  const kind = content => set({ content, options: content === 'builder' ? o : r.options, ...(content === 'monthly' ? { format: 'pdf', frequency: 'monthly' } : {}) });
  const ready = !!r.name.trim() && r.recipients.length > 0;
  const body = bodyOf(r);
  const save = () => ed.act(() => (isNew ? api.post('/analytics/scheduled', body) : api.put(`/analytics/scheduled/${id}`, body)), isNew ? 'Rapport programmé' : 'Rapport enregistré', data => {
    const now = (data.reports || []).find(x => String(x.id) === String(data.id || id));
    if (now) ed.open(now);
    if (isNew) navigate(now ? `/analytics/programmes/${now.id}` : LIST, { replace: true });
  });
  const remove = async () => { if (await ask(`Supprimer le rapport programmé « ${ed.saved.name} » ?`)) ed.act(() => api.delete(`/analytics/scheduled/${id}`), 'Rapport supprimé', () => navigate(LIST)); };
  const sendNow = async () => {
    if (!await ask(`Envoyer ce rapport maintenant à ${ed.saved.recipients.length} adresse(s) ?`)) return;
    ed.act(() => api.post(`/analytics/scheduled/${id}/send`), d => (d.failed?.length ? `Envoyé à ${d.sent} adresse(s), ${d.failed.length} refusée(s)` : `Envoyé à ${d.sent} adresse(s)`), d => setLast({ at: new Date().toISOString(), result: d.result, reason: d.reason }));
  };
  const table = <><span>{word(DIMENSIONS, o.rows)}</span>{o.cols && <>{' × '}<span>{word(DIMENSIONS, o.cols)}</span></>}</>;
  return (
    <EditorPage list={LIST} listLabel="Rapports programmés" title={r.name || 'Nouveau rapport programmé'} dirty={dirty} previewLabel="Réglage et aperçu" scroll
      badge={<StateBadge on={ed.saved.active && !isNew} yes="Actif" no={isNew ? 'Pas encore créé' : 'En pause'} />}
      actions={<>
        {!isNew && <button type="button" onClick={sendNow} disabled={busy || dirty} title={dirty ? 'Enregistre d\'abord' : undefined} className={SECONDARY}><Send size={12} aria-hidden="true" />Envoyer maintenant</button>}
        <button type="button" onClick={save} disabled={busy || !ready || (!dirty && !isNew)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{isNew ? 'Programmer' : 'Enregistrer'}</button>
      </>}
      preview={<>
        <Panel at={at} title={PARTS[at.part]}>
          {at.part === 'contenu' && (
            <div className="space-y-4">
              <fieldset className="space-y-2"><legend className="sr-only">Contenu</legend>
                {[['breakdown', 'Tous les chiffres, par groupe', 'Le tableau des rapports par groupe : volume, délais, satisfaction, temps.'], ['builder', 'Un tableau choisi', 'Les lignes, les colonnes et les mesures du constructeur.'], ['monthly', 'Le rapport mensuel', 'Le PDF du mois écoulé, une fois par mois. Il compte tous les tickets de l\'espace.']].map(([v, l, hint]) => (
                  <label key={v} className="flex items-start gap-2 text-xs"><input type="radio" name="contenu" checked={r.content === v} onChange={() => kind(v)} className="accent-primary mt-0.5 shrink-0" /><span><span className="block font-medium text-ink-1">{l}</span><span className="block text-ink-3">{hint}</span></span></label>
                ))}
              </fieldset>
              {r.content === 'breakdown' && <label className="block space-y-1"><span className="block text-xs text-ink-3">Regrouper</span><select value={r.by} onChange={e => set({ by: e.target.value })} className={`${FIELD} w-full`}>{BY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>}
              {r.content === 'builder' && <>
                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1"><span className="block text-xs text-ink-3">Lignes</span><select value={o.rows} onChange={e => setO({ rows: e.target.value, cols: o.cols === e.target.value ? null : o.cols })} className={`${FIELD} w-full`}>{DIMENSIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                  <label className="space-y-1"><span className="block text-xs text-ink-3">Colonnes</span><select value={o.cols || ''} onChange={e => setO({ cols: e.target.value || null, measures: e.target.value ? o.measures.slice(0, 1) : o.measures })} className={`${FIELD} w-full`}><option value="">Les mesures</option>{DIMENSIONS.filter(x => x[0] !== o.rows).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                </div>
                <fieldset className="space-y-1.5"><legend className="text-xs text-ink-3">{o.cols ? 'Mesure du tableau croisé' : 'Mesures'}</legend><div className="flex flex-wrap gap-1">
                  {MEASURES.map(([m, l]) => { const on = o.measures.includes(m); return <button key={m} type="button" aria-pressed={on} onClick={() => { if (o.cols) setO({ measures: [m] }); else if (!on || o.measures.length > 1) setO({ measures: MEASURES.map(x => x[0]).filter(x => (x === m ? !on : o.measures.includes(x))) }); }} className={`px-2 py-1 rounded-md text-[11px] border ${on ? 'bg-primary/15 text-primary-light border-primary/40' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{l}</button>; })}
                </div></fieldset>
                {!o.cols && <label className="flex items-center gap-2 text-xs text-ink-2"><input type="checkbox" checked={!!o.compare} onChange={e => setO({ compare: e.target.checked })} className="accent-primary" />Comparer à la période précédente</label>}
                <Link to={builderHref(o, { days: [7, 30, 90, 365].includes(r.days) ? r.days : 30 })} target="_blank" className="inline-block py-1 text-xs text-primary-light underline">L'ouvrir dans le constructeur</Link>
              </>}
              {r.content !== 'monthly' && <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1"><span className="block text-xs text-ink-3">Période couverte</span><select value={r.days} onChange={e => set({ days: Number(e.target.value) })} className={`${FIELD} w-full`}>{[...new Set([7, 14, 30, 90, 365, r.days])].sort((a, b) => a - b).map(n => <option key={n} value={n}>{`${n} derniers jours`}</option>)}</select></label>
                <label className="space-y-1"><span className="block text-xs text-ink-3">Format</span><select value={r.format} onChange={e => set({ format: e.target.value })} className={`${FIELD} w-full`}>{FORMATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              </div>}
            </div>
          )}
          {at.part === 'rythme' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1"><span className="block text-xs text-ink-3">Fréquence</span><select value={r.frequency} disabled={r.content === 'monthly'} onChange={e => set({ frequency: e.target.value })} className={`${FIELD} w-full disabled:opacity-60`}><option value="weekly">Chaque semaine</option><option value="monthly">Chaque mois</option></select></label>
                {r.frequency === 'weekly' ? <label className="space-y-1"><span className="block text-xs text-ink-3">Jour</span><select value={r.weekday} onChange={e => set({ weekday: Number(e.target.value) })} className={`${FIELD} w-full`}>{WEEKDAYS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
                  : <label className="space-y-1"><span className="block text-xs text-ink-3">Jour du mois</span><select value={r.monthday} onChange={e => set({ monthday: Number(e.target.value) })} className={`${FIELD} w-full`}>{Array.from({ length: 28 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></label>}
                <label className="space-y-1"><span className="block text-xs text-ink-3">Heure</span><input type="time" value={r.time} onChange={e => e.target.value && set({ time: e.target.value })} className={`${FIELD} w-full`} /></label>
                <label className="space-y-1"><span className="block text-xs text-ink-3">Fuseau horaire</span><input value={r.timezone} onChange={e => set({ timezone: e.target.value })} list="fuseaux" maxLength={64} className={INPUT} /></label>
              </div>
              <datalist id="fuseaux">{ZONES.map(z => <option key={z} value={z} />)}</datalist>
              <p className="text-xs text-ink-3">Il part dans les dix minutes qui suivent l'heure choisie.</p>
            </div>
          )}
          {at.part === 'destinataires' && <>{user?.role !== 'fondateur' && <p className="text-xs text-ink-3">Seulement ta propre adresse confirmée : les fondateurs peuvent écrire à toutes.</p>}<Recipients value={r.recipients} onChange={recipients => set({ recipients })} /></>}
        </Panel>
        <Preview form={r} id={isNew ? null : Number(id)} />
      </>}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex-1 min-w-52 space-y-1"><span className="block text-xs text-ink-3">Nom du rapport</span><input value={r.name} onChange={e => set({ name: e.target.value })} maxLength={80} placeholder="Hebdo direction" className={INPUT} /></label>
        <label className="flex items-center gap-1.5 py-2 text-xs text-ink-2"><input type="checkbox" checked={r.active} onChange={e => set({ active: e.target.checked })} className="accent-primary" />Actif</label>
      </div>
      <div>
        <Part id="contenu" kind="Contenu" icon={FileText} open={at.part} onOpen={at.open}><span>{contentOf(r)}</span>{r.content === 'builder' && <>{' : '}{table}</>}<span className="block text-xs text-ink-3">{r.content === 'monthly' ? 'Le mois écoulé, en PDF' : `${r.days} derniers jours, en ${r.format.toUpperCase()}`}</span></Part>
        {LINK}
        <Part id="rythme" kind="Envoi" icon={CalendarClock} open={at.part} onOpen={at.open}><span>{rhythm(r)}</span>{' · '}<span>{r.time}</span></Part>
        {LINK}
        <Part id="destinataires" kind="Destinataires" icon={Mail} open={at.part} onOpen={at.open} badge={!r.recipients.length && TODO}>{r.recipients.length ? <span translate="no" className="wrap-anywhere">{r.recipients.join(', ')}</span> : 'Personne pour l\'instant'}</Part>
      </div>
      {isNew ? <p className="text-xs text-ink-3">Rien ne part avant l'enregistrement.</p> : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 border-t border-overlay/6 text-xs text-ink-3">
          {shownLast ? <p><span>Dernier envoi :</span>{' '}<span className={`${PILL} ${RESULT[shownLast.result][1]}`}>{RESULT[shownLast.result][0]}</span>{' '}<time>{fmtDate(shownLast.at)}</time>{shownLast.reason && <span className="block">{REASON[shownLast.reason] || REASON.other}</span>}</p> : <p>Jamais envoyé</p>}
          <Link to={`/analytics?tab=sendings&report=${id}`} className="py-1 text-primary-light underline">Voir ses envois</Link>
          <button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} ml-auto hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>
        </div>
      )}
    </EditorPage>
  );
}

export default function ScheduledReportPage() {
  const { reportId } = useParams();
  return <Schedule key={reportId} id={reportId} />;
}
