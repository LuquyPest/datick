import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BellOff, BellRing, Check, Loader2, Minus, Moon, Send, Smartphone, X } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { getLang } from '../i18n';
import usePushNotifications from '../hooks/usePushNotifications';
import { useParam } from './Connections';
import Folds from './Fold';
import PhoneSettings from './PhoneSettings';
import QuietSettings from './QuietSettings';
import Switch from './Switch';
import { EVENT_LABELS } from './NotificationsEditor';
import { PRIMARY, SECONDARY } from './RecordPage';

// My notifications (v21.2, utils/delivery.js): for each event, by which way it really arrives and why
// one of them does not; a trial sent to me alone. The same in the profile and in Notifications → Réglages.
const WAY = { dashboard: 'Dashboard', push: 'Navigateur', discord: 'MP Discord', email: 'E-mail', sms: 'SMS' };
const OTHER = { mention: 'Mention dans une note', approval: 'Validation demandée', reminder: 'Rappel posé sur un ticket', low_rating: 'Note basse', automation: 'Règle ou escalade', team_reply: 'Réponse d\'un collègue', other: 'Tâche, contrat, matériel ou article', slot: 'Créneau de planning' };
const WHEN = {
  mention: 'Quand un collègue te cite dans une note, toi, ton grade ou ton équipe.', approval: 'Quand on demande ton accord sur un ticket. La réponse à ta propre demande arrive dans le dashboard et le navigateur.',
  reminder: 'À l\'heure que tu as choisie sur le ticket.', low_rating: 'Pour les fondateurs et les responsables du support.', automation: 'Quand une règle ou une escalade te prévient.',
  team_reply: 'Quand un collègue répond sur un ticket que tu peux voir.', other: 'Quand une tâche, un contrat, un matériel ou un article te concerne.',
  slot: 'Quand un créneau d\'un planning commun t\'est donné, déplacé ou retiré par quelqu\'un d\'autre.',
};
const ME = { assignee: 'on t\'attribue le ticket', assignees: 'le ticket t\'est attribué', followers: 'tu suis le ticket', team: 'le ticket est à ton équipe', org_manager: 'tu es responsable de l\'organisation', founders: 'tu es fondateur' };
const STATE = { on: ['Arrive', 'text-emerald-400', Check], quiet: ['En pause', 'text-amber-400', Moon], off: ['Coupé', 'text-ink-3', X], missing: ['N\'arrive pas', 'text-red-400', X], unused: ['Pas prévu', 'text-ink-3', Minus] };
// Why, and where it is repaired: the fold of this page, or an address
const WHY = {
  mine: ['Tu l\'as coupé.'], 'with-dashboard': ['Il suit le dashboard, que tu as coupé.'], demo: ['Rien ne sort d\'un espace d\'essai.'],
  'no-tickets': ['Il faut le droit de voir les tickets.'], 'sms-limit': ['L\'espace a envoyé tous ses SMS du jour.'],
  'instance-push': ['Cette instance ne prévient pas par le navigateur.'], 'instance-discord': ['Cette instance n\'a pas de bot Discord.'], 'instance-email': ['Cette instance n\'envoie pas d\'e-mails.'], 'instance-sms': ['Cette instance n\'envoie pas de SMS.'],
  'my-browser': ['Aucun de tes navigateurs n\'est activé dans cet espace.', 'appareils', 'Activer ce navigateur'], 'my-discord': ['Ton compte n\'est pas un compte Discord.'],
  'my-phone': ['Tu n\'as pas donné de numéro.', 'appareils', 'Ajouter mon numéro'], 'my-phone-code': ['Ton numéro n\'est pas confirmé.', 'appareils', 'Confirmer mon numéro'],
  'my-email': ['Ton compte n\'a pas d\'adresse e-mail confirmée.', '/reglages/profil?partie=securite&volet=connexion', 'Confirmer mon adresse'],
};
const LINK = 'text-xs font-medium text-primary-light hover:underline';
const label = id => EVENT_LABELS[id] || OTHER[id] || id;

function Trial({ event, onDone }) {
  const ways = Object.entries(event.ways).filter(([, w]) => w.state !== 'unused').map(([way]) => way);
  const [picked, setPicked] = useState(() => ways.filter(w => w !== 'sms' && event.ways[w].state === 'on'));
  const [busy, setBusy] = useState(false), [results, setResults] = useState(null);
  const send = async () => {
    setBusy(true); setResults(null);
    try { setResults((await api.post('/notifications/try', { event: event.id, ways: picked, lang: getLang() })).data.results); onDone(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return (
    <fieldset className="rounded-xl border border-overlay/8 p-3 space-y-2">
      <legend className="px-1 text-xs font-semibold text-ink-2">Essayer</legend>
      <p className="text-xs text-ink-3">Envoyé à toi seul, comme le serait une vraie notification.</p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {ways.map(w => <label key={w} className="inline-flex items-center gap-1.5 text-xs text-ink-2"><input type="checkbox" checked={picked.includes(w)} onChange={e => setPicked(p => (e.target.checked ? [...p, w] : p.filter(x => x !== w)))} className="accent-primary" /><span>{WAY[w]}</span></label>)}
        <button type="button" onClick={send} disabled={busy || !picked.length} className={SECONDARY}>{busy ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Send size={13} aria-hidden="true" />}M'envoyer un essai</button>
      </div>
      <div role="status">{results && <ul className="space-y-1">
        {results.map(r => (
          <li key={r.way} className="flex flex-wrap items-center gap-1.5 text-xs"><span className="font-medium text-ink-1">{WAY[r.way]}</span>
            {r.sent ? <span className="text-emerald-400">Envoyé</span> : r.state === 'on' ? <span className="text-red-400">L'envoi a échoué</span> : <span className="text-ink-3">Pas envoyé</span>}
            {!r.sent && r.state !== 'on' && <span className="text-ink-3">{r.state === 'quiet' ? 'Tes heures calmes ou « Ne pas déranger » le retiennent.' : WHY[r.why]?.[0]}</span>}
          </li>
        ))}
      </ul>}</div>
    </fieldset>
  );
}

function EventDetail({ event, go, onToggle, reload }) {
  const by = event.by.map(x => ME[x]).filter(Boolean);
  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-3">{event.fixed ? WHEN[event.id] : event.mine ? 'Tu la reçois quand :' : 'Tu ne la reçois pas aujourd\'hui. Elle part quand :'}
        {!event.fixed && by.map((x, i) => <React.Fragment key={x}>{i ? ', ' : ' '}<span>{x}</span></React.Fragment>)}</p>
      <ul className="divide-y divide-overlay/6">
        {Object.entries(event.ways).map(([way, w]) => {
          const [text, tone, Icon] = STATE[w.state], [why, to, action] = WHY[w.why] || [];
          return (
            <li key={way} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <span className="w-28 shrink-0 text-sm text-ink-1">{WAY[way]}</span>
              <span className={`inline-flex items-center gap-1 text-xs font-medium ${tone}`}><Icon size={13} aria-hidden="true" /><span>{text}</span></span>
              <span className="flex-1 min-w-40 text-xs text-ink-3">
                {w.state === 'quiet' ? <><span>Retenu tant que tu n'es pas à déranger ; gardé dans le centre.</span> <button type="button" onClick={() => go('calme')} className={LINK}>Régler</button></>
                  : <>{why && <span>{why}</span>} {to && (to.startsWith('/') ? <Link to={to} className={LINK}>{action}</Link> : <button type="button" onClick={() => go(to)} className={LINK}>{action}</button>)}</>}
                {w.set && w.imposed && <span> L'espace l'impose.</span>}
              </span>
              {w.set && <Switch checked={w.state !== 'off'} disabled={!!w.imposed} onChange={on => onToggle(event.id, way, on)} aria-label={WAY[way]} className={w.imposed ? 'opacity-50 cursor-not-allowed' : ''} />}
            </li>
          );
        })}
      </ul>
      <Trial key={event.id} event={event} onDone={reload} />
    </div>
  );
}

function Events({ data, asQuiet, setAsQuiet, go, reload }) {
  const [open, setOpen] = useParam('evenement');
  const toggle = async (event, way, on) => {
    try { await (event === 'mention' ? api.patch('/profile', { notifyMentionDm: on }) : api.put('/notifications/prefs', { prefs: { [event]: { [way]: on } } })); await reload(); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const item = e => {
    const by = w => Object.entries(e.ways).filter(([, x]) => x.state === w).map(([way]) => WAY[way]);
    const list = names => names.map((x, i) => <React.Fragment key={x}>{i ? ', ' : ''}<span>{x}</span></React.Fragment>);
    const on = by('on'), held = by('quiet'), lost = by('missing');
    return { id: e.id, title: label(e.id), icon: BellRing, summary: !e.mine ? 'Ne te concerne pas aujourd\'hui' : <>
      {on.length ? <><span>Arrive par</span> {list(on)}</> : <span>N'arrive nulle part</span>}
      {held.length > 0 && <> · <span>en pause</span> {list(held)}</>}{lost.length > 0 && <> · <span>n'arrive pas par</span> {list(lost)}</>}</>,
    content: <EventDetail event={e} go={go} onToggle={toggle} reload={reload} /> };
  };
  const hours = data.settings?.quietStart;
  return (
    <div className="space-y-4">
      <p className="text-xs text-ink-3">Choisis un événement pour voir par où il t'arrive, couper un moyen ou faire un essai.</p>
      {hours && <label className="flex items-center gap-2 text-xs text-ink-2"><input type="checkbox" checked={asQuiet} onChange={e => setAsQuiet(e.target.checked)} className="accent-primary" />Voir comme pendant mes heures calmes</label>}
      <Folds heading="h3" open={open || null} onOpen={id => setOpen(id)} items={[...data.events].sort((a, b) => b.mine - a.mine).map(item)} />
    </div>
  );
}

function Devices({ known, reload }) {
  const push = usePushNotifications();
  // On in this browser for another space only: this space does not know it yet
  const on = push.subscribed && known !== 'my-browser';
  const change = async fn => { await fn(); reload(); };
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-48">
          <p className="text-sm font-medium text-ink-1">Notifications navigateur</p>
          <p className="text-xs text-ink-3 mt-0.5">
            {known === 'instance-push' ? 'Cette instance ne prévient pas par le navigateur.'
              : !push.supported ? 'Ce navigateur ne les gère pas. Sur iPhone, ajoute d\'abord le dashboard à l\'écran d\'accueil.'
              : on ? 'Activées dans ce navigateur, même quand le dashboard est fermé.'
              : push.permission === 'denied' ? 'Bloquées par le navigateur — autorise-les dans les paramètres.'
              : 'Désactivées dans ce navigateur.'}
          </p>
        </div>
        {push.supported && known !== 'instance-push' && (on
          ? <button type="button" onClick={() => change(push.unsubscribe)} disabled={push.loading} className={SECONDARY}>{push.loading ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <BellOff size={13} aria-hidden="true" />}Désactiver</button>
          : <button type="button" onClick={() => change(push.subscribe)} disabled={push.loading || push.permission === 'denied'} className={PRIMARY}>{push.loading ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Bell size={13} aria-hidden="true" />}Activer</button>)}
      </div>
      <PhoneSettings onChange={reload} />
    </div>
  );
}

export default function NotificationSettings() {
  const [open, setOpen] = useParam('volet');
  const [data, setData] = useState(null), [asQuiet, setAsQuiet] = useState(false);
  // Asked again after a trial or a change: always for the box as it is now, and only the last answer counts (v23.0)
  const quiet = useRef(false), turn = useRef(0);
  const load = useCallback(() => {
    const mine = ++turn.current, show = d => { if (mine === turn.current) setData(d); };
    return api.get('/notifications/delivery', { params: quiet.current ? { quiet: 1 } : {} })
      .then(r => show(Array.isArray(r.data?.events) ? r.data : false)).catch(() => show(false));
  }, []);
  useEffect(() => { quiet.current = asQuiet; load(); }, [asQuiet, load]);
  const go = id => setOpen(id, { evenement: '' });
  // « aucun »: closed on purpose, the first one opens by itself
  const shown = open || 'evenements', s = data?.settings;
  if (data === null) return <Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" />;
  const mine = data ? data.events.filter(e => e.mine) : [], lost = mine.filter(e => !Object.values(e.ways).some(w => w.state === 'on'));
  return (
    <Folds open={shown === 'aucun' ? null : shown} onOpen={id => go(id || 'aucun')} items={[
      data && { id: 'evenements', title: 'Ce qui me prévient', icon: BellRing, count: lost.length, summary: lost.length ? `Événements qui n'arrivent nulle part : ${lost.length}` : 'Par où arrive chaque événement, et pourquoi pas',
        content: <Events data={data} asQuiet={asQuiet} setAsQuiet={setAsQuiet} go={go} reload={load} /> },
      { id: 'appareils', title: 'Navigateur et téléphone', icon: Smartphone, summary: data && (data.ways.push ? 'Navigateur non activé' : 'Navigateur activé'), content: <Devices known={data?.ways?.push} reload={load} /> },
      data && { id: 'calme', title: 'Ne pas déranger et résumé', icon: Moon, summary: data.quiet && !asQuiet ? 'Activé en ce moment' : s?.quietStart ? `Heures calmes : ${s.quietStart} – ${s.quietEnd}` : 'Aucune heure calme', content: <QuietSettings onChange={load} /> },
    ].filter(Boolean)} />
  );
}
