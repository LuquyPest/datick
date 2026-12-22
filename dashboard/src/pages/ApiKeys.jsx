import React, { useEffect, useState } from 'react';
import { Key, Plus, Trash2, Copy, Check, Loader2, RefreshCw, ShieldOff, BookOpen, RotateCw, Bot, Power, Pencil, Globe } from 'lucide-react';
import { Link } from 'react-router-dom';
import api from '../api';
import toast from 'react-hot-toast';
import { fmtDate } from '../utils/format';
import { confirmToast } from '../utils/confirmToast';

// API keys and service accounts (v12, ROADMAP 4.4: rotation, service accounts, expiry; utils/apiKeys.js)
const PERM_LABELS = {
  read_tickets: 'Lire les tickets',
  close_tickets: 'Fermer des tickets',
  read_stats: 'Lire les statistiques',
  read_reports: 'Données pour Power BI, Excel et Metabase (lecture seule)',
  read_contacts: 'Lire les contacts et organisations (API v2, v3)',
  create_tickets: 'Créer des tickets (API v3)',
  reply_tickets: 'Répondre et noter (API v3)',
  update_tickets: 'Modifier les tickets (API v3)',
  read_assets: 'Lire le parc (API v3)',
  write_assets: 'Inventorier le parc (API v3)',
  read_objects: 'Lire les objets personnalisés (API v3)',
  write_objects: 'Créer et modifier les objets personnalisés (API v3)',
  write_contacts: 'Créer et modifier contacts et organisations (API v3)',
  read_articles: 'Lire la base de connaissances (API v3)',
  write_articles: 'Écrire dans la base de connaissances (API v3)',
  read_itsm: 'Lire problèmes, changements, prêts et contrats (API v3)',
  write_itsm: 'Créer et modifier problèmes, changements, prêts et contrats (API v3)',
  manage_hooks: 'S\'abonner aux événements : Zapier, Make (API v3)',
  read_restricted: 'Champs et pièces jointes restreints (API v2, v3)',
};
const LIFETIMES = [['30', '30 jours'], ['90', '90 jours'], ['180', '180 jours'], ['365', '1 an'], ['date', 'Jusqu\'à une date'], ['never', 'Sans expiration']];
const MAX_DAYS = [[0, 'Sans limite'], [30, '30 jours'], [90, '90 jours'], [180, '180 jours'], [365, '1 an']];
const GRACES = [[0, 'Aucun : l\'ancienne clé s\'arrête tout de suite'], [1, '1 heure'], [24, '24 heures'], [72, '3 jours'], [168, '7 jours']];
const DAY = 86400000;
const FEED = `${window.location.origin}/api/odata/`;
const input = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm focus:border-primary transition-colors';
const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm transition-colors disabled:opacity-60';

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  return (
    <button onClick={copy} title="Copier" aria-label="Copier"
      className="tap p-1 rounded-sm text-ink-4 hover:text-ink-1 transition-colors">
      {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
    </button>
  );
}

function Perms({ value, onChange, idPrefix }) {
  const toggle = p => onChange(value.includes(p) ? value.filter(x => x !== p) : [...value, p]);
  return (
    <div className="space-y-1.5">
      {Object.entries(PERM_LABELS).map(([k, label]) => (
        <label key={k} htmlFor={`${idPrefix}-${k}`} className="flex items-center gap-2.5 cursor-pointer">
          <input id={`${idPrefix}-${k}`} type="checkbox" checked={value.includes(k)} onChange={() => toggle(k)} className="accent-primary" />
          <span className="text-sm text-ink-2">{label}</span>
          <span className="text-[10px] font-mono text-ink-4">{k}</span>
        </label>
      ))}
    </div>
  );
}

// When a key expires, and how soon
function Expiry({ k }) {
  if (!k.expires_at) return <span className="text-[10px] text-ink-4">Sans expiration</span>;
  const left = new Date(k.expires_at).getTime() - Date.now();
  if (left <= 0) return <span className="text-[10px] text-red-400">{`Expirée le ${fmtDate(k.expires_at)}`}</span>;
  const days = Math.ceil(left / DAY);
  return <span className={`text-[10px] ${days <= 14 ? 'text-amber-400' : 'text-ink-4'}`}>{days <= 14 ? `Expire dans ${days} j (${fmtDate(k.expires_at)})` : `Expire le ${fmtDate(k.expires_at)}`}</span>;
}

const emptyKey = maxDays => ({ name: '', permissions: [], lifetime: maxDays ? String(Math.min(90, maxDays)) : '90', expiresAt: '', serviceAccountId: '', allowedIps: '' });
const emptyAccount = { id: null, name: '', description: '', ownerId: '', permissions: [] };

export default function ApiKeys() {
  const [data, setData] = useState(null);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null);
  const [newKey, setNewKey] = useState(null); // shown once after a creation or a rotation
  const [keyForm, setKeyForm] = useState(null);
  const [accForm, setAccForm] = useState(null);
  const [rotating, setRotating] = useState(null); // { id, grace }

  const load = () => {
    setLoading(true);
    Promise.all([api.get('/api-keys'), api.get('/users').catch(() => ({ data: [] }))])
      .then(([k, u]) => { setData(k.data); setStaff(Array.isArray(u.data) ? u.data : []); })
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const [ips, setIps] = useState(null); // { id, value }: the addresses of a key, being edited
  const run = async (id, fn, ok) => {
    setBusy(id);
    try { const r = await fn(); if (ok) toast.success(ok); return r; }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); return null; }
    finally { setBusy(null); }
  };

  const saveMaxDays = v => run('max', () => api.put('/api-keys/settings', { maxDays: Number(v) }), 'Durée maximale enregistrée').then(r => r && load());

  const createKey = async () => {
    const f = keyForm;
    if (!f.name.trim()) return toast.error('Nom requis');
    const body = { name: f.name.trim(), serviceAccountId: f.serviceAccountId || null, allowedIps: f.allowedIps };
    if (!f.serviceAccountId) body.permissions = f.permissions;
    if (f.lifetime === 'date') body.expiresAt = f.expiresAt ? new Date(f.expiresAt).toISOString() : null;
    else if (f.lifetime !== 'never') body.expiresInDays = Number(f.lifetime);
    const r = await run('create', () => api.post('/api-keys', body));
    if (!r) return;
    setNewKey({ ...r.data, rotated: false });
    setKeyForm(null);
    load();
    toast.success('Clé API créée — sauvegarde-la maintenant, elle ne sera plus affichée !');
  };

  const rotate = async () => {
    const r = await run(`rot-${rotating.id}`, () => api.post(`/api-keys/${rotating.id}/rotate`, { graceHours: Number(rotating.grace) }));
    if (!r) return;
    setNewKey({ ...r.data, rotated: true });
    setRotating(null);
    load();
  };

  const saveIps = () => run(`ips-${ips.id}`, () => api.put(`/api-keys/${ips.id}/ips`, { allowedIps: ips.value }), 'Adresses enregistrées').then(r => { if (r) { setIps(null); load(); } });

  const endGrace = id => run(`grace-${id}`, () => api.delete(`/api-keys/${id}/previous`), 'Ancienne clé arrêtée').then(r => r && load());

  const revoke = async k => {
    if (!(await confirmToast(`Révoquer la clé « ${k.name} » ? Elle cessera de fonctionner tout de suite.`))) return;
    const r = await run(`rev-${k.id}`, () => api.delete(`/api-keys/${k.id}`), 'Clé révoquée');
    if (r) load();
  };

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

  if (loading && !data) return <div className="p-6 text-ink-3">Chargement...</div>;
  if (!data?.enabled) return (
    <div className="p-6 max-w-xl">
      <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4 text-sm text-amber-300">
        L'API publique n'est pas activée pour cet espace. Active-la dans les Paramètres → Intégrations.
      </div>
    </div>
  );

  const accounts = data.serviceAccounts || [];
  const activeAccounts = accounts.filter(a => a.active);
  const lifetimes = LIFETIMES.filter(([v]) => !data.maxDays || (v !== 'never' && (v === 'date' || Number(v) <= data.maxDays)));

  return (
    <div className="p-6 space-y-5 max-w-3xl">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <h1 className="text-xl font-bold text-ink-1">Clés API</h1>
        <div className="flex flex-wrap gap-2">
          <Link to="/docs-api" className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1"><BookOpen size={13} /> Documentation</Link>
          <button onClick={load} aria-label="Actualiser" title="Actualiser" className="tap p-2 text-ink-3 hover:text-ink-1 hover:bg-surface rounded-lg transition-colors">
            <RefreshCw size={15} />
          </button>
          <button onClick={() => { setKeyForm(emptyKey(data.maxDays)); setAccForm(null); }} className={`${btn} bg-primary hover:bg-primary-light text-white font-medium`}>
            <Plus size={14} /> Nouvelle clé
          </button>
        </div>
      </div>

      {/* Settings: longest lifetime of a new key */}
      <div className="bg-surface-card border border-overlay/6 rounded-2xl p-4 flex items-center gap-3 flex-wrap">
        <label htmlFor="api-max-days" className="text-sm text-ink-2">Durée de vie maximale d'une nouvelle clé</label>
        <select id="api-max-days" value={data.maxDays} disabled={busy === 'max'} onChange={e => saveMaxDays(e.target.value)} className="bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-sm">
          {MAX_DAYS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          {!MAX_DAYS.some(([v]) => v === data.maxDays) && <option value={data.maxDays}>{`${data.maxDays} jours`}</option>}
        </select>
        <p className="text-xs text-ink-4 w-full">Les fondateurs (et la personne responsable d'un compte de service) sont prévenus 14 jours puis 1 jour avant l'expiration d'une clé.</p>
      </div>

      {/* New key, or new secret after a rotation */}
      {newKey && (
        <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-4 space-y-2" role="status">
          <p className="text-sm font-semibold text-emerald-300">{newKey.rotated ? 'Nouvelle clé — copie-la maintenant !' : 'Clé créée — copie-la maintenant !'}</p>
          <p className="text-xs text-emerald-400">Elle ne sera plus affichée après rechargement de la page.</p>
          {newKey.rotated && (newKey.previousUntil
            ? <p className="text-xs text-emerald-400">{`L'ancienne clé reste acceptée jusqu'au ${fmtDate(newKey.previousUntil)}, le temps de mettre à jour le client.`}</p>
            : <p className="text-xs text-emerald-400">L'ancienne clé ne fonctionne plus.</p>)}
          <div className="flex items-center gap-2 bg-black/20 rounded-lg px-3 py-2 font-mono text-xs text-emerald-300">
            <span className="flex-1 break-all">{newKey.key}</span>
            <CopyButton text={newKey.key} />
          </div>
          <button onClick={() => setNewKey(null)} className="text-xs text-ink-4 hover:text-ink-2 transition-colors">J'ai sauvegardé ma clé</button>
        </div>
      )}

      {/* Reporting tools (v14.5, web/routes/odata.js): the address they ask for */}
      {data.keys.some(k => k.active && k.permissions?.includes('read_reports')) && (
        <div className="bg-surface-card border border-overlay/6 rounded-2xl p-4 space-y-2">
          <h2 className="text-sm font-semibold text-ink-2">Power BI et Excel</h2>
          <p className="text-xs text-ink-3">Choisis « Flux OData », colle cette adresse, puis l'authentification « De base » : n'importe quel nom d'utilisateur, et la clé comme mot de passe.</p>
          <div className="flex items-center gap-2 bg-surface border border-overlay/8 rounded-lg px-3 py-2 font-mono text-xs text-ink-2">
            <span className="flex-1 break-all" translate="no">{FEED}</span>
            <CopyButton text={FEED} />
          </div>
          <p className="text-xs text-ink-4">Le flux donne le sujet et les chiffres des tickets, les équipes et le staff, jamais un message, un fichier, un demandeur ni un ticket confidentiel.</p>
        </div>
      )}

      {/* Create a key */}
      {keyForm && (
        <div className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-ink-2">Nouvelle clé API</h2>
          <div>
            <label htmlFor="key-name" className="text-xs text-ink-3 block mb-1">Nom de la clé</label>
            <input id="key-name" type="text" value={keyForm.name} onChange={e => setKeyForm(f => ({ ...f, name: e.target.value }))} placeholder="Nom" maxLength={100} className={input} />
          </div>
          <div>
            <label htmlFor="key-account" className="text-xs text-ink-3 block mb-1">Compte de service</label>
            <select id="key-account" value={keyForm.serviceAccountId} onChange={e => setKeyForm(f => ({ ...f, serviceAccountId: e.target.value }))} className={input}>
              <option value="">Aucun : clé de l'espace, permissions choisies ici</option>
              {activeAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          {keyForm.serviceAccountId
            ? <p className="text-xs text-ink-3">La clé prend les permissions du compte de service, et agit sous son nom dans le journal.</p>
            : <div><p className="text-xs text-ink-3 mb-1.5">Permissions</p><Perms idPrefix="key-perm" value={keyForm.permissions} onChange={v => setKeyForm(f => ({ ...f, permissions: v }))} /></div>}
          <div className="flex items-end gap-3 flex-wrap">
            <div>
              <label htmlFor="key-life" className="text-xs text-ink-3 block mb-1">Validité</label>
              <select id="key-life" value={keyForm.lifetime} onChange={e => setKeyForm(f => ({ ...f, lifetime: e.target.value }))} className="bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm">
                {lifetimes.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            {keyForm.lifetime === 'date' && (
              <div>
                <label htmlFor="key-date" className="text-xs text-ink-3 block mb-1">Date d'expiration</label>
                <input id="key-date" type="datetime-local" value={keyForm.expiresAt} onChange={e => setKeyForm(f => ({ ...f, expiresAt: e.target.value }))} className="bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm" />
              </div>
            )}
          </div>
          <div>
            <label htmlFor="key-ips" className="text-xs text-ink-3 block mb-1">Adresses IP autorisées</label>
            <input id="key-ips" type="text" value={keyForm.allowedIps} onChange={e => setKeyForm(f => ({ ...f, allowedIps: e.target.value }))} placeholder="203.0.113.7, 198.51.100.0/24" className={input} />
            <p className="text-xs text-ink-4 mt-1">Vide : la clé marche depuis n'importe où. Sinon, elle est refusée ailleurs.</p>
          </div>
          {data.maxDays > 0 && <p className="text-xs text-ink-4">{`Dans cet espace, une clé expire au plus tard dans ${data.maxDays} jours.`}</p>}
          <div className="flex gap-2">
            <button onClick={() => setKeyForm(null)} className={`${btn} flex-1 justify-center text-ink-3 hover:text-ink-1 hover:bg-surface`}>Annuler</button>
            <button onClick={createKey} disabled={busy === 'create' || !keyForm.name.trim()} className={`${btn} flex-1 justify-center font-semibold text-white bg-primary hover:bg-primary-light`}>
              {busy === 'create' ? <Loader2 size={13} className="animate-spin" /> : <Key size={13} />} Créer
            </button>
          </div>
        </div>
      )}

      {/* Keys */}
      <div className="bg-surface-card border border-overlay/6 rounded-2xl overflow-hidden">
        {data.keys.length === 0 ? (
          <p className="text-sm text-ink-4 text-center py-10">Aucune clé API créée</p>
        ) : (
          <ul className="divide-y divide-overlay/4">
            {data.keys.map(k => {
              const expired = k.expires_at && new Date(k.expires_at) <= new Date();
              const canRotate = k.active && !expired && !k.extension_name;
              return (
                <li key={k.id} className="px-5 py-3 space-y-2">
                  <div className="flex items-start gap-4">
                    <Key size={14} className={`mt-1 ${k.active && !expired ? 'text-primary-light' : 'text-ink-4'}`} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-ink-1 flex items-center gap-2 flex-wrap">
                        {k.name}
                        {!k.active && <span className="inline-flex items-center gap-1 text-[10px] text-red-400"><ShieldOff size={11} /> Révoquée</span>}
                        {k.service_account_name && <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-sm bg-primary/10 text-primary-light"><Bot size={11} /> {k.service_account_name}</span>}
                        {k.extension_name && <span className="text-[10px] px-1.5 py-0.5 rounded-sm bg-overlay/6 text-ink-3">{`Extension « ${k.extension_name} »`}</span>}
                      </p>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <span className="font-mono text-[10px] text-ink-4">{k.key_prefix}…</span>
                        <span className="text-[10px] text-ink-4">{k.permissions.join(', ') || 'aucune permission'}</span>
                        {k.active && <Expiry k={k} />}
                      </div>
                      {k.allowed_ips?.length > 0 && <p className="text-[10px] text-ink-4 mt-0.5 break-words">{`Seulement depuis : ${k.allowed_ips.join(', ')}`}</p>}
                      {k.last_used_at && <p className="text-[10px] text-ink-4 mt-0.5">{k.last_used_ip ? `Dernière utilisation : ${fmtDate(k.last_used_at)} depuis ${k.last_used_ip}` : `Dernière utilisation : ${fmtDate(k.last_used_at)}`}</p>}
                      {k.previous_until && (
                        <p className="text-[10px] text-amber-400 mt-0.5 flex items-center gap-2 flex-wrap">
                          <span>{`Ancienne clé acceptée jusqu'au ${fmtDate(k.previous_until)}`}</span>
                          <button onClick={() => endGrace(k.id)} disabled={busy === `grace-${k.id}`} className="underline hover:text-amber-300">Arrêter maintenant</button>
                        </p>
                      )}
                    </div>
                    {k.active && !expired && (
                      <button onClick={() => setIps(ips?.id === k.id ? null : { id: k.id, value: (k.allowed_ips || []).join(', ') })} title="Adresses IP autorisées" aria-label={`Adresses autorisées de la clé ${k.name}`}
                        className="tap p-1.5 text-ink-4 hover:text-ink-1 hover:bg-surface rounded-lg transition-all"><Globe size={13} /></button>
                    )}
                    {canRotate && (
                      <button onClick={() => setRotating({ id: k.id, grace: 24 })} title="Faire tourner" aria-label={`Faire tourner la clé ${k.name}`}
                        className="tap p-1.5 text-ink-4 hover:text-ink-1 hover:bg-surface rounded-lg transition-all"><RotateCw size={13} /></button>
                    )}
                    {k.active && !k.extension_name && (
                      <button onClick={() => revoke(k)} disabled={busy === `rev-${k.id}`} title="Révoquer" aria-label={`Révoquer la clé ${k.name}`}
                        className="tap p-1.5 text-ink-4 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-all">
                        {busy === `rev-${k.id}` ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
                      </button>
                    )}
                  </div>
                  {ips?.id === k.id && (
                    <div className="ml-8 bg-surface rounded-lg p-3 space-y-2">
                      <label htmlFor={`ips-${k.id}`} className="text-xs text-ink-2 block">Adresses IP autorisées</label>
                      <input id={`ips-${k.id}`} type="text" value={ips.value} onChange={e => setIps(x => ({ ...x, value: e.target.value }))} placeholder="203.0.113.7, 198.51.100.0/24" className={input} />
                      <p className="text-xs text-ink-4">Vide : la clé marche depuis n'importe où. Sinon, elle est refusée ailleurs.</p>
                      <div className="flex gap-2">
                        <button onClick={saveIps} disabled={busy === `ips-${k.id}`} className={`${btn} bg-primary hover:bg-primary-light text-white`}>Enregistrer</button>
                        <button onClick={() => setIps(null)} className={`${btn} text-ink-3 hover:text-ink-1`}>Annuler</button>
                      </div>
                    </div>
                  )}
                  {rotating?.id === k.id && (
                    <div className="ml-8 bg-surface rounded-lg p-3 space-y-2">
                      <p className="text-xs text-ink-2">Une nouvelle clé remplace celle-ci. L'ancienne peut rester acceptée un moment, le temps de mettre à jour le client.</p>
                      <div className="flex items-center gap-2 flex-wrap">
                        <label htmlFor={`grace-${k.id}`} className="text-xs text-ink-3">Délai de transition</label>
                        <select id={`grace-${k.id}`} value={rotating.grace} onChange={e => setRotating(r => ({ ...r, grace: e.target.value }))} className="bg-surface-card border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-sm">
                          {GRACES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select>
                        <button onClick={rotate} disabled={busy === `rot-${k.id}`} className={`${btn} bg-primary hover:bg-primary-light text-white`}>
                          {busy === `rot-${k.id}` ? <Loader2 size={13} className="animate-spin" /> : <RotateCw size={13} />} Faire tourner
                        </button>
                        <button onClick={() => setRotating(null)} className={`${btn} text-ink-3 hover:text-ink-1`}>Annuler</button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Service accounts */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h2 className="text-base font-semibold text-ink-1">Comptes de service</h2>
            <p className="text-xs text-ink-4">Une identité pour une application (CRM, supervision…) : une personne responsable, ses permissions, ses clés. Le désactiver coupe toutes ses clés.</p>
          </div>
          <button onClick={() => { setAccForm({ ...emptyAccount }); setKeyForm(null); }} className={`${btn} border border-overlay/8 text-ink-2 hover:text-ink-1`}>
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
            <div><p className="text-xs text-ink-3 mb-1.5">Permissions</p><Perms idPrefix="acc-perm" value={accForm.permissions} onChange={v => setAccForm(f => ({ ...f, permissions: v }))} /></div>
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
                      {!a.active && <span className="text-[10px] text-red-400">Désactivé</span>}
                    </p>
                    {a.description && <p className="text-xs text-ink-3">{a.description}</p>}
                    <p className="text-[10px] text-ink-4 mt-0.5">{`Responsable : ${a.owner_name || a.owner_id} · ${a.active_keys} clé(s) active(s)`}</p>
                    {!a.owner_staff && <p className="text-[10px] text-amber-400">La personne responsable ne fait plus partie du staff : choisis-en une autre.</p>}
                    <p className="text-[10px] text-ink-4">{a.permissions.join(', ') || 'aucune permission'}</p>
                  </div>
                  <button onClick={() => { setAccForm({ id: a.id, name: a.name, description: a.description || '', ownerId: a.owner_staff ? a.owner_id : '', permissions: a.permissions }); setKeyForm(null); }}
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
      </div>
    </div>
  );
}
