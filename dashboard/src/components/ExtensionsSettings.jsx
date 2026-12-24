import React, { useEffect, useState } from 'react';
import { Loader2, Power, Trash2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import TestButton from './TestButton';
import { Connections, SaveStep, useIntegrations, useParam } from './Connections';
import { INPUT } from './MessagingSettings';
import { SECONDARY } from './RecordPage';
import { apiPermLabel } from '../utils/apiPermissions';
import { eventLabel } from '../utils/webhookEvents';
import { ask } from '../utils/ask';

// Paramètres → Intégrations → Extensions (v7, utils/extensions.js): founders. v20.3: what an extension asks
// for is read before it is installed
const EXAMPLE = '{\n  "name": "Mon extension",\n  "version": "1.0.0",\n  "panel": { "url": "https://extension.example.com/panneau", "height": 240 },\n  "permissions": ["read_tickets"],\n  "webhook": { "url": "https://extension.example.com/evenements", "events": ["ticket_open", "ticket_close"] }\n}';
const host = u => { try { return new URL(u).host; } catch { return ''; } };

// What it sees and receives, in words. panel, webhook: the host each one goes to
function Asks({ permissions = [], events = [], panel, webhook }) {
  const row = (title, value) => <div className="grid gap-x-3 sm:grid-cols-[11rem_1fr]"><dt className="text-ink-3">{title}</dt><dd className="text-ink-2 wrap-anywhere">{value}</dd></div>;
  const list = (items, label) => <ul className="list-disc pl-4">{items.map(i => <li key={i}>{label(i)}</li>)}</ul>;
  return (
    <dl className="space-y-2 text-xs">
      {row('Droits sur l\'API', permissions.length ? list(permissions, apiPermLabel) : 'Aucun droit')}
      {webhook && row('Événements reçus', <><span translate="no">{webhook}</span>{list(events, eventLabel)}</>)}
      {panel && row('Panneau sur le ticket', <span translate="no">{panel}</span>)}
    </dl>
  );
}

export default function ExtensionsSettings() {
  const [d, setD] = useState(null);
  const [src, setSrc] = useState('');
  const [secrets, setSecrets] = useState(null);
  const [seen, setSeen] = useState(null), [busy, setBusy] = useState(false);
  const integrations = useIntegrations(), [, setOpen] = useParam('branchement');
  useEffect(() => { api.get('/extensions').then(r => setD(r.data?.permissions ? r.data : false)).catch(() => setD(false)); }, []);
  if (d === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!d) return <p className="text-xs text-ink-3">Indisponible.</p>;
  const given = () => (/^https:\/\//.test(src.trim()) ? { manifestUrl: src.trim() } : { manifest: src });
  const check = async () => { setBusy(true); try { setSeen((await api.post('/extensions/check', given())).data); } catch (err) { setSeen(null); toast.error(err.response?.data?.error || 'Erreur'); } setBusy(false); };
  const install = async (chosen = null) => {
    try {
      const body = chosen || given();
      const r = await api.post('/extensions', body);
      setSecrets({ name: r.data.extension.name, apiKey: r.data.apiKey, webhookSecret: r.data.webhookSecret }); setSrc(''); setSeen(null); setOpen(String(r.data.extension.id)); integrations.reload();
      setD((await api.get('/extensions')).data); toast.success('Extension installée');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const act = async p => { try { const r = await p; if (r.data?.extensions) setD(x => ({ ...x, extensions: r.data.extensions })); integrations.reload(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } };
  return (
    <div className="space-y-2.5">
      <p className="text-xs text-ink-3">Une extension ajoute un panneau à la fiche ticket (dans un cadre isolé), reçoit les événements choisis, et appelle l'API v3 avec une clé limitée à ses permissions.</p>
      {d.extensions.length > 0 && <Connections label="Extensions installées" integrations={integrations} items={d.extensions.map(e => ({ id: `extension:${e.id}`, key: String(e.id), kind: 'extension', name: `${e.name}${e.version ? ` ${e.version}` : ''}`, body: <>
        {e.description && <p className="text-xs text-ink-3 wrap-anywhere" translate="no">{e.description}</p>}
        <Asks permissions={e.permissions} events={e.webhook?.events} webhook={e.webhook && host(e.webhook.url)} panel={e.panel?.origin && host(e.panel.origin)} />
        <div className="flex flex-wrap items-center gap-2">
          {e.webhook && <TestButton url={`/extensions/${e.id}/test`} label="Tester le webhook" onDone={integrations.reload} />}
          <button type="button" onClick={() => act(api.patch(`/extensions/${e.id}`, { active: !e.active }))} className={SECONDARY}><Power size={12} aria-hidden="true" />{e.active ? 'Mettre en pause' : 'Mettre en service'}</button>
          <button type="button" onClick={async () => await ask(`Supprimer l'extension « ${e.name} » ? Sa clé API cesse aussitôt de marcher.`) && act(api.delete(`/extensions/${e.id}`))} aria-label={`Supprimer l'extension « ${e.name} »`} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>
        </div>
      </> }))} />}
      {secrets && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/8 p-3 text-xs space-y-1" role="status">
          <p className="font-semibold text-ink-1">{`À donner à « ${secrets.name} », affiché une seule fois :`}</p>
          {secrets.apiKey && <p>Clé API : <code className="break-all" translate="no">{secrets.apiKey}</code></p>}
          {secrets.webhookSecret && <p>Secret des webhooks (signature X-Datick-Signature-256) : <code className="break-all" translate="no">{secrets.webhookSecret}</code></p>}
          <button type="button" onClick={() => setSecrets(null)} className="underline text-ink-3">J'ai noté</button>
        </div>
      )}
      {d.catalog?.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-ink-2">Catalogue de l'instance</p>
          <ul className="space-y-1.5">
            {d.catalog.map(c => {
              const has = d.extensions.some(e => e.name === c.name);
              return (
                <li key={c.id} className="rounded-xl border border-overlay/8 p-2.5 text-xs flex items-start gap-3">
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <p className="font-medium text-ink-1 break-words" translate="no">{`${c.name}${c.version ? ` ${c.version}` : ''}`}</p>
                    {c.description && <p className="text-ink-3 break-words" translate="no">{c.description}</p>}
                    <p className="text-ink-4 break-words">{[c.panel && 'panneau', c.events.length && `webhook (${c.events.join(', ')})`, c.permissions.length && `API : ${c.permissions.join(', ')}`].filter(Boolean).join(' · ')}</p>
                  </div>
                  <button type="button" disabled={has} onClick={() => install({ catalogId: c.id })} aria-label={has ? undefined : `Installer « ${c.name} »`} className="shrink-0 px-3 py-1.5 rounded-lg font-semibold border border-overlay/8 text-ink-1 hover:bg-overlay/6 disabled:opacity-60">{has ? 'Installée' : 'Installer'}</button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <div className="space-y-2">
        <label className="block text-xs font-semibold text-ink-2">Manifeste de l'extension (JSON) ou son adresse https
          <textarea value={src} onChange={e => { setSrc(e.target.value); setSeen(null); }} rows={6} placeholder={EXAMPLE} className={`${INPUT} mt-1 font-mono font-normal`} />
        </label>
        {seen ? (
          <div role="status" className="rounded-xl border border-overlay/15 p-3 space-y-3">
            <p className="text-sm font-semibold text-ink-1" translate="no">{`${seen.name}${seen.version ? ` ${seen.version}` : ''}`}</p>
            {seen.description && <p className="text-xs text-ink-3" translate="no">{seen.description}</p>}
            <Asks {...seen} panel={seen.panel && host(seen.panel)} />
            {seen.installed && <p className="text-xs text-amber-400">Une extension du même nom est déjà installée.</p>}
            <SaveStep onClick={() => install()} label="Installer"><button type="button" onClick={() => setSeen(null)} className={SECONDARY}>Annuler</button></SaveStep>
          </div>
        ) : <button type="button" disabled={!src.trim() || busy} onClick={check} className={SECONDARY}>Lire ce qu'elle demande</button>}
      </div>
    </div>
  );
}
