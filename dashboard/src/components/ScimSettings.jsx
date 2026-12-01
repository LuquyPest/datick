import React, { useEffect, useState } from 'react';
import { Users, Copy, Plus, Trash2, Loader2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';

// Instance → Connexion → SCIM 2.0 (v9, utils/scim.js): the identity provider creates, changes and
// disables the accounts; a group gives a space and a role only through a mapping set here
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2.5 py-1.5 text-xs focus:outline-hidden focus:border-primary';

export default function ScimSettings() {
  const [s, setS] = useState(null);
  const [guilds, setGuilds] = useState([]);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get('/instance/scim').then(r => setS(r.data)).catch(() => setS(false));
    api.get('/instance/guilds').then(r => setGuilds((r.data || []).filter(g => g.status === 'active'))).catch(() => {});
  }, []);
  if (!s || !Array.isArray(s.mappings)) return null; // not answered (or an older server): nothing to show
  const copy = v => navigator.clipboard?.writeText(v).then(() => toast.success('Copié')).catch(() => {});
  const setMap = (i, k, v) => setS(x => ({ ...x, mappings: x.mappings.map((m, j) => (j === i ? { ...m, [k]: v } : m)) }));
  const save = async () => {
    setBusy(true);
    try { const r = await api.put('/instance/scim', { enabled: s.enabled, mappings: s.mappings }); setS(r.data); toast.success('SCIM enregistré'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const generate = async () => {
    try { const r = await api.post('/instance/scim/token'); setToken(r.data.token); setS(x => ({ ...x, tokenSet: true, tokenAt: r.data.tokenAt })); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  return (
    <section className="bg-surface-card border border-overlay/6 rounded-2xl p-5 space-y-3">
      <h2 className="text-sm font-semibold text-ink-1 inline-flex items-center gap-2"><Users size={15} aria-hidden="true" />SCIM 2.0</h2>
      <p className="text-xs text-ink-3">Le fournisseur d'identité (Entra ID, Okta, Authentik, Keycloak…) crée, modifie et désactive les comptes du staff. Un compte créé ainsi se connecte par SAML. Un groupe ne donne accès à un espace que s'il est associé ci-dessous.</p>
      <label className="flex items-center gap-2 text-sm text-ink-1"><input type="checkbox" checked={!!s.enabled} onChange={e => setS(x => ({ ...x, enabled: e.target.checked }))} className="accent-primary" />Activer le provisionnement SCIM</label>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="text-[11px] text-ink-3">Adresse SCIM (Tenant URL)
          <div className="flex gap-1 mt-0.5"><input readOnly value={s.url} aria-label="Adresse SCIM (Tenant URL)" className={`${INPUT} font-mono`} translate="no" /><button type="button" onClick={() => copy(s.url)} aria-label="Copier l'adresse SCIM" className="px-2 rounded-lg border border-overlay/8 text-ink-3 hover:text-ink-1"><Copy size={12} /></button></div>
        </div>
        <div className="text-[11px] text-ink-3">Jeton (Secret Token)
          {token ? (
            <div className="flex gap-1 mt-0.5"><input readOnly value={token} aria-label="Jeton (Secret Token)" className={`${INPUT} font-mono`} translate="no" /><button type="button" onClick={() => copy(token)} aria-label="Copier le jeton" className="px-2 rounded-lg border border-overlay/8 text-ink-3 hover:text-ink-1"><Copy size={12} /></button></div>
          ) : (
            <div className="mt-0.5"><button type="button" onClick={generate} className="px-3 py-1.5 rounded-lg text-xs border border-overlay/8 text-ink-2 hover:bg-overlay/4">{s.tokenSet ? 'Générer un nouveau jeton' : 'Générer un jeton'}</button></div>
          )}
        </div>
      </div>
      {token && <p className="text-[11px] text-amber-400">Copie-le maintenant : il ne sera plus affiché. L'ancien jeton ne marche plus.</p>}
      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-ink-2 mb-1">Groupes associés</legend>
        {s.mappings.length === 0 && <p className="text-[11px] text-ink-4">Aucun groupe associé : les comptes sont créés, sans accès à un espace.</p>}
        {s.mappings.map((m, i) => (
          <div key={i} className="grid gap-2 grid-cols-[1fr_1fr_auto_auto] items-end">
            <label className="block text-[11px] text-ink-3">Nom du groupe chez le fournisseur<input value={m.group} onChange={e => setMap(i, 'group', e.target.value)} className={`${INPUT} mt-0.5`} /></label>
            <label className="block text-[11px] text-ink-3">Espace
              <select value={m.guildId} onChange={e => setMap(i, 'guildId', e.target.value)} className={`${INPUT} mt-0.5`}>
                <option value="">—</option>
                {guilds.map(g => <option key={g.guild_id} value={g.guild_id}>{g.guild_name}</option>)}
              </select>
            </label>
            <label className="block text-[11px] text-ink-3">Rôle
              <select value={m.role} onChange={e => setMap(i, 'role', e.target.value)} className={`${INPUT} mt-0.5`}>
                <option value="support">Support</option><option value="fondateur">Fondateur</option>
              </select>
            </label>
            <button type="button" onClick={() => setS(x => ({ ...x, mappings: x.mappings.filter((_, j) => j !== i) }))} aria-label="Retirer l'association" className="p-2 text-ink-4 hover:text-red-400"><Trash2 size={13} /></button>
          </div>
        ))}
        <button type="button" onClick={() => setS(x => ({ ...x, mappings: [...x.mappings, { group: '', guildId: guilds[0]?.guild_id || '', role: 'support' }] }))}
          className="text-xs text-primary-light inline-flex items-center gap-1"><Plus size={12} />Associer un groupe</button>
      </fieldset>
      <button type="button" onClick={save} disabled={busy} className="px-4 py-2 rounded-lg text-sm font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-2">
        {busy && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}Enregistrer
      </button>
    </section>
  );
}
