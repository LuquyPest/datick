import React from 'react';
import { BarChart3, BellRing, FileClock, ScrollText } from 'lucide-react';
import PublicStats from '../../components/PublicStats';
import { Section, Field, NumberInput, ChannelPicker } from './shared';
import { value } from '../../settings/words';

const LOGS = ['closeLogChannelId', 'claimLogChannelId', 'moveLogChannelId', 'addUserLogChannelId', 'removeUserLogChannelId'];

// Réglages → page « salons » (v11: split out of pages/Settings.jsx; the state stays in Settings)
export default function SalonsTab(props) {
  const show = part => !props.parts || props.parts.includes(part);
  const { cfg, channels, discordLoading, panel, savedJson, set, dirty, ctx } = props;
  const at = k => (discordLoading && cfg[k] ? '…' : value(k, cfg[k], ctx));
  const logs = LOGS.filter(k => cfg[k]).length;
  return (
    <div {...panel('salons')} className="space-y-5">
  {/* Log channels */}
  {show('journaux') && (<Section id="journaux" icon={ScrollText} title="Salons de logs" fields={LOGS} summary={logs ? `${logs} journal(aux) sur 5 publié(s) sur Discord` : 'Rien n\'est publié sur Discord'}>
    <div className="space-y-3">
      {[
        ['closeLogChannelId',      'Fermeture de ticket'],
        ['claimLogChannelId',      'Claim'],
        ['moveLogChannelId',       'Déplacement'],
        ['addUserLogChannelId',    "Ajout d'utilisateur"],
        ['removeUserLogChannelId', "Retrait d'utilisateur"],
      ].map(([key, label]) => (
        <Field key={key} label={label}>
          <ChannelPicker value={cfg[key]} onChange={v => set(key, v)}
            channels={channels} loading={discordLoading} />
        </Field>
      ))}
    </div>
  </Section>)}

  {/* Automation channels */}
  {show('automatisation') && (<>
  <Section id="rapports" icon={FileClock} title="Rapports envoyés dans un salon" fields={['weeklyReportChannelId', 'monthlyReportChannelId']} summary={<><span>Chaque lundi :</span> <span>{at('weeklyReportChannelId')}</span>{' · '}<span>Chaque mois :</span> <span>{at('monthlyReportChannelId')}</span></>}>
    <div className="space-y-3">
      <Field label="Rapport hebdomadaire" hint="Envoyé chaque lundi à 9h — leaderboard staff de la semaine">
        <ChannelPicker value={cfg.weeklyReportChannelId} onChange={v => set('weeklyReportChannelId', v)}
          channels={channels} loading={discordLoading} />
      </Field>
      <Field label="Rapport mensuel (PDF)" hint="Envoyé le 1er de chaque mois à 9h — volume, délais, satisfaction, classement du staff">
        <ChannelPicker value={cfg.monthlyReportChannelId} onChange={v => set('monthlyReportChannelId', v)}
          channels={channels} loading={discordLoading} />
      </Field>
    </div>
  </Section>
  <Section id="alertes" icon={BellRing} title="Alertes envoyées dans un salon" fields={['spamAlertChannelId', 'escalationAlertChannelId']} summary={<><span>Spam :</span> <span>{at('spamAlertChannelId')}</span>{' · '}<span>Escalades :</span> <span>{at('escalationAlertChannelId')}</span></>}>
    <div className="space-y-3">
      <Field label="Alertes anti-spam" hint="Notifié quand un utilisateur dépasse la limite quotidienne">
        <ChannelPicker value={cfg.spamAlertChannelId} onChange={v => set('spamAlertChannelId', v)}
          channels={channels} loading={discordLoading} />
      </Field>
      <Field label="Alertes d'escalade" hint="Notifié quand un ticket urgent reste sans réponse staff. Sans choix, l'alerte part dans le salon des fermetures.">
        <ChannelPicker value={cfg.escalationAlertChannelId} onChange={v => set('escalationAlertChannelId', v)}
          channels={channels} loading={discordLoading} />
      </Field>
    </div>
  </Section>
  </>)}

  {show('stats') && (<Section id="stats" icon={BarChart3} title="Statistiques publiques" fields={['publicStatsChannelId', 'publicStatsTargetHours']} summary={cfg.publicStatsChannelId ? at('publicStatsChannelId') : 'Rien n\'est publié'} description="Un message dans un salon de ton choix, mis à jour toutes les heures : tickets résolus, temps de réponse et satisfaction sur 30 jours. Uniquement des chiffres : aucun nom ni sujet.">
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <Field label="Salon" hint="Laisse vide pour ne rien publier">
        <ChannelPicker value={cfg.publicStatsChannelId} onChange={v => set('publicStatsChannelId', v)}
          channels={channels} loading={discordLoading} />
      </Field>
      <Field label="Objectif de première réponse (heures)" hint="Le message indique la part des tickets ayant reçu une première réponse dans ce délai">
        <NumberInput min={1} max={168} value={cfg.publicStatsTargetHours ?? 2} onChange={v => set('publicStatsTargetHours', v)} />
      </Field>
    </div>
    <PublicStats channelId={cfg.publicStatsChannelId || null} savedChannelId={savedJson ? JSON.parse(savedJson).publicStatsChannelId || null : null} dirty={dirty} />
  </Section>)}
    </div>
  );
}
