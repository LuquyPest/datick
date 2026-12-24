import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, KeyRound, Loader2, PanelRight, Puzzle, Send, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import { PRIMARY, SECONDARY } from '../../components/RecordPage';
import { fmtDate } from '../../utils/format';
import { confirmToast } from '../../utils/confirmToast';

const CARD = 'bg-surface-card border border-overlay/6 rounded-2xl';
// What an extension asks for: read by the owner before it is offered, by a founder before it is installed
function Asks({ i }) {
  const row = (Icon, label, values) => <li className="flex items-start gap-2"><Icon size={13} className="mt-0.5 shrink-0 text-ink-4" aria-hidden="true" /><p className="min-w-0 wrap-anywhere"><span className="text-ink-2">{label}</span>{values?.length > 0 && <> : <span translate="no">{values.join(', ')}</span></>}</p></li>;
  return (
    <ul className="space-y-1 text-xs text-ink-3">
      {i.panel && row(PanelRight, 'Affiche un panneau à côté des tickets')}
      {i.permissions.length > 0 ? row(KeyRound, 'Reçoit une clé d\'API avec ces droits', i.permissions) : row(KeyRound, 'Ne demande aucun droit sur l\'API')}
      {i.events.length > 0 && row(Send, 'Est prévenue de ces événements', i.events)}
      {i.hosts.length > 0 && row(ExternalLink, 'Échange avec', i.hosts)}
    </ul>
  );
}
const manifestOf = text => (/^https:\/\//.test(text) ? { manifestUrl: text } : { manifest: text });

// Instance → Extensions (v14.6, utils/extensionCatalog.js): what the spaces are offered. v21.5: read before it
// is added, and which spaces use it
export default function Extensions() {
  const [items, setItems] = useState(null), [usage, setUsage] = useState(null), [src, setSrc] = useState(''), [read, setRead] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => {
    api.get('/instance/extensions').then(r => setItems(r.data.items)).catch(() => setItems(false));
    api.get('/instance/extensions/usage').then(r => setUsage(r.data)).catch(() => setUsage(null));
  }, []);
  const run = async fn => { setBusy(true); try { await fn(); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } setBusy(false); };
  const preview = () => run(async () => setRead((await api.post('/instance/extensions/preview', manifestOf(src.trim()))).data));
  const add = () => run(async () => { const { data } = await api.post('/instance/extensions', manifestOf(src.trim())); setItems(data.items); setSrc(''); setRead(null); toast.success('Extension ajoutée au catalogue'); });
  const remove = i => confirmToast(`Retirer « ${i.name} » du catalogue ? Les espaces qui l'ont installée la gardent.`, () => run(async () => { const { data } = await api.delete(`/instance/extensions/${i.id}`); setItems(data.items); toast.success('Extension retirée du catalogue'); }));
  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-ink-1">Catalogue d'extensions</h1>
        <p className="text-sm text-ink-3 mt-1">Les extensions que tu ajoutes ici sont proposées à tous les espaces. Leurs fondateurs les installent en un clic, après avoir vu ce qu'elles demandent.</p>
      </div>
      {items === null ? <Loader2 size={16} className="animate-spin text-ink-4 m-5" /> : !items ? <p role="alert" className="text-sm text-ink-3">Indisponible.</p> : items.length === 0
        ? <p className={`${CARD} text-sm text-ink-3 text-center px-5 py-10`}>Aucune extension dans le catalogue</p>
        : (
          <ul className="space-y-3">
            {items.map(i => {
              const spaces = usage?.[i.name] || [];
              return (
                <li key={i.id} className={`${CARD} px-5 py-4 flex items-start gap-3`}>
                  <Puzzle size={16} className="mt-0.5 shrink-0 text-primary-light" aria-hidden="true" />
                  <div className="flex-1 min-w-0 space-y-2">
                    <div>
                      <h2 className="text-sm font-semibold text-ink-1 wrap-anywhere" translate="no">{`${i.name}${i.version ? ` ${i.version}` : ''}`}</h2>
                      {i.description && <p className="text-xs text-ink-3 wrap-anywhere" translate="no">{i.description}</p>}
                    </div>
                    <Asks i={i} />
                    <p className="text-xs text-ink-3"><span>{`Ajoutée le ${fmtDate(i.addedAt, { dateStyle: 'short' })}`}</span>{usage && <> · <span>{spaces.length ? `Installée dans ${spaces.length} espace(s)` : 'Installée nulle part'}</span></>}</p>
                    {spaces.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5">
                        {spaces.map(s => <li key={s.id}><Link to={`/instance/guilds/${s.id}`} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-overlay/8 text-xs text-ink-2 hover:text-ink-1"><span translate="no">{s.name}</span>{s.version && s.version !== i.version && <span className="text-amber-400">{`version ${s.version}`}</span>}{!s.active && <span className="text-ink-3">en pause</span>}</Link></li>)}
                      </ul>
                    )}
                  </div>
                  <button type="button" disabled={busy} onClick={() => remove(i)} aria-label={`Retirer « ${i.name} » du catalogue`} title="Retirer" className="tap p-1.5 rounded-lg text-ink-4 hover:text-red-400 hover:bg-red-400/10"><Trash2 size={14} /></button>
                </li>
              );
            })}
          </ul>
        )}
      <section className={`${CARD} p-5 space-y-3`} aria-labelledby="ajout">
        <h2 id="ajout" className="text-sm font-semibold text-ink-1">Ajouter une extension</h2>
        <p className="text-xs text-ink-3">Colle son manifeste (JSON) ou son adresse https. Le même nom remplace la version du catalogue ; les espaces gardent celle qu'ils ont installée.</p>
        <textarea id="cat-src" aria-labelledby="ajout" value={src} onChange={e => { setSrc(e.target.value); setRead(null); }} rows={5} placeholder="https://extension.example.com/manifest.json" className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-xs font-mono" />
        {read && (
          <div role="status" className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-2">
            <p className="text-sm font-semibold text-ink-1 wrap-anywhere" translate="no">{`${read.item.name}${read.item.version ? ` ${read.item.version}` : ''}`}</p>
            {read.item.description && <p className="text-xs text-ink-3 wrap-anywhere" translate="no">{read.item.description}</p>}
            <Asks i={read.item} />
            {read.replaces && <p className="text-xs text-amber-400">{read.replaces.version ? `Remplace la version ${read.replaces.version} du catalogue.` : 'Remplace celle du catalogue.'}</p>}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {read ? <><button type="button" disabled={busy} onClick={add} className={PRIMARY}>Ajouter au catalogue</button><button type="button" disabled={busy} onClick={() => setRead(null)} className={SECONDARY}>Annuler</button></>
            : <button type="button" disabled={busy || !src.trim()} onClick={preview} className={PRIMARY}>{busy && <Loader2 size={13} className="animate-spin" />}Lire ce qu'elle demande</button>}
        </div>
      </section>
    </div>
  );
}
