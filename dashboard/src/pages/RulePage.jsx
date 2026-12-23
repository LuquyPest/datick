import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, FlaskConical, ListChecks, Loader2, Trash2, Workflow } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';
import useRuleContext from '../hooks/useRuleContext';
import ObjectPicker, { INPUT } from '../components/ObjectPicker';
import RecordPage, { PRIMARY, Property, SECONDARY } from '../components/RecordPage';
import { ACTIONS } from '../components/rules/shared';
import RuleForm, { TestTree, Versions, bodyOf, hasActions } from '../components/rules/RuleForm';
import RulePhrase from '../components/rules/RulePhrase';
import { flat } from '../components/rules/RuleSteps';

// Réglages → Règles → one rule (v16): read as a sentence, written block by block, tried on a real
// ticket without touching it, kept as a draft, then turned on. While an active rule has a draft, the
// published one goes on (utils/ruleEngine.js, saveDraft).
const LIST = '/reglages/regles';
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const NEW = { name: '', triggers: ['created'], match: 'all', conditions: [], actions: [{ type: 'priority', value: 'urgent' }], elseActions: [], maxRuns: null, stop: false, active: false };
const startOf = r => ({ ...NEW, ...r, ...(r.draft || {}) });
const searchTickets = q => api.get('/search', { params: { q } }).then(r => (r.data?.tickets || []).map(t => ({ id: t.id, name: `#${t.id} ${t.subject || ''}`.trim(), detail: t.owner_tag })));

// Tried on a ticket, or on the last 50: nothing is changed
function Trial({ rule, ctx }) {
  const [ticket, setTicket] = useState(null);
  const [message, setMessage] = useState('');
  const [test, setTest] = useState(null);
  const [sim, setSim] = useState(null);
  const [busy, setBusy] = useState('');
  const ready = hasActions(rule) && rule.name.trim();
  const call = async (what, url, body, done) => {
    setBusy(what);
    try { done((await api.post(url, { ...body, rule: bodyOf(rule) })).data); } catch (err) { done(null); toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy('');
  };
  return (
    <>
      <section className={`${CARD} space-y-3`}>
        <div>
          <h2 className="text-sm font-semibold text-ink-1">Essayer sur un ticket</h2>
          <p className="text-xs text-ink-3 mt-0.5">La règle telle qu'elle est écrite ici, enregistrée ou non. Rien n'est modifié et rien n'est envoyé.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1"><p className="text-xs text-ink-3">Ticket</p><ObjectPicker value={ticket} onPick={t => { setTicket(t); setTest(null); }} search={searchTickets} label="Ticket sur lequel essayer" placeholder="Numéro, sujet ou demandeur" /></div>
          <label className="space-y-1 block"><span className="block text-xs text-ink-3">Message reçu (facultatif)</span><input value={message} onChange={e => setMessage(e.target.value)} maxLength={4000} placeholder="Pour « Mots dans le message »" className={INPUT} /></label>
        </div>
        <button type="button" disabled={!ticket || !ready || !!busy} onClick={() => call('test', '/rules/test', { ticketId: ticket.id, message }, setTest)} className={PRIMARY}>
          {busy === 'test' ? <Loader2 size={12} className="animate-spin" /> : <FlaskConical size={12} aria-hidden="true" />}Essayer
        </button>
        {test && (
          <div role="status" className="text-xs rounded-xl border border-overlay/8 p-3 space-y-1">
            <p className={`font-semibold ${test.matched ? 'text-emerald-400' : 'text-ink-2'}`}>{test.matched ? 'La règle s\'appliquerait :' : test.actions.length ? 'Les conditions ne sont pas remplies : « Sinon » s\'appliquerait :' : 'La règle ne s\'appliquerait pas.'}</p>
            <TestTree results={test.conditions} />
            {test.actions.length > 0 && <RulePhrase rule={{ ...rule, triggers: rule.triggers, conditions: [], actions: test.matched ? rule.actions : rule.elseActions, elseActions: [] }} ctx={ctx} className="pt-1" />}
          </div>
        )}
      </section>
      <section className={`${CARD} space-y-3`}>
        <div>
          <h2 className="text-sm font-semibold text-ink-1">Simuler sur les 50 derniers tickets</h2>
          <p className="text-xs text-ink-3 mt-0.5">Sans message ni événement : les conditions sur les mots du message, le tag ajouté ou l'objectif SLA ne sont pas remplies ici. Rien n'est modifié.</p>
        </div>
        <button type="button" disabled={!ready || !!busy} onClick={() => call('sim', '/rules/simulate', { limit: 50 }, setSim)} className={SECONDARY}>
          {busy === 'sim' ? <Loader2 size={12} className="animate-spin" /> : <ListChecks size={12} aria-hidden="true" />}Simuler
        </button>
        {sim && (
          <div role="status" className="text-xs space-y-1">
            <p className="text-ink-2 font-semibold">{`Sur les ${sim.total} derniers tickets : « Alors » pour ${sim.then}, « Sinon » pour ${sim.else}, rien pour ${sim.none}.`}</p>
            {sim.samples.map(t => <p key={t.id} className="text-ink-3 flex flex-wrap gap-1.5"><a href={`/tickets/${t.id}`} className="text-primary-light hover:underline">{`#${t.id}`}</a>{t.subject && <span translate="no">{t.subject}</span>}<span aria-hidden="true">·</span><span>{t.branch === 'then' ? 'Alors' : 'Sinon'}</span></p>)}
          </div>
        )}
      </section>
    </>
  );
}

// Changes not saved: asked before leaving, by a link or by closing the page
function useLeaveGuard(dirty) {
  const on = useRef(false);
  on.current = dirty;
  useEffect(() => {
    const link = e => {
      const a = e.target.closest?.('a[href]');
      if (!on.current || !a || a.target === '_blank' || e.ctrlKey || e.metaKey) return;
      if (window.confirm('Des modifications de cette page ne sont pas enregistrées. Les abandonner ?')) on.current = false;
      else { e.preventDefault(); e.stopPropagation(); }
    };
    const close = e => { if (on.current) e.preventDefault(); };
    document.addEventListener('click', link, true);
    window.addEventListener('beforeunload', close);
    return () => { document.removeEventListener('click', link, true); window.removeEventListener('beforeunload', close); };
  }, []);
}

export default function RulePage() {
  const { ruleId } = useParams();
  const isNew = ruleId === 'nouvelle';
  const navigate = useNavigate();
  const ctx = useRuleContext();
  const [saved, setSaved] = useState(null);
  const [failed, setFailed] = useState('');
  const [rule, setRule] = useState(isNew ? NEW : null);
  const [start, setStart] = useState(() => JSON.stringify(bodyOf(NEW)));
  const [busy, setBusy] = useState(false);
  const open = r => { const s = startOf(r); setSaved(r); setRule(s); setStart(JSON.stringify(bodyOf(s))); };
  useEffect(() => {
    setFailed('');
    if (isNew) { setSaved(null); setRule(NEW); setStart(JSON.stringify(bodyOf(NEW))); return; }
    setRule(null);
    api.get('/rules').then(r => { const found = (r.data.rules || []).find(x => String(x.id) === ruleId); if (found) open(found); else setFailed('Règle introuvable'); })
      .catch(err => setFailed(err.response?.data?.error || 'Erreur'));
  }, [ruleId, isNew]);
  const dirty = !!rule && JSON.stringify(bodyOf(rule)) !== start;
  useLeaveGuard(dirty);

  if (failed) return <p role="alert" className="p-6 text-sm text-ink-3">{failed}</p>;
  if (!rule) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;

  // keep: what is being written stays as it is (only the state of the rule changed)
  const run = async (fn, ok, keep = false) => {
    setBusy(true);
    try {
      const { data } = await fn();
      const id = data.id || saved?.id, now = (data.rules || []).find(r => r.id === id);
      toast.success(ok);
      if (now) { if (keep) setSaved(now); else open(now); if (isNew) navigate(`${LIST}/${id}`, { replace: true }); }
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const body = active => ({ ...bodyOf(rule), active });
  const saveDraft = () => (isNew ? run(() => api.post('/rules', body(false)), 'Brouillon enregistré')
    : run(() => (saved.active ? api.put(`/rules/${saved.id}/draft`, body(true)) : api.put(`/rules/${saved.id}`, body(false))), 'Brouillon enregistré'));
  const publish = () => run(() => (isNew ? api.post('/rules', body(true)) : api.put(`/rules/${saved.id}`, body(true))), saved?.active ? 'Règle publiée' : 'Règle activée');
  const remove = async () => {
    if (!window.confirm(`Supprimer la règle « ${saved.name} » ?`)) return;
    setBusy(true);
    try { await api.delete(`/rules/${saved.id}`); toast.success('Règle supprimée'); navigate(LIST); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); setBusy(false); }
  };
  const ready = rule.name.trim() && rule.triggers.length && hasActions(rule);
  const active = !!saved?.active;
  const last = saved?.lastFailure;

  const tabs = [
    { id: 'regle', label: 'Règle', content: (<>
      {saved?.draft && (
        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/6 p-4 flex flex-wrap items-center gap-3 text-xs text-ink-2">
          <p className="flex-1 min-w-52">Tu vois le brouillon. La version publiée reste en place tant que tu ne publies pas celui-ci.</p>
          <button type="button" disabled={busy} onClick={() => window.confirm('Abandonner le brouillon et revenir à la version publiée ?') && run(() => api.delete(`/rules/${saved.id}/draft`), 'Brouillon abandonné')} className={SECONDARY}>Abandonner le brouillon</button>
        </div>
      )}
      {last && (
        <div className="rounded-2xl border border-red-500/25 bg-red-500/6 p-4 text-xs text-ink-2 flex items-start gap-2">
          <AlertTriangle size={14} className="shrink-0 mt-0.5 text-red-400" aria-hidden="true" />
          <p><span>{`${saved.failures} échec(s) depuis le dernier enregistrement.`}</span>{' '}<span>Le dernier :</span>{' '}<strong className="font-semibold">{ACTIONS.find(a => a[0] === last.action)?.[1] || last.action}</strong>, <a href={`/tickets/${last.ticketId}`} className="text-primary-light underline">{`ticket #${last.ticketId}`}</a>, <time>{fmtDate(last.at)}</time>{last.reason && <>{' · '}<span>{last.reason}</span></>}</p>
        </div>
      )}
      <section className={`${CARD} space-y-3`} aria-label="La règle en une phrase"><RulePhrase rule={rule} ctx={ctx} className="text-sm leading-relaxed" /></section>
      <section className={`${CARD} space-y-3`}>
        <label className="block space-y-1"><span className="block text-xs text-ink-3">Nom de la règle</span><input value={rule.name} onChange={e => setRule({ ...rule, name: e.target.value })} maxLength={80} placeholder="Clients VIP" className={INPUT} /></label>
        <RuleForm rule={rule} saved={saved} ctx={ctx} busy={busy} onChange={setRule} onSecret={() => run(() => api.post(`/rules/${saved.id}/hook-secret`), 'Nouvelle adresse créée', true)} />
      </section>
    </>) },
    { id: 'essai', label: 'Essai', content: <Trial rule={rule} ctx={ctx} /> },
    ...(isNew ? [] : [{ id: 'versions', label: 'Versions', content: (
      <section className={`${CARD} space-y-2`}>
        <h2 className="text-sm font-semibold text-ink-1">Versions publiées</h2>
        <p className="text-xs text-ink-3">Une par enregistrement, les 20 dernières. Restaurer une version remplace aussitôt la règle.</p>
        <Versions key={start} rule={saved} busy={busy} onRestore={v => run(() => api.post(`/rules/${saved.id}/versions/${v}/restore`), 'Version restaurée')} />
      </section>
    ) }]),
  ];
  return (
    <RecordPage list={LIST} listLabel="Règles" icon={Workflow} title={rule.name || 'Nouvelle règle'} tabs={tabs} sideLabel="État"
      subtitle={dirty ? 'Modifications non enregistrées' : isNew ? 'Rien ne s\'applique avant l\'activation' : undefined}
      badge={<span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${active ? 'bg-emerald-500/10 text-emerald-400' : 'bg-overlay/6 text-ink-3'}`}>{active ? 'Active' : isNew ? 'Brouillon' : 'Inactive'}</span>}
      actions={<>
        <button type="button" onClick={saveDraft} disabled={busy || !ready || (!dirty && !isNew)} className={SECONDARY}>Enregistrer le brouillon</button>
        <button type="button" onClick={publish} disabled={busy || !ready || (active && !dirty && !saved.draft)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{active ? 'Publier' : 'Activer'}</button>
      </>}
      side={<>
        {isNew ? <p className="text-xs text-ink-3">Enregistre un brouillon pour y revenir plus tard, ou active la règle tout de suite.</p> : (<>
          <Property label="Dernier passage">{saved.stats?.lastRunAt ? <time>{fmtDate(saved.stats.lastRunAt)}</time> : <span>Pas encore appliquée</span>}</Property>
          <Property label="Exécutions"><span>{saved.stats?.runs ? `${saved.stats.runs} fois, sur ${saved.stats.tickets} ticket(s)` : '0'}</span></Property>
          <Property label="Échecs"><span className={saved.failures ? 'text-red-400' : ''}>{saved.failures || 0}</span></Property>
          {saved.running > 0 && <Property label="En cours"><span>{`${saved.running} ticket(s)`}</span></Property>}
          <Property label="Étapes"><span className="tabular-nums">{flat([...rule.actions, ...(rule.elseActions || [])]).length}</span></Property>
          <div className="pt-2 border-t border-overlay/6 flex flex-wrap gap-2">
            {active && <button type="button" disabled={busy} onClick={() => run(() => api.patch(`/rules/${saved.id}`, { active: false }), 'Règle désactivée', true)} className={SECONDARY}>Désactiver</button>}
            <button type="button" disabled={busy} onClick={remove} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>
          </div>
        </>)}
      </>} />
  );
}
