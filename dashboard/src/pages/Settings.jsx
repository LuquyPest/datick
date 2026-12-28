import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Save, RefreshCw, Check, CircleDot, Undo2, ListChecks } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { useAuth } from '../App';
import { TABS, TabList, Folding } from './settings/shared';
import GeneralTab from './settings/GeneralTab';
import AccesTab from './settings/AccesTab';
import TicketsTab from './settings/TicketsTab';
import SalonsTab from './settings/SalonsTab';
import FonctionsTab from './settings/FonctionsTab';
import HorairesTab from './settings/HorairesTab';
import ReglesTab from './settings/ReglesTab';
import NotificationsTab from './settings/NotificationsTab';
import IntegrationsTab from './settings/IntegrationsTab';
import SauvegardeTab from './settings/SauvegardeTab';
import PageTools from './settings/PageTools';
import { isDirty, setDirty } from './settings/dirty';
import { pageFields } from './settings/fields';
import { changedKeys, expectedOf, sameValue, sendable, together } from '../settings/configValues';
import { waitingOf } from '../settings/attention';
import ConfigReview from '../components/ConfigReview';
import Waiting from '../components/Waiting';
import { LEAVE } from '../hooks/useLeaveGuard';
import { ask } from '../utils/ask';

// only: one former tab as a page of Réglages; blocks (v12): the blocks [tab, part] a page of Réglages
// shows, from one or several former tabs. Both share this state and the one « Sauvegarder ».
const TAB_VIEWS = { general: GeneralTab, acces: AccesTab, tickets: TicketsTab, salons: SalonsTab, fonctions: FonctionsTab, horaires: HorairesTab, regles: ReglesTab, notifications: NotificationsTab, integrations: IntegrationsTab, sauvegarde: SauvegardeTab };

// v22.0: the pages whose parts are read closed, one open at a time (settings/shared.jsx, Folding)
const FOLDED = new Set(['general', 'fonctions', 'sujets', 'tickets', 'cloture', 'salons', 'acces']);

export default function Settings({ only: onlyTab = null, blocks: pageBlocks = null, name = null }) {
  const blocks = pageBlocks || (onlyTab ? [[onlyTab]] : null);
  const only = blocks ? blocks[0][0] : null;
  const { user, setUser } = useAuth();
  const [cfg, setCfg]               = useState(null);
  const [loading, setLoading]       = useState(true);
  const [saving, setSaving]         = useState(false);
  const [channels, setChannels]     = useState([]);
  const [categories, setCategories] = useState([]);
  const [roles, setRoles]           = useState([]);
  const [grades, setGrades] = useState([]);
  const [historyKey, setHistoryKey] = useState(0);
  const [discordLoading, setDL]     = useState(true);
  const [params, setParams] = useSearchParams();
  // Without a linked Discord server, what only concerns Discord is hidden (channels, roles, bot)
  const discord = user?.discord !== false;
  const tabs = TABS.filter(t => discord || !t.discord);
  const tab = only && tabs.some(t => t.id === only) ? only : tabs.some(t => t.id === params.get('tab')) ? params.get('tab') : 'general';
  // A lone tab (only) is a plain section: no tab for it to be labelled by
  const panel = id => (only ? { id: `panel-${id}` } : { role: 'tabpanel', id: `panel-${id}`, 'aria-labelledby': `tab-${id}` });
  const setTab = id => setParams(p => { const n = new URLSearchParams(p); n.set('tab', id); return n; }, { replace: true });
  const [savedJson, setSavedJson] = useState(null);
  const folded = FOLDED.has(name);
  // What deserves a look on this page; false when it could not be known. Waited for: nothing moves under the mouse
  const [attention, setAttention] = useState(null);
  const loadAttention = () => {
    if (!folded) return;
    const late = setTimeout(() => setAttention(a => a || false), 5000);
    api.get('/config/attention').then(r => setAttention(r.data.items || [])).catch(() => setAttention(false)).finally(() => clearTimeout(late));
  };

  // Bot identity (per-guild)
  const [botIdentity, setBotIdentity]       = useState(null);
  const [botNickname, setBotNickname]       = useState('');
  const [avatarPreview, setAvatarPreview]   = useState(null);
  const [avatarDataUrl, setAvatarDataUrl]   = useState(null);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const avatarInputRef = useRef(null);

  const load = () => {
    setLoading(true);
    api.get('/config').then(r => { setCfg(r.data); setSavedJson(JSON.stringify(r.data)); }).finally(() => setLoading(false));
  };

  const loadBotIdentity = () => {
    api.get('/config/bot-identity')
      .then(r => {
        setBotIdentity(r.data);
        setBotNickname(r.data.nickname || '');
        setAvatarPreview(r.data.avatarUrl);
        setAvatarDataUrl(null);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
    loadAttention();
    loadBotIdentity();
    Promise.all([
      api.get('/discord/channels').catch(() => ({ data: [] })),
      api.get('/discord/categories').catch(() => ({ data: [] })),
      api.get('/discord/roles').catch(() => ({ data: [] })),
      api.get('/grades').catch(() => ({ data: [] })),
    ]).then(([ch, cat, ro, gr]) => {
      setChannels(ch.data);
      setCategories(cat.data);
      setRoles(ro.data);
      setGrades(gr.data);
    }).finally(() => setDL(false));
  }, []);

  const set = (key, val) => setCfg(c => ({ ...c, [key]: val }));

  const handleAvatarFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { toast.error('Image trop lourde (max 2 Mo)'); return; }
    const reader = new FileReader();
    reader.onload = (ev) => {
      setAvatarPreview(ev.target.result);
      setAvatarDataUrl(ev.target.result);
    };
    reader.readAsDataURL(file);
  };

  const saveIdentity = async () => {
    setSavingIdentity(true);
    try {
      const body = {};
      const trimmed = botNickname.trim();
      if (trimmed !== (botIdentity?.nickname || '')) body.nickname = trimmed || null;
      if (avatarDataUrl) body.avatarDataUrl = avatarDataUrl;
      if (!Object.keys(body).length) { toast('Aucun changement.'); setSavingIdentity(false); return; }
      const { data } = await api.patch('/config/bot-identity', body);
      if (data.errors) {
        Object.values(data.errors).forEach(e => toast.error(e));
      } else {
        toast.success('Identité du bot mise à jour !');
        loadBotIdentity();
      }
    } catch (err) {
      const errs = err.response?.data?.errors;
      if (errs) Object.values(errs).forEach(e => toast.error(e));
      else toast.error(err.response?.data?.error || 'Erreur lors de la mise à jour');
    } finally {
      setSavingIdentity(false);
    }
  };

  // v22.0: only what changed is sent, each with the value shown; what someone else changed is never replaced
  // without a word (utils/configGuard.js)
  const saved = useMemo(() => (savedJson ? JSON.parse(savedJson) : null), [savedJson]);
  const keys = useMemo(() => (cfg && saved ? changedKeys(saved, cfg) : []), [cfg, saved]);
  const dirty = keys.length > 0;
  const latest = useRef(cfg);
  latest.current = cfg;
  const [review, setReview] = useState(null); // null | { conflicts? }
  const send = async (from, state) => {
    const list = changedKeys(from, state);
    if (!list.length) { setReview(null); toast('Rien à enregistrer.'); return; }
    setSaving(true);
    try {
      const all = sendable(state);
      const { data } = await api.patch('/config', { ...Object.fromEntries(list.map(k => [k, all[k]])), expected: expectedOf(from, list) });
      const fresh = data.config || { ...state, webhookSecret: null, webhookSecretSet: !!state.webhookSecret || !!state.webhookSecretSet };
      // What was typed while it was being saved stays to be saved
      const typed = Object.fromEntries(Object.entries(latest.current).filter(([k, v]) => !sameValue(v, state[k])));
      setCfg({ ...fresh, ...typed }); setSavedJson(JSON.stringify(fresh));
      setUser(u => ({ ...u, ecoWatch: !!fresh.ecoWatchEnabled })); // menu entry
      setHistoryKey(k => k + 1); setReview(null);
      toast.success('Configuration sauvegardée !');
      loadAttention();
    } catch (err) {
      const items = err.response?.status === 409 && err.response.data?.conflict?.items;
      if (items) { const all = sendable(state); setReview({ conflicts: items.map(c => ({ field: c.field, mine: all[c.field], theirs: c.current, secret: c.secret, by: c.by, at: c.at })) }); }
      else toast.error(err.response?.data?.error || 'Erreur lors de la sauvegarde');
    } finally { setSaving(false); }
  };
  const save = () => { document.activeElement?.blur?.(); setReview({}); };
  // One value kept for each setting in conflict: theirs becomes what the page shows, mine is sent knowing theirs
  const resolve = async picked => {
    let { data: now } = await api.get('/config').catch(() => ({ data: null }));
    if (!now) { toast.error('Erreur lors de la sauvegarde'); return; }
    const next = { ...cfg };
    for (const c of review.conflicts) {
      if (picked[c.field] !== 'theirs') continue;
      if (c.secret) { next.webhookSecret = null; next.webhookSecretSet = now.webhookSecretSet; } else next[c.field] = c.theirs;
    }
    // Compared with the values the person just read, not with newer ones they have not seen
    now = { ...saved, ...Object.fromEntries(review.conflicts.filter(c => !c.secret).map(c => [c.field, c.theirs])), ...(review.conflicts.some(c => c.secret) ? { webhookSecretRev: now.webhookSecretRev, webhookSecretSet: now.webhookSecretSet } : {}) };
    setCfg(next); setSavedJson(JSON.stringify(now));
    await send(now, next);
  };
  const undo = field => {
    const next = { ...cfg, ...Object.fromEntries(together(field).map(k => [k, saved[k]])) };
    setCfg(next);
    if (!changedKeys(saved, next).length) setReview(null);
  };

  // Leaving the page with unsaved changes asks first
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = e => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  // v11: Réglages shows « not saved » and asks before leaving the page
  useEffect(() => { setDirty(dirty); }, [dirty]);
  useEffect(() => () => setDirty(false), []);
  // v22.0: a link inside the page asks too
  const follow = useRef(false);
  const leave = e => {
    const a = e.target.closest?.('a[href]');
    if (!isDirty() || follow.current || !a || a.target === '_blank' || e.ctrlKey || e.metaKey || a.hasAttribute('download') || (a.host === window.location.host && a.pathname === window.location.pathname)) return;
    e.preventDefault(); e.stopPropagation();
    ask(LEAVE, 'Abandonner').then(yes => { if (yes) { follow.current = true; setDirty(false); a.click(); follow.current = false; } });
  };

  if (loading || (folded && attention === null)) return <div className="p-6 text-ink-3">Chargement...</div>;
  if (!cfg) return <div className="p-6 text-red-400">Impossible de charger la configuration.</div>;

  const here = (attention || []).filter(x => x.page === name), waiting = waitingOf(here), fields = pageFields(blocks);
  const ctx = { channels, categories, roles, grades, gone: here.filter(x => x.code === 'channel-gone').flatMap(x => x.fields) };
  // v11: each page is its own component; they share the state of Settings
  const scope = { user, setUser, cfg, setCfg, loading, setLoading, saving, setSaving, channels, setChannels, categories, setCategories, roles, setRoles, grades, setGrades, attention: here, historyKey, setHistoryKey, discordLoading, setDL, params, setParams, discord, tabs, tab, panel, setTab, savedJson, setSavedJson, botIdentity, setBotIdentity, botNickname, setBotNickname, avatarPreview, setAvatarPreview, avatarDataUrl, setAvatarDataUrl, savingIdentity, setSavingIdentity, avatarInputRef, load, loadBotIdentity, set, ctx, handleAvatarFile, saveIdentity, save, dirty, only };
  // The tabs a page shows, in the order of its blocks, each with the parts it keeps (all when one block names none)
  const views = blocks ? [...new Map(blocks.map(([t]) => [t, null])).keys()].filter(t => tabs.some(x => x.id === t)).map(t => {
    const own = blocks.filter(([x]) => x === t);
    return [t, own.some(b => !b[1]) ? null : own.map(b => b[1])];
  }) : [[tab, null]];
  return (
    <div onClickCapture={leave} className={only ? 'space-y-5' : 'p-6 space-y-5 max-w-5xl'}>
      {!only && (
        <div className="flex items-start justify-between">
          <h1 className="text-xl font-bold text-ink-1">Paramètres</h1>
          <div className="flex items-center gap-2">
            {dirty && <span className="text-xs text-amber-300" role="status">Modifications non enregistrées</span>}
            <button onClick={load} className="p-2 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-surface transition-colors" title="Recharger" aria-label="Recharger"><RefreshCw size={16} /></button>
            <button onClick={save} disabled={saving || !dirty} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary hover:bg-primary-light text-white text-sm font-medium transition-colors disabled:opacity-50">
              <Save size={15} />{saving ? 'Sauvegarde…' : 'Sauvegarder'}
            </button>
          </div>
        </div>
      )}

      {!only && <TabList tabs={tabs} current={tab} onChange={setTab} />}

      {folded && (attention === false ? <p role="status" className="text-sm text-ink-3">Vérification impossible pour l'instant.</p> : <Waiting items={waiting.list} words={waiting.words} calm="Rien à regarder sur cette page." />)}
      <Folding on={folded} changed={keys} attention={here}>
        {views.map(([t, parts]) => {
          const View = TAB_VIEWS[t];
          return View ? <View key={t} {...scope} parts={parts} /> : null;
        })}
      </Folding>
      {review && <ConfigReview key={review.conflicts ? 'choix' : 'resume'} conflicts={review.conflicts} busy={saving} ctx={ctx} onClose={() => setReview(null)} onUndo={undo} onSave={() => send(saved, cfg)} onResolve={resolve}
        changes={keys.map(k => ({ field: k, before: sendable(saved)[k], after: sendable(cfg)[k] }))} />}

      {/* v12: the save bar says plainly whether all is saved; with changes to save it stays in view at the
          bottom of the page (only then: it would cover the end of the page for nothing) */}
      {only && (fields.length > 0 || dirty) && (
        <div className={`${dirty ? 'sticky bottom-0 z-10 bg-surface/95 backdrop-blur' : ''} -mx-4 md:-mx-6 px-4 md:px-6 py-3 border-t border-overlay/8 flex flex-wrap items-center gap-3`}>
          <p role="status" className={`text-sm inline-flex items-center gap-2 ${dirty ? 'text-amber-400 font-medium' : 'text-ink-3'}`}>
            {dirty ? <CircleDot size={15} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
            {dirty ? `${keys.length} modification(s) non enregistrée(s)` : 'Tout est enregistré'}
          </p>
          <div className="ml-auto flex items-center gap-2">
            {dirty && (
              <button type="button" onClick={() => setCfg(saved)} disabled={saving} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-ink-2 border border-overlay/10 hover:bg-overlay/4">
                <Undo2 size={15} aria-hidden="true" />Annuler les modifications
              </button>
            )}
            <button type="button" onClick={save} disabled={saving || !dirty}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary hover:bg-primary-light text-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
              <ListChecks size={15} aria-hidden="true" />{saving ? 'Sauvegarde…' : 'Relire et enregistrer'}
            </button>
          </div>
        </div>
      )}
      {only && <PageTools tab={name || only} fields={fields} cfg={cfg} setCfg={setCfg} channels={channels} categories={categories} roles={roles} grades={grades} onRestored={() => { load(); loadAttention(); }} historyKey={historyKey} />}
    </div>
  );
}
