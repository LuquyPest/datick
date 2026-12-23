import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Copy, FlaskConical, Loader2, Trash2 } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import api from '../api';
import toast from 'react-hot-toast';
import EditorPage from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { tidy } from '../components/forms/FormFields';
import SitePreview from '../components/forms/SitePreview';
import ServiceFacts from '../components/catalog/ServiceFacts';
import ServiceParts from '../components/catalog/ServiceParts';
import { PARTS, PROBLEMS, STATES, bodyOf, changes, formOf, missing, stateOf } from '../components/catalog/service';
import { SERVICES, templateOf } from '../components/catalog/templates';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { MEMBER_LANG } from '../i18n/member';
import { translateText, uiLocale } from '../i18n';
import { defaultsOf } from '../utils/serviceForm';
import { fmtDate, fmtSpan } from '../utils/format';
import { ask } from '../utils/ask';

// Réglages → Catalogue et formulaires → one service. v19.2: read from the request to the answer, one part
// opened at a time (« etape » in the address), seen as the client sees it and tried on the right; kept as
// a draft while the published one goes on (utils/catalogAdmin.js)
const LIST = '/reglages/catalogue', CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const TYPE = { incident: 'Incident', request: 'Demande' }, PRIORITY = { low: 'Basse', normal: 'Normale', urgent: 'Urgente' };
const list = v => (Array.isArray(v) ? v : []);
export const Pill = ({ state }) => <span className={`inline-block whitespace-nowrap px-2 py-0.5 rounded-full text-[11px] font-medium ${STATES[state][1]}`}>{STATES[state][0]}</span>;

// What this request would become: nothing is written (POST /catalog/try)
const Line = ({ label, children }) => <div className="flex flex-wrap gap-x-2"><dt className="text-ink-3">{label}</dt><dd className="text-ink-1 min-w-0 wrap-anywhere">{children}</dd></div>;
const Opened = ({ t }) => <><span translate="no">{t.subject}</span>{[TYPE[t.type], PRIORITY[t.priority]].filter(Boolean).map(x => <React.Fragment key={x}>{' · '}<span>{x}</span></React.Fragment>)}{t.team && <>{' · '}<span translate="no">{t.team}</span></>}</>;
function Result({ r }) {
  if (!r.ok) return <p role="status" className="text-xs text-amber-400" translate="no">{r.refused}</p>;
  const after = !!r.approval;
  return (
    <div role="status" className="text-xs space-y-2">
      <p className="font-semibold text-emerald-400">La demande serait acceptée.</p>
      <dl className="space-y-1.5">
        {after && <Line label="D'abord, l'accord de">{r.approval.name ? <span translate="no">{r.approval.name}</span> : <span>Le responsable de l'organisation</span>}</Line>}
        <Line label="Ticket ouvert"><Opened t={r.ticket} /></Line>
        {r.extra.map((t, i) => <Line key={i} label="Autre ticket"><Opened t={t} /></Line>)}
        {[r.ticket, ...r.extra].filter(t => t.tasks).map((t, i) => <Line key={i} label={after ? 'Tâches, après l\'accord' : 'Tâches'}><span translate="no">{t.tasks.titles.join(', ')}</span></Line>)}
        {r.sla && <Line label="Objectif SLA"><span translate="no">{r.sla}</span></Line>}
        {r.fields.map((f, i) => <Line key={i} label="Champ rempli"><span translate="no">{`${f.label} : ${f.value ?? '—'}`}</span></Line>)}
      </dl>
    </div>
  );
}

function Preview({ s, id, ready }) {
  const service = { ...s, id: id || 'new', approval: s.orgApproval ? 'org' : s.approverId || s.needsPerson ? 'service' : null };
  const shape = JSON.stringify(s.fields), written = JSON.stringify(bodyOf(s)), now = useRef(written);
  now.current = written;
  const [answers, setAnswers] = useState(() => defaultsOf(s.fields)), [files, setFiles] = useState({}), [got, setGot] = useState(null), [busy, setBusy] = useState(false);
  // What was answered stays while the form changes; a new default fills only what is empty
  useEffect(() => { setAnswers(a => ({ ...defaultsOf(s.fields), ...Object.fromEntries(Object.entries(a).filter(([k, v]) => v !== '' && s.fields.some(f => f.key === k))) })); }, [shape]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setGot(null), [written, answers]);
  const run = async () => {
    setBusy(true);
    try { const { data } = await api.post('/catalog/try', { service: { ...bodyOf(s), id }, answers }); if (now.current === written) setGot(data); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return (<>
    <div data-no-translate lang={MEMBER_LANG} className={`${CARD} space-y-2`}>
      <p className="flex items-start gap-3">{s.icon && <span className="text-xl leading-none" aria-hidden="true">{s.icon}</span>}<span className="min-w-0"><span className="block text-sm font-semibold text-ink-1 wrap-anywhere">{s.name || '…'}</span>{s.description && <span className="block text-xs text-ink-3 wrap-anywhere">{s.description}</span>}</span></p>
      <ServiceFacts service={service} />
    </div>
    <SitePreview service={service} answers={answers} setAnswers={setAnswers} files={files} setFiles={setFiles} />
    <section className={`${CARD} space-y-3`} aria-labelledby="essai">
      <div><h3 id="essai" className="text-sm font-semibold text-ink-1">Essayer cette demande</h3><p className="text-xs text-ink-3 mt-0.5">Remplis le formulaire ci-dessus : tu vois ce que l'équipe recevrait. Rien n'est ouvert et rien n'est envoyé.</p></div>
      <button type="button" onClick={run} disabled={!ready || busy} className={SECONDARY}>{busy ? <Loader2 size={12} className="animate-spin" /> : <FlaskConical size={12} aria-hidden="true" />}Essayer</button>
      {got && <Result r={got} />}
    </section>
  </>);
}

function Versions({ id, busy, onRestore }) {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.get(`/catalog/${id}/versions`).then(r => setRows(r.data.versions || [])).catch(() => setRows([])); }, [id]);
  return (
    <section className={`${CARD} space-y-3`}>
      <div><h2 className="text-sm font-semibold text-ink-1">Versions publiées</h2><p className="text-xs text-ink-3">Une par publication, les 20 dernières. Restaurer une version la remet aussitôt en place ; un brouillon en attente est gardé.</p></div>
      {rows === null ? <Loader2 size={14} className="animate-spin text-ink-4" /> : !rows.length ? <p className="text-xs text-ink-3">Aucune version pour l'instant : la première s'écrit à la prochaine publication.</p> : (
        <ol className="divide-y divide-overlay/6">
          {rows.map((v, i) => {
            const older = rows[i + 1], what = older ? changes(v.service, older.service) : [];
            return (
              <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-xs">
                <span className="flex-1 min-w-52"><span className="block text-sm text-ink-1"><time>{fmtDate(v.at)}</time>{v.by && <>{' · '}<span translate="no">{v.by}</span></>}</span>
                  <span className="block text-ink-3">{!older ? 'La plus ancienne gardée' : what.length ? <><span>Changé :</span> {what.map((w, j) => <React.Fragment key={w}>{j > 0 && ', '}<span>{w}</span></React.Fragment>)}</> : 'Republié sans changement'}</span></span>
                {i === 0 ? <span className="text-ink-3">Version actuelle</span> : <button type="button" disabled={busy} onClick={async () => await ask('Remettre cette version en place ?') && onRestore(v.id)} className={SECONDARY}>Restaurer</button>}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function Usage({ u, id }) {
  if (!u?.total) return <span>Aucune demande reçue pour l'instant</span>;
  return (<>
    <span>{`${u.month} demande(s) en 30 jours, ${u.open} en cours`}</span>
    {u.untaken > 0 && <span className="text-amber-400">{`${u.untaken} à prendre en charge`}</span>}
    {u.hours !== null && <span>{`Fermées en ${fmtSpan(u.hours * 3600000)} en moyenne`}</span>}
    {u.rating !== null && <span>{`Note moyenne : ${Number(u.rating).toLocaleString(uiLocale())}/5`}</span>}
    <Link to={`/reglages/catalogue-demandes?service=${id}`} className="text-primary-light hover:underline py-1">Voir ses demandes</Link>
  </>);
}

export default function ServicePage() {
  const { serviceId } = useParams(), navigate = useNavigate(), given = useLocation().state?.copy;
  const isNew = serviceId === 'nouveau';
  const [params, setParams] = useSearchParams();
  const template = isNew ? templateOf(SERVICES, params.get('modele')) : null;
  const [saved, setSaved] = useState(null), [s, setS] = useState(null), [start, setStart] = useState(''), [failed, setFailed] = useState(''), [busy, setBusy] = useState(false), [use, setUse] = useState(null);
  const [look, setLook] = useState(() => new Set(template?.look));
  const [ctx, setCtx] = useState({ subjects: [], teams: [], orgs: [], staff: [], tasks: [], sla: [], fields: [], forms: { base: '', mail: true }, categories: [] });
  const load = x => { const f = formOf(x); setSaved(x); setS(f); setStart(JSON.stringify(bodyOf(f))); };
  const read = data => setCtx(c => ({ ...c, forms: data.forms || c.forms, categories: [...new Set(list(data.services).map(x => x.category).filter(Boolean))].sort() }));
  useEffect(() => {
    let live = true;
    setFailed(''); setS(null); setUse(null); setLook(new Set(template?.look));
    api.get('/catalog').then(({ data }) => {
      if (!live) return;
      read(data);
      if (isNew) { setSaved(null); setStart(JSON.stringify(bodyOf(formOf({})))); setS(formOf(given || template?.make(translateText) || {})); return; }
      const found = list(data.services).find(x => String(x.id) === serviceId);
      if (found) load(found); else setFailed('Service introuvable');
    }).catch(err => { if (live) setFailed(err.response?.data?.error || 'Erreur'); });
    if (!isNew) api.get('/catalog/overview').then(r => { if (live) setUse(list(r.data.services).find(x => String(x.id) === serviceId) || null); }).catch(() => {});
    return () => { live = false; };
  }, [serviceId, isNew, template]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    Promise.all(['/teams/options', '/teams', '/organizations', '/tickets/staff', '/task-templates', '/sla-policies', '/fields'].map(u => api.get(u).then(r => r.data).catch(() => null)))
      .then(([o, teams, orgs, staff, tasks, sla, fields]) => setCtx(c => ({ ...c, subjects: list(o?.subjects), teams: list(teams), orgs: list(Array.isArray(orgs) ? orgs : orgs?.organizations), staff: list(staff), tasks: list(tasks?.templates), sla: list(sla?.policies), fields: list(fields).filter(f => f.active !== false && f.active !== 0 && f.editable !== false) })));
  }, []);
  const dirty = !!s && JSON.stringify(bodyOf(s)) !== start;
  useLeaveGuard(dirty);
  const todo = useMemo(() => (s ? missing(s) : {}), [s]);
  if (failed) return <p role="alert" className="p-6 text-sm text-ink-3">{failed}</p>;
  if (!s) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;

  const go = change => setParams(p => { const n = new URLSearchParams(p); change(n); return n; }, { replace: true });
  const asked = params.get('etape'), open = PARTS.some(p => p[0] === asked) ? asked : asked === null && isNew ? (template ? null : 'carte') : null;
  const onOpen = id => { go(n => n.set('etape', id || '')); if (id) setLook(l => { const n = new Set(l); n.delete(id); return n; }); };
  const versions = !isNew && params.get('onglet') === 'versions';
  const tab = on => go(n => { if (on) n.set('onglet', 'versions'); else n.delete('onglet'); });
  const TAB = on => `px-3 py-2 text-sm border-b-2 -mb-px ${on ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`;
  const set = v => setS(x => ({ ...x, ...v }));
  // The conditions of the other tickets follow what happens to the fields
  const setFields = fields => setS(x => ({ ...x, fields, extraTickets: tidy([...fields, ...x.extraTickets]).slice(fields.length) }));

  // keep: what is being written stays (only the state of the service changed)
  const run = async (fn, ok, keep = false) => {
    setBusy(true);
    try {
      const { data } = await fn(), id = data.id || saved?.id, now = list(data.services).find(x => x.id === id);
      toast.success(ok); read(data);
      if (now) { if (keep) setSaved(now); else load(now); if (isNew) navigate(`${LIST}/${id}`, { replace: true }); }
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const body = active => ({ ...bodyOf(s), active });
  const saveDraft = () => run(() => (isNew ? api.post('/catalog', body(false)) : saved.active ? api.put(`/catalog/${saved.id}/draft`, body(true)) : api.put(`/catalog/${saved.id}`, body(false))), 'Brouillon enregistré');
  const publish = () => run(() => (isNew ? api.post('/catalog', body(true)) : api.put(`/catalog/${saved.id}`, body(true))), 'Service publié');
  const remove = async () => {
    if (!await ask(`Supprimer le service « ${saved.name} » ?`)) return;
    setBusy(true);
    try { await api.delete(`/catalog/${saved.id}`); toast.success('Service supprimé'); setStart(JSON.stringify(bodyOf(s))); navigate(LIST); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  const copy = () => navigate(`${LIST}/nouveau`, { state: { copy: { ...bodyOf(s), name: `${s.name} (copie)`.slice(0, 80), address: '', addressOpen: false, followLink: false } } });
  const ready = !Object.keys(todo).length, state = saved ? stateOf(saved) : 'draft', active = !!saved?.active;
  const changed = saved?.draft ? changes(saved.draft, { ...saved, draft: null }) : [];
  return (
    <EditorPage list={LIST} listLabel="Catalogue de services" title={s.name || 'Nouveau service'} dirty={dirty} badge={<Pill state={state} />} scroll
      previewLabel="Ce que voit le client" preview={<Preview s={s} id={saved?.id} ready={ready} />}
      actions={<>
        <button type="button" onClick={saveDraft} disabled={busy || !ready || (!dirty && !isNew)} className={SECONDARY}>Enregistrer le brouillon</button>
        <button type="button" onClick={publish} disabled={busy || !ready || (active && !dirty && !saved.draft)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Publier</button>
      </>}>
      {saved?.draft && (
        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/6 p-4 flex flex-wrap items-center gap-3 text-xs text-ink-2">
          <p className="flex-1 min-w-52"><span>Tu vois le brouillon. Les demandeurs gardent la version publiée tant que tu ne publies pas celui-ci.</span>{changed.length > 0 && <span className="block text-ink-3 mt-1"><span>Changé :</span> {changed.map((w, j) => <React.Fragment key={w}>{j > 0 && ', '}<span>{w}</span></React.Fragment>)}</span>}</p>
          <button type="button" disabled={busy} onClick={async () => await ask('Abandonner le brouillon et revenir à la version publiée ?') && run(() => api.delete(`/catalog/${saved.id}/draft`), 'Brouillon abandonné')} className={SECONDARY}>Abandonner le brouillon</button>
        </div>
      )}
      {use?.problems?.length > 0 && (
        <ul aria-label="À corriger" className="rounded-2xl border border-red-500/25 bg-red-500/6 p-4 space-y-2 text-xs text-ink-2">
          {use.problems.filter(p => PROBLEMS[p]).map(p => <li key={p} className="flex flex-wrap items-center gap-2"><AlertTriangle size={14} className="shrink-0 text-red-400" aria-hidden="true" /><span className="flex-1 min-w-48">{PROBLEMS[p][0]}</span><button type="button" onClick={() => { tab(false); onOpen(PROBLEMS[p][1]); }} className="text-primary-light underline py-1">Corriger</button></li>)}
        </ul>
      )}
      {!isNew && (
        <div className="flex gap-1 border-b border-overlay/8">
          <button type="button" aria-pressed={!versions} onClick={() => tab(false)} className={TAB(!versions)}>Service</button>
          <button type="button" aria-pressed={versions} onClick={() => tab(true)} className={TAB(versions)}>Versions</button>
        </div>
      )}
      {versions ? <Versions key={start} id={saved.id} busy={busy} onRestore={v => run(() => api.post(`/catalog/${saved.id}/versions/${v}/restore`), 'Version restaurée')} />
        : <ServiceParts s={s} saved={saved} ctx={ctx} open={open} onOpen={onOpen} todo={todo} look={look} set={set} setFields={setFields} categories={ctx.categories} />}
      {isNew ? <p className="text-xs text-ink-3">{look.size > 0 && <><span>Ouvre chaque partie « À relire » pour finir ce modèle.</span>{' '}</>}<span>Un brouillon n'est vu par aucun demandeur.</span></p> : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 border-t border-overlay/6 text-xs text-ink-3">
          <Usage u={use} id={saved.id} />
          <span className="ml-auto flex flex-wrap gap-2">
            {active && <button type="button" disabled={busy} onClick={() => run(() => api.patch(`/catalog/${saved.id}`, { active: false }), 'Service retiré du catalogue', true)} className={SECONDARY}>Retirer du catalogue</button>}
            <button type="button" onClick={copy} disabled={busy || dirty} className={SECONDARY}><Copy size={12} aria-hidden="true" />Copier</button>
            <button type="button" disabled={busy} onClick={remove} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>
          </span>
        </div>
      )}
    </EditorPage>
  );
}
