import React, { useCallback, useEffect, useState } from 'react';
import { Key, Loader2, RotateCw, Trash2 } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api';
import { CopyButton, KeyBadge, RightsList, RightsPicker, keyState } from '../components/ApiRights';
import EditorPage from '../components/EditorPage';
import RecordPage, { EditableText, PRIMARY, Property, SECONDARY } from '../components/RecordPage';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { confirmToast } from '../utils/confirmToast';
import { fmtDate } from '../utils/format';

// Réglages → Clés API → one key (v16.5): what it may do in plain words, from where, until when, and
// what happened to it. A new secret (creation, rotation) is shown once, at the top
const LIST = '/reglages/api', CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4', TITLE = 'text-sm font-semibold text-ink-1';
const BOX = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary';
const LIFETIMES = [['30', '30 jours'], ['90', '90 jours'], ['180', '180 jours'], ['365', '1 an'], ['date', 'Jusqu\'à une date'], ['never', 'Sans expiration']];
const GRACES = [[0, 'Aucun : l\'ancienne clé s\'arrête tout de suite'], [1, '1 heure'], [24, '24 heures'], [72, '3 jours'], [168, '7 jours']];
const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };

function Secret({ secret, onSaved }) {
  return (
    <div role="status" className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-4 space-y-2">
      <p className="text-sm font-semibold text-emerald-300">{secret.rotated ? 'Nouvelle clé — copie-la maintenant !' : 'Clé créée — copie-la maintenant !'}</p>
      <p className="text-xs text-emerald-400">Elle ne sera plus affichée après rechargement de la page.</p>
      {secret.rotated && <p className="text-xs text-emerald-400">{secret.previousUntil ? `L'ancienne clé reste acceptée jusqu'au ${fmtDate(secret.previousUntil)}, le temps de mettre à jour le client.` : 'L\'ancienne clé ne fonctionne plus.'}</p>}
      <div className="flex items-center gap-2 bg-black/20 rounded-lg px-3 py-2 font-mono text-xs text-emerald-300"><span className="flex-1 break-all" translate="no">{secret.key}</span><CopyButton text={secret.key} /></div>
      <button type="button" onClick={onSaved} className="text-xs text-ink-3 hover:text-ink-1 underline">J'ai sauvegardé ma clé</button>
    </div>
  );
}

function NewKey() {
  const navigate = useNavigate();
  const [data, setData] = useState(null), [busy, setBusy] = useState(false);
  const [f, setF] = useState({ name: '', permissions: [], lifetime: '90', expiresAt: '', serviceAccountId: '', allowedIps: '' });
  const set = patch => setF(x => ({ ...x, ...patch }));
  useEffect(() => { api.get('/api-keys').then(r => { setData(r.data); if (r.data.maxDays) setF(x => ({ ...x, lifetime: String(r.data.maxDays >= 90 ? 90 : LIFETIMES.some(([v]) => Number(v) <= r.data.maxDays) ? 30 : 'date') })); }).catch(failed); }, []);
  const dirty = !busy && !!(f.name.trim() || f.permissions.length || f.allowedIps.trim());
  useLeaveGuard(dirty);
  if (!data) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const accounts = (data.serviceAccounts || []).filter(a => a.active), account = accounts.find(a => String(a.id) === String(f.serviceAccountId));
  const lifetimes = LIFETIMES.filter(([v]) => !data.maxDays || (v !== 'never' && (v === 'date' || Number(v) <= data.maxDays)));
  const rights = account ? account.permissions : f.permissions;
  const create = async () => {
    const body = { name: f.name.trim(), serviceAccountId: f.serviceAccountId || null, allowedIps: f.allowedIps };
    if (!account) body.permissions = f.permissions;
    if (f.lifetime === 'date') body.expiresAt = f.expiresAt ? new Date(f.expiresAt).toISOString() : null;
    else if (f.lifetime !== 'never') body.expiresInDays = Number(f.lifetime);
    setBusy(true);
    try { const r = await api.post('/api-keys', body); navigate(`${LIST}/${r.data.id}`, { replace: true, state: { secret: { key: r.data.key } } }); } catch (err) { failed(err); setBusy(false); }
  };
  const summary = (
    <div className={`${CARD} space-y-3`}>
      <RightsList value={rights} />
      <p className="text-xs text-ink-3">{f.lifetime === 'never' ? 'Sans date de fin.' : f.lifetime === 'date' ? (f.expiresAt ? `Jusqu'au ${fmtDate(new Date(f.expiresAt))}` : 'Choisis sa date de fin.') : `Jusqu'au ${fmtDate(new Date(Date.now() + Number(f.lifetime) * 864e5), { dateStyle: 'medium' })}`}</p>
      <p className="text-xs text-ink-3">{f.allowedIps.trim() ? 'Seulement depuis les adresses indiquées.' : 'Depuis n\'importe quelle adresse.'}</p>
    </div>
  );
  return (
    <EditorPage list={LIST} listLabel="Clés API" title={f.name || 'Nouvelle clé'} dirty={dirty} previewLabel="Ce que cette clé pourra faire" preview={summary}
      actions={<button type="button" onClick={create} disabled={busy || !f.name.trim() || (f.lifetime === 'date' && !f.expiresAt)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Créer la clé</button>}>
      <section className={`${CARD} space-y-4`}>
        <label className="block space-y-1"><span className="block text-xs text-ink-3">Nom de la clé</span><input value={f.name} onChange={e => set({ name: e.target.value })} maxLength={100} placeholder="Intégration CRM" className={BOX} /></label>
        <label className="block space-y-1"><span className="block text-xs text-ink-3">Compte de service</span>
          <select value={f.serviceAccountId} onChange={e => set({ serviceAccountId: e.target.value })} className={BOX}><option value="">Aucun : droits choisis ici</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block space-y-1"><span className="block text-xs text-ink-3">Validité</span><select value={f.lifetime} onChange={e => set({ lifetime: e.target.value })} className={BOX}>{lifetimes.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          {f.lifetime === 'date' && <label className="block space-y-1"><span className="block text-xs text-ink-3">Date d'expiration</span><input type="datetime-local" value={f.expiresAt} onChange={e => set({ expiresAt: e.target.value })} className={BOX} /></label>}
        </div>
        {data.maxDays > 0 && <p className="text-xs text-ink-3">{`Dans cet espace, une clé expire au plus tard dans ${data.maxDays} jours.`}</p>}
        <label className="block space-y-1"><span className="block text-xs text-ink-3">Adresses IP autorisées</span><input value={f.allowedIps} onChange={e => set({ allowedIps: e.target.value })} placeholder="203.0.113.7, 198.51.100.0/24" className={BOX} />
          <span className="block text-xs text-ink-3">Vide : la clé marche depuis n'importe où. Sinon, elle est refusée ailleurs.</span></label>
      </section>
      <section className={`${CARD} space-y-3`}>
        <h2 className={TITLE}>Droits</h2>
        {account ? <p className="text-sm text-ink-3">La clé prend les droits du compte de service, et agit sous son nom dans le journal.</p> : <RightsPicker idPrefix="key-perm" value={f.permissions} onChange={permissions => set({ permissions })} />}
      </section>
    </EditorPage>
  );
}

function Rights({ k, canEdit, onSave }) {
  const [draft, setDraft] = useState(null);
  useLeaveGuard(!!draft && [...draft].sort().join() !== [...k.permissions].sort().join());
  return (
    <section className={`${CARD} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className={TITLE}>Ce que cette clé peut faire</h2>{canEdit && !draft && <button type="button" onClick={() => setDraft(k.permissions)} className={SECONDARY}>Modifier les droits</button>}</div>
      {k.service_account_name && <p className="text-xs text-ink-3">Ses droits sont ceux de son compte de service : ils se changent sur ce compte.</p>}
      {k.extension_name && <p className="text-xs text-ink-3">Cette clé appartient à une extension : elle change avec elle.</p>}
      {draft ? (
        <><RightsPicker idPrefix="droit" value={draft} onChange={setDraft} />
          <p className="text-xs text-ink-3">Le changement vaut tout de suite, sans changer la clé dans l'outil qui s'en sert.</p>
          <div className="flex gap-1.5"><button type="button" onClick={async () => { if (await onSave(draft)) setDraft(null); }} className={PRIMARY}>Enregistrer</button><button type="button" onClick={() => setDraft(null)} className={SECONDARY}>Annuler</button></div></>
      ) : <RightsList value={k.permissions} />}
    </section>
  );
}

function KeyRecord({ id }) {
  const navigate = useNavigate(), location = useLocation();
  const [k, setK] = useState(null), [secret, setSecret] = useState(location.state?.secret || null), [grace, setGrace] = useState(null), [busy, setBusy] = useState(false);
  // The secret leaves the history at once: coming back to the page does not show it again
  useEffect(() => { if (location.state?.secret) navigate(location.pathname, { replace: true, state: null }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useCallback(() => api.get(`/api-keys/${id}`).then(r => setK(r.data)).catch(() => setK(false)), [id]);
  useEffect(() => { load(); }, [load]);
  if (k === false) return <div className="p-6 space-y-2"><p className="text-sm text-ink-3">Clé introuvable.</p><Link to={LIST} className="text-xs text-primary-light underline">Retour aux clés</Link></div>;
  if (!k) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const act = async (fn, ok) => { setBusy(true); try { const r = await fn(); if (ok) toast.success(ok); await load(); return r || true; } catch (err) { return failed(err); } finally { setBusy(false); } };
  const live = keyState(k)[1] !== 'off', own = !k.extension_name;
  const rotate = async () => { const r = await act(() => api.post(`/api-keys/${id}/rotate`, { graceHours: Number(grace) })); if (r) { setSecret({ ...r.data, rotated: true }); setGrace(null); } };
  const revoke = async () => { if (await confirmToast(`Révoquer la clé « ${k.name} » ? Elle cessera de fonctionner tout de suite.`)) act(() => api.delete(`/api-keys/${id}`), 'Clé révoquée'); };
  const banner = (secret || k.previous_until || grace !== null) && (
    <div className="space-y-3">
      {secret && <Secret secret={secret} onSaved={() => setSecret(null)} />}
      {k.previous_until && <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-amber-500/25 bg-amber-500/8 px-4 py-3 text-sm text-ink-2"><span>{`Ancienne clé acceptée jusqu'au ${fmtDate(k.previous_until)}`}</span><button type="button" disabled={busy} onClick={() => act(() => api.delete(`/api-keys/${id}/previous`), 'Ancienne clé arrêtée')} className="text-xs text-primary-light underline">Arrêter maintenant</button></p>}
      {grace !== null && (
        <section className={`${CARD} space-y-3`}>
          <h2 className={TITLE}>Renouveler cette clé</h2>
          <p className="text-xs text-ink-3">Une nouvelle clé remplace celle-ci. L'ancienne peut rester acceptée un moment, le temps de mettre à jour le client.</p>
          <label className="block space-y-1 max-w-sm"><span className="block text-xs text-ink-3">Délai de transition</span><select value={grace} onChange={e => setGrace(e.target.value)} className={BOX}>{GRACES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <div className="flex gap-1.5"><button type="button" onClick={rotate} disabled={busy} className={PRIMARY}>Renouveler</button><button type="button" onClick={() => setGrace(null)} className={SECONDARY}>Annuler</button></div>
        </section>
      )}
    </div>
  );
  const activity = (k.activity || []).length ? <ol className="rounded-2xl border border-overlay/6 bg-surface-card divide-y divide-overlay/5">{k.activity.map(x => <li key={x.id} className="flex flex-wrap items-baseline gap-x-2 px-4 py-2.5 text-xs"><span className="text-ink-1">{x.label}</span><span className="text-ink-3" translate="no">{x.actor}</span><time className="ml-auto text-ink-3">{fmtDate(x.at)}</time></li>)}</ol> : <p className="text-sm text-ink-3">Rien pour le moment.</p>;
  return (
    <RecordPage list={LIST} listLabel="Clés API" icon={Key} title={k.name} maxTitle={100} badge={<KeyBadge k={k} />} banner={banner}
      onTitle={live && own ? name => act(() => api.patch(`/api-keys/${id}`, { name }), 'Clé enregistrée') : undefined}
      subtitle={<span className="font-mono" translate="no">{`${k.key_prefix}…`}</span>}
      actions={live && own && <>
        <button type="button" onClick={() => setGrace('24')} disabled={busy} className={SECONDARY}><RotateCw size={12} aria-hidden="true" />Renouveler</button>
        <button type="button" onClick={revoke} disabled={busy} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Révoquer</button>
      </>}
      tabs={[
        { id: 'droits', label: 'Droits', content: <Rights k={k} canEdit={live && own && !k.service_account_id} onSave={permissions => act(() => api.patch(`/api-keys/${id}`, { permissions }), 'Droits enregistrés')} /> },
        { id: 'activite', label: 'Activité', content: activity },
      ]}
      side={<>
        <Property label="Expire">{k.expires_at ? fmtDate(k.expires_at) : 'Sans expiration'}</Property>
        <Property label="Dernier appel">{k.last_used_at ? fmtDate(k.last_used_at) : 'Jamais'}</Property>
        {k.last_used_ip && <Property label="Depuis"><span translate="no">{k.last_used_ip}</span></Property>}
        <Property label="Adresses IP autorisées"><EditableText value={(k.allowed_ips || []).join(', ')} label="Adresses IP autorisées" placeholder="Toutes" max={1000} onSave={live ? allowedIps => act(() => api.put(`/api-keys/${id}/ips`, { allowedIps }), 'Adresses enregistrées') : undefined} /></Property>
        {k.service_account_name && <Property label="Compte de service"><Link to={`${LIST}?vue=comptes`} translate="no" className="text-primary-light hover:underline">{k.service_account_name}</Link></Property>}
        {k.extension_name && <Property label="Extension"><span translate="no">{k.extension_name}</span></Property>}
        {k.hooks?.length > 0 && <Property label="Abonnements"><span translate="no" className="font-mono text-[11px]">{k.hooks.join(', ')}</span></Property>}
        <Property label="Créée">{fmtDate(k.created_at)}{k.created_by_name && <span translate="no">{` · ${k.created_by_name}`}</span>}</Property>
        {k.revoked_at && <Property label="Révoquée">{fmtDate(k.revoked_at)}{k.revoked_by_name && <span translate="no">{` · ${k.revoked_by_name}`}</span>}</Property>}
      </>} />
  );
}

export default function ApiKeyPage() {
  const { keyId } = useParams();
  return keyId === 'nouvelle' ? <NewKey /> : <KeyRecord key={keyId} id={keyId} />;
}
