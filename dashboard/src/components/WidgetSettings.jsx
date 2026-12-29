import React, { useEffect, useState } from 'react';
import { Loader2, Copy, RefreshCw, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import WidgetBotEditor from './WidgetBotEditor';
import WidgetPreview from './WidgetPreview';
import api from '../api';
import toast from 'react-hot-toast';
import { ask } from '../utils/ask';
import { readableText } from '../utils/color';
import { fmtDate } from '../utils/format';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { OneConnection, SaveStep, Steps, useIntegrations } from './Connections';
import { SECONDARY } from './RecordPage';

const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';
const EMPTY = { label: '', title: '', intro: '', away: '', color: '', side: 'right' }, SITE_COLOR = '#5865f2';
const KEEP = [[1, '1 heure'], [8, '8 heures'], [24, '1 jour'], [72, '3 jours']];
const WHY = { hours: 'Fermé en ce moment : hors horaires.', nobody: 'Fermé en ce moment : personne n\'est « Disponible ».' };
const HALVES = 'grid items-start gap-4 lg:grid-cols-2';

// Paramètres → Intégrations → Widget web (v4.1): a ticket form to paste on a site. Saved on its
// own, like the e-mail settings. v20.3: step by step. v23.2: its look, its texts and the live chat, with
// what the visitor sees beside; saved over what somebody else changed meanwhile only when chosen.
export default function WidgetSettings() {
  const [s, setS] = useState(null);
  const [origins, setOrigins] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState({}), [touched, setTouched] = useState(false), [theirs, setTheirs] = useState(null), [calendars, setCalendars] = useState([]);
  const integrations = useIntegrations();
  useLeaveGuard(touched);
  const apply = data => { setS({ ...data, look: { ...EMPTY, ...data.look } }); setSaved(data); setTouched(false); setTheirs(null); setOrigins((data.origins || []).join('\n')); };
  const set = (k, v) => { setTouched(true); setS(x => ({ ...x, [k]: v })); };
  const look = (k, v) => set('look', { ...s.look, [k]: v });
  useEffect(() => {
    api.get('/widget-settings').then(r => apply(r.data)).catch(() => setS(false));
    api.get('/calendars').then(r => setCalendars(r.data.calendars || [])).catch(() => {});
  }, []);
  if (s === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (s === false) return <p className="text-xs text-ink-4">Indisponible.</p>;
  const run = async (fn, ok, enabled) => {
    setBusy(true);
    try { apply((await fn()).data); integrations.reload(); toast.success(ok); }
    catch (err) { const c = err.response?.status === 409 && err.response.data?.conflict; if (c?.current) setTheirs({ ...c, enabled }); else toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const shown = v => Object.fromEntries(['enabled', 'origins', 'chat', 'look', 'calendarId', 'keepHours'].filter(k => v[k] !== undefined).map(k => [k, v[k]]));
  const save = (enabled, over = saved) => run(() => api.put('/widget-settings', { enabled, origins, chat: !!s.chat, look: s.look, calendarId: s.calendarId || null, keepHours: s.keepHours, expected: shown(over) }), enabled ? (saved.enabled ? 'Widget enregistré' : 'Widget activé') : 'Widget désactivé', enabled);
  const regenerate = async () => {
    if (!await ask('Créer un nouveau code ? Le code déjà collé sur tes sites cessera de fonctionner.')) return;
    run(() => api.post('/widget-settings/token'), 'Nouveau code créé');
  };
  const copy = text => navigator.clipboard?.writeText(text).then(() => toast.success('Copié'));
  const x = integrations.byId.widget, color = s.look.color || SITE_COLOR, button = { color, ink: readableText(color) };
  const keep = <SaveStep busy={busy} dirty={touched} onClick={() => save(!!saved.enabled)} />;
  const steps = [
    { id: 'service', title: 'Mettre en service', done: !!saved.enabled && s.mailReady, body: <>
      {!s.mailReady && (
        <p className="text-xs text-amber-400">L'e-mail de l'instance n'est pas configuré (Instance → Santé) : le formulaire reste indisponible, puisque la confirmation et les réponses partent par e-mail.</p>
      )}
      <label className="block text-xs text-ink-3">Sites autorisés à afficher le formulaire (un par ligne ; vide = tous)
        <textarea value={origins} onChange={e => { setTouched(true); setOrigins(e.target.value); }} rows={3} placeholder="https://exemple.com" className={`${INPUT} mt-1 font-mono text-xs`} />
      </label>
      <SaveStep busy={busy} dirty={touched} onClick={() => save(true)} label={saved.enabled ? 'Enregistrer' : 'Activer le widget'}>
        {saved.enabled && <button type="button" onClick={() => save(false)} disabled={busy} className={SECONDARY}>Mettre en pause</button>}
      </SaveStep></> },
    { id: 'code', title: 'Coller le code sur ton site', done: !!x?.okAt, body: saved.enabled && s.snippet ? <>
      <p className="text-xs text-ink-3">Colle ce code avant la fin de la balise <code translate="no">&lt;body&gt;</code> de ton site : un bouton « Support » ouvre le formulaire. Options : <code translate="no">data-label</code> (texte du bouton), <code translate="no">data-color</code>, <code translate="no">data-side</code> (<code translate="no">left</code>, <code translate="no">right</code>), <code translate="no">data-lang</code>, <code translate="no">data-mode="inline"</code> (formulaire dans la page).</p>
      <p className="text-xs text-ink-3">Une option écrite dans le code passe avant le réglage « Apparence ».</p>
      <div className="flex items-start gap-1.5">
        <code className="flex-1 min-w-0 break-all bg-overlay/4 rounded-lg px-2.5 py-2 text-xs text-ink-2" translate="no">{s.snippet}</code>
        <button type="button" aria-label="Copier" title="Copier" onClick={() => copy(s.snippet)} className="p-1.5 rounded-lg border border-overlay/8 text-ink-3 hover:text-ink-1"><Copy size={12} /></button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs text-primary-light hover:underline"><ExternalLink size={12} aria-hidden="true" /> Voir le formulaire</a>
        <button type="button" onClick={regenerate} disabled={busy} className={SECONDARY}><RefreshCw size={12} aria-hidden="true" />Nouveau code</button>
      </div>
      <p className="text-xs text-ink-3">L'étape se termine à la première demande reçue.</p></>
      : <p className="text-xs text-ink-3">Le code apparaît une fois le widget en service.</p> },
    { id: 'apparence', title: 'Apparence et textes', optional: true, hint: 'Le bouton de ton site et l\'accueil du widget', body: <div className={HALVES}>
      <div className="space-y-3">
        <label className="block text-xs text-ink-3">Texte du bouton<input value={s.look.label} onChange={e => look('label', e.target.value)} maxLength={40} placeholder="Support" className={`${INPUT} mt-1`} /></label>
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          <label className="text-xs text-ink-3">Couleur<input type="color" value={s.look.color || s.portalColor || SITE_COLOR} onChange={e => look('color', e.target.value)} className="mt-1 block h-9 w-16 cursor-pointer rounded-lg border border-overlay/8 bg-surface p-1" /></label>
          {s.look.color ? <button type="button" onClick={() => look('color', '')} className={SECONDARY}>Reprendre la couleur habituelle</button> : <p className="flex-1 min-w-40 text-xs text-ink-3">Sans choix : bouton bleu, page à la couleur de l'espace membre.</p>}
        </div>
        <fieldset className="space-y-1"><legend className="text-xs text-ink-3">Côté du bouton</legend><div className="flex flex-wrap gap-4">
          {[['right', 'À droite'], ['left', 'À gauche']].map(([v, l]) => <label key={v} className="inline-flex min-h-6 items-center gap-2 text-sm text-ink-1"><input type="radio" name="cote-widget" checked={s.look.side === v} onChange={() => look('side', v)} className="accent-primary" />{l}</label>)}</div></fieldset>
        <label className="block text-xs text-ink-3">Titre<input value={s.look.title} onChange={e => look('title', e.target.value)} maxLength={80} placeholder="Nous contacter" className={`${INPUT} mt-1`} /></label>
        <label className="block text-xs text-ink-3">Message d'accueil<textarea value={s.look.intro} onChange={e => look('intro', e.target.value)} maxLength={300} rows={2} className={`${INPUT} mt-1`} /></label>
        <p className="text-xs text-ink-3">Un texte laissé vide reste celui de Datick, traduit dans la langue du visiteur. Le tien s'affiche tel que tu l'écris.</p>
        {keep}
      </div>
      <WidgetPreview look={s.look} calendarId={s.calendarId} button={button} states={[['form', 'Formulaire'], ...(s.chat ? [['talk', 'Chat']] : [])]} /></div> },
    { id: 'chat', title: 'Chat en direct', optional: true, done: !!saved.chat, hint: saved.chat ? (saved.enabled && WHY[saved.offer?.why]) || 'Proposé sur ton site' : 'Répondre tout de suite à un visiteur', body: <div className={s.chat ? HALVES : ''}>
      <div className="space-y-3">
        <label className="flex items-start gap-2 text-sm text-ink-1">
          <input type="checkbox" checked={!!s.chat} onChange={e => set('chat', e.target.checked)} className="mt-1 shrink-0 accent-primary" />
          <span>Proposer le chat en direct quand quelqu'un de l'équipe est « Disponible » (sinon, le formulaire)</span>
        </label>
        {s.chat && <>
          <label className="block text-xs text-ink-3">Horaires du chat
            <select value={s.calendarId || ''} onChange={e => set('calendarId', Number(e.target.value) || null)} className={`${INPUT} mt-1`}><option value="">À toute heure</option>{calendars.map(c => <option key={c.id} value={c.id} translate="no">{c.name}</option>)}</select>
          </label>
          {saved.offer?.next && saved.calendarId === s.calendarId && <p className="text-xs text-ink-3">{`Prochaine ouverture : ${fmtDate(saved.offer.next)}`}</p>}
          {!calendars.length && <p className="text-xs text-ink-3"><Link to="/reglages/horaires" className="text-primary-light underline">Créer un calendrier d'horaires</Link></p>}
          <label className="block text-xs text-ink-3">Message quand le chat est fermé<textarea value={s.look.away} onChange={e => look('away', e.target.value)} maxLength={500} rows={3} placeholder="Personne n'est disponible pour discuter : laisse-nous un message." className={`${INPUT} mt-1`} /></label>
          <p className="text-xs text-ink-3">Le visiteur passe alors au formulaire, avec ce qu'il a déjà écrit. La prochaine ouverture est ajoutée à ton message.</p>
          <label className="block text-xs text-ink-3">Conversation retrouvée par le visiteur pendant
            <select value={s.keepHours || 24} onChange={e => set('keepHours', Number(e.target.value))} className={`${INPUT} mt-1`}>{KEEP.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <p className="text-xs text-ink-3">D'une page à l'autre de ton site, et jusqu'à ce qu'il choisisse « Terminer ». Sur un ordinateur partagé, il peut la limiter à son onglet.</p>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs"><Link to="/chats" className="text-primary-light underline">Voir les chats en cours</Link><Link to="/reglages/notifications?partie=chat_waiting" className="text-primary-light underline">Choisir qui est prévenu</Link></p>
        </>}
        {keep}
      </div>
      {s.chat && <WidgetPreview look={s.look} calendarId={s.calendarId} button={button} states={[['talk', 'Conversation'], ['chat', 'Avant d\'écrire'], ['away', 'Chat fermé']]} />}</div> },
    { id: 'arbre', title: 'Guider avant le formulaire', optional: true, body: saved.enabled && s.token ? <WidgetBotEditor /> : <p className="text-xs text-ink-3">À régler une fois le widget en service.</p> },
  ];
  return (
    <OneConnection id="widget" integrations={integrations}>
      {theirs && (
        <section role="alert" aria-label="Changé entre-temps" className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/6 p-4 text-sm">
          <p className="font-semibold text-ink-1">Le widget a été modifié entre-temps</p>
          <p className="text-xs text-ink-2">{theirs.by && <><span translate="no">{theirs.by}</span>{' · '}</>}{theirs.at && <><time>{fmtDate(theirs.at)}</time>{' · '}</>}<span>Rien n'a été enregistré.</span></p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => apply(theirs.current)} className={SECONDARY}>Reprendre les réglages actuels</button>
            <button type="button" onClick={() => save(theirs.enabled, theirs.current)} disabled={busy} className={SECONDARY}>Garder les miens</button>
          </div>
        </section>
      )}
      <Steps steps={steps} label="Brancher le widget" />
      <p className="text-xs text-ink-3">Le demandeur indique son adresse e-mail ; il reçoit une confirmation et les réponses par e-mail, et suit son ticket dans l'espace membre. Anti-spam : champ piège, délai minimal de saisie, 5 envois par heure et par adresse IP, 3 par adresse e-mail, et la limite de tickets par jour de l'espace.</p>
    </OneConnection>
  );
}
