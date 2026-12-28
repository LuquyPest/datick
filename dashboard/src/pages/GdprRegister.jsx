import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../api';
import toast from 'react-hot-toast';
import Folds from '../components/Fold';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { fmtDate } from '../utils/format';
import { HOME } from './privacy/shared';

// Réglages → Données personnelles → Registre des traitements (v8, utils/processingRegister.js): generated from what
// is turned on in the space; the founder completes who is responsible, then downloads it. v23.5: read on the
// page, in French as in the file, with what is missing, what changed since the last download and who changed what
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';
const LABELS = [['controller', 'Responsable du traitement (organisme)'], ['address', 'Adresse'], ['dpo', 'Délégué à la protection des données (facultatif)'], ['contact', 'Contact pour l\'exercice des droits']];
const NAMES = { ...Object.fromEntries(LABELS), dpo: 'Délégué à la protection des données', notes: 'Notes' };
const MISSING = { controller: 'Le responsable du traitement', address: 'Son adresse', contact: 'Le contact pour exercer ses droits', retention: 'Une durée de conservation des tickets fermés' };
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const when = d => fmtDate(d, { dateStyle: 'medium', timeStyle: 'short' });

function Changes({ since }) {
  if (!since) return <p className="text-sm text-ink-3">Il n'a pas encore été téléchargé depuis la v23.5.</p>;
  const lines = [...since.activitiesAdded.map(x => ['Traitement ajouté', x]), ...since.activitiesGone.map(x => ['Traitement retiré', x]), ...since.recipientsAdded.map(x => ['Destinataire ajouté', x]), ...since.recipientsGone.map(x => ['Destinataire retiré', x]),
    ...since.keepChanged.map(x => ['Durée changée', x]), ...since.identityChanged.map(k => ['Complété', NAMES[k], true])];
  return (
    <div className="space-y-2 text-sm">
      <p className="text-ink-3">{`Dernier téléchargement le ${when(since.at)}.`}</p>
      {lines.length ? <ul className="space-y-1">{lines.map(([what, x, own], i) => <li key={i} className="wrap-anywhere"><span className="text-ink-3">{what}</span>{' · '}<span className="text-ink-1" lang={own ? undefined : 'fr'} translate={own ? undefined : 'no'}>{x}</span></li>)}</ul>
        : <p className="flex items-center gap-2 text-ink-2"><CheckCircle2 size={15} className="shrink-0 text-emerald-400" aria-hidden="true" />Rien n'a changé depuis.</p>}
    </div>
  );
}
const History = ({ list }) => (list.length ? (
  <ol className="divide-y divide-overlay/5">
    {list.map(e => (
      <li key={e.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 py-2 text-xs">
        <div className="min-w-0 flex-1 basis-48 text-ink-1">{e.kind === 'download' ? `Téléchargé (${e.format === 'pdf' ? 'PDF' : 'Markdown'})`
          : e.changes.map(c => <span key={c.field} className="block wrap-anywhere"><span className="text-ink-3">{NAMES[c.field]}</span>{' : '}{c.field === 'notes' ? <span>modifiées</span> : <>{c.from ? <span translate="no">{c.from}</span> : <span>rien</span>}{' → '}{c.to ? <span translate="no">{c.to}</span> : <span>rien</span>}</>}</span>)}</div>
        <span className="text-ink-3" translate="no">{e.by}</span><time className="text-ink-3">{when(e.at)}</time>
      </li>
    ))}
  </ol>
) : <p className="text-sm text-ink-3">Rien pour le moment.</p>);

export default function GdprRegister() {
  const [d, setD] = useState(null), [f, setF] = useState(null), [busy, setBusy] = useState(false);
  const load = useCallback((keep = false) => api.get('/gdpr-register').then(r => { setD(r.data); if (!keep) setF(r.data.identity); return r.data; }).catch(() => setD(x => x || false)), []);
  useEffect(() => { load(); }, [load]);
  const dirty = !!d && JSON.stringify(f) !== JSON.stringify(d.identity);
  useLeaveGuard(dirty);
  if (d === null) return <div className="flex min-h-96 justify-center p-10"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (!d) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  const save = async () => {
    setBusy(true);
    try { await api.put('/gdpr-register', { ...f, expected: d.identity }); toast.success('Registre enregistré'); await load(); } catch (err) {
      // Completed by somebody else meanwhile: what was typed stays, the next save is from what there is now
      if (err.response?.status === 409 && err.response.data?.conflict?.current) { await load(true); toast.error('Le registre a été changé entre-temps. Ta saisie est gardée : relis-la, puis enregistre de nouveau pour remplacer', { duration: 7000 }); }
      else toast.error(err.response?.data?.error || 'Erreur');
    }
    setBusy(false);
  };
  const download = async kind => {
    try {
      const r = await api.get(`/gdpr-register/export.${kind}`, { responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      const a = Object.assign(document.createElement('a'), { href: url, download: `registre-des-traitements.${kind}` });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
      load(true);
    } catch { toast.error('Erreur'); }
  };
  const list = d.list || [], missing = d.missing || [];
  const items = [
    { id: 'traitements', title: 'Ce que l\'espace fait des données', summary: `${d.activities} activité(s) de traitement`, content: (
      <ul className="space-y-3">{list.map(a => (
        <li key={a.name} className="rounded-xl border border-overlay/8 p-3 text-xs">
          <h4 lang="fr" translate="no" className="text-sm font-semibold text-ink-1">{a.name}</h4>
          <dl className="mt-2 grid gap-x-3 gap-y-1.5 sm:grid-cols-[9rem_minmax(0,1fr)]">
            {[['Finalité', a.purpose], ['Base légale', a.basis], ['Personnes concernées', a.people], ['Données', a.data.join(' ; ')], ['Canaux', a.channels.join(', ')], ['Durée de conservation', a.keep]].map(([l, v]) => <React.Fragment key={l}><dt className="text-ink-3">{l}</dt><dd lang="fr" translate="no" className="mb-1 min-w-0 wrap-anywhere text-ink-2">{v}</dd></React.Fragment>)}
          </dl>
        </li>
      ))}</ul>) },
    { id: 'destinataires', title: 'Destinataires et mesures de sécurité', summary: `${d.recipients} destinataire(s) ou service(s) tiers`, content: (
      <div className="grid gap-4 text-xs text-ink-2 sm:grid-cols-2">{[['Destinataires et sous-traitants', d.to || []], ['Mesures de sécurité', d.security || []]].map(([t, l]) => <div key={t} className="min-w-0"><h4 className="text-sm font-semibold text-ink-1">{t}</h4>{l.length ? <ul lang="fr" translate="no" className="mt-1 list-disc space-y-1 pl-4">{l.map(x => <li key={x} className="wrap-anywhere">{x}</li>)}</ul> : <p className="mt-1 text-ink-3">Aucun service tiers branché.</p>}</div>)}</div>) },
    { id: 'depuis', title: 'Ce qui a changé depuis le dernier téléchargement', summary: d.since ? (d.since.any ? 'Des changements : à télécharger de nouveau' : 'Rien n\'a changé depuis.') : 'Jamais téléchargé', content: <Changes since={d.since} /> },
    { id: 'historique', title: 'Historique', summary: 'Qui l\'a complété ou téléchargé', content: <History list={d.history || []} /> },
  ];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-60"><h2 className="text-base font-semibold text-ink-1">Registre des traitements (RGPD)</h2><p className="mt-0.5 text-sm text-ink-3">Généré d'après ce que l'espace utilise vraiment : canaux, services branchés, durées. Il décrit ce que fait l'outil : à relire avec le reste des traitements de l'organisme. Ce n'est pas un avis juridique.</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => download('pdf')} className={SECONDARY}><Download size={13} aria-hidden="true" />PDF</button>
          <button type="button" onClick={() => download('md')} className={SECONDARY}><Download size={13} aria-hidden="true" />Markdown</button>
        </div>
      </div>
      <section aria-labelledby="registre-manque" className={CARD}>
        <h3 id="registre-manque" className="flex items-center gap-2 text-sm font-semibold text-ink-1">{missing.length ? <AlertTriangle size={16} className="shrink-0 text-amber-400" aria-hidden="true" /> : <CheckCircle2 size={16} className="shrink-0 text-emerald-400" aria-hidden="true" />}{missing.length ? 'Ce qui manque' : 'Tout ce que Datick peut vérifier est rempli'}</h3>
        {missing.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-2">{missing.map(k => <li key={k}>{k === 'retention' ? <Link to={`${HOME}?partie=conservation`} className="text-primary-light underline">{MISSING[k]}</Link> : MISSING[k]}</li>)}</ul>}
      </section>
      <section aria-labelledby="registre-completer" className={`${CARD} space-y-3`}>
        <h3 id="registre-completer" className="text-sm font-semibold text-ink-1">À compléter</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {LABELS.map(([k, l]) => <label key={k} className="block space-y-1 text-xs text-ink-3"><span className="block">{l}</span><input value={f[k] || ''} onChange={e => setF(x => ({ ...x, [k]: e.target.value }))} maxLength={300} className={INPUT} /></label>)}
        </div>
        <label className="block space-y-1 text-xs text-ink-3"><span className="block">Notes ajoutées au registre</span><textarea value={f.notes || ''} onChange={e => setF(x => ({ ...x, notes: e.target.value }))} rows={4} maxLength={4000} className={INPUT} /></label>
        <button type="button" onClick={save} disabled={!dirty || busy} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" aria-hidden="true" />}Enregistrer</button>
        {dirty && <p className="text-xs text-ink-3">Le fichier téléchargé reprend ce qui est enregistré.</p>}
      </section>
      <Folds items={items} heading="h3" />
    </div>
  );
}
