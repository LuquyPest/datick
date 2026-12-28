import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import PortalBranding, { SPACE_KEYS, cleanLinks } from '../../components/PortalBranding';
import PortalPreview from '../../components/PortalPreview';
import { PRIMARY } from '../../components/RecordPage';
import Switch from '../../components/Switch';
import ConfigReview from '../../components/ConfigReview';
import { setDirty } from './dirty';

// Réglages → Espace client → Accès et apparence (v20.1): who comes in, and the look, beside what the
// client sees. The same settings as before (Fonctions facultatives), saved by the same route.
const KEYS = ['memberPortalEnabled', 'portalEmailOpen', ...Object.values(SPACE_KEYS)];
const TEXTS = ['portalName', 'portalWelcome', 'portalTermsText', 'portalTermsUrl', 'portalPrivacyText', 'portalPrivacyUrl'];
const clean = cfg => Object.fromEntries(KEYS.map(k => [k, k === 'portalLinks' ? cleanLinks(cfg[k]) : k === 'memberPortalEnabled' ? cfg[k] === undefined || !!cfg[k] : k === 'portalEmailOpen' ? !!cfg[k]
  : TEXTS.includes(k) ? String(cfg[k] || '').trim() || null : cfg[k] || null]));

export default function PortalAccess() {
  const [cfg, setCfg] = useState(null);
  const [saved, setSaved] = useState(null);
  const [under, setUnder] = useState(null);
  const [busy, setBusy] = useState(false);
  const [conflicts, setConflicts] = useState(null);
  useEffect(() => {
    api.get('/config').then(r => { const c = clean(r.data); setCfg(c); setSaved(c); }).catch(() => setCfg(false));
    // The name and the icon of the space, shown when nothing else is given
    api.get('/portal-home/overview').then(r => setUnder({ spaceName: r.data.brand?.spaceName, icon: r.data.brand?.icon })).catch(() => {});
  }, []);
  const changed = cfg && saved ? KEYS.filter(k => JSON.stringify(clean(cfg)[k]) !== JSON.stringify(saved[k])) : [];
  const dirty = changed.length > 0;
  useEffect(() => { setDirty(dirty); return () => setDirty(false); }, [dirty]);
  const set = useCallback((k, v) => setCfg(c => ({ ...c, [k]: v })), []);
  if (cfg === null) return <Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" />;
  if (cfg === false) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  // only what changed, with the value shown: what someone else changed meanwhile is asked about, never replaced (v22.0)
  const send = async (from, state) => {
    const all = clean(state), keys = KEYS.filter(k => JSON.stringify(all[k]) !== JSON.stringify(from[k]));
    setBusy(true);
    try {
      if (keys.length) await api.patch('/config', { ...Object.fromEntries(keys.map(k => [k, all[k]])), expected: Object.fromEntries(keys.map(k => [k, from[k]])) });
      setCfg(all); setSaved(all); setConflicts(null); toast.success('Espace client enregistré');
    } catch (err) {
      const items = err.response?.status === 409 && err.response.data?.conflict?.items;
      if (items) setConflicts(items.map(c => ({ field: c.field, mine: all[c.field], theirs: c.current, by: c.by, at: c.at })));
      else toast.error(err.response?.data?.error || 'Erreur');
    }
    setBusy(false);
  };
  const save = () => send(saved, cfg);
  const resolve = picked => {
    const now = clean({ ...saved, ...Object.fromEntries(conflicts.map(c => [c.field, c.theirs])) }), next = { ...cfg, ...Object.fromEntries(conflicts.filter(c => picked[c.field] === 'theirs').map(c => [c.field, c.theirs])) };
    setSaved(now); setCfg(next); return send(now, next);
  };
  const plain = Object.fromEntries(Object.entries(SPACE_KEYS).map(([k, key]) => [k, cfg[key]]));
  const line = (k, label, hint, off) => (
    <div className="flex items-start gap-3">
      <div className="flex-1 min-w-0"><p id={`t-${k}`} className="text-sm font-medium text-ink-1">{label}</p><p id={`h-${k}`} className="text-xs text-ink-3">{hint}</p></div>
      <Switch checked={!!cfg[k]} onChange={v => set(k, v)} aria-labelledby={`t-${k}`} aria-describedby={`h-${k}`} disabled={off} className={off ? 'opacity-50' : ''} />
    </div>
  );
  return (
    <div className="grid gap-6 grid-cols-[minmax(0,1fr)] xl:grid-cols-[24rem_minmax(0,1fr)] items-start">
      <div className="min-w-0 space-y-5">
        <section aria-label="Accès" className="space-y-4 rounded-2xl border border-overlay/8 bg-surface-card p-4">
          <h2 className="text-sm font-semibold text-ink-1">Accès</h2>
          {line('memberPortalEnabled', 'Espace client ouvert', 'Les clients y suivent leurs tickets et y répondent, jamais les notes internes.')}
          {line('portalEmailOpen', 'Ouvert à tous par e-mail', 'Toute personne qui se connecte avec un lien reçu par e-mail peut ouvrir un ticket ici, sans compte Discord.', !cfg.memberPortalEnabled)}
        </section>
        <PortalBranding cfg={cfg} set={set} title="Apparence" />
        <div className="flex flex-wrap items-center gap-3 sticky bottom-0 bg-base py-3">
          <button type="button" onClick={save} disabled={busy || !dirty} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Enregistrer</button>
          <span role="status" className="text-xs text-amber-400">{dirty ? 'Modifications non enregistrées' : ''}</span>
        </div>
      </div>
      {conflicts && <ConfigReview conflicts={conflicts} busy={busy} onClose={() => setConflicts(null)} onResolve={resolve} />}
      <PortalPreview value={plain} under={under} note={cfg.memberPortalEnabled ? undefined : 'L\'espace client est fermé : personne ne voit cette page.'} />
    </div>
  );
}
