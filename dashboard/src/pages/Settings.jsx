import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Save, RefreshCw, Check, CircleDot, Undo2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import { useAuth } from '../App';
import { TABS, TabList } from './settings/shared';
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
import { setDirty } from './settings/dirty';
import { pageFields } from './settings/fields';
import { cleanLinks as cleanPortalLinks } from '../components/PortalBranding';

// only: one former tab as a page of Réglages; blocks (v12): the blocks [tab, part] a page of Réglages
// shows, from one or several former tabs. Both share this state and the one « Sauvegarder ».
const TAB_VIEWS = { general: GeneralTab, acces: AccesTab, tickets: TicketsTab, salons: SalonsTab, fonctions: FonctionsTab, horaires: HorairesTab, regles: ReglesTab, notifications: NotificationsTab, integrations: IntegrationsTab, sauvegarde: SauvegardeTab };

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

  const save = async () => {
    setSaving(true);
    try {
      const sn = v => (v === '' ? null : v || null);
      await api.patch('/config', {
        ticketPrefix:             cfg.ticketPrefix,
        welcomeMessage:           cfg.welcomeMessage || null,
        closeMessage:             cfg.closeMessage || null,
        botLanguage:              cfg.botLanguage || 'fr',
        staffLanguage:            cfg.staffLanguage || 'fr',
        require2fa:               cfg.require2fa || 'none',
        idleTimeoutMinutes:       cfg.idleTimeoutMinutes ?? 0,
        offlineReadingEnabled:    !!cfg.offlineReadingEnabled,
        idleTimeoutFounderMinutes: cfg.idleTimeoutFounderMinutes ?? 0,
        memberReopenDays:         cfg.memberReopenDays ?? 7,
        notifyMemberStage:        cfg.notifyMemberStage ? 1 : 0,
        ecoWatchEnabled:          cfg.ecoWatchEnabled ? 1 : 0,
        ecoWatchChannelId:        cfg.ecoWatchChannelId || null,
        memberPortalEnabled:      cfg.memberPortalEnabled === undefined || cfg.memberPortalEnabled ? 1 : 0,
        portalEmailOpen:          cfg.portalEmailOpen ? 1 : 0,
        portalLogo:               cfg.portalLogo || null,
        portalColor:              /^#[0-9a-fA-F]{6}$/.test(cfg.portalColor || '') ? cfg.portalColor : null,
        portalWelcome:            cfg.portalWelcome?.trim() || null,
        // v12 (ROADMAP 2.8): name, tab icon, links and legal texts of the portal
        portalName:               cfg.portalName?.trim() || null,
        portalFavicon:            cfg.portalFavicon || null,
        portalLinks:              cleanPortalLinks(cfg.portalLinks),
        portalTermsText:          cfg.portalTermsText?.trim() || null,
        portalTermsUrl:           cfg.portalTermsUrl?.trim() || null,
        portalPrivacyText:        cfg.portalPrivacyText?.trim() || null,
        portalPrivacyUrl:         cfg.portalPrivacyUrl?.trim() || null,
        lowRatingThreshold:       cfg.lowRatingThreshold ?? 2,
        ticketSubjects:           cfg.ticketSubjects || [],
        subjectSla:               cfg.subjectSla && typeof cfg.subjectSla === 'object' ? cfg.subjectSla : {},
        ticketTypesEnabled:       cfg.ticketTypesEnabled ? 1 : 0,
        resolutionEnabled:        cfg.resolutionEnabled ? 1 : 0,
        closeChildrenWithParent:  cfg.closeChildrenWithParent ? 1 : 0,
        secretMode:               ['off', 'warn', 'mask'].includes(cfg.secretMode) ? cfg.secretMode : 'warn',
        aiEnabled:                cfg.aiEnabled ? 1 : 0,
        aiTranslate:              cfg.aiTranslate ? 1 : 0,
        kbSemantic:               cfg.kbSemantic ? 1 : 0,
        aiInstructions:           cfg.aiInstructions?.trim() || null,
        priorityMatrixEnabled:    cfg.priorityMatrixEnabled ? 1 : 0,
        priorityMatrix:           Array.isArray(cfg.priorityMatrix) && cfg.priorityMatrix.length === 5 ? cfg.priorityMatrix : null,
        resolutionAutocloseDays:  Number.isInteger(cfg.resolutionAutocloseDays) ? cfg.resolutionAutocloseDays : 7,
        ticketTypeLabels:         { incident: cfg.ticketTypeLabels?.incident?.trim() || 'Incident', request: cfg.ticketTypeLabels?.request?.trim() || 'Demande' },
        // Only the subjects that still exist; « request » kept only on a sub-category (it overrides its category)
        subjectTypes:             Object.fromEntries(Object.entries(cfg.subjectTypes || {}).filter(([k, v]) => (cfg.ticketSubjects || []).includes(k) && (v === 'incident' || (v === 'request' && k.includes(' › '))))),
        maxTicketsPerDay:         cfg.maxTicketsPerDay,
        inactiveWarningHours:     cfg.inactiveWarningHours,
        inactiveHours:            cfg.inactiveHours,
        replyRateLimitSeconds:    cfg.replyRateLimitSeconds,
        ticketCategoryId:         sn(cfg.ticketCategoryId),
        waitingCategoryId:        sn(cfg.waitingCategoryId),
        inProgressCategoryId:     sn(cfg.inProgressCategoryId),
        ticketMode:               cfg.ticketMode || 'auto',
        threadParentChannelId:    sn(cfg.threadParentChannelId),
        supportRoleIds:           cfg.supportRoleIds || [],
        chiefRoleIds:             cfg.chiefRoleIds || [],
        supportGradeId:           cfg.supportGradeId || null,
        chiefGradeId:             cfg.chiefGradeId || null,
        closeLogChannelId:        sn(cfg.closeLogChannelId),
        claimLogChannelId:        sn(cfg.claimLogChannelId),
        moveLogChannelId:         sn(cfg.moveLogChannelId),
        addUserLogChannelId:      sn(cfg.addUserLogChannelId),
        removeUserLogChannelId:   sn(cfg.removeUserLogChannelId),
        weeklyReportChannelId:    sn(cfg.weeklyReportChannelId),
        monthlyReportChannelId:   sn(cfg.monthlyReportChannelId),
        spamAlertChannelId:       sn(cfg.spamAlertChannelId),
        escalationAlertChannelId: sn(cfg.escalationAlertChannelId),
        publicStatsChannelId:     sn(cfg.publicStatsChannelId),
        publicStatsTargetHours:   cfg.publicStatsTargetHours ?? 2,
        escalationAlertHours:     cfg.escalationAlertHours,
        escalationCloseHours:     cfg.escalationCloseHours,
        webhookUrl:               sn(cfg.webhookUrl),
        // v20.3: never sent back by the server. Typed: replaced; taken away: emptied; else left as it is
        ...(cfg.webhookSecret || !cfg.webhookSecretSet ? { webhookSecret: sn(cfg.webhookSecret) } : {}),
        intakeFormEnabled:        cfg.intakeFormEnabled ? 1 : 0,
        staffReminderEnabled:     cfg.staffReminderEnabled ? 1 : 0,
        staffReminderHours:       cfg.staffReminderHours ?? 4,
        userInactiveEnabled:      cfg.userInactiveEnabled ? 1 : 0,
        userInactiveWarnHours:    cfg.userInactiveWarnHours ?? 24,
        userInactiveCloseHours:   cfg.userInactiveCloseHours ?? 72,
        internalNotesEnabled:     cfg.internalNotesEnabled !== false ? 1 : 0,
        monthlyGoalsEnabled:      cfg.monthlyGoalsEnabled ? 1 : 0,
        leaderboardEnabled:       cfg.leaderboardEnabled !== false ? 1 : 0,
        webhooksEnabled:          cfg.webhooksEnabled ? 1 : 0,
        webhookEvents:            cfg.webhookEvents || ['ticket_open', 'ticket_close', 'ticket_claim'],
        apiKeysEnabled:           cfg.apiKeysEnabled ? 1 : 0,
      });
      toast.success('Configuration sauvegardée !');
      setUser(u => ({ ...u, ecoWatch: !!cfg.ecoWatchEnabled })); // menu entry
      const kept = { ...cfg, webhookSecret: null, webhookSecretSet: !!cfg.webhookSecret || !!cfg.webhookSecretSet };
      setCfg(kept); setSavedJson(JSON.stringify(kept));
      setHistoryKey(k => k + 1);
    } catch (err) {
      toast.error(err.response?.data?.error || 'Erreur lors de la sauvegarde');
    } finally {
      setSaving(false);
    }
  };


  const dirty = useMemo(() => !!cfg && savedJson !== null && JSON.stringify(cfg) !== savedJson, [cfg, savedJson]);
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

  if (loading) return <div className="p-6 text-ink-3">Chargement...</div>;
  if (!cfg) return <div className="p-6 text-red-400">Impossible de charger la configuration.</div>;

  // v11: each page is its own component; they share the state of Settings
  const scope = { user, setUser, cfg, setCfg, loading, setLoading, saving, setSaving, channels, setChannels, categories, setCategories, roles, setRoles, grades, setGrades, historyKey, setHistoryKey, discordLoading, setDL, params, setParams, discord, tabs, tab, panel, setTab, savedJson, setSavedJson, botIdentity, setBotIdentity, botNickname, setBotNickname, avatarPreview, setAvatarPreview, avatarDataUrl, setAvatarDataUrl, savingIdentity, setSavingIdentity, avatarInputRef, load, loadBotIdentity, set, handleAvatarFile, saveIdentity, save, dirty, only };
  // The tabs a page shows, in the order of its blocks, each with the parts it keeps (all when one block names none)
  const views = blocks ? [...new Map(blocks.map(([t]) => [t, null])).keys()].filter(t => tabs.some(x => x.id === t)).map(t => {
    const own = blocks.filter(([x]) => x === t);
    return [t, own.some(b => !b[1]) ? null : own.map(b => b[1])];
  }) : [[tab, null]];
  return (
    <div className={only ? 'space-y-5' : 'p-6 space-y-5 max-w-5xl'}>
      {!only && (
        <div className="flex items-start justify-between">
          <h1 className="text-xl font-bold text-ink-1">Paramètres</h1>
          <div className="flex items-center gap-2">
            {dirty && <span className="text-xs text-amber-300" role="status">Modifications non enregistrées</span>}
            <button onClick={load} className="p-2 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-surface transition-colors" title="Recharger" aria-label="Recharger"><RefreshCw size={16} /></button>
            <button onClick={save} disabled={saving} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary hover:bg-primary-light text-white text-sm font-medium transition-colors disabled:opacity-50">
              <Save size={15} />{saving ? 'Sauvegarde…' : 'Sauvegarder'}
            </button>
          </div>
        </div>
      )}

      {!only && <TabList tabs={tabs} current={tab} onChange={setTab} />}

      {views.map(([t, parts]) => {
        const View = TAB_VIEWS[t];
        return View ? <View key={t} {...scope} parts={parts} /> : null;
      })}

      {/* v12: the save bar says plainly whether all is saved; with changes to save it stays in view at the
          bottom of the page (only then: it would cover the end of the page for nothing) */}
      {only && (
        <div className={`${dirty ? 'sticky bottom-0 z-10 bg-surface/95 backdrop-blur' : ''} -mx-4 md:-mx-6 px-4 md:px-6 py-3 border-t border-overlay/8 flex flex-wrap items-center gap-3`}>
          <p role="status" className={`text-sm inline-flex items-center gap-2 ${dirty ? 'text-amber-400 font-medium' : 'text-ink-3'}`}>
            {dirty ? <CircleDot size={15} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
            {dirty ? 'Modifications non enregistrées' : 'Tout est enregistré'}
          </p>
          <div className="ml-auto flex items-center gap-2">
            {dirty && (
              <button type="button" onClick={load} className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-ink-2 border border-overlay/10 hover:bg-overlay/4">
                <Undo2 size={15} aria-hidden="true" />Annuler les modifications
              </button>
            )}
            <button type="button" onClick={save} disabled={saving || !dirty}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary hover:bg-primary-light text-white text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed">
              <Save size={15} aria-hidden="true" />{saving ? 'Sauvegarde…' : 'Sauvegarder'}
            </button>
          </div>
        </div>
      )}
      {only && <PageTools tab={name || only} fields={pageFields(blocks)} cfg={cfg} setCfg={setCfg} channels={channels} categories={categories} roles={roles} grades={grades} onRestored={load} historyKey={historyKey} />}
    </div>
  );
}
