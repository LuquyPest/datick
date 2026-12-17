import React, { useEffect, useState } from 'react';
import api from '../api';
import toast from 'react-hot-toast';
import { Section, FeatureToggle } from '../pages/settings/shared';

// Réglages → Tickets → Recherche par le sens (v12, utils/kbSemantic.js): the founder allows it for the space
export default function MeaningSettings({ cfg, set }) {
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get('/ai/search').then(r => setS(r.data)).catch(() => setS(null)); }, []);
  if (!s || !('available' in s)) return null;
  const refresh = async () => {
    setBusy(true);
    try { const { data } = await api.post('/ai/search/refresh', {}, { timeout: 300000 }); setS(data); toast.success('Articles à jour'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  return (
    <Section title="Recherche par le sens" description="Trouver un article de la base de connaissances même quand la question n'emploie pas les mêmes mots.">
      {!s.available && !cfg.kbSemantic ? <p className="text-sm text-ink-3">Aucun service de recherche par le sens n'est réglé. Le propriétaire de l'instance le choisit dans Instance → Santé.</p> : (
        <>
          <p className="text-xs text-ink-3">Partent chez le service ci-dessous : les articles publiés, les recherches de l'équipe dans la base, le sujet et le premier message des tickets qu'elle ouvre, sans les secrets, les adresses e-mail ni les numéros de téléphone. Jamais un ticket confidentiel, ni un article réservé à une équipe ou à des grades.</p>
          {s.available && <p className="text-xs text-ink-3"><span>Service</span> : <span translate="no" className="text-ink-1">{s.host} · {s.model}</span><span className="block">{`${s.used} recherche(s) aujourd'hui, ${s.limit} au plus`}</span></p>}
          <FeatureToggle label="Autoriser la recherche par le sens" checked={!!cfg.kbSemantic} onChange={v => set('kbSemantic', v)}>
            {s.available && (
              <div className="text-xs text-ink-3 space-y-2">
                {s.enabled
                  ? <p>{`${s.indexed} article(s) prêt(s) sur ${s.total}`} <button type="button" onClick={refresh} disabled={busy} className="ml-2 px-2.5 py-1 rounded-lg border border-overlay/8 text-ink-2 hover:text-ink-1 disabled:opacity-50">Mettre à jour maintenant</button></p>
                  : <p>Les articles sont préparés dans les dix minutes après l'enregistrement.</p>}
              </div>
            )}
          </FeatureToggle>
        </>
      )}
    </Section>
  );
}
