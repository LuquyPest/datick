import React from 'react';
import EmailSettings from '../../components/EmailSettings';
import MessagingSettings from '../../components/MessagingSettings';
import TelephonySettings from '../../components/TelephonySettings';
import WidgetSettings from '../../components/WidgetSettings';
import ChatIntegrations from '../../components/ChatIntegrations';
import DevIntegrationsSettings from '../../components/DevIntegrationsSettings';
import MonitoringSettings from '../../components/MonitoringSettings';
import ExtensionsSettings from '../../components/ExtensionsSettings';
import { WEBHOOK_EVENTS } from '../../utils/webhookEvents';

const FIRST_EVENTS = ['ticket_open', 'ticket_close', 'ticket_claim'];
import WebhookDeliveries from '../../components/WebhookDeliveries';
import { StateBadge, Trouble, useIntegrations } from '../../components/Connections';
import { SECONDARY } from '../../components/RecordPage';
import { Section, Field, BASE, FeatureToggle } from './shared';

// v20.3: the state of the space's webhook above its settings
function WebhookState() {
  const x = useIntegrations().byId.webhook;
  return x ? <div className="space-y-3"><p><StateBadge state={x.state} /></p><Trouble x={x} /></div> : null;
}

// Réglages → page « integrations » (v11: split out of pages/Settings.jsx; the state stays in Settings)
export default function IntegrationsTab(props) {
  const show = part => !props.parts || props.parts.includes(part);
  const { user, cfg, panel, set } = props;
  return (
    <div {...panel('integrations')} className="space-y-5">
  {show('chat') && <Section title="Slack et Microsoft Teams">
    <ChatIntegrations />
  </Section>}
  {user?.role === 'fondateur' && show('dev') && <Section title="Jira, GitHub, GitLab et CRM"><DevIntegrationsSettings /></Section>}
  {show('supervision') && <Section title="Supervision : alertes entrantes"><MonitoringSettings /></Section>}
  {user?.role === 'fondateur' && show('extensions') && <Section title="Extensions"><ExtensionsSettings /></Section>}
  {/* Integrations */}
  {show('webhooks') && <Section title="Webhooks et API" description="Une adresse prévenue à chaque événement des tickets, et l'API publique de l'espace.">
    <WebhookState />
    <Field label="Webhook URL" hint="Facultatif — notifications externes sur les événements tickets">
      <input type="url" value={cfg.webhookUrl || ''} onChange={e => set('webhookUrl', e.target.value)}
        placeholder="https://discord.com/api/webhooks/…" className={BASE} />
    </Field>
    <Field label="Webhook Secret" hint="Optionnel — clé HMAC-SHA256 pour vérifier les signatures (min 16 caractères). Il ne revient jamais dans cette page.">
      <input type="password" value={cfg.webhookSecret || ''} onChange={e => set('webhookSecret', e.target.value || null)}
        placeholder={cfg.webhookSecretSet ? '•••••• (laisser vide pour garder)' : ''} autoComplete="off" className={BASE} />
    </Field>
    {cfg.webhookSecretSet && !cfg.webhookSecret && <button type="button" onClick={() => set('webhookSecretSet', false)} className={SECONDARY}>Retirer le secret</button>}
    <FeatureToggle
      label="Webhooks sortants"
      hint="Appels HTTP sur les événements tickets (ouverture, fermeture, claim…)"
      checked={cfg.webhooksEnabled} onChange={v => set('webhooksEnabled', v)}
    >
      <div className="space-y-1">
        <p className="text-xs text-ink-4 mb-1">Événements à notifier :</p>
        <p className="text-[11px] text-ink-4 mb-1">Aucune case cochée : ouverture, fermeture, prise en charge, note et priorité sont envoyées. L'action « Webhook » d'une règle est toujours envoyée.</p>
        {WEBHOOK_EVENTS.map(([group, events]) => (
          <fieldset key={group} className="pt-1">
            <legend className="text-[11px] font-semibold text-ink-3 mb-1">{group}</legend>
            <div className="grid sm:grid-cols-2 gap-x-4">
              {events.map(([evt, label]) => (
                <label key={evt} className="flex items-center gap-2 cursor-pointer min-w-0 min-h-7">
                  <input type="checkbox" checked={(cfg.webhookEvents || FIRST_EVENTS).includes(evt)} className="accent-primary shrink-0"
                    onChange={e => { const cur = cfg.webhookEvents || FIRST_EVENTS; set('webhookEvents', e.target.checked ? [...cur, evt] : cur.filter(x => x !== evt)); }} />
                  <span className="text-xs text-ink-2 min-w-0"><span>{label}</span> <span className="text-ink-4 font-mono text-[11px] break-all" translate="no">{evt}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
    </FeatureToggle>
    {user?.role === 'fondateur' && (
      <div className="space-y-1.5">
        <p className="text-xs font-semibold text-ink-2">Livraisons des webhooks</p>
        <p className="text-[11px] text-ink-4">Chaque appel au webhook de l'espace et à ceux des extensions, avec sa réponse. Sans réponse 2xx, il est renvoyé seul, de plus en plus espacé, pendant près de deux jours, avec le même identifiant (en-tête X-Datick-Delivery). Après 10 livraisons abandonnées d'affilée, le webhook de l'espace est coupé. Historique gardé 30 jours.</p>
        <WebhookDeliveries />
      </div>
    )}
    <FeatureToggle
      label="API publique"
      hint="Génère des clés d'API pour interagir avec le bot depuis des services externes"
      checked={cfg.apiKeysEnabled} onChange={v => set('apiKeysEnabled', v)}
    />
  </Section>}

  {show('email') && <Section title="Tickets par e-mail" description="Chaque e-mail reçu sur l'adresse du support ouvre un ticket ; les réponses du staff partent par e-mail. Enregistré à part (mots de passe chiffrés).">
    <EmailSettings />
  </Section>}

  {show('messaging') && <Section title="WhatsApp, Messenger, Instagram, Telegram et SMS" description="Un message envoyé à ton numéro, à ta page ou à ton bot ouvre un ticket ; les réponses de l'équipe repartent par le même canal. Enregistré à part (jetons chiffrés).">
    <MessagingSettings />
  </Section>}

  {show('telephonie') && <Section title="Téléphonie" description="Les appels de l'équipe dans Datick : qui appelle, ses tickets, le journal, et un ticket pour un appel manqué ou un message vocal.">
    <TelephonySettings />
  </Section>}

  {show('widget') && <Section title="Widget web" description="Un formulaire de ticket à intégrer sur ton site, sans compte Discord. Enregistré à part.">
    <WidgetSettings />
  </Section>}

    </div>
  );
}
