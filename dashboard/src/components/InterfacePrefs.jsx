import React, { useEffect, useState } from 'react';
import api from '../api';
import toast from 'react-hot-toast';
import { SKINS, SKIN_LABELS, readSkin, applySkin } from '../ui/skin';
import { updateDisplayPrefs, useDisplayPrefs } from '../utils/displayPrefs';
import MessageColorsPicker from './MessageColorsPicker';
import { fmtDate, fmtDay, browserTimeZone } from '../utils/format';

// v12 (ROADMAP 3.6): time zone, date order and clock of the account
const ZONES = (() => { try { return Intl.supportedValuesOf('timeZone'); } catch { return []; } })();
const FORMATS = [['auto', 'Celui de la langue'], ['dmy', 'Jour / mois / année'], ['mdy', 'Mois / jour / année'], ['ymd', 'Année-mois-jour']];
const CLOCKS = [['auto', 'Celle de la langue'], ['24h', '24 heures'], ['12h', '12 heures (AM / PM)']];
const SIDE_WIDTHS = [[240, 'Étroit'], [288, 'Normal'], [400, 'Large'], [560, 'Très large']];
const LIST_WIDTHS = [[30, 'Étroite'], [46, 'Normale'], [60, 'Large']];
const nearest = (list, v) => list.reduce((a, b) => Math.abs(b[0] - v) < Math.abs(a[0] - v) ? b : a)[0];
const FIELD = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';

function DatePrefs() {
  const d = useDisplayPrefs();
  const save = patch => updateDisplayPrefs(patch, { delay: 0 }).catch(err => toast.error(err.response?.data?.error || 'Erreur'));
  const zone = d.timeZone || '';
  return (
    <div className="space-y-2.5">
      <span className="text-sm font-medium text-ink-1">Dates et heures</span>
      <div className="grid sm:grid-cols-3 gap-3">
        <label className="text-xs text-ink-3 flex flex-col gap-1">Fuseau horaire
          <select value={zone} onChange={e => save({ timeZone: e.target.value || null })} className={FIELD}>
            <option value="">{`Celui de l'appareil (${browserTimeZone()})`}</option>
            {ZONES.map(z => <option key={z} value={z}>{z}</option>)}
          </select>
        </label>
        <label className="text-xs text-ink-3 flex flex-col gap-1">Format des dates
          <select value={d.dateFormat || 'auto'} onChange={e => save({ dateFormat: e.target.value })} className={FIELD}>
            {FORMATS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="text-xs text-ink-3 flex flex-col gap-1">Heure
          <select value={d.clock || 'auto'} onChange={e => save({ clock: e.target.value })} className={FIELD}>
            {CLOCKS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
      </div>
      <p className="text-xs text-ink-4" role="status">Aperçu : <span translate="no">{`${fmtDate(new Date())} · ${fmtDay(new Date(), { dateStyle: 'long' })}`}</span></p>
      {/* v12 (ROADMAP 3.8, WCAG 2.5.7): the widths set by dragging a bar, also chosen here without dragging */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="text-xs text-ink-3 flex flex-col gap-1">Panneau d'informations du ticket
          <select value={nearest(SIDE_WIDTHS, d.panels?.ticketSide ?? 288)} onChange={e => save({ panels: { ticketSide: Number(e.target.value) } })} className={FIELD}>
            {SIDE_WIDTHS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </label>
        <label className="text-xs text-ink-3 flex flex-col gap-1">Liste à côté d'un ticket (vue partagée)
          <select value={nearest(LIST_WIDTHS, d.panels?.ticketList ?? 46)} onChange={e => save({ panels: { ticketList: Number(e.target.value) } })} className={FIELD}>
            {LIST_WIDTHS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
        </label>
      </div>
      <p className="text-[11px] text-ink-4">Ces réglages, le thème, les sections ouvertes du menu et la largeur des panneaux suivent ton compte sur tous tes appareils. Les panneaux se règlent aussi en faisant glisser la barre qui les sépare, ou avec les flèches du clavier sur cette barre.</p>
    </div>
  );
}

// v12 (ROADMAP 3.8, WCAG 2.1.4): the shortcuts made of one key can be turned off (voice control,
// a key pressed by mistake); Ctrl / ⌘ shortcuts, arrows, Enter and Escape stay
function SingleKeys() {
  const d = useDisplayPrefs();
  const on = d.singleKeys !== false;
  return (
    <label className="flex items-start gap-3 cursor-pointer">
      <input type="checkbox" checked={on} onChange={() => updateDisplayPrefs({ singleKeys: !on }, { delay: 0 }).catch(err => toast.error(err.response?.data?.error || 'Erreur'))} className="mt-0.5" />
      <span>
        <span className="block text-sm font-medium text-ink-1">Raccourcis à une touche</span>
        <span className="block text-xs text-ink-4">j, k, r, n, a, ?, « g » puis une lettre… Décoche si tu utilises la commande vocale ou si une touche part par erreur. Ctrl+K, les flèches, Entrée et Échap restent.</span>
      </span>
    </label>
  );
}

// v12.1: the colours of the messages of a ticket (the space may impose its own: they then win)
function MessageColors() {
  const d = useDisplayPrefs();
  return (
    <div className="space-y-2">
      <span className="block text-sm font-medium text-ink-1">Couleurs des messages</span>
      <span className="block text-xs text-ink-4">Dans la conversation d'un ticket. Si ton espace impose ses couleurs, ce sont les siennes qui s'affichent.</span>
      <MessageColorsPicker value={d.messageColors}
        onChange={v => updateDisplayPrefs({ messageColors: v }, { delay: 0 }).catch(err => toast.error(err.response?.data?.error || 'Erreur'))} />
    </div>
  );
}

// v12.2: the room around the messages and the panels of a ticket (compact: more on screen, handy
// with several windows side by side)
function Density() {
  const d = useDisplayPrefs();
  const value = d.density || 'comfortable';
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-ink-1">Densité de la fiche ticket</legend>
      <span className="block text-xs text-ink-4">Compacte : moins d'espace autour des messages et des propriétés, pratique avec plusieurs tickets côte à côte.</span>
      <div className="flex flex-wrap gap-4">
        {[['comfortable', 'Confortable'], ['compact', 'Compacte']].map(([k, label]) => (
          <label key={k} className="flex items-center gap-2 text-sm text-ink-2 cursor-pointer">
            <input type="radio" name="densite" checked={value === k}
              onChange={() => updateDisplayPrefs({ density: k }, { delay: 0 }).catch(err => toast.error(err.response?.data?.error || 'Erreur'))} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// v12.3: how replies are written, and the seconds left to call one back
function Writing() {
  const d = useDisplayPrefs();
  const save = patch => updateDisplayPrefs(patch, { delay: 0 }).catch(err => toast.error(err.response?.data?.error || 'Erreur'));
  return (
    <div className="space-y-2">
      <span className="block text-sm font-medium text-ink-1">Écriture des réponses</span>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="text-xs text-ink-3 flex flex-col gap-1">Zone de texte
          <select value={d.editor || 'visual'} onChange={e => save({ editor: e.target.value })} className={FIELD}>
            <option value="visual">Éditeur visuel (la mise en forme se voit)</option>
            <option value="markdown">Markdown (**gras**, - liste)</option>
          </select>
        </label>
        <label className="text-xs text-ink-3 flex flex-col gap-1">Délai pour annuler l'envoi
          <select value={d.undoSend ?? 5} onChange={e => save({ undoSend: Number(e.target.value) })} className={FIELD}>
            <option value={0}>Aucun : envoyer tout de suite</option>
            {[5, 10, 20, 30].map(n => <option key={n} value={n}>{`${n} secondes`}</option>)}
          </select>
        </label>
      </div>
    </div>
  );
}

// Interface preferences of the account (every browser): skin (classic / pro) and split view of
// the Tickets page
export default function InterfacePrefs() {
  const [skin, setSkin] = useState(readSkin);
  const [splitView, setSplitView] = useState(null);
  useEffect(() => { api.get('/profile/prefs').then(r => setSplitView(!!r.data.splitView)).catch(() => setSplitView(false)); }, []);

  const chooseSkin = async (next) => {
    if (next === skin) return;
    const previous = skin;
    setSkin(next);
    applySkin(next);
    try { await api.put('/profile/prefs', { uiSkin: next }); }
    catch (err) { setSkin(previous); applySkin(previous); toast.error(err.response?.data?.error || 'Erreur'); }
  };

  const toggle = async () => {
    const next = !splitView;
    setSplitView(next);
    try { await api.put('/profile/prefs', { splitView: next }); }
    catch (err) { setSplitView(!next); toast.error(err.response?.data?.error || 'Erreur'); }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-ink-1">Interface</span>
        <div role="radiogroup" aria-label="Interface" className="inline-flex rounded-lg border border-overlay/8 overflow-hidden">
          {SKINS.map(s => (
            <button key={s} type="button" role="radio" aria-checked={skin === s} onClick={() => chooseSkin(s)}
              className={`px-3 py-1.5 text-xs font-medium transition-colors ${skin === s ? 'bg-primary text-white' : 'text-ink-3 hover:text-ink-1 hover:bg-overlay/6'}`}>
              {SKIN_LABELS[s]}
            </button>
          ))}
        </div>
      </div>
      <label className="flex items-start gap-3 cursor-pointer">
        <input type="checkbox" checked={!!splitView} disabled={splitView === null} onChange={toggle} className="mt-0.5" />
        <span className="text-sm font-medium text-ink-1">Vue fractionnée des tickets</span>
      </label>
      <SingleKeys />
      <DatePrefs />
      <MessageColors />
      <Density />
      <Writing />
    </div>
  );
}
