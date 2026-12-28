import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Archive, Inbox, Loader2, Paperclip, Server } from 'lucide-react';
import api from '../../api';
import RetentionSettings from '../../components/RetentionSettings';
import { PRIMARY } from '../../components/RecordPage';
import { FIELD } from '../../components/planning/shared';
import useLeaveGuard from '../../hooks/useLeaveGuard';
import { ask } from '../../utils/ask';
import { size } from '../../utils/dataHealth';

// How long everything is kept, in one place (v23.5): what the space sets, each with what it would do before it
// is saved, then what is the same for every space, read only, with who sets it
const Card = ({ id, icon: Icon, title, hint, children }) => (
  <section aria-labelledby={id} className="space-y-3 rounded-2xl border border-overlay/8 bg-surface-card p-4">
    <div><h2 id={id} className="flex items-center gap-2 text-sm font-semibold text-ink-1"><Icon size={16} className="shrink-0 text-primary-light" aria-hidden="true" />{title}</h2>{hint && <p className="mt-0.5 text-xs text-ink-3">{hint}</p>}</div>
    {children}
  </section>
);

// One duration: value, its effect today, saved with what the page showed
function Duration({ label, unit, max, saved, param, effect, send, warn }) {
  const [v, setV] = useState(String(saved)), [look, setLook] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => setV(String(saved)), [saved]);
  const ok = /^\d{1,4}$/.test(v) && Number(v) <= max, dirty = v !== String(saved);
  useLeaveGuard(dirty);
  useEffect(() => {
    setLook(null);
    if (!ok) return undefined;
    let on = true;
    const t = setTimeout(() => api.get('/privacy/keeping/preview', { params: { [param]: v } }).then(r => on && setLook(r.data)).catch(() => on && setLook(false)), 300);
    return () => { on = false; clearTimeout(t); };
  }, [v, ok, param, saved]);
  const save = async () => {
    if (Number(v) && look && warn(look) && !await ask(warn(look), 'Enregistrer')) return;
    setBusy(true); await send(Number(v)); setBusy(false);
  };
  return (
    <div className="space-y-2 text-xs">
      <label className="flex flex-wrap items-center gap-2 text-ink-2"><span>{label}</span><input type="number" min={0} max={max} value={v} onChange={e => setV(e.target.value)} className={`${FIELD} w-20`} /><span>{unit}</span></label>
      <p role="status" className="min-h-4 text-ink-3">{!ok ? <span className="text-red-400">{`Entre 0 et ${max}`}</span> : Number(v) === 0 ? 'Rien n\'est retiré.' : look === null ? 'Calcul en cours…' : look === false ? 'Aperçu indisponible.' : <><span className={effect(look).n ? 'text-amber-400' : ''}>{effect(look).text}</span>{dirty && <>{' '}<span>Rien ne change avant l'enregistrement.</span></>}</>}</p>
      <button type="button" onClick={save} disabled={busy || !ok || !dirty || (Number(v) > 0 && !look)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Enregistrer</button>
    </div>
  );
}

const INSTANCE = { transcriptDays: 'Transcripts des tickets', auditLogDays: 'Journal de l\'espace', loginLogsDays: 'Connexions au dashboard, avec leur adresse IP', errorLogsDays: 'Journal des erreurs', sessionsDays: 'Suivi des sessions', instanceAuditDays: 'Journal de l\'instance' };
const FIXED = { calls: 'Journal des appels', deliveries: 'Appels de webhook et messages envoyés, déjà traités', closedLinks: 'Raison d\'un lien qui ne marche plus', ruleRuns: 'Passages des règles automatiques' };
const Rows = ({ list, words }) => (
  <dl className="divide-y divide-overlay/5">
    {list.map(x => <div key={x.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2 text-xs"><dt className="min-w-0 text-ink-2">{words[x.id] || x.id}</dt><dd className="font-medium text-ink-1 tabular-nums">{x.days ? `${x.days} jours` : 'Sans limite'}</dd></div>)}
  </dl>
);

export default function Keeping() {
  const [d, setD] = useState(null);
  const load = useCallback(() => api.get('/privacy/keeping').then(r => setD(r.data?.files ? r.data : false)).catch(() => setD(false)), []);
  useEffect(() => { load(); }, [load]);
  const send = async (call, said) => {
    try { await call(); toast.success(said); } catch (err) {
      toast.error(err.response?.data?.conflict ? 'Cette durée a été changée entre-temps : la page montre celle de maintenant' : err.response?.data?.error || 'Erreur');
      if (!err.response?.data?.conflict) return;
    }
    await load();
  };
  const wait = <p role="status" className="min-h-24 text-xs text-ink-3">Chargement…</p>;
  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-3">Combien de temps chaque chose est gardée. Ce que tu règles ici s'applique la nuit, à cet espace seulement.</p>
      {d === false && <p role="alert" className="text-sm text-ink-3">Certaines durées sont indisponibles pour l'instant.</p>}
      <Card id="garder-tickets" icon={Archive} title="Tickets fermés : rétention et archives" hint="Garder, rendre anonymes ou supprimer les tickets fermés, et quand les sortir de la liste."><div className="min-h-48"><RetentionSettings /></div></Card>
      {d !== false && <>
        <Card id="garder-fichiers" icon={Paperclip} title="Pièces jointes" hint="Les fichiers reçus et envoyés dans les tickets. Le reste du ticket n'est pas touché.">
          {!d ? wait : <Duration label="Supprimer les fichiers des tickets fermés depuis plus de" unit="jours (0 : jamais)" max={3650} saved={d.files.days} param="files"
            effect={x => ({ n: x.files, text: `${x.files} fichier(s) concerné(s) aujourd'hui (${size(x.bytes)}).` })} warn={x => (x.files ? `${x.files} fichier(s) seront supprimés cette nuit. Continuer ?` : '')}
            send={days => send(() => api.put('/privacy/files', { days, expected: d.files.days }), 'Conservation enregistrée')} />}
        </Card>
        <Card id="garder-demandes" icon={Inbox} title="Demandes sur les données personnelles" hint="Une fois la demande terminée, le nom et les textes s'en vont ; les dates et la nature restent. Après un effacement, c'est tout de suite.">
          {!d ? wait : <Duration label="Retirer le nom et les textes après" unit="mois (0 : jamais)" max={240} saved={d.requests.months} param="requests"
            effect={x => ({ n: x.requests, text: `${x.requests} demande(s) concernée(s) aujourd'hui.` })} warn={x => (x.requests ? `Le nom et les textes de ${x.requests} demande(s) seront retirés cette nuit. Continuer ?` : '')}
            send={keepMonths => send(() => api.put('/privacy/settings', { keepMonths, expected: { keepMonths: d.requests.months } }), 'Conservation enregistrée')} />}
        </Card>
        <Card id="garder-instance" icon={Server} title="Réglées pour toute l'instance" hint="Seul le propriétaire de l'instance peut les changer, dans la configuration du serveur. Elles valent pour tous les espaces.">{!d ? wait : <Rows list={d.instance} words={INSTANCE} />}</Card>
        <Card id="garder-fixes" icon={Server} title="Fixes" hint="Les mêmes partout, elles ne se règlent pas.">{!d ? wait : <Rows list={d.fixed} words={FIXED} />}</Card>
      </>}
    </div>
  );
}
