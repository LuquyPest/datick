import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, Bot, Loader2, Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../api';
import { CopyButton, KeyBadge, RightsPicker, keyState } from '../components/ApiRights';
import DataList from '../components/DataList';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { apiPermLabel } from '../utils/apiPermissions';
import { confirmToast } from '../utils/confirmToast';
import { fmtDate } from '../utils/format';

// Réglages → Clés API (utils/apiKeys.js). v16.5: the keys first, each on its page (ApiKeyPage.jsx);
// the service accounts beside them; what each one may do, in plain words
const MAX_DAYS = [[0, 'Sans limite'], [30, '30 jours'], [90, '90 jours'], [180, '180 jours'], [365, '1 an']];
const FEED = `${window.location.origin}/api/odata/`;
const input = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:border-primary transition-colors';
const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm transition-colors disabled:opacity-60';
const emptyAccount = { id: null, name: '', description: '', ownerId: '', permissions: [] };
const VIEWS = [['cles', 'Clés'], ['comptes', 'Comptes de service']];

// The first rights in words, the others counted
const RightsText = ({ list }) => (list.length ? <>{list.slice(0, 2).map((p, i) => <React.Fragment key={p}>{i > 0 && ' · '}<span>{apiPermLabel(p)}</span></React.Fragment>)}{list.length > 2 && <> · <span>{`et ${list.length - 2} autre(s)`}</span></>}</> : <span>Aucun droit</span>);
const COLUMNS = [
  { id: 'name', label: 'Clé', text: k => k.name, render: k => <><span translate="no">{k.name}</span> <span className="block font-mono text-[11px] font-normal text-ink-3" translate="no">{`${k.key_prefix}…`}</span></> },
  { id: 'state', label: 'État', text: k => keyState(k)[0], sort: k => ({ on: 0, soon: 1, off: 2 })[keyState(k)[1]], render: k => <KeyBadge k={k} /> },
  { id: 'rights', label: 'Droits', text: k => k.permissions.map(apiPermLabel).join(', '), render: k => <RightsText list={k.permissions} />, sort: k => k.permissions.length },
  { id: 'used', label: 'Dernier appel', text: k => (k.last_used_at ? fmtDate(k.last_used_at) : ''), sort: k => (k.last_used_at ? new Date(k.last_used_at).getTime() : null), render: k => (k.last_used_at ? fmtDate(k.last_used_at) : <span>Jamais</span>) },
  { id: 'account', label: 'Pour', text: k => k.service_account_name || k.extension_name || '', render: k => (k.service_account_name || k.extension_name) && <span translate="no">{k.service_account_name || k.extension_name}</span> },
  { id: 'expires', label: 'Expire', text: k => (k.expires_at ? fmtDate(k.expires_at) : ''), sort: k => (k.expires_at ? new Date(k.expires_at).getTime() : null), off: true },
];
const FILTERS = [{ id: 'etat', label: 'État', options: [{ value: 'on', label: 'En service' }, { value: 'soon', label: 'Expire bientôt' }, { value: 'off', label: 'Révoquée ou expirée' }], match: (k, v) => (v === 'on' ? keyState(k)[1] !== 'off' : keyState(k)[1] === v) }];

export default function ApiKeys() {
  const [params, setParams] = useSearchParams();
  const view = params.get('vue') === 'comptes' ? 'comptes' : 'cles';
  const [data, setData] = useState(null), [staff, setStaff] = useState([]);
  const [busy, setBusy] = useState(null);
  const [accForm, setAccForm] = useState(null);
  const load = useCallback(() => Promise.all([api.get('/api-keys'), api.get('/users').catch(() => ({ data: [] }))])
    .then(([k, u]) => { setData(k.data); setStaff(Array.isArray(u.data) ? u.data : []); }).catch(() => setData(d => d || false)), []);
  useEffect(() => { load(); }, [load]);
  const run = async (id, fn, ok) => {
    setBusy(id);
    try { const r = await fn(); if (ok) toast.success(ok); return r; }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); return null; }
    finally { setBusy(null); }
  };
  const saveMaxDays = v => run('max', () => api.put('/api-keys/settings', { maxDays: Number(v) }), 'Durée maximale enregistrée').then(r => r && load());

  const saveAccount = async () => {
    const f = accForm;
    if (!f.name.trim()) return toast.error('Nom requis');
    if (!f.ownerId) return toast.error('Choisis la personne responsable');
    const body = { name: f.name.trim(), description: f.description.trim() || null, ownerId: f.ownerId, permissions: f.permissions };
    const r = await run('acc', () => (f.id ? api.patch(`/api-keys/service-accounts/${f.id}`, body) : api.post('/api-keys/service-accounts', body)),
      f.id ? 'Compte de service enregistré' : 'Compte de service créé');
    if (!r) return;
    setAccForm(null);
    load();
  };

  const toggleAccount = a => run(`acc-${a.id}`, () => api.patch(`/api-keys/service-accounts/${a.id}`, { active: !a.active }),
    a.active ? 'Compte désactivé : ses clés sont refusées' : 'Compte réactivé').then(r => r && load());

  const deleteAccount = async a => {
    if (!(await confirmToast(`Supprimer le compte « ${a.name} » ? Ses clés seront révoquées.`))) return;
    const r = await run(`acc-${a.id}`, () => api.delete(`/api-keys/service-accounts/${a.id}`), 'Compte de service supprimé');
    if (r) load();
  };

  if (data === false) return <p className="p-6 text-sm text-ink-3">Indisponible.</p>;
  if (!data) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  if (!data.enabled) return (
    <div className="p-6 max-w-xl space-y-3">
      <p className="text-sm text-ink-2">L'API publique n'est pas activée pour cet espace. Tant qu'elle est coupée, aucune clé ne marche.</p>
      <button type="button" disabled={busy === 'on'} onClick={() => run('on', () => api.patch('/config', { apiKeysEnabled: 1 }), 'API publique activée').then(r => r && load())} className={PRIMARY}>Activer l'API publique</button>
    </div>
  );
  const accounts = data.serviceAccounts || [];

  return (
    <div className="p-4 sm:p-6 space-y-5">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="min-w-0 flex-1"><h1 className="text-xl font-bold text-ink-1">Clés API</h1><p className="text-sm text-ink-3 mt-0.5">Une clé laisse un autre outil lire ou écrire dans cet espace, avec les droits que tu lui donnes et rien de plus.</p></div>
        <div className="flex flex-wrap gap-2">
          <Link to="/docs-api" className={SECONDARY}><BookOpen size={13} aria-hidden="true" />Documentation</Link>
          <Link to="/reglages/api/nouvelle" className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouvelle clé</Link>
        </div>
      </div>
      <nav aria-label="Listes des accès" className="flex gap-1 border-b border-overlay/8 overflow-x-auto">
        {VIEWS.map(([id, label]) => <button key={id} type="button" aria-current={id === view ? 'page' : undefined} onClick={() => setParams(id === 'cles' ? {} : { vue: id }, { replace: true })} className={`px-3 py-2 text-sm whitespace-nowrap border-b-2 -mb-px ${id === view ? 'border-primary text-ink-1 font-medium' : 'border-transparent text-ink-3 hover:text-ink-1'}`}>{label}</button>)}
      </nav>

      {view === 'cles' && <>
        <DataList id="cles" label="Clés API" rows={data.keys} columns={COLUMNS} filters={FILTERS} href={k => `/reglages/api/${k.id}`} defaultSort="state:asc" searchLabel="Rechercher une clé" empty={<p>Aucune clé API créée</p>} />
        {/* Reporting tools (v14.5, web/routes/odata.js): the address they ask for */}
        {data.keys.some(k => k.active && k.permissions?.includes('read_reports')) && (
          <section className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-2">
            <h2 className="text-sm font-semibold text-ink-1">Power BI et Excel</h2>
            <p className="text-xs text-ink-3">Choisis « Flux OData », colle cette adresse, puis l'authentification « De base » : n'importe quel nom d'utilisateur, et la clé comme mot de passe.</p>
            <div className="flex items-center gap-2 bg-surface border border-overlay/8 rounded-lg px-3 py-2 font-mono text-xs text-ink-2"><span className="flex-1 break-all" translate="no">{FEED}</span><CopyButton text={FEED} /></div>
            <p className="text-xs text-ink-3">Le flux donne le sujet et les chiffres des tickets, les équipes et le staff, jamais un message, un fichier, un demandeur ni un ticket confidentiel.</p>
          </section>
        )}
        {/* Longest lifetime of a new key */}
        <section className="bg-surface-card border border-overlay/6 rounded-2xl p-4 flex items-center gap-3 flex-wrap">
          <label htmlFor="api-max-days" className="text-sm text-ink-1">Durée de vie maximale d'une nouvelle clé</label>
          <select id="api-max-days" value={data.maxDays} disabled={busy === 'max'} onChange={e => saveMaxDays(e.target.value)} className="bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-sm">
            {MAX_DAYS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            {!MAX_DAYS.some(([v]) => v === data.maxDays) && <option value={data.maxDays}>{`${data.maxDays} jours`}</option>}
          </select>
          <p className="text-xs text-ink-3 w-full">Les fondateurs (et la personne responsable d'un compte de service) sont prévenus 14 jours puis 1 jour avant l'expiration d'une clé.</p>
        </section>
      </>}

      {view === 'comptes' && <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-base font-semibold text-ink-1">Comptes de service</h2>
            <p className="text-xs text-ink-3">Une identité pour une application (CRM, supervision…) : une personne responsable, ses permissions, ses clés. Le désactiver coupe toutes ses clés.</p>
          </div>
          <button onClick={() => { setAccForm({ ...emptyAccount }); }} className={`${btn} border border-overlay/8 text-ink-2 hover:text-ink-1`}>
            <Plus size={14} /> Nouveau compte de service
          </button>
        </div>

        {accForm && (
          <div className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-ink-2">{accForm.id ? 'Modifier le compte de service' : 'Nouveau compte de service'}</h3>
            <div>
              <label htmlFor="acc-name" className="text-xs text-ink-3 block mb-1">Nom</label>
              <input id="acc-name" type="text" value={accForm.name} maxLength={100} onChange={e => setAccForm(f => ({ ...f, name: e.target.value }))} className={input} />
            </div>
            <div>
              <label htmlFor="acc-desc" className="text-xs text-ink-3 block mb-1">Description</label>
              <input id="acc-desc" type="text" value={accForm.description} maxLength={300} onChange={e => setAccForm(f => ({ ...f, description: e.target.value }))} className={input} />
            </div>
            <div>
              <label htmlFor="acc-owner" className="text-xs text-ink-3 block mb-1">Personne responsable</label>
              <select id="acc-owner" value={accForm.ownerId} onChange={e => setAccForm(f => ({ ...f, ownerId: e.target.value }))} className={input}>
                <option value="">Choisir…</option>
                {staff.map(u => <option key={u.user_id} value={u.user_id}>{u.username || u.user_id}</option>)}
              </select>
            </div>
            <div><p className="text-xs text-ink-3 mb-1.5">Droits</p><RightsPicker idPrefix="acc-perm" value={accForm.permissions} onChange={v => setAccForm(f => ({ ...f, permissions: v }))} /></div>
            <div className="flex gap-2">
              <button onClick={() => setAccForm(null)} className={`${btn} flex-1 justify-center text-ink-3 hover:text-ink-1 hover:bg-surface`}>Annuler</button>
              <button onClick={saveAccount} disabled={busy === 'acc'} className={`${btn} flex-1 justify-center font-semibold text-white bg-primary hover:bg-primary-light`}>
                {busy === 'acc' ? <Loader2 size={13} className="animate-spin" /> : <Bot size={13} />} Enregistrer
              </button>
            </div>
          </div>
        )}

        <div className="bg-surface-card border border-overlay/6 rounded-2xl overflow-hidden">
          {accounts.length === 0 ? (
            <p className="text-sm text-ink-4 text-center py-8">Aucun compte de service</p>
          ) : (
            <ul className="divide-y divide-overlay/4">
              {accounts.map(a => (
                <li key={a.id} className="flex items-start gap-4 px-5 py-3">
                  <Bot size={14} className={`mt-1 ${a.active ? 'text-primary-light' : 'text-ink-4'}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-ink-1 flex items-center gap-2 flex-wrap">
                      {a.name}
                      {!a.active && <span className="text-xs text-red-400">Désactivé</span>}
                    </p>
                    {a.description && <p className="text-xs text-ink-3">{a.description}</p>}
                    <p className="text-xs text-ink-3 mt-0.5">{`Responsable : ${a.owner_name || a.owner_id} · ${a.active_keys} clé(s) active(s)`}</p>
                    {!a.owner_staff && <p className="text-xs text-amber-400">La personne responsable ne fait plus partie du staff : choisis-en une autre.</p>}
                    <p className="text-xs text-ink-3 mt-0.5"><RightsText list={a.permissions} /></p>
                  </div>
                  <button onClick={() => { setAccForm({ id: a.id, name: a.name, description: a.description || '', ownerId: a.owner_staff ? a.owner_id : '', permissions: a.permissions }); }}
                    title="Modifier" aria-label={`Modifier le compte ${a.name}`} className="tap p-1.5 text-ink-4 hover:text-ink-1 hover:bg-surface rounded-lg"><Pencil size={13} /></button>
                  <button onClick={() => toggleAccount(a)} disabled={busy === `acc-${a.id}`} title={a.active ? 'Désactiver' : 'Réactiver'} aria-label={a.active ? `Désactiver le compte ${a.name}` : `Réactiver le compte ${a.name}`}
                    className={`tap p-1.5 rounded-lg ${a.active ? 'text-ink-4 hover:text-amber-400' : 'text-emerald-400 hover:text-emerald-300'}`}><Power size={13} /></button>
                  <button onClick={() => deleteAccount(a)} disabled={busy === `acc-${a.id}`} title="Supprimer" aria-label={`Supprimer le compte ${a.name}`}
                    className="tap p-1.5 text-ink-4 hover:text-red-400 hover:bg-red-400/10 rounded-lg"><Trash2 size={13} /></button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>}
    </div>
  );
}
