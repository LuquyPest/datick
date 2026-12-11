import React, { useEffect, useState } from 'react';
import api from '../api';
import toast from 'react-hot-toast';
import { SKINS, SKIN_LABELS, readSkin, applySkin } from '../ui/skin';
import { updateDisplayPrefs, useDisplayPrefs } from '../utils/displayPrefs';
import { fmtDate, fmtDay, browserTimeZone } from '../utils/format';

// v12 (ROADMAP 3.6): time zone, date order and clock of the account
const ZONES = (() => { try { return Intl.supportedValuesOf('timeZone'); } catch { return []; } })();
const FORMATS = [['auto', 'Celui de la langue'], ['dmy', 'Jour / mois / année'], ['mdy', 'Mois / jour / année'], ['ymd', 'Année-mois-jour']];
const CLOCKS = [['auto', 'Celle de la langue'], ['24h', '24 heures'], ['12h', '12 heures (AM / PM)']];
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
      {d.panels && Object.keys(d.panels).length > 0 && (
        <button type="button" onClick={() => save({ panels: { ticketSide: 288, ticketList: 46 } })} className="text-xs text-ink-3 hover:text-ink-1 underline">Largeur des panneaux par défaut</button>
      )}
      <p className="text-[11px] text-ink-4">Ces réglages, le thème, les sections ouvertes du menu et la largeur des panneaux suivent ton compte sur tous tes appareils.</p>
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
      <DatePrefs />
    </div>
  );
}
