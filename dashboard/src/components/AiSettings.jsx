import React, { useEffect, useState } from 'react';
import api from '../api';
import { Section, Field, FeatureToggle } from '../pages/settings/shared';

// Réglages → Tickets → Aide par IA (v12, utils/aiAssist.js): the founder allows it for the space
export default function AiSettings({ cfg, set }) {
  const [ai, setAi] = useState(null);
  useEffect(() => { api.get('/ai').then(r => setAi(r.data)).catch(() => setAi(null)); }, []);
  if (!ai || !('available' in ai)) return null;
  return (
    <Section title="Aide par IA" description="Résumer un ticket, proposer une réponse, corriger ou traduire un texte, à la demande de l'équipe.">
      {!ai.available && !cfg.aiEnabled ? <p className="text-sm text-ink-3">Aucun fournisseur d'IA n'est réglé. Le propriétaire de l'instance le choisit dans Instance → Santé.</p> : (
        <>
        <p className="text-xs text-ink-3">Les messages du ticket partent chez le fournisseur ci-dessous, sans les secrets, les adresses e-mail, les numéros de téléphone ni le nom du demandeur. Un ticket confidentiel n'est jamais envoyé. Rien n'est envoyé au demandeur sans relecture.</p>
        <FeatureToggle label="Autoriser l'aide par IA"
          checked={!!cfg.aiEnabled} onChange={v => set('aiEnabled', v)}>
          {ai.available && <p className="text-xs text-ink-3 mb-3"><span>Fournisseur</span> : <span translate="no" className="text-ink-1">{ai.host} · {ai.model}</span><span className="block">{`${ai.used} demande(s) aujourd'hui, ${ai.limit} au plus`}</span></p>}
          <Field label="Consignes de rédaction (facultatif)" hint="Ajoutées à chaque réponse proposée ou corrigée : ton, vouvoiement, formules de l'équipe.">
            <textarea value={cfg.aiInstructions || ''} onChange={e => set('aiInstructions', e.target.value)} rows={3} maxLength={1000} placeholder="Vouvoie le demandeur. Termine par « L'équipe support »."
              className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary" />
          </Field>
        </FeatureToggle>
        </>
      )}
    </Section>
  );
}
