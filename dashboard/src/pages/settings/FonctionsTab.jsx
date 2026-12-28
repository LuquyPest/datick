import React, { useEffect, useState } from 'react';
import { BellRing, Boxes, MonitorSmartphone, ServerCog, TicketPlus, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { useAuth } from '../../App';
import { Link } from 'react-router-dom';
import { Section, Field, NumberInput, ChannelPicker, FeatureToggle } from './shared';

// Which of these are on, without opening them
const On = ({ list }) => { const on = list.filter(x => x[1]); return on.length ? on.map(([l], i) => <React.Fragment key={l}>{i > 0 && ' · '}<span>{l}</span></React.Fragment>) : 'Tout est désactivé'; };

// Réglages → page « fonctions » (v11: split out of pages/Settings.jsx; the state stays in Settings)
// v15.1: the modules that can be turned off. Saved at once, not with the rest of the page: each has its own route
const MODULES = [
  ['problems', 'Problèmes', "La cause commune de plusieurs tickets, résolus ensemble. Les problèmes existants sont gardés quand la fonction est coupée."],
  ['changes', 'Changements', "Les interventions prévues, avec leur validation et leur calendrier. Les changements existants sont gardés quand la fonction est coupée."],
  ['assets', 'Parc', "Le matériel et les logiciels, reliés aux tickets. Les équipements existants sont gardés quand la fonction est coupée."],
];
function Modules() {
  const { user } = useAuth();
  const [on, setOn] = useState({});
  useEffect(() => { for (const [k] of MODULES) api.get(`/${k}/settings`).then(r => setOn(o => ({ ...o, [k]: !!r.data.enabled }))).catch(() => {}); }, []);
  if (user?.role !== 'fondateur') return null;
  const toggle = async (k, enabled) => {
    try { const r = await api.put(`/${k}/settings`, { enabled }); setOn(o => ({ ...o, [k]: !!r.data.enabled })); toast.success(enabled ? 'Fonction activée' : 'Fonction coupée'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  return (
    <Section id="modules" icon={Boxes} title="Modules" summary={Object.keys(on).length ? <On list={MODULES.map(([k, l]) => [l, on[k]])} /> : '…'} description="Appliqué tout de suite, sans enregistrer la page.">
      {MODULES.filter(([k]) => k in on).map(([k, label, hint]) => <FeatureToggle key={k} label={label} hint={hint} checked={on[k]} onChange={v => toggle(k, v)} />)}
    </Section>
  );
}

export default function FonctionsTab(props) {
  const { cfg, channels, discordLoading, discord, panel, set } = props;
  return (
    <div {...panel('fonctions')} className="space-y-5">
  <Section id="ouverture" icon={TicketPlus} title="À l'ouverture et pendant le ticket" fields={['intakeFormEnabled', 'notifyMemberStage']} summary={<On list={[['Formulaires d\'intake', cfg.intakeFormEnabled], ['Prévenir le membre des changements de statut', cfg.notifyMemberStage]]} />}>
    <FeatureToggle
      label="Formulaires d'intake"
      hint="Affiche un questionnaire configurable avant l'ouverture du ticket"
      checked={cfg.intakeFormEnabled} onChange={v => set('intakeFormEnabled', v)}
    />
    <FeatureToggle
      label="Prévenir le membre des changements de statut"
      hint="MP au membre quand son ticket passe en « En cours », « En attente » ou revient en « Ouvert »"
      checked={!!cfg.notifyMemberStage} onChange={v => set('notifyMemberStage', v)}
    />
  </Section>
  <Section id="espace" icon={MonitorSmartphone} title="Espace client" fields={['memberPortalEnabled', 'portalEmailOpen']} summary={<On list={[['Espace client', cfg.memberPortalEnabled === undefined || cfg.memberPortalEnabled], ['Ouvert à tous par e-mail', cfg.portalEmailOpen]]} />}>
    <FeatureToggle
      label="Espace client"
      hint={`Les membres se connectent avec Discord ou par un lien reçu par e-mail sur ${window.location.origin}/espace pour retrouver leurs tickets, leur statut et l'historique de leurs échanges (jamais les notes internes)`}
      checked={cfg.memberPortalEnabled === undefined || !!cfg.memberPortalEnabled} onChange={v => set('memberPortalEnabled', v)}
    >
      <label className="flex items-start gap-2 mb-3 text-sm text-ink-2">
        <input type="checkbox" checked={!!cfg.portalEmailOpen} onChange={e => set('portalEmailOpen', e.target.checked)} className="mt-1" />
        <span>
          Ouvert à tous par e-mail
          <span className="block text-xs text-ink-4">Toute personne qui se connecte avec un lien reçu par e-mail peut ouvrir un ticket ici, sans compte Discord. Ses messages lui arrivent par l'e-mail de l'instance (Instance → Santé).</span>
        </span>
      </label>
      <Link to="/reglages/apparence-clients" className="tap text-sm text-primary-light underline">Régler son apparence, avec l'aperçu à côté</Link>
    </FeatureToggle>
  </Section>
  <Section id="relances" icon={BellRing} title="Rappels et relances" fields={['staffReminderEnabled', 'staffReminderHours', 'userInactiveEnabled', 'userInactiveWarnHours', 'userInactiveCloseHours']} summary={<On list={[['Rappels staff automatiques', cfg.staffReminderEnabled], ['Fermeture par inactivité utilisateur', cfg.userInactiveEnabled]]} />}>
    <FeatureToggle
      label="Rappels staff automatiques"
      hint="DM au staff claimer si aucune réponse dans le délai configuré"
      checked={cfg.staffReminderEnabled} onChange={v => set('staffReminderEnabled', v)}
    >
      <div className="flex items-center gap-2">
        <label htmlFor="fonctionstab-1" className="text-xs text-ink-3">Délai (h)</label>
        <div><NumberInput id="fonctionstab-1" min={1} max={168} value={cfg.staffReminderHours ?? 4} onChange={v => set('staffReminderHours', v)} /></div>
      </div>
    </FeatureToggle>
    <FeatureToggle
      label="Fermeture par inactivité utilisateur"
      hint="Ferme le ticket si l'utilisateur ne répond pas après le staff"
      checked={cfg.userInactiveEnabled} onChange={v => set('userInactiveEnabled', v)}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="fonctionstab-2" className="text-xs text-ink-3 whitespace-nowrap">Avertissement (h)</label>
          <div><NumberInput id="fonctionstab-2" min={1} max={720} value={cfg.userInactiveWarnHours ?? 24} onChange={v => set('userInactiveWarnHours', v)} /></div>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="fonctionstab-3" className="text-xs text-ink-3 whitespace-nowrap">Fermeture (h)</label>
          <div><NumberInput id="fonctionstab-3" min={1} max={720} value={cfg.userInactiveCloseHours ?? 72} onChange={v => set('userInactiveCloseHours', v)} /></div>
        </div>
      </div>
    </FeatureToggle>
  </Section>
  <Section id="equipe" icon={Users} title="Pour l'équipe" fields={['internalNotesEnabled', 'monthlyGoalsEnabled', 'leaderboardEnabled']} summary={<On list={[['Notes internes staff', cfg.internalNotesEnabled === undefined || cfg.internalNotesEnabled], ['Objectifs mensuels', cfg.monthlyGoalsEnabled], ['Leaderboard dashboard', cfg.leaderboardEnabled === undefined || cfg.leaderboardEnabled]]} />}>
    <FeatureToggle
      label="Notes internes staff"
      hint="Permet au staff d'ajouter des notes privées (/note) invisibles à l'utilisateur"
      checked={cfg.internalNotesEnabled === undefined || !!cfg.internalNotesEnabled} onChange={v => set('internalNotesEnabled', v)}
    />
    <FeatureToggle
      label="Objectifs mensuels"
      hint="Objectif de 50 tickets traités par mois, avec barre de progression sur le dashboard"
      checked={cfg.monthlyGoalsEnabled} onChange={v => set('monthlyGoalsEnabled', v)}
    />
    <FeatureToggle
      label="Leaderboard dashboard"
      hint="Classement staff hebdomadaire / mensuel sur la page d'accueil"
      checked={cfg.leaderboardEnabled === undefined || !!cfg.leaderboardEnabled} onChange={v => set('leaderboardEnabled', v)}
    />
  </Section>
  {discord && (
  <Section id="ovh" icon={ServerCog} title="Veille des stocks OVH Eco" fields={['ecoWatchEnabled', 'ecoWatchChannelId']} summary={<On list={[['Activée', cfg.ecoWatchEnabled]]} />}>
      <FeatureToggle
        label="Veille des stocks OVH Eco"
        hint="Mentionne les membres sur Discord quand un serveur OVH Eco (Kimsufi, So you Start, Rise) qu'ils attendent est de nouveau en stock : commandes /dispo et /alerte sur le serveur, page « Veille OVH » du dashboard"
        checked={!!cfg.ecoWatchEnabled} onChange={v => set('ecoWatchEnabled', v)}
      >
        <Field label="Salon par défaut des alertes" hint="Utilisé quand l'auteur d'une alerte ne choisit pas de salon">
          <ChannelPicker value={cfg.ecoWatchChannelId} onChange={v => set('ecoWatchChannelId', v)} channels={channels} loading={discordLoading} />
        </Field>
      </FeatureToggle>
  </Section>
  )}
  <Modules />
    </div>
  );
}
