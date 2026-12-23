import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, FlaskConical, ListChecks, Loader2, Trash2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';
import useLeaveGuard from '../hooks/useLeaveGuard';
import useRuleContext from '../hooks/useRuleContext';
import ObjectPicker, { INPUT, searchTickets } from '../components/ObjectPicker';
import EditorPage from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { ACTIONS } from '../components/rules/shared';
import { PARTS, RuleFlow, RulePanel, TestTree, Versions, bodyOf, hasActions, opened, unfilled } from '../components/rules/RuleForm';
import { flat, missing } from '../components/rules/RuleSteps';
import { templateOf } from '../components/rules/templates';
import { translateText } from '../i18n';
import { ask } from '../utils/ask';
import { useAuth } from '../App';

// Réglages → Règles → one rule (v16). v18.1: read as a diagram on the left, one part opened on the right
// (« etape » in the address) and tried there on a real ticket without touching it; kept as a draft, then turned on. While an active rule has a draft, the
// published one goes on (utils/ruleEngine.js, saveDraft).
const LIST = '/reglages/regles';
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const NEW = { name: '', triggers: ['created'], match: 'all', conditions: [], actions: [], elseActions: [], maxRuns: null, stop: false, active: false };
const startOf = r => ({ ...NEW, ...r, ...(r.draft || {}) });
// What the server asks for before keeping or trying a rule
const complete = r => !!r.name.trim() && r.triggers.length > 0 && hasActions(r) && !unfilled(r.conditions) && !flat([...r.actions, ...(r.conditions.length ? r.elseActions || [] : [])]).some(missing);

// Tried on a ticket, or on the last 50: nothing is changed. The answer is also written on the diagram
function Trial({ rule, test, setTest }) {
  const [ticket, setTicket] = useState(null);
  const [message, setMessage] = useState('');
  const [sim, setSim] = useState(null);
  const [busy, setBusy] = useState('');
  const written = JSON.stringify(bodyOf(rule)), now = useRef(written);
  now.current = written;
  useEffect(() => { setTest(null); setSim(null); }, [written, setTest]);
  const ready = complete(rule);
  const call = async (what, url, body, done) => {
    setBusy(what);
    // An answer about a rule changed meanwhile is not shown
    try { const { data } = await api.post(url, { ...body, rule: bodyOf(rule) }); if (now.current === written) done(data); } catch (err) { done(null); toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy('');
  };
  return (
    <section className={`${CARD} space-y-3`} aria-labelledby="essai">
      <div>
        <h3 id="essai" className="text-sm font-semibold text-ink-1">Essayer sur un ticket</h3>
        <p className="text-xs text-ink-3 mt-0.5">La règle telle qu'elle est écrite ici, enregistrée ou non. Rien n'est modifié et rien n'est envoyé.</p>
      </div>
      <div className="space-y-1"><p className="text-xs text-ink-3">Ticket</p><ObjectPicker value={ticket} onPick={t => { setTicket(t); setTest(null); }} search={searchTickets} label="Ticket sur lequel essayer" placeholder="Numéro, sujet ou demandeur" /></div>
      <label className="space-y-1 block"><span className="block text-xs text-ink-3">Message reçu (facultatif)</span><input value={message} onChange={e => { setMessage(e.target.value); setTest(null); }} maxLength={4000} placeholder="Pour « Mots dans le message »" className={INPUT} /></label>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!ticket || !ready || !!busy} onClick={() => call('test', '/rules/test', { ticketId: ticket.id, message }, setTest)} className={PRIMARY}>
          {busy === 'test' ? <Loader2 size={12} className="animate-spin" /> : <FlaskConical size={12} aria-hidden="true" />}Essayer
        </button>
        <button type="button" disabled={!ready || !!busy} onClick={() => call('sim', '/rules/simulate', { limit: 50 }, setSim)} className={SECONDARY}>
          {busy === 'sim' ? <Loader2 size={12} className="animate-spin" /> : <ListChecks size={12} aria-hidden="true" />}Simuler sur les 50 derniers tickets
        </button>
      </div>
      {!ready && <p className="text-xs text-ink-3">Pour enregistrer ou essayer la règle : un nom, un déclencheur et au moins une étape, toutes complètes.</p>}
      {test && (
        <div role="status" className="text-xs rounded-xl border border-overlay/8 p-3 space-y-1">
          <p className={`font-semibold ${test.matched ? 'text-emerald-400' : 'text-ink-2'}`}>{test.matched ? 'La règle s\'appliquerait.' : test.actions.length ? 'Les conditions ne sont pas remplies : « Sinon » s\'appliquerait.' : 'La règle ne s\'appliquerait pas.'}</p>
          <TestTree results={test.conditions} />
        </div>
      )}
      {sim && (
        <div role="status" className="text-xs space-y-1">
          <p className="text-ink-2 font-semibold">{`Sur les ${sim.total} derniers tickets : « Alors » pour ${sim.then}, « Sinon » pour ${sim.else}, rien pour ${sim.none}.`}</p>
          <p className="text-ink-3">Sans message ni événement : les conditions sur les mots du message, le tag ajouté ou l'objectif SLA ne sont pas remplies ici. Rien n'est modifié.</p>
          {sim.samples.map(t => <p key={t.id} className="text-ink-3 flex flex-wrap gap-1.5"><a href={`/tickets/${t.id}`} className="text-primary-light hover:underline">{`#${t.id}`}</a>{t.subject && <span translate="no">{t.subject}</span>}<span aria-hidden="true">·</span><span>{t.branch === 'then' ? 'Alors' : 'Sinon'}</span></p>)}
        </div>
      )}
    </section>
  );
}

export default function RulePage() {
  const { ruleId } = useParams();
  const isNew = ruleId === 'nouvelle';
  const navigate = useNavigate();
  const ctx = useRuleContext();
  const { user } = useAuth();
  const [saved, setSaved] = useState(null);
  const [failed, setFailed] = useState('');
  const [params, setParams] = useSearchParams();
  // v18.2: « modele » starts a new rule from one already written (components/rules/templates.js)
  const template = isNew ? templateOf(params.get('modele')) : null;
  const blank = () => (template ? { ...NEW, ...template.make(translateText, params) } : NEW);
  const [rule, setRule] = useState(() => (isNew ? blank() : null));
  const [start, setStart] = useState(() => JSON.stringify(bodyOf(isNew ? blank() : NEW)));
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState(null);
  const panel = useRef(null), heading = useRef(null);
  const load = r => { const s = startOf(r); setSaved(r); setRule(s); setStart(JSON.stringify(bodyOf(s))); };
  useEffect(() => {
    setFailed('');
    if (isNew) { const s = blank(); setSaved(null); setRule(s); setStart(JSON.stringify(bodyOf(s))); return; }
    setRule(null);
    api.get('/rules').then(r => { const found = (r.data.rules || []).find(x => String(x.id) === ruleId); if (found) load(found); else setFailed('Règle introuvable'); })
      .catch(err => setFailed(err.response?.data?.error || 'Erreur'));
  }, [ruleId, isNew, template]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = !!rule && JSON.stringify(bodyOf(rule)) !== start;
  useLeaveGuard(dirty);

  // Under the diagram on a phone: the panel comes to the person who opened it. After a move or a removal
  // the button pressed is gone: the keyboard goes on from the title of the panel.
  const [asked, setAsked] = useState(null);
  const step = params.get('etape');
  useEffect(() => {
    if (!asked) return;
    if (window.innerWidth < 1024) panel.current?.scrollIntoView({ block: 'start' });
    if (asked.toPanel || !document.activeElement || document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [asked, step]);

  if (failed) return <p role="alert" className="p-6 text-sm text-ink-3">{failed}</p>;
  if (!rule) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;

  // keep: what is being written stays as it is (only the state of the rule changed)
  const run = async (fn, ok, keep = false) => {
    setBusy(true);
    try {
      const { data } = await fn();
      const id = data.id || saved?.id, now = (data.rules || []).find(r => r.id === id);
      toast.success(ok);
      if (now) { if (keep) setSaved(now); else load(now); if (isNew) navigate(`${LIST}/${id}`, { replace: true }); }
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const body = active => ({ ...bodyOf(rule), active });
  const saveDraft = () => (isNew ? run(() => api.post('/rules', body(false)), 'Brouillon enregistré')
    : run(() => (saved.active ? api.put(`/rules/${saved.id}/draft`, body(true)) : api.put(`/rules/${saved.id}`, body(false))), 'Brouillon enregistré'));
  const publish = () => run(() => (isNew ? api.post('/rules', body(true)) : api.put(`/rules/${saved.id}`, body(true))), saved?.active ? 'Règle publiée' : 'Règle activée');
  const remove = async () => {
    if (!await ask(`Supprimer la règle « ${saved.name} » ?`)) return;
    setBusy(true);
    try { await api.delete(`/rules/${saved.id}`); toast.success('Règle supprimée'); navigate(LIST); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  const ready = complete(rule);
  const active = !!saved?.active;
  const last = saved?.lastFailure;

  const versions = !isNew && params.get('onglet') === 'versions';
  const part = opened(rule, step);
  const go = change => setParams(p => { const n = new URLSearchParams(p); change(n); return n; }, { replace: true });
  // toPanel: a step just added is written next
  const open = (id, toPanel) => {
    go(n => { if (id === 'quand') n.delete('etape'); else n.set('etape', id); });
    setAsked({ toPanel: toPanel === true });
  };
  const tab = on => go(n => { if (on) n.set('onglet', 'versions'); else n.delete('onglet'); });
  const TAB = on => `px-3 py-2 text-sm border-b-2 -mb-px ${on ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`;
  const secret = () => run(() => api.post(`/rules/${saved.id}/hook-secret`), 'Nouvelle adresse créée', true);

  return (
    <EditorPage list={LIST} listLabel="Règles" title={rule.name || 'Nouvelle règle'} dirty={dirty} previewLabel="Réglage et essai" scroll
      badge={<span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${active ? 'bg-emerald-500/10 text-emerald-400' : 'bg-overlay/6 text-ink-3'}`}>{active ? 'Active' : isNew ? 'Brouillon' : 'Inactive'}</span>}
      actions={<>
        <button type="button" onClick={saveDraft} disabled={busy || !ready || (!dirty && !isNew)} className={SECONDARY}>Enregistrer le brouillon</button>
        <button type="button" onClick={publish} disabled={busy || !ready || (active && !dirty && !saved.draft)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{active ? 'Publier' : 'Activer'}</button>
      </>}
      preview={<>
        <section ref={panel} className={`${CARD} space-y-3 scroll-mt-40 lg:scroll-mt-20`} aria-labelledby="partie">
          <h3 id="partie" ref={heading} tabIndex={-1} className="outline-hidden text-sm font-semibold text-ink-1">{PARTS[part] || `Étape ${Number(part.split(':')[1]) + 1}`}</h3>
          <RulePanel rule={rule} saved={saved} ctx={ctx} open={part} busy={busy} onOpen={open} onChange={setRule} onSecret={secret} />
        </section>
        <Trial rule={rule} test={test} setTest={setTest} />
      </>}>
      {saved?.draft && (
        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/6 p-4 flex flex-wrap items-center gap-3 text-xs text-ink-2">
          <p className="flex-1 min-w-52">Tu vois le brouillon. La version publiée reste en place tant que tu ne publies pas celui-ci.</p>
          <button type="button" disabled={busy} onClick={async () => await ask('Abandonner le brouillon et revenir à la version publiée ?') && run(() => api.delete(`/rules/${saved.id}/draft`), 'Brouillon abandonné')} className={SECONDARY}>Abandonner le brouillon</button>
        </div>
      )}
      {last && (
        <div className="rounded-2xl border border-red-500/25 bg-red-500/6 p-4 text-xs text-ink-2 flex items-start gap-2">
          <AlertTriangle size={14} className="shrink-0 mt-0.5 text-red-400" aria-hidden="true" />
          <p><span>{`${saved.failures} échec(s) depuis le dernier enregistrement.`}</span>{' '}<span>Le dernier :</span>{' '}<strong className="font-semibold">{ACTIONS.find(a => a[0] === last.action)?.[1] || last.action}</strong>, <a href={`/tickets/${last.ticketId}`} className="text-primary-light underline">{`ticket #${last.ticketId}`}</a>, <time>{fmtDate(last.at)}</time>{last.reason && <>{' · '}<span>{last.reason}</span></>}</p>
        </div>
      )}
      {!isNew && (
        <div className="flex gap-1 border-b border-overlay/8">
          <button type="button" aria-pressed={!versions} onClick={() => tab(false)} className={TAB(!versions)}>Règle</button>
          <button type="button" aria-pressed={versions} onClick={() => tab(true)} className={TAB(versions)}>Versions</button>
        </div>
      )}
      {versions ? (
        <section className={`${CARD} space-y-2`}>
          <h2 className="text-sm font-semibold text-ink-1">Versions publiées</h2>
          <p className="text-xs text-ink-3">Une par enregistrement, les 20 dernières. Restaurer une version remplace aussitôt la règle.</p>
          <Versions key={start} rule={saved} busy={busy} onRestore={v => run(() => api.post(`/rules/${saved.id}/versions/${v}/restore`), 'Version restaurée')} />
        </section>
      ) : (<>
        <label className="block space-y-1"><span className="block text-xs text-ink-3">Nom de la règle</span><input value={rule.name} onChange={e => setRule({ ...rule, name: e.target.value })} maxLength={80} placeholder="Clients VIP" className={INPUT} /></label>
        <RuleFlow rule={rule} ctx={ctx} open={part} test={test} onOpen={open} onChange={setRule} />
      </>)}
      {isNew ? <p className="text-xs text-ink-3">{template && <><span>Ouvre chaque carte « À compléter » pour finir ce modèle.</span>{' '}</>}<span>Enregistre un brouillon pour y revenir plus tard, ou active la règle tout de suite.</span></p> : (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 border-t border-overlay/6 text-xs text-ink-3">
          <span>{saved.stats?.runs ? `${saved.stats.runs} fois, sur ${saved.stats.tickets} ticket(s)` : 'Pas encore appliquée'}</span>
          {saved.stats?.lastRunAt && <span><span>Dernier passage</span> <time>{fmtDate(saved.stats.lastRunAt)}</time></span>}
          {user?.role === 'fondateur' && <Link to={`/reglages/journal-automatisations?automation=${encodeURIComponent(`rule:${saved.id}`)}`} className="text-primary-light hover:underline py-1">Voir ses passages</Link>}
          {saved.running > 0 && <span>{`En cours sur ${saved.running} ticket(s)`}</span>}
          <span className="ml-auto flex flex-wrap gap-2">
            {active && <button type="button" disabled={busy} onClick={() => run(() => api.patch(`/rules/${saved.id}`, { active: false }), 'Règle désactivée', true)} className={SECONDARY}>Désactiver</button>}
            <button type="button" disabled={busy} onClick={remove} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>
          </span>
        </div>
      )}
    </EditorPage>
  );
}
