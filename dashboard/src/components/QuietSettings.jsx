import React, { useEffect, useState } from 'react';
import { Loader2, Mail, Moon } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { getLang } from '../i18n';
import { fmtDate } from '../utils/format';

// Do not disturb, the quiet hours of each day and the digest (v12, utils/notificationCenter.js)
const FIELD = 'bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary transition-colors';
const browserTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris'; } catch { return 'Europe/Paris'; } };
const pad = n => String(n).padStart(2, '0');
const localInput = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export default function QuietSettings({ onChange }) {
  const [s, setS] = useState(null);
  const [quiet, setQuiet] = useState(false);
  const [saving, setSaving] = useState(false);
  const [custom, setCustom] = useState('');

  useEffect(() => {
    api.get('/notifications/center/settings').then(({ data }) => {
      setS({ ...data.settings, timezone: data.settings.quietStart || data.settings.digest !== 'off' ? data.settings.timezone : browserTz() });
      setQuiet(data.quiet);
    }).catch(() => toast.error('Réglages indisponibles'));
  }, []);
  if (!s) return <div className="flex justify-center py-6"><Loader2 className="animate-spin text-ink-4" size={18} /></div>;

  const save = async (patch = {}) => {
    const next = { ...s, ...patch, lang: getLang() };
    setSaving(true);
    try {
      const { data } = await api.put('/notifications/center/settings', next);
      setS(data.settings); setQuiet(data.quiet); onChange?.();
      toast.success('Réglages enregistrés');
    } catch (err) { toast.error(err.response?.data?.error || 'Enregistrement impossible'); }
    finally { setSaving(false); }
  };
  const dndFor = hours => save({ dndUntil: new Date(Date.now() + hours * 3600 * 1000).toISOString() });
  const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d; };

  return (
    <div className="space-y-5">
      <section aria-labelledby="dnd-title" className="space-y-2.5">
        <h3 id="dnd-title" className="text-sm font-semibold text-ink-1 flex items-center gap-2"><Moon size={14} aria-hidden="true" /> Ne pas déranger</h3>
        <p className="text-xs text-ink-4">Pendant ce temps, rien ne t'interrompt : ni bulle, ni notification du navigateur, ni message privé Discord, ni SMS. Tout reste dans le centre ; les e-mails suivent ton profil.</p>
        <p className={`text-xs font-medium ${quiet ? 'text-amber-300' : 'text-ink-3'}`} role="status">
          {quiet ? (s.dndUntil && new Date(s.dndUntil) > new Date() ? `Activé jusqu'au ${fmtDate(s.dndUntil)}` : 'Activé (heures calmes)') : 'Désactivé'}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={saving} onClick={() => dndFor(1)} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/10 text-ink-2 hover:bg-overlay/6">1 heure</button>
          <button type="button" disabled={saving} onClick={() => dndFor(4)} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/10 text-ink-2 hover:bg-overlay/6">4 heures</button>
          <button type="button" disabled={saving} onClick={() => save({ dndUntil: tomorrow().toISOString() })} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/10 text-ink-2 hover:bg-overlay/6">Jusqu'à demain 8:00</button>
          {s.dndUntil && <button type="button" disabled={saving} onClick={() => save({ dndUntil: null })} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/10 text-ink-2 hover:bg-overlay/6">Reprendre maintenant</button>}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-ink-3 flex flex-col gap-1">Jusqu'au
            <input type="datetime-local" value={custom} min={localInput(new Date())} onChange={e => setCustom(e.target.value)} className={FIELD} />
          </label>
          <button type="button" disabled={saving || !custom} onClick={() => save({ dndUntil: new Date(custom).toISOString() })} className="px-3 py-2 rounded-lg text-xs bg-primary/15 text-primary-light border border-primary/30 disabled:opacity-50">Activer</button>
        </div>
      </section>

      <section aria-labelledby="quiet-title" className="space-y-2.5">
        <h3 id="quiet-title" className="text-sm font-semibold text-ink-1">Heures calmes, chaque jour</h3>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-ink-3 flex flex-col gap-1">De
            <input type="time" value={s.quietStart || ''} onChange={e => setS({ ...s, quietStart: e.target.value || null })} className={FIELD} />
          </label>
          <label className="text-xs text-ink-3 flex flex-col gap-1">À
            <input type="time" value={s.quietEnd || ''} onChange={e => setS({ ...s, quietEnd: e.target.value || null })} className={FIELD} />
          </label>
          <label className="text-xs text-ink-3 flex flex-col gap-1">Fuseau horaire
            <input value={s.timezone} onChange={e => setS({ ...s, timezone: e.target.value })} className={`${FIELD} w-48`} />
          </label>
          {(s.quietStart || s.quietEnd) && <button type="button" onClick={() => setS({ ...s, quietStart: null, quietEnd: null })} className="px-3 py-2 rounded-lg text-xs text-ink-3 hover:text-ink-1">Retirer</button>}
        </div>
      </section>

      <section aria-labelledby="digest-title" className="space-y-2.5">
        <h3 id="digest-title" className="text-sm font-semibold text-ink-1 flex items-center gap-2"><Mail size={14} aria-hidden="true" /> Résumé par e-mail</h3>
        <p className="text-xs text-ink-4">Ce qui est encore non lu, envoyé à l'adresse vérifiée de ton compte. Rien n'est envoyé quand tout est lu.</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-ink-3 flex flex-col gap-1">Fréquence
            <select value={s.digest} onChange={e => setS({ ...s, digest: e.target.value })} className={FIELD}>
              <option value="off">Jamais</option>
              <option value="daily">Chaque jour</option>
              <option value="weekly">Chaque lundi</option>
            </select>
          </label>
          {s.digest !== 'off' && (
            <label className="text-xs text-ink-3 flex flex-col gap-1">À
              <select value={s.digestHour} onChange={e => setS({ ...s, digestHour: Number(e.target.value) })} className={FIELD}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{`${pad(h)}:00`}</option>)}
              </select>
            </label>
          )}
        </div>
      </section>

      <button type="button" disabled={saving} onClick={() => save()} className="px-4 py-2 rounded-lg text-sm font-medium bg-primary text-white disabled:opacity-50">
        {saving ? 'Enregistrement…' : 'Enregistrer'}
      </button>
    </div>
  );
}
