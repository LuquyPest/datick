import React, { useCallback, useEffect, useId, useState } from 'react';
import { ChevronDown, ChevronUp, Copy, Loader2, Plus, Send, Trash2, Unlink, X } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../api';
import toast from 'react-hot-toast';
import EditorPage from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import useDialog from '../hooks/useDialog';
import useLeaveGuard from '../hooks/useLeaveGuard';
import { PanelState } from './Panels';
import { ask } from '../utils/ask';

// Réglages → Panels → one panel (v16.2): its message and its buttons on the left, what Discord shows on
// the right. Saving a published panel changes its message as well (web/routes/panels.js)
const LIST = '/reglages/panels';
const BASE = "w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-3 py-2 text-sm focus:outline-hidden focus:border-primary transition-colors";

const BUTTON_STYLES = [
  { value: 'primary',   label: 'Bleu',    color: 'bg-[#5865f2] text-white' },
  { value: 'secondary', label: 'Gris',    color: 'bg-[#4e5058] text-white' },
  { value: 'success',   label: 'Vert',    color: 'bg-[#248046] text-white' },
  { value: 'danger',    label: 'Rouge',   color: 'bg-[#da373c] text-white' },
];

// The panel is saved, its message on Discord is not
const NOT_UPDATED = {
  offline: 'Panel enregistré, mais le bot n\'est pas connecté : publie-le de nouveau quand il le sera.',
  gone: 'Panel enregistré, mais son message n\'est plus sur Discord : publie-le de nouveau.',
  refused: 'Panel enregistré, mais Discord a refusé la mise à jour : vérifie les droits du bot dans le salon, puis publie-le de nouveau.',
};


const NEW = { name: '', title: 'Support', description: '', color: '#6366f1', footer_text: '', image_url: '', display: 'buttons', placeholder: '', buttons: [] };
const bodyOf = p => ({ name: p.name.trim(), title: p.title || '', description: p.description || '', color: p.color, footer_text: p.footer_text || '', image_url: p.image_url || '', display: p.display, placeholder: p.placeholder || '',
  buttons: p.buttons.map(({ id, label, emoji, style, subject, form_id }) => ({ id, label, emoji: emoji || '', style, subject: subject || '', form_id: form_id || null })) });

function EmbedPreview({ panel }) {
  const color = panel.color || '#6366f1';
  const styleMap = { primary: 'bg-[#5865f2]', secondary: 'bg-[#4e5058]', success: 'bg-[#248046]', danger: 'bg-[#da373c]' };
  return (
    <div className="rounded-xl overflow-hidden bg-[#2b2d31] shadow-xl">
      <div className="flex">
        <div className="w-1 shrink-0 rounded-l-xl" style={{ backgroundColor: color }} />
        <div className="p-4 flex-1 space-y-2">
          {panel.title && (
            <p className="font-semibold text-white text-sm leading-tight">{panel.title}</p>
          )}
          {panel.description && (
            <p className="text-[#dbdee1] text-xs leading-relaxed whitespace-pre-wrap">{panel.description}</p>
          )}
          {panel.image_url && (/^https:\/\/(cdn\.discordapp\.com|media\.discordapp\.net)\//.test(panel.image_url) ? (
            <img src={panel.image_url} alt="" className="rounded-lg max-w-full mt-2" onError={e => e.target.style.display = 'none'} />
          ) : (
            // The dashboard CSP only loads Discord-hosted images; Discord itself will display any HTTPS image
            <p className="mt-2 text-[11px] text-ink-4 break-all">🖼️ Image (aperçu indisponible ici, visible sur Discord) : {panel.image_url}</p>
          ))}
          {panel.footer_text && (
            <p className="text-[#949ba4] text-[10px] pt-1 border-t border-overlay/10">{panel.footer_text}</p>
          )}
        </div>
      </div>
      {panel.display === 'select' && panel.buttons?.length > 0 && (
        <div className="px-4 pb-4 pt-1">
          <label className="sr-only" htmlFor="panel-list">Liste du panel</label>
          <select id="panel-list" translate="no" defaultValue="" className="w-full rounded-lg bg-[#1e1f22] border border-[#80848e] px-3 py-2 text-sm text-[#dbdee1]">
            <option value="">{panel.placeholder || 'Choisis dans la liste…'}</option>
            {panel.buttons.map((b, i) => <option key={i} value={i}>{`${b.emoji ? `${b.emoji} ` : ''}${b.label || 'Bouton'}`}</option>)}
          </select>
        </div>
      )}
      {panel.display !== 'select' && panel.buttons?.length > 0 && (
        <div className="px-4 pb-4 pt-1 flex flex-wrap gap-2">
          {panel.buttons.map((btn, i) => (
            <button key={i} type="button" className={`px-4 py-1.5 rounded-sm text-sm font-medium text-white ${styleMap[btn.style] || styleMap.primary} flex items-center gap-1.5`}>
              {btn.emoji && <span>{btn.emoji}</span>}
              {btn.label || 'Bouton'}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ButtonRow({ btn, index, total, forms, list, onChange, onRemove, onMove }) {
  const form = forms.find(f => f.id === btn.form_id);
  const uid = useId();
  return (
    <div className="bg-surface border border-overlay/6 rounded-xl p-3 space-y-2">
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold text-ink-3 flex-1">Bouton {index + 1}</span>
        <button aria-label={`Monter le bouton ${index + 1}`} onClick={() => onMove(index, -1)} disabled={index === 0} className="p-1 text-ink-4 hover:text-ink-2 disabled:opacity-30">
          <ChevronUp size={13} />
        </button>
        <button aria-label={`Descendre le bouton ${index + 1}`} onClick={() => onMove(index, 1)} disabled={index === total - 1} className="p-1 text-ink-4 hover:text-ink-2 disabled:opacity-30">
          <ChevronDown size={13} />
        </button>
        <button aria-label={`Retirer le bouton ${index + 1}`} onClick={() => onRemove(index)} className="p-1 text-red-400 hover:text-red-400">
          <X size={13} />
        </button>
      </div>
      <div className="grid grid-cols-[1fr_5rem] @md:grid-cols-[1fr_5rem_7.5rem] gap-2">
        <input type="text" value={btn.label} maxLength={80}
          onChange={e => onChange(index, 'label', e.target.value)}
          placeholder="Label du bouton" aria-label="Label du bouton" className={BASE} />
        <input type="text" value={btn.emoji || ''} maxLength={50}
          onChange={e => onChange(index, 'emoji', e.target.value)}
          placeholder="🎫" aria-label="Emoji du bouton" className={BASE + " text-center"} />
        {!list && <select value={btn.style} onChange={e => onChange(index, 'style', e.target.value)} aria-label="Couleur du bouton" className={BASE + " cursor-pointer col-span-2 @md:col-span-1"}>
          {BUTTON_STYLES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>}
      </div>
      <div className="grid grid-cols-1 @md:grid-cols-2 gap-2">
        <div>
          <label htmlFor={`${uid}-1`} className="text-[10px] text-ink-4 mb-1 block">Sujet de ticket (optionnel)</label>
          <input id={`${uid}-1`} type="text" list="panel-subjects" value={btn.subject || ''} maxLength={100}
            onChange={e => onChange(index, 'subject', e.target.value)}
            placeholder="Sujet" className={BASE} />
        </div>
        <div>
          <label htmlFor={`${uid}-2`} className="text-[10px] text-ink-4 mb-1 block">Formulaire (optionnel)</label>
          <select id={`${uid}-2`} value={btn.form_id ?? ''} onChange={e => onChange(index, 'form_id', e.target.value ? parseInt(e.target.value) : null)}
            className={BASE + " cursor-pointer"}>
            <option value="">— Aucun —</option>
            {forms.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
        </div>
      </div>
      <p className="text-[11px] text-ink-3">
        {form ? <><span>Un clic pose</span> <Link to={`/reglages/formulaires/${form.id}`} translate="no" className="text-primary-light underline">{form.name}</Link> <span>{`(${form.fields.length} question(s))`}</span></>
          : btn.subject ? 'Un clic ouvre le ticket tout de suite.' : 'Un clic demande le sujet, puis ouvre le ticket.'}
      </p>
    </div>
  );
}

function PublishModal({ panel, channels, onDone, onClose }) {
  const dialogRef = useDialog(onClose);
  const [channelId, setChannelId] = useState(panel.channel_id || '');
  const [loading, setLoading]     = useState(false);

  const publish = async () => {
    if (!channelId) { toast.error('Sélectionne un salon'); return; }
    setLoading(true);
    try {
      await api.post(`/panels/${panel.id}/publish`, { channel_id: channelId });
      toast.success('Panel publié !');
      onDone();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Erreur lors de la publication');
    } finally {
      setLoading(false);
    }
  };

  const unpublish = async () => {
    if (!await ask('Retirer le message Discord ?')) return;
    setLoading(true);
    try {
      await api.delete(`/panels/${panel.id}/publish`);
      toast.success('Message Discord supprimé');
      onDone();
    } catch (err) {
      toast.error(err.response?.data?.error || 'Erreur');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div ref={dialogRef} className="bg-surface-card border border-overlay/8 rounded-2xl p-6 w-full max-w-sm shadow-2xl space-y-4"
           onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink-1">Publier le panel</h3>
          <button aria-label="Fermer" onClick={onClose} className="text-ink-4 hover:text-ink-2"><X size={16} /></button>
        </div>

        <div>
          <label htmlFor="panel-channel" className="text-xs text-ink-3 block mb-1">Salon de destination</label>
          {channels.length > 0 ? (
            <select id="panel-channel" value={channelId} onChange={e => setChannelId(e.target.value)} className={BASE + " cursor-pointer"}>
              <option value="">— Choisir un salon —</option>
              {channels.map(ch => <option key={ch.id} value={ch.id}>#{ch.name}</option>)}
            </select>
          ) : (
            <input id="panel-channel" type="text" value={channelId} onChange={e => setChannelId(e.target.value)}
              placeholder="ID du salon Discord" className={BASE} />
          )}
        </div>

        {panel.message_id && (
          <p className="text-xs text-ink-4 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
            Déjà publié
          </p>
        )}

        <div className="flex gap-2">
          <button onClick={publish} disabled={loading}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-primary hover:bg-primary-light text-white text-sm font-medium transition-colors disabled:opacity-50">
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
            Publier
          </button>
          {panel.message_id && (
            <button aria-label="Retirer le message Discord" onClick={unpublish} disabled={loading}
              className="px-3 py-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 text-sm transition-colors disabled:opacity-50">
              <Unlink size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PanelPage() {
  const { panelId } = useParams(), navigate = useNavigate(), isNew = panelId === 'nouveau';
  const [saved, setSaved] = useState(null), [p, setP] = useState(null), [failed, setFailed] = useState(''), [busy, setBusy] = useState(false), [publishing, setPublishing] = useState(false);
  const [ctx, setCtx] = useState({ forms: [], channels: [], subjects: [] });
  const open = x => { setSaved(x); setP(x); };
  const load = useCallback(() => {
    setFailed('');
    if (isNew) { open(NEW); return; }
    api.get('/panels').then(r => { const found = (Array.isArray(r.data) ? r.data : []).find(x => String(x.id) === panelId); if (found) open({ ...NEW, ...found }); else setFailed('Panel introuvable'); })
      .catch(err => setFailed(err.response?.data?.error || 'Erreur'));
  }, [panelId, isNew]);
  useEffect(() => { setP(null); load(); }, [load]);
  useEffect(() => {
    Promise.all([api.get('/forms'), api.get('/discord/channels'), api.get('/config')].map(x => x.catch(() => ({ data: null }))))
      .then(([f, c, g]) => setCtx({ forms: Array.isArray(f.data) ? f.data : [], channels: Array.isArray(c.data) ? c.data : [], subjects: Array.isArray(g.data?.ticketSubjects) ? g.data.ticketSubjects : [] }));
  }, []);
  const dirty = !!p && JSON.stringify(bodyOf(p)) !== JSON.stringify(bodyOf(saved));
  useLeaveGuard(dirty);
  if (failed) return <p role="alert" className="p-6 text-sm text-ink-3">{failed}</p>;
  if (!p) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const set = patch => setP(x => ({ ...x, ...patch }));
  const { buttons } = p, list = p.display === 'select';
  const moveButton = (i, d) => { const l = [...buttons]; [l[i], l[i + d]] = [l[i + d], l[i]]; set({ buttons: l }); };
  const act = async (fn, then) => { setBusy(true); try { then((await fn()).data); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); } setBusy(false); };
  const save = () => act(() => (isNew ? api.post('/panels', bodyOf(p)) : api.patch(`/panels/${p.id}`, bodyOf(p))), ({ discord, ...x }) => {
    if (discord && !discord.ok) toast.error(NOT_UPDATED[discord.reason] || NOT_UPDATED.refused, { duration: 9000 });
    else toast.success(discord ? 'Panel et message Discord mis à jour !' : isNew ? 'Panel créé !' : 'Panel mis à jour !');
    open({ ...NEW, ...x });
    if (isNew) navigate(`${LIST}/${x.id}`, { replace: true });
  });
  const copy = () => act(() => api.post(`/panels/${p.id}/copy`), x => { toast.success('Panel copié : la copie n\'est pas publiée'); navigate(`${LIST}/${x.id}`); });
  const remove = async () => await ask(`Supprimer le panel « ${saved.name} » ? Le message Discord sera aussi supprimé.`) && act(() => api.delete(`/panels/${p.id}`), () => { toast.success('Panel supprimé'); setP(saved); navigate(LIST); });
  const ready = p.name.trim() && buttons.every(b => b.label.trim());
  return (
    <>
      {publishing && <PublishModal panel={saved} channels={ctx.channels} onDone={() => { setPublishing(false); load(); }} onClose={() => setPublishing(false)} />}
      <EditorPage list={LIST} listLabel="Panels" title={p.name || 'Nouveau panel'} dirty={dirty} badge={!isNew && <PanelState panel={saved} channels={ctx.channels} />} previewLabel="Prévisualisation" preview={<EmbedPreview panel={p} />}
        actions={<>
          {!isNew && <button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>}
          {!isNew && <button type="button" onClick={copy} disabled={busy || dirty} className={SECONDARY}><Copy size={12} aria-hidden="true" />Copier</button>}
          {!isNew && <button type="button" onClick={() => setPublishing(true)} disabled={busy || dirty || !buttons.length} title={dirty ? 'Enregistre d\'abord' : undefined} className={SECONDARY}><Send size={12} aria-hidden="true" />{saved.message_id ? 'Publier de nouveau' : 'Publier'}</button>}
          <button type="button" onClick={save} disabled={busy || !ready || (!isNew && !dirty)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{isNew ? 'Créer le panel' : 'Enregistrer'}</button>
        </>}>
        {saved.outdated && <p role="status" className="rounded-xl border border-amber-500/25 bg-amber-500/8 px-4 py-3 text-sm text-ink-2">Le panel a changé depuis sa publication : le message sur Discord montre encore l'ancienne version. Publie-le de nouveau pour le mettre à jour.</p>}
        <section className="@container rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-4">
          <div className="grid grid-cols-1 @md:grid-cols-2 gap-4">
            <div><label htmlFor="panels-3" className="text-xs text-ink-3 block mb-1">Nom interne</label><input id="panels-3" type="text" value={p.name} onChange={e => set({ name: e.target.value })} maxLength={100} placeholder="Nom interne" className={BASE} /></div>
            <div><label htmlFor="panels-4" className="text-xs text-ink-3 block mb-1">Titre de l'embed</label><input id="panels-4" type="text" value={p.title || ''} onChange={e => set({ title: e.target.value })} maxLength={256} placeholder="Support" className={BASE} /></div>
          </div>
          <div><label htmlFor="panels-5" className="text-xs text-ink-3 block mb-1">Description</label><textarea id="panels-5" rows={4} value={p.description || ''} onChange={e => set({ description: e.target.value })} maxLength={4000} placeholder="Description" className={BASE} /></div>
          <div className="grid grid-cols-[auto_1fr] @md:grid-cols-[auto_1fr_1fr] gap-3 items-end">
            <div><label htmlFor="panels-6" className="text-xs text-ink-3 block mb-1">Couleur</label><input id="panels-6" type="color" value={p.color} onChange={e => set({ color: e.target.value })} className="h-9 w-14 rounded-lg border border-overlay/8 bg-surface cursor-pointer p-1" /></div>
            <div><label htmlFor="panels-7" className="text-xs text-ink-3 block mb-1">Image (URL)</label><input id="panels-7" type="text" value={p.image_url || ''} onChange={e => set({ image_url: e.target.value })} placeholder="https://…" className={BASE} /></div>
            <div className="col-span-2 @md:col-span-1"><label htmlFor="panels-8" className="text-xs text-ink-3 block mb-1">Footer</label><input id="panels-8" type="text" value={p.footer_text || ''} onChange={e => set({ footer_text: e.target.value })} maxLength={256} placeholder="Texte de pied" className={BASE} /></div>
          </div>
        </section>
        <section className="@container rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3">
          <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-ink-2">
            <legend className="text-xs text-ink-3 mb-1.5">Présentation</legend>
            <label className="inline-flex items-center gap-2"><input type="radio" name="panel-display" checked={!list} onChange={() => set({ display: 'buttons' })} className="accent-primary" />Boutons</label>
            <label className="inline-flex items-center gap-2"><input type="radio" name="panel-display" checked={list} onChange={() => set({ display: 'select' })} className="accent-primary" />Liste déroulante</label>
          </fieldset>
          {list && <div><label htmlFor="panels-9" className="text-xs text-ink-3 block mb-1">Texte de la liste fermée</label><input id="panels-9" type="text" value={p.placeholder || ''} onChange={e => set({ placeholder: e.target.value })} maxLength={150} placeholder="Choisis dans la liste…" className={BASE} /></div>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink-1">{`Boutons (${buttons.length}/25)`}</h2>
            {buttons.length < 25 && <button type="button" onClick={() => set({ buttons: [...buttons, { label: '', emoji: '', style: 'primary', subject: '', form_id: null }] })} className={SECONDARY}><Plus size={12} aria-hidden="true" />Ajouter un bouton</button>}
          </div>
          {buttons.length === 0 && <p className="text-xs text-ink-3 text-center py-4 border border-dashed border-overlay/8 rounded-xl">Aucun bouton</p>}
          {buttons.map((b, i) => <ButtonRow key={b.id || `n${i}`} btn={b} index={i} total={buttons.length} forms={ctx.forms} list={list} onChange={(_, k, v) => set({ buttons: buttons.map((x, j) => (j === i ? { ...x, [k]: v } : x)) })} onRemove={() => set({ buttons: buttons.filter((_, j) => j !== i) })} onMove={moveButton} />)}
          <datalist id="panel-subjects">{ctx.subjects.map(x => <option key={x} value={x} />)}</datalist>
        </section>
      </EditorPage>
    </>
  );
}
