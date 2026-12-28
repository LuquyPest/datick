import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, Loader2, Plus, Trash2, Eye } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';
import { setDirty } from '../pages/settings/dirty';
import { Folding, Section } from '../pages/settings/shared';
import { waitingOf } from '../settings/attention';
import ConfigHistory from './ConfigHistory';
import { PRIMARY, SECONDARY } from './RecordPage';
import Waiting from './Waiting';

// Réglages → Notifications (v5.2, utils/notifications.js; v22.0: one event at a time): who is told of
// what, how; and the texts the requester receives, per language
const INPUT = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs focus:outline-hidden focus:border-primary';
export const EVENT_LABELS = {
  ticket_created: 'Nouveau ticket', member_reply: 'Message du demandeur', staff_reply: 'Réponse du staff', note: 'Note interne', assigned: 'Attribution',
  stage: 'Changement de statut', closed: 'Fermeture', sla_breached: 'Objectif SLA dépassé',
};
const RECIPIENT_LABELS = { assignee: 'La personne attribuée', assignees: 'Les personnes attribuées', followers: 'Les observateurs', team: 'L\'équipe du ticket', org_manager: 'Le responsable de l\'organisation', founders: 'Les fondateurs', emails: 'Des adresses' };
export const CHANNEL_LABELS = { dashboard: 'Dashboard et navigateur', discord: 'MP Discord', email: 'E-mail', sms: 'SMS', slack: 'Canal Slack', teams: 'Canal Teams' };
const KEY_LABELS = {
  'welcome.default': 'Ticket créé', 'staffOpen.title': 'Le staff ouvre un ticket : titre', 'staffOpen.body': 'Le staff ouvre un ticket : texte',
  'stage.open.title': 'De nouveau en file : titre', 'stage.open.body': 'De nouveau en file : texte', 'stage.waiting.title': 'En attente : titre', 'stage.waiting.body': 'En attente : texte',
  'stage.in_progress.title': 'En cours : titre', 'stage.in_progress.body': 'En cours : texte', 'resolution.title': 'Solution proposée : titre', 'resolution.body': 'Solution proposée : texte',
  'hours.closedTitle': 'Hors horaires : titre', 'hours.closedBody': 'Hors horaires : texte', 'hours.closedNoDate': 'Hors horaires, sans date : texte', 'closed.title': 'Ticket fermé : titre', 'closed.body': 'Ticket fermé : texte',
};
const LANG_LABELS = { fr: 'Français', en: 'English', es: 'Español', de: 'Deutsch', it: 'Italiano', pt: 'Português' };

function Chips({ options, value, onChange, label }) {
  return (
    <span className="inline-flex flex-wrap gap-1" role="group" aria-label={label}>
      {options.map(([v, l]) => {
        const on = value.includes(v);
        return <button key={v} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter(x => x !== v) : [...value, v])}
          className={`min-h-7 px-2.5 py-1 rounded-md text-xs border ${on ? 'bg-primary/15 text-primary-light border-primary/40' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}>{l}</button>;
      })}
    </span>
  );
}

// One notification of an event: who, by which way
function Rule({ r, n, set, remove }) {
  return (
    <div className="space-y-3 rounded-xl border border-overlay/8 p-3" role="group" aria-label={`Notification ${n}`}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <label className="inline-flex items-center gap-2 text-sm text-ink-1"><input type="checkbox" checked={r.active} onChange={e => set('active', e.target.checked)} className="accent-primary" />Active</label>
        <label className="inline-flex items-center gap-2 text-sm text-ink-1"><input type="checkbox" checked={r.imposed} onChange={e => set('imposed', e.target.checked)} className="accent-primary" /><span>Imposée</span><span className="text-xs text-ink-3">Personne ne peut la couper dans son profil</span></label>
        <button type="button" onClick={remove} className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-ink-3 hover:text-red-400"><Trash2 size={13} aria-hidden="true" />Retirer</button>
      </div>
      <div className="space-y-1"><p className="text-xs text-ink-3">Qui est prévenu</p>
        <Chips label="Destinataires" options={Object.entries(RECIPIENT_LABELS).filter(([v]) => v !== 'assignee' || r.event === 'assigned')} value={r.recipients} onChange={v => set('recipients', v)} /></div>
      {r.recipients.includes('emails') && (
        <input value={(r.emails || []).join(', ')} onChange={e => set('emails', e.target.value.split(',').map(x => x.trim()).filter((x, i, l) => x || i === l.length - 1))} placeholder="astreinte@exemple.fr" aria-label="Adresses e-mail" className={`${INPUT} w-full py-2`} />
      )}
      <div className="space-y-1"><p className="text-xs text-ink-3">Par quel moyen</p>
        <Chips label="Canaux" options={Object.entries(CHANNEL_LABELS)} value={r.channels} onChange={v => set('channels', v)} /></div>
      {r.channels.some(c => c === 'slack' || c === 'teams') && <p className="text-xs text-ink-3">Slack et Teams : un message dans le canal de l'espace (Paramètres → Intégrations), quels que soient les destinataires.</p>}
      {(!r.channels.length || (!r.recipients.length && r.channels.some(c => c !== 'slack' && c !== 'teams'))) && <p role="status" className="text-xs text-amber-400">Choisis au moins un destinataire et un moyen.</p>}
    </div>
  );
}

// Who and how, on one line
export function RulePhrase({ r }) {
  const words = (ids, labels) => ids.map((x, i) => <React.Fragment key={x}>{i > 0 && ', '}<span>{labels[x]}</span></React.Fragment>);
  return <>{r.recipients.length > 0 && <>{words(r.recipients, RECIPIENT_LABELS)}{' · '}</>}{words(r.channels, CHANNEL_LABELS)}{!r.active && <>{' · '}<span>Inactive</span></>}{r.imposed && <>{' · '}<span>Imposée</span></>}</>;
}
const Said = ({ list }) => (list.length ? list.map((r, i) => <React.Fragment key={i}>{i > 0 && ' — '}<RulePhrase r={r} /></React.Fragment>) : 'Personne n\'est prévenu');

// v22.0: ready-made ones, offered while the event has none like them
const READY = [
  { event: 'ticket_created', recipients: ['team'], channels: ['dashboard'] }, { event: 'ticket_created', recipients: ['founders'], channels: ['dashboard', 'email'] },
  { event: 'member_reply', recipients: ['assignees', 'followers'], channels: ['dashboard'] }, { event: 'staff_reply', recipients: ['followers'], channels: ['dashboard'] }, { event: 'note', recipients: ['assignees'], channels: ['dashboard'] },
  { event: 'assigned', recipients: ['assignee'], channels: ['dashboard', 'discord'] }, { event: 'stage', recipients: ['followers'], channels: ['dashboard'] }, { event: 'closed', recipients: ['followers'], channels: ['dashboard'] },
  { event: 'sla_breached', recipients: ['assignees', 'founders'], channels: ['dashboard', 'email'] },
];
const make = x => ({ emails: [], imposed: false, active: true, ...x });
const plain = l => JSON.stringify(l.map(({ id, ...x }) => ({ ...x, emails: x.emails.filter(Boolean) })));

function useRules() {
  const [rules, setRules] = useState(null), [saved, setSaved] = useState([]), [busy, setBusy] = useState(false), [theirs, setTheirs] = useState(null), [history, setHistory] = useState(0);
  const take = l => { setRules(l); setSaved(l); };
  const load = () => api.get('/notifications').then(r => take(r.data.rules)).catch(() => setRules(false));
  useEffect(() => { load(); }, []);
  const dirty = !!rules && plain(rules) !== plain(saved);
  useEffect(() => { setDirty(dirty); return () => setDirty(false); }, [dirty]);
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  // expected: the list this page showed; changed by someone else meanwhile, nothing is written and both are shown
  const save = async (expected = saved) => {
    setBusy(true);
    try { take((await api.put('/notifications/rules', { rules: rules.map(r => ({ ...r, emails: r.emails.filter(Boolean) })), expected })).data.rules); setTheirs(null); setHistory(h => h + 1); toast.success('Notifications enregistrées'); }
    catch (err) { const c = err.response?.status === 409 && err.response.data?.conflict; if (c?.current) setTheirs(c); else toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return { rules, setRules, saved, take, load, dirty, busy, save, theirs, setTheirs, history };
}

function Templates() {
  const [list, setList] = useState(null);
  const [key, setKey] = useState('closed.body');
  const [lang, setLang] = useState('fr');
  const [draft, setDraft] = useState('');
  const [shown, setShown] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/notifications/templates').then(r => setList(r.data.templates)).catch(() => setList(false)); }, []);
  const cur = list && list.find(x => x.key === key);
  useEffect(() => { if (cur) { setDraft(cur.texts[lang]?.custom || ''); setShown(null); } }, [key, lang, list]); // eslint-disable-line react-hooks/exhaustive-deps
  if (list === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (list === false) return <p className="text-xs text-ink-4">Indisponible.</p>;
  const save = async text => {
    setBusy(true);
    try { setList((await api.put('/notifications/templates', { texts: [{ key, lang, text }] })).data.templates); toast.success(text ? 'Texte enregistré' : 'Texte standard rétabli'); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const preview = async () => setShown((await api.post('/notifications/templates/preview', { text: draft || cur.texts[lang].default })).data.text);
  return (
    <div className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-2.5">
      <div className="flex flex-wrap gap-2">
        <select value={key} onChange={e => setKey(e.target.value)} aria-label="Message" className={INPUT}>
          {list.map(x => <option key={x.key} value={x.key}>{`${KEY_LABELS[x.key] || x.key}${Object.values(x.texts).some(v => v.custom) ? ' ✎' : ''}`}</option>)}
        </select>
        <select value={lang} onChange={e => setLang(e.target.value)} aria-label="Langue" className={INPUT}>
          {Object.entries(LANG_LABELS).map(([v, l]) => <option key={v} value={v}>{`${l}${cur?.texts[v]?.custom ? ' ✎' : ''}`}</option>)}
        </select>
      </div>
      <textarea value={draft} onChange={e => setDraft(e.target.value)} rows={3} maxLength={1500} placeholder={cur?.texts[lang]?.default} aria-label="Texte personnalisé" className={`${INPUT} w-full`} />
      <p className="text-[11px] text-ink-4">{cur?.variables.length ? `Variables : ${cur.variables.map(v => `{${v}}`).join(' ')}. ` : ''}Vide = le texte standard (affiché en gris).</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => save(draft)} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Enregistrer le texte</button>
        {cur?.texts[lang]?.custom && <button type="button" onClick={() => save('')} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-3 hover:text-ink-1">Revenir au texte standard</button>}
        <button type="button" onClick={preview} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5"><Eye size={12} /> Aperçu</button>
      </div>
      {shown !== null && <p className="text-xs text-ink-2 whitespace-pre-wrap border border-overlay/8 rounded-lg p-2" role="status">{shown}</p>}
    </div>
  );
}

export default function NotificationsEditor() {
  const N = useRules(), { rules, setRules, saved, dirty, busy, theirs } = N;
  const [attention, setAttention] = useState(null);
  // Waited for, 5 seconds at most: nothing moves under the mouse
  const look = () => {
    const late = setTimeout(() => setAttention(a => a || false), 5000);
    api.get('/config/attention').then(r => setAttention((r.data.items || []).filter(x => x.page === 'notifications'))).catch(() => setAttention(false)).finally(() => clearTimeout(late));
  };
  useEffect(() => { look(); }, [N.history]);
  if (rules === null || attention === null) return <Loader2 size={16} className="animate-spin text-ink-4" aria-label="Chargement" />;
  if (rules === false) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  const waiting = waitingOf(attention || []), of = event => rules.map((r, i) => [r, i]).filter(([r]) => r.event === event);
  const changed = Object.keys(EVENT_LABELS).filter(e => plain(rules.filter(r => r.event === e)) !== plain(saved.filter(r => r.event === e)));
  const complete = rules.every(r => r.channels.length && (r.recipients.length || r.channels.every(c => c === 'slack' || c === 'teams')));
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-3 inline-flex items-start gap-2"><BellRing size={16} className="shrink-0 mt-0.5 text-primary-light" aria-hidden="true" />
        Qui est prévenu de quoi, et comment. Chacun peut couper dans son profil ce qui n'est pas imposé. Personne n'est prévenu d'un ticket qu'il ne voit pas, ni de sa propre action.
      </p>
      {attention === false ? <p role="status" className="text-sm text-ink-3">Vérification impossible pour l'instant.</p> : <Waiting items={waiting.list} words={waiting.words} calm="Rien à regarder sur cette page." />}
      <Folding on changed={changed} attention={attention || []}>
        <h2 className="pt-1 text-sm font-semibold text-ink-1">L'équipe</h2>
        {Object.entries(EVENT_LABELS).map(([event, label]) => {
          const list = of(event), ready = READY.filter(x => x.event === event && !list.some(([r]) => r.recipients.join() === x.recipients.join() && r.channels.join() === x.channels.join()));
          return (
            <Section key={event} id={event} title={label} fields={[event]} summary={<Said list={list.map(([r]) => r)} />}>
              {list.map(([r, i], n) => <Rule key={i} r={r} n={n + 1} set={(k, v) => setRules(rules.map((x, j) => (j === i ? { ...x, [k]: v } : x)))} remove={() => setRules(rules.filter((_, j) => j !== i))} />)}
              <div className="flex flex-wrap items-center gap-2">
                {ready.map((x, i) => <button key={i} type="button" onClick={() => setRules([...rules, make(x)])} className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-overlay/15 px-3 py-2 text-left text-xs text-ink-2 hover:border-primary/50 hover:text-ink-1"><Plus size={12} className="shrink-0" aria-hidden="true" /><span><RulePhrase r={make(x)} /></span></button>)}
                <button type="button" onClick={() => setRules([...rules, make({ event, recipients: [], channels: ['dashboard'] })])} className={SECONDARY}><Plus size={12} aria-hidden="true" />Une autre notification</button>
              </div>
              <Link to={`/reglages/profil?partie=notifications&volet=evenements&evenement=${event}`} className="inline-block text-xs text-primary-light underline">Voir si elle m'arrive, et m'envoyer un essai</Link>
            </Section>
          );
        })}
        <h2 className="pt-2 text-sm font-semibold text-ink-1">Messages envoyés au demandeur</h2>
        <Section id="textes" title="Textes des messages automatiques" summary="Dans chacune des 6 langues ; le demandeur reçoit celle de sa langue"><Templates /></Section>
      </Folding>
      {theirs && (
        <section role="alert" aria-label="Changées entre-temps" className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/6 p-4 text-sm">
          <p className="font-semibold text-ink-1">Les notifications ont changé entre-temps</p>
          <p className="text-xs text-ink-2">{theirs.by && <><span translate="no">{theirs.by}</span>{' · '}</>}{theirs.at && <><time>{fmtDate(theirs.at)}</time>{' · '}</>}<span>Rien n'a été enregistré. Voici la liste actuelle :</span></p>
          <ul className="list-disc space-y-0.5 pl-5 text-xs text-ink-2">{theirs.current.map((r, i) => <li key={i}><span>{EVENT_LABELS[r.event]}</span>{' : '}<RulePhrase r={r} /></li>)}</ul>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { N.take(theirs.current); N.setTheirs(null); }} className={SECONDARY}>Reprendre la liste actuelle</button>
            <button type="button" onClick={() => N.save(theirs.current)} disabled={busy} className={SECONDARY}>Garder ma liste</button>
          </div>
        </section>
      )}
      <div className={`${dirty ? 'sticky bottom-0 z-10 bg-surface/95 backdrop-blur' : ''} -mx-4 flex flex-wrap items-center gap-3 border-t border-overlay/8 px-4 py-3 md:-mx-6 md:px-6`}>
        <p role="status" className={`text-sm ${dirty ? 'font-medium text-amber-400' : 'text-ink-3'}`}>{dirty ? `${changed.length} événement(s) modifié(s), pas encore enregistré(s)` : 'Tout est enregistré'}</p>
        <div className="ml-auto flex flex-wrap gap-2">
          {dirty && <button type="button" onClick={() => setRules(saved)} disabled={busy} className={SECONDARY}>Annuler les modifications</button>}
          <button type="button" onClick={() => N.save()} disabled={busy || !dirty || !complete} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Enregistrer les notifications</button>
        </div>
      </div>
      <section className="space-y-3 border-t border-overlay/6 pt-5" aria-labelledby="notif-histoire"><h2 id="notif-histoire" className="text-sm font-semibold text-ink-1">Historique de cette page</h2><ConfigHistory key={N.history} fields={HISTORY} onRestored={() => { N.load(); look(); }} /></section>
    </div>
  );
}
const HISTORY = ['notificationRules'];
