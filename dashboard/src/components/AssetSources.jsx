import React, { useEffect, useState } from 'react';
import { Copy, Eye, Loader2, MonitorCog, MonitorSmartphone, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api';
import { fmtDate } from '../utils/format';
import { ask } from '../utils/ask';

// Inventory filled by itself (v14.8, utils/assetSources.js): the sources of the space, and what they
// say of one element
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';
const BTN = 'px-2.5 py-1.5 rounded-lg text-[11px] border border-overlay/8 text-ink-2 hover:text-ink-1 disabled:opacity-50 inline-flex items-center gap-1.5';
const KIND = { intune: 'Microsoft Intune', glpi: 'Agent GLPI' };
const fail = err => toast.error(err.response?.data?.error || 'Erreur');
const copy = text => navigator.clipboard.writeText(text).then(() => toast.success('Copié'), () => toast.error('Copie impossible'));

function SourceForm({ source, types, onSave, onCancel }) {
  const [f, setF] = useState({ kind: source?.kind || 'intune', name: source?.name || '', typeId: source?.typeId || types[0]?.id || '', tenant: source?.tenant || '', clientId: source?.clientId || '', clientSecret: '', active: source ? source.active : true });
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const intune = f.kind === 'intune';
  return (
    <div className="rounded-xl border border-overlay/8 p-3 space-y-2">
      {!source && <label className="block text-[11px] text-ink-3">Source<select value={f.kind} onChange={e => set('kind', e.target.value)} className={`${INPUT} mt-0.5`}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}
      <label className="block text-[11px] text-ink-3">Nom de la source<input value={f.name} onChange={e => set('name', e.target.value)} maxLength={60} placeholder={KIND[f.kind]} className={`${INPUT} mt-0.5`} /></label>
      <label className="block text-[11px] text-ink-3">Type des éléments créés<select value={f.typeId} onChange={e => set('typeId', Number(e.target.value))} className={`${INPUT} mt-0.5`}>{types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      {intune && <>
        <label className="block text-[11px] text-ink-3">Annuaire (ID ou domaine)<input value={f.tenant} onChange={e => set('tenant', e.target.value.trim())} placeholder="entreprise.onmicrosoft.com" className={`${INPUT} mt-0.5`} /></label>
        <label className="block text-[11px] text-ink-3">ID d'application<input value={f.clientId} onChange={e => set('clientId', e.target.value.trim())} placeholder="00000000-0000-0000-0000-000000000000" className={`${INPUT} mt-0.5`} /></label>
        <label className="block text-[11px] text-ink-3">Secret de l'application<input type="password" autoComplete="new-password" value={f.clientSecret} onChange={e => set('clientSecret', e.target.value)} placeholder={source?.hasSecret ? 'Enregistré : vide pour le garder' : ''} className={`${INPUT} mt-0.5`} /></label>
        <p className="text-[11px] text-ink-3">Dans Entra ID, l'application a besoin de la permission d'application DeviceManagementManagedDevices.Read.All, accordée par un administrateur. Elle ne fait que lire.</p>
      </>}
      {source && <label className="flex items-center gap-1.5 text-xs text-ink-2 min-h-7"><input type="checkbox" checked={f.active} onChange={e => set('active', e.target.checked)} className="accent-primary" />Source active</label>}
      <div className="flex gap-2">
        <button type="button" onClick={() => onSave({ ...f, name: f.name.trim() || KIND[f.kind] })} disabled={!f.typeId || (intune && (!f.tenant || !f.clientId || (!f.clientSecret && !source?.hasSecret)))} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50">Enregistrer la source</button>
        <button type="button" onClick={onCancel} className={BTN}>Annuler</button>
      </div>
    </div>
  );
}

function resultText(r) {
  const n = (r.seen || 0) + (r.created || 0) + (r.linked || 0);
  return `${n} appareil(s) lus, ${r.created || 0} créé(s), ${r.linked || 0} reconnu(s) par leur n° de série`;
}

// v19.4: what a reading would do (nothing is written), then the devices and the readings of a source
const WHAT = { created: ['À créer', 'text-primary-light'], linked: ['Reconnu par son n° de série', 'text-emerald-400'], seen: ['Déjà suivi', 'text-ink-3'], ambiguous: ['Plusieurs éléments ont ce numéro', 'text-amber-400'], errors: ['Sans nom : laissé de côté', 'text-amber-400'] };
const About = ({ d }) => <>{d.model && <><span translate="no">{d.model}</span></>}{d.model && d.serial && ' · '}{d.serial && <span translate="no" className="font-mono">{d.serial}</span>}{(d.model || d.serial) && d.user && ' · '}{d.user && <span translate="no">{d.user}</span>}</>;
const LIST = 'max-h-80 divide-y divide-overlay/5 overflow-y-auto rounded-lg border border-overlay/8';
function Preview({ of: p, onRead, busy, onClose }) {
  return (
    <section className="space-y-2" aria-label="Aperçu de la lecture">
      <p className="text-ink-2"><span className="font-semibold text-ink-1">{`${p.created} à créer`}</span>, <span>{`${p.linked} reconnu(s) par leur n° de série`}</span>, <span>{`${p.seen} déjà suivi(s)`}</span>{p.ambiguous > 0 && <>, <span className="text-amber-400">{`${p.ambiguous} laissé(s) de côté`}</span></>}</p>
      {p.more && <p className="text-ink-3">Ce sont les premiers appareils de l'annuaire : la lecture en trouvera d'autres.</p>}
      {p.devices.length ? <ul className={LIST} tabIndex={0} aria-label="Appareils de l'aperçu">
        {p.devices.map((d, i) => <li key={i} className="flex flex-wrap items-center gap-x-3 px-2.5 py-1.5"><div className="min-w-0 flex-1 basis-40"><p translate="no" className="font-medium text-ink-1 wrap-anywhere">{d.name || '—'}</p><p className="text-ink-3 wrap-anywhere"><About d={d} /></p></div><p className={WHAT[d.what][1]}><span>{WHAT[d.what][0]}</span>{d.asset && <> <Link to={`/parc/${d.asset.id}`} translate="no" className="text-primary-light underline">{d.asset.name}</Link></>}</p></li>)}
      </ul> : <p className="text-ink-3">Aucun appareil dans cet annuaire.</p>}
      <div className="flex flex-wrap gap-1.5"><button type="button" onClick={onRead} disabled={busy} className={BTN}><RefreshCw size={12} aria-hidden="true" /> Lire pour de bon</button><button type="button" onClick={onClose} className={BTN}>Fermer</button></div>
    </section>
  );
}
function Detail({ source, onClose }) {
  const [d, setD] = useState(null), [q, setQ] = useState(''), [asked, setAsked] = useState('');
  useEffect(() => { let live = true; api.get(`/asset-sources/${source.id}`, { params: { q: asked || undefined } }).then(r => { if (live) setD({ ...r.data, q: asked }); }).catch(fail); return () => { live = false; }; }, [source.id, source.lastRunAt, asked]);
  const more = () => api.get(`/asset-sources/${source.id}`, { params: { q: asked || undefined, offset: d.devices.length } }).then(r => setD(x => ({ ...x, devices: [...x.devices, ...r.data.devices] }))).catch(fail);
  if (!d) return <Loader2 size={14} className="animate-spin text-ink-4" />;
  return (
    <section className="space-y-2" aria-label="Appareils et lectures">
      <form className="flex gap-1.5" onSubmit={e => { e.preventDefault(); setAsked(q.trim()); }}><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Nom ou n° de série" aria-label="Chercher un appareil" className={INPUT} /><button type="submit" className={BTN}>Chercher</button></form>
      {d.devices.length ? <ul className={LIST} tabIndex={0} aria-label="Appareils vus">
        {d.devices.map(x => <li key={x.id} className="flex flex-wrap items-center gap-x-3 px-2.5 py-1.5"><div className="min-w-0 flex-1 basis-40"><Link to={`/parc/${x.id}`} translate="no" className="font-medium text-ink-1 hover:text-primary-light hover:underline wrap-anywhere">{`${x.typeIcon ? `${x.typeIcon} ` : ''}${x.name}`}</Link><p className="text-ink-3 wrap-anywhere"><About d={x} /></p></div><time className="text-ink-3">{`vu le ${fmtDate(x.seenAt)}`}</time></li>)}
      </ul> : <p className="text-ink-3">{d.q ? 'Aucun appareil trouvé.' : 'Aucun appareil vu pour le moment.'}</p>}
      {d.total > d.devices.length && <button type="button" onClick={more} className={BTN}>{`Voir la suite (${d.total - d.devices.length})`}</button>}
      {d.runs.length > 0 && <><h3 className="pt-1 text-[11px] font-semibold text-ink-3">Dernières lectures</h3>
        <ol className={LIST} tabIndex={0} aria-label="Dernières lectures">{d.runs.map(r => <li key={r.id} className="flex flex-wrap gap-x-3 px-2.5 py-1.5"><time className="text-ink-3">{fmtDate(r.at)}</time>{r.error ? <span className="text-red-400 wrap-anywhere">{r.error}</span> : <span className="text-ink-2">{resultText(r.result || {})}</span>}</li>)}</ol></>}
      <button type="button" onClick={onClose} className={BTN}>Fermer</button>
    </section>
  );
}

export function AssetSources({ types, onChanged }) {
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null); // a source, or 'new'
  const [busy, setBusy] = useState(false);
  const [look, setLook] = useState(null); // { id, preview? }: one thing open at a time
  const load = () => api.get('/asset-sources').then(r => setList(r.data.sources || [])).catch(() => setList([]));
  useEffect(() => { load(); }, []);
  // A reading goes on in the background: looked at again until it is over
  const running = !!list?.some(s => s.running);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => api.get('/asset-sources').then(r => { const next = r.data.sources || []; setList(next); if (!next.some(s => s.running)) onChanged(); }).catch(() => {}), 3000);
    return () => clearInterval(t);
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (call, ok) => { setBusy(true); try { setList((await call()).data.sources); setEdit(null); toast.success(ok); } catch (err) { fail(err); } finally { setBusy(false); } };
  const read = async s => { setBusy(true); try { await api.post(`/asset-sources/${s.id}/run`); setList(l => l.map(x => (x.id === s.id ? { ...x, running: true } : x))); } catch (err) { fail(err); } finally { setBusy(false); } };
  const preview = async s => { setBusy(true); try { const { data } = await api.post(`/asset-sources/${s.id}/preview`); setLook({ id: s.id, preview: data }); } catch (err) { fail(err); } finally { setBusy(false); } };
  const payload = s => ({ name: s.name, typeId: s.typeId, tenant: s.tenant, clientId: s.clientId, active: s.active });
  return (
    <section className="space-y-2" aria-label="Sources du parc">
      <h2 className="text-[11px] font-semibold text-ink-3 flex items-center gap-1.5"><MonitorCog size={13} aria-hidden="true" /> Sources du parc</h2>
      <p className="text-xs text-ink-3">Intune et l'agent GLPI remplissent le parc tout seuls. Ce que l'équipe a écrit n'est jamais remplacé, et rien n'est installé ni commandé sur les ordinateurs.</p>
      {!list && <Loader2 size={14} className="animate-spin text-ink-4" />}
      <ul className="space-y-1.5">
        {(list || []).map(s => (
          <li key={s.id} className="rounded-xl border border-overlay/8 px-3 py-2 space-y-1.5 text-xs">
            {edit?.id === s.id ? <SourceForm source={s} types={types} onSave={b => act(() => api.put(`/asset-sources/${s.id}`, b), 'Source enregistrée')} onCancel={() => setEdit(null)} /> : <>
              <p className="flex flex-wrap items-center gap-x-2"><span className="text-ink-1 font-semibold" translate="no">{s.name}</span><span className="text-ink-3">{`${KIND[s.kind]} · ${s.devices} appareil(s)`}</span>{!s.active && <span className="text-amber-400">En pause</span>}</p>
              {s.url && (
                <div className="flex items-start gap-1.5">
                  <code className="flex-1 min-w-0 break-all text-[11px] text-ink-2 bg-overlay/3 rounded-md px-2 py-1" translate="no">{s.url}</code>
                  <button type="button" onClick={() => copy(s.url)} aria-label="Copier l'adresse de l'agent" className="p-1.5 text-ink-3 hover:text-ink-1"><Copy size={12} /></button>
                </div>
              )}
              <p className="text-ink-3">{s.lastRunAt ? `Dernière lecture : ${fmtDate(s.lastRunAt)}` : 'Pas encore lue'}</p>
              {s.result && <p className="text-ink-3">{resultText(s.result)}</p>}
              {s.result?.ambiguous > 0 && <p className="text-amber-400">{`${s.result.ambiguous} appareil(s) laissés de côté : plusieurs éléments ont le même n° de série.`}</p>}
              {s.lastError && <p className="text-red-400" role="status">{s.lastError}</p>}
              <div className="flex flex-wrap gap-1.5">
                {s.kind === 'intune' && <button type="button" onClick={() => preview(s)} disabled={busy || s.running} aria-expanded={look?.id === s.id && !!look.preview} className={BTN}><Eye size={12} aria-hidden="true" /> Aperçu</button>}
                {s.kind === 'intune' && <button type="button" onClick={() => read(s)} disabled={busy || s.running} className={BTN}>{s.running ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} {s.running ? 'Lecture en cours…' : 'Lire maintenant'}</button>}
                {s.kind === 'glpi' && <button type="button" disabled={busy} onClick={async () => await ask('Créer une nouvelle adresse ? Les agents réglés sur l\'ancienne n\'enverront plus rien.') && act(() => api.put(`/asset-sources/${s.id}`, { ...payload(s), newSecret: true }), 'Nouvelle adresse créée')} className={BTN}><RefreshCw size={12} /> Nouvelle adresse</button>}
                <button type="button" onClick={() => setLook(look?.id === s.id && !look.preview ? null : { id: s.id })} aria-expanded={look?.id === s.id && !look.preview} className={BTN}><MonitorSmartphone size={12} aria-hidden="true" /> Appareils et lectures</button>
                <button type="button" onClick={() => { setLook(null); setEdit(s); }} className={BTN}><Pencil size={12} /> Modifier</button>
                <button type="button" disabled={busy} onClick={async () => await ask(`Supprimer la source « ${s.name} » ? Les éléments restent dans le parc.`) && act(() => api.delete(`/asset-sources/${s.id}`), 'Source supprimée')} aria-label={`Supprimer la source « ${s.name} »`} className={BTN}><Trash2 size={12} /></button>
              </div>
              {look?.id === s.id && (look.preview ? <Preview of={look.preview} busy={busy} onRead={() => { setLook(null); read(s); }} onClose={() => setLook(null)} /> : <Detail source={s} onClose={() => setLook(null)} />)}
            </>}
          </li>
        ))}
      </ul>
      {edit === 'new' ? <SourceForm types={types} onSave={b => act(() => api.post('/asset-sources', b), 'Source enregistrée')} onCancel={() => setEdit(null)} />
        : types.length > 0 ? <button type="button" onClick={() => setEdit('new')} className={BTN}><Plus size={12} /> Ajouter une source</button>
          : <p className="text-xs text-ink-4">Crée d'abord un type d'élément (Types).</p>}
    </section>
  );
}

const COMPLIANCE = { compliant: 'Conforme', noncompliant: 'Non conforme', conflict: 'En conflit', error: 'En erreur', inGracePeriod: 'Délai de grâce', unknown: 'Inconnue', configManager: 'Configuration Manager' };
const OWNERSHIP = { company: 'Entreprise', personal: 'Personnel', unknown: 'Inconnue' };
const size = n => (n >= 1e12 ? `${Math.round(n / 1e11) / 10} To` : `${Math.round(n / 1e9)} Go`);
const ROWS = [['name', 'Nom vu'], ['serial', 'N° de série'], ['maker', 'Fabricant'], ['model', 'Modèle'], ['os', 'Système'], ['osVersion', 'Version du système'], ['arch', 'Architecture'], ['chassis', 'Boîtier'],
  ['memory', 'Mémoire', n => `${Math.round(n / 1024 ** 3)} Go`], ['disk', 'Disque', size], ['user', 'Dernier utilisateur'], ['compliance', 'Conformité', v => COMPLIANCE[v] || v], ['ownership', 'Appartient à', v => OWNERSHIP[v] || v], ['enrolledAt', 'Inscrit le', v => fmtDate(v)], ['agent', 'Agent']];
const TRANSLATED = ['compliance', 'ownership'];
export function AssetSightings({ sightings }) {
  if (!sightings?.length) return null;
  return sightings.map(s => (
    <section key={`${s.source}-${s.seenAt}`} className="rounded-xl border border-overlay/8 p-3 space-y-1.5" aria-label="Relevé automatique">
      <p className="text-[11px] text-ink-3 flex flex-wrap items-center gap-x-1.5"><MonitorCog size={13} aria-hidden="true" /><span className="font-semibold">Relevé automatique</span><span translate="no">{s.source}</span><span>{`· vu le ${fmtDate(s.seenAt)}`}</span></p>
      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2 text-xs">
        {ROWS.filter(([k]) => s.data[k]).map(([k, label, show]) => (
          <div key={k} className="flex gap-2 min-w-0"><dt className="text-ink-3 w-32 shrink-0">{label}</dt><dd className="text-ink-1 min-w-0 wrap-break-word" translate={TRANSLATED.includes(k) ? undefined : 'no'}>{show ? show(s.data[k]) : s.data[k]}</dd></div>
        ))}
      </dl>
    </section>
  ));
}
