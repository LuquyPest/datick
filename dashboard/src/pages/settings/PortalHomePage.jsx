import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Activity, ArrowDown, ArrowUp, BookOpen, Copy, GripVertical, Image as ImageIcon, LayoutGrid, Link2, Loader2, Monitor, Plus, Search, Smartphone, Ticket, Trash2, Type, Upload, X } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { confirmToast } from '../../utils/confirmToast';
import { INPUT } from '../../components/ObjectPicker';
import PortalHome from '../../components/PortalHome';
import { MEMBER_LANG, STR } from '../../i18n/member';
import { getLang } from '../../i18n';
import { setDirty } from './dirty';

// Home page of the member space (v14, utils/portalHome.js): blocks one adds, moves and fills on the
// left, the page as the client will see it on the right.
const KINDS = {
  banner: { label: 'Bandeau', hint: 'Un grand titre, une image, un bouton', icon: ImageIcon, make: () => ({ title: '', text: '', image: null, color: null, align: 'left', size: 'medium', button: '', to: 'new' }) },
  search: { label: 'Recherche', hint: 'Dans les demandes et l\'aide', icon: Search, make: () => ({ title: '', hint: '' }) },
  services: { label: 'Demandes', hint: 'Les formulaires du catalogue', icon: LayoutGrid, make: () => ({ title: '', ids: [], columns: 3, grouped: true, other: true }) },
  tickets: { label: 'Ses tickets', hint: 'Les derniers du client', icon: Ticket, make: () => ({ title: '', count: 5 }) },
  articles: { label: 'Articles d\'aide', hint: 'De la base de connaissances', icon: BookOpen, make: () => ({ title: '', category: '', count: 5 }) },
  status: { label: 'État des services', hint: 'De la page de statut', icon: Activity, make: () => ({ title: '' }) },
  text: { label: 'Texte', hint: 'Une annonce, des consignes', icon: Type, make: () => ({ title: '', text: '', framed: true }) },
  links: { label: 'Liens', hint: 'Vers des pages ou des sites', icon: Link2, make: () => ({ title: '', columns: 2, items: [] }) },
};
const newId = () => `b${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
const Field = ({ label, children }) => <label className="block text-[11px] text-ink-3"><span className="block mb-0.5">{label}</span>{children}</label>;
const Check = ({ label, checked, onChange }) => <label className="flex items-center gap-2 text-xs text-ink-2"><input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />{label}</label>;
const ICON = 'tap p-1.5 rounded-md text-ink-3 hover:text-ink-1 hover:bg-overlay/6 disabled:opacity-30';

// A photo → at most 1600 px wide, lighter until it fits
function photo(file, max) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible')); };
    img.onload = () => {
      URL.revokeObjectURL(url);
      for (const [width, quality] of [[1600, 0.82], [1600, 0.65], [1200, 0.65], [900, 0.6], [640, 0.5]]) {
        const scale = Math.min(1, width / img.width), canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale)); canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const out = canvas.toDataURL('image/jpeg', quality);
        if (out.length <= max) { resolve(out); return; }
      }
      reject(new Error('Image trop lourde même réduite, choisis-en une plus simple'));
    };
    img.src = url;
  });
}

// Where a button or a link goes
function Target({ value, onChange, services, label }) {
  const url = !/^(new|tickets|help|organization|service:\d+)$/.test(value || '');
  const gone = /^service:/.test(value || '') && !services.some(s => `service:${s.id}` === value);
  return (
    <div className="space-y-1.5">
      <Field label={label}>
        <select value={url ? 'url' : value} onChange={e => onChange(e.target.value === 'url' ? '' : e.target.value)} className={INPUT}>
          <option value="new">Ouvrir un ticket</option>
          <option value="tickets">Ses tickets</option>
          <option value="help">Aide</option>
          <option value="organization">Son organisation</option>
          <option value="url">Une adresse web</option>
          {gone && <option value={value}>Une demande qui n'existe plus</option>}
          {services.length > 0 && <optgroup label="Une demande du catalogue">{services.map(s => <option key={s.id} value={`service:${s.id}`} translate="no">{s.name}</option>)}</optgroup>}
        </select>
      </Field>
      {url && <input value={value || ''} onChange={e => onChange(e.target.value.trim())} placeholder="https://" maxLength={500} aria-label="Adresse web" className={`${INPUT} font-mono`} />}
      {url && value && !/^https:\/\/\S+$/i.test(value) && <p className="text-[11px] text-amber-400">Seules les adresses https:// sont acceptées</p>}
    </div>
  );
}

const Columns = ({ b, set }) => <Field label="Colonnes"><select value={b.columns} onChange={e => set({ columns: Number(e.target.value) })} className={INPUT}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}</select></Field>;
const Count = ({ b, set, max }) => <Field label="Nombre affiché"><input type="number" min={1} max={max} value={b.count} onChange={e => set({ count: Math.min(max, Math.max(1, Number(e.target.value) || 1)) })} className={INPUT} /></Field>;

function BannerForm({ b, set, ctx }) {
  const file = useRef(null);
  const onFile = async e => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try { set({ image: await photo(f, ctx.max.image) }); } catch (err) { toast.error(err.message); }
  };
  return (
    <>
      <Field label="Texte"><textarea value={b.text} onChange={e => set({ text: e.target.value })} rows={2} maxLength={500} className={INPUT} /></Field>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => file.current?.click()} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1"><Upload size={12} aria-hidden="true" /><span>{b.image ? 'Changer l\'image' : 'Image de fond'}</span></button>
        {b.image && <button type="button" onClick={() => set({ image: null })} className="tap text-xs text-ink-3 underline hover:text-ink-1">Retirer l'image</button>}
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" onChange={onFile} className="hidden" aria-label="Image de fond" />
      </div>
      {!b.image && (
        <div className="flex flex-wrap items-center gap-2">
          <Check label="Une autre couleur que celle du portail" checked={!!b.color} onChange={v => set({ color: v ? ctx.color || '#6c5ce7' : null })} />
          {b.color && <input type="color" value={b.color} onChange={e => set({ color: e.target.value })} aria-label="Couleur du bandeau" className="w-9 h-8 rounded-lg border border-overlay/8 bg-transparent cursor-pointer p-0.5" />}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Hauteur"><select value={b.size} onChange={e => set({ size: e.target.value })} className={INPUT}><option value="small">Petite</option><option value="medium">Moyenne</option><option value="large">Grande</option></select></Field>
        <Field label="Alignement"><select value={b.align} onChange={e => set({ align: e.target.value })} className={INPUT}><option value="left">À gauche</option><option value="center">Au centre</option></select></Field>
      </div>
      <Field label="Texte du bouton (vide : pas de bouton)"><input value={b.button} onChange={e => set({ button: e.target.value })} maxLength={60} className={INPUT} /></Field>
      {b.button && <Target label="Le bouton mène à" value={b.to} onChange={to => set({ to })} services={ctx.services} />}
    </>
  );
}

function ServicesForm({ b, set, ctx }) {
  const chosen = b.ids.length > 0;
  return (
    <>
      {ctx.services.length ? (
        <fieldset className="space-y-1.5">
          <legend className="text-[11px] text-ink-3 mb-1">Demandes affichées</legend>
          <Check label="Toutes, les prochaines comprises" checked={!chosen} onChange={v => set({ ids: v ? [] : ctx.services.map(s => s.id) })} />
          {chosen && <div className="max-h-48 overflow-y-auto space-y-1 pl-4">{ctx.services.map(s => (
            <label key={s.id} className="flex items-center gap-2 text-xs text-ink-2"><input type="checkbox" checked={b.ids.includes(s.id)} disabled={b.ids.length === 1 && b.ids.includes(s.id)} onChange={e => set({ ids: e.target.checked ? [...b.ids, s.id] : b.ids.filter(x => x !== s.id) })} /><span translate="no">{s.name}</span></label>
          ))}</div>}
        </fieldset>
      ) : <p className="text-xs text-ink-3">Aucune demande dans le catalogue pour ces clients. <Link to="/reglages/catalogue" className="text-primary-light underline">Ouvrir le catalogue</Link></p>}
      <Columns b={b} set={set} />
      <Check label="Rangées par catégorie" checked={b.grouped} onChange={grouped => set({ grouped })} />
      <Check label="Proposer aussi « autre demande »" checked={b.other} onChange={other => set({ other })} />
    </>
  );
}

function LinksForm({ b, set, ctx }) {
  const setI = (n, v) => set({ items: b.items.map((x, i) => (i === n ? { ...x, ...v } : x)) });
  return (
    <>
      <Columns b={b} set={set} />
      {b.items.map((x, n) => (
        <fieldset key={n} className="rounded-lg border border-overlay/6 p-2 space-y-1.5">
          <legend className="sr-only">{`Lien ${n + 1}`}</legend>
          <div className="flex gap-1.5">
            <input value={x.icon || ''} onChange={e => setI(n, { icon: e.target.value })} maxLength={8} placeholder="📞" aria-label="Icône" className={`${INPUT} w-12! shrink-0`} />
            <input value={x.label} onChange={e => setI(n, { label: e.target.value })} maxLength={60} placeholder="Nous appeler" aria-label="Libellé du lien" className={INPUT} />
            <button type="button" onClick={() => set({ items: b.items.filter((_, i) => i !== n) })} aria-label="Retirer le lien" className={ICON}><X size={13} /></button>
          </div>
          <input value={x.description || ''} onChange={e => setI(n, { description: e.target.value })} maxLength={160} placeholder="Description (facultative)" aria-label="Description du lien" className={INPUT} />
          <Target label="Mène à" value={x.to} onChange={to => setI(n, { to })} services={ctx.services} />
        </fieldset>
      ))}
      {b.items.length < ctx.max.links && <button type="button" onClick={() => set({ items: [...b.items, { icon: '', label: '', description: '', to: 'help' }] })} className="tap inline-flex items-center gap-1 text-xs text-primary-light underline"><Plus size={12} aria-hidden="true" />Ajouter un lien</button>}
    </>
  );
}

function BlockForm({ b, set, ctx }) {
  const categories = [...new Set(ctx.articles.map(a => a.category).filter(Boolean))].sort();
  return (
    <div className="px-3 pb-3 space-y-2.5">
      <Field label="Titre"><input value={b.title} onChange={e => set({ title: e.target.value })} maxLength={100} className={INPUT} /></Field>
      {b.type === 'banner' && <BannerForm b={b} set={set} ctx={ctx} />}
      {b.type === 'search' && <Field label="Texte dans la case (vide : « Que cherches-tu ? »)"><input value={b.hint} onChange={e => set({ hint: e.target.value })} maxLength={100} className={INPUT} /></Field>}
      {b.type === 'services' && <ServicesForm b={b} set={set} ctx={ctx} />}
      {b.type === 'tickets' && <Count b={b} set={set} max={10} />}
      {b.type === 'articles' && <>
        <Field label="Catégorie"><select value={b.category} onChange={e => set({ category: e.target.value })} className={INPUT}><option value="">Toutes</option>{b.category && !categories.includes(b.category) && <option value={b.category}>{b.category}</option>}{categories.map(c => <option key={c} value={c} translate="no">{c}</option>)}</select></Field>
        <Count b={b} set={set} max={12} />
      </>}
      {b.type === 'status' && !ctx.status && <p className="text-xs text-amber-400">La page de statut n'est pas en ligne : ce bloc reste caché aux clients.</p>}
      {b.type === 'text' && <>
        <Field label="Texte"><textarea value={b.text} onChange={e => set({ text: e.target.value })} rows={6} maxLength={4000} className={INPUT} /></Field>
        <Check label="Dans un cadre" checked={b.framed} onChange={framed => set({ framed })} />
      </>}
      {b.type === 'links' && <LinksForm b={b} set={set} ctx={ctx} />}
      <Check label="Sur la moitié de la largeur" checked={b.half} onChange={half => set({ half })} />
    </div>
  );
}

// Tickets of the preview: invented, the page is not that of a given client
const SAMPLE = [128, 117, 96].map(id => ({ id, subject: STR.homePage.sample }));

const lang = getLang();

export default function PortalHomePage() {
  const [params, setParams] = useSearchParams();
  const org = /^\d+$/.test(params.get('org') || '') ? params.get('org') : '';
  const [data, setData] = useState(null);
  const [orgs, setOrgs] = useState([]);
  const [page, setPage] = useState(null);
  const [enabled, setEnabled] = useState(false);
  const [saved, setSaved] = useState('');
  const [open, setOpen] = useState(null);
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState(null);
  const [adding, setAdding] = useState(false);
  const [phone, setPhone] = useState(false);
  const [busy, setBusy] = useState(false);

  const show = useCallback(d => {
    setData(d); setPage(d.home?.page || null); setEnabled(!!d.home?.enabled);
    setSaved(JSON.stringify([d.home?.page || null, !!d.home?.enabled]));
  }, []);
  const load = useCallback(() => {
    setData(null); setOpen(null); setAdding(false);
    api.get('/portal-home', { params: { org: org || undefined, lang } }).then(r => show(r.data)).catch(err => { toast.error(err.response?.data?.error || 'Erreur'); setData({ failed: true }); });
  }, [org, show]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.get('/organizations').then(r => setOrgs(Array.isArray(r.data) ? r.data : r.data?.organizations || [])).catch(() => {}); }, []);
  const dirty = !!data && !data.failed && JSON.stringify([page, enabled]) !== saved;
  useEffect(() => { setDirty(dirty); return () => setDirty(false); }, [dirty]);

  const choose = async id => {
    if (dirty && !await confirmToast('Des modifications de cette page ne sont pas enregistrées. Les abandonner ?')) return;
    setParams(id ? { org: id } : {}, { replace: true });
  };
  const blocks = page?.blocks || [];
  const setBlocks = f => setPage(p => ({ ...p, blocks: f(p.blocks) }));
  const setBlock = (id, v) => setBlocks(l => l.map(b => (b.id === id ? { ...b, ...v } : b)));
  const place = (from, to) => setBlocks(l => { if (from === to || to < 0 || to >= l.length) return l; const n = [...l]; n.splice(to, 0, n.splice(from, 1)[0]); return n; });
  const add = type => { const b = { id: newId(), type, half: false, ...KINDS[type].make() }; setBlocks(l => [...l, b]); setOpen(b.id); setAdding(false); };
  const start = p => { setPage({ ...p, blocks: p.blocks.map(b => ({ ...b })) }); setEnabled(false); };

  const save = async () => {
    setBusy(true);
    try {
      const { data: d } = await api.put('/portal-home', { enabled, page }, { params: { org: org || undefined, lang } });
      show(d);
      toast.success(d.home.enabled ? 'Page enregistrée, en ligne' : 'Brouillon enregistré');
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const remove = async () => {
    if (!await confirmToast(org ? 'Supprimer la page de cette organisation ? Ses membres verront celle de l\'espace.' : 'Supprimer la page d\'accueil ? Les clients arriveront sur la liste de leurs tickets.')) return;
    setBusy(true);
    try { show((await api.delete('/portal-home', { params: { org: org || undefined, lang } })).data); toast.success('Page supprimée'); } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };

  const pages = new Map((data?.pages || []).map(p => [p.organizationId, p]));
  const ctx = data && !data.failed ? { ...data, services: data.services || [], articles: data.articles || [] } : null;

  return (
    <div className="p-6 space-y-5">
      <div className="max-w-4xl">
        <h1 className="text-xl font-bold text-ink-1">Page d'accueil des clients</h1>
        <p className="text-sm text-ink-3 mt-1">Sans page en ligne, un client arrive sur la liste de ses tickets.</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-ink-3">Pour qui
          <select value={org} onChange={e => choose(e.target.value)} className={`${INPUT} mt-0.5 min-w-60`}>
            <option value="">Tous les clients</option>
            {orgs.map(o => <option key={o.id} value={o.id} translate="no">{`${pages.has(o.id) ? '● ' : ''}${o.name}`}</option>)}
          </select>
        </label>
        {page && <>
          <label className="flex items-center gap-2 text-sm text-ink-1 py-1.5"><input type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)} />En ligne</label>
          <button type="button" onClick={save} disabled={busy || !dirty} className="px-3 py-2 rounded-lg text-xs font-semibold bg-primary text-white disabled:opacity-50 inline-flex items-center gap-1.5">{busy && <Loader2 size={12} className="animate-spin" />}<span>Enregistrer</span></button>
          {dirty && <span className="text-xs text-amber-400 py-2">Modifications non enregistrées</span>}
          {data?.home && <button type="button" onClick={remove} disabled={busy} className="tap ml-auto text-xs text-ink-3 underline hover:text-red-400 py-2">Supprimer la page</button>}
        </>}
      </div>
      {ctx && !ctx.portalEnabled && <p className="text-xs text-amber-400">L'espace membre est désactivé : personne ne verra cette page. <Link to="/reglages/fonctions" className="underline">Ouvrir les fonctions facultatives</Link></p>}

      {!data ? <Loader2 className="animate-spin text-ink-4" /> : data.failed ? <p className="text-sm text-ink-3">Indisponible.</p> : !page ? (
        <div className="max-w-xl rounded-2xl border border-overlay/8 bg-surface-card p-5 space-y-3">
          <p className="text-sm text-ink-1">{org ? 'Cette organisation n\'a pas sa propre page : ses membres voient celle de l\'organisation dont elle dépend, sinon celle de tous les clients.' : 'Aucune page pour l\'instant.'}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => start(data.starter)} className="px-3 py-2 rounded-lg text-xs font-semibold bg-primary text-white">Partir d'un modèle</button>
            {org && data.shared && <button type="button" onClick={() => start(data.shared)} className="px-3 py-2 rounded-lg text-xs font-semibold border border-overlay/10 text-ink-2 hover:text-ink-1">Partir de la page de tous les clients</button>}
            <button type="button" onClick={() => { start({ width: 'normal', blocks: [] }); setAdding(true); }} className="px-3 py-2 rounded-lg text-xs font-semibold border border-overlay/10 text-ink-2 hover:text-ink-1">Partir d'une page vide</button>
          </div>
        </div>
      ) : (
        <div className="grid gap-5 grid-cols-[minmax(0,1fr)] xl:grid-cols-[21rem_minmax(0,1fr)] items-start">
          <div className="min-w-0 space-y-3">
            <Field label="Largeur de la page"><select value={page.width} onChange={e => setPage(p => ({ ...p, width: e.target.value }))} className={INPUT}><option value="normal">Normale</option><option value="wide">Large</option></select></Field>
            <ol className="space-y-2" aria-label="Blocs de la page">
              {blocks.map((b, i) => {
                const K = KINDS[b.type], shown = open === b.id;
                return (
                  <li key={b.id} onDragOver={e => { if (drag !== null) { e.preventDefault(); setOver(i); } }} onDrop={e => { e.preventDefault(); if (drag !== null) place(drag, i); setDrag(null); setOver(null); }}
                    className={`rounded-xl border bg-surface-card ${over === i && drag !== null && drag !== i ? 'border-primary' : 'border-overlay/8'} ${drag === i ? 'opacity-50' : ''}`}>
                    <div className="flex items-center gap-1 p-1.5">
                      <span draggable onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.id); setDrag(i); }} onDragEnd={() => { setDrag(null); setOver(null); }} className="p-1 text-ink-4 cursor-grab" title="Glisser pour déplacer"><GripVertical size={14} aria-hidden="true" /></span>
                      <button type="button" onClick={() => setOpen(shown ? null : b.id)} aria-expanded={shown} className="tap flex-1 min-w-0 flex items-center justify-start! gap-2 text-left py-1">
                        <K.icon size={14} className="text-primary-light shrink-0" aria-hidden="true" />
                        <span className="min-w-0"><span className="block text-xs font-semibold text-ink-1">{K.label}</span>{b.title && <span className="block text-[11px] text-ink-3 truncate" translate="no">{b.title}</span>}</span>
                      </button>
                      <button type="button" onClick={() => place(i, i - 1)} disabled={i === 0} aria-label="Monter" className={ICON}><ArrowUp size={13} /></button>
                      <button type="button" onClick={() => place(i, i + 1)} disabled={i === blocks.length - 1} aria-label="Descendre" className={ICON}><ArrowDown size={13} /></button>
                      <button type="button" onClick={() => setBlocks(l => [...l.slice(0, i + 1), { ...structuredClone(b), id: newId() }, ...l.slice(i + 1)])} disabled={blocks.length >= data.max.blocks} aria-label="Dupliquer" className={ICON}><Copy size={13} /></button>
                      <button type="button" onClick={() => setBlocks(l => l.filter(x => x.id !== b.id))} aria-label="Retirer le bloc" className={`${ICON} hover:text-red-400`}><Trash2 size={13} /></button>
                    </div>
                    {shown && <BlockForm b={b} set={v => setBlock(b.id, v)} ctx={ctx} />}
                  </li>
                );
              })}
            </ol>
            {blocks.length < data.max.blocks && (
              <div className="rounded-xl border border-dashed border-overlay/15 p-2">
                <button type="button" onClick={() => setAdding(a => !a)} aria-expanded={adding} className="tap w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-semibold text-primary-light"><Plus size={13} aria-hidden="true" />Ajouter un bloc</button>
                {adding && (
                  <ul className="grid grid-cols-2 gap-1.5 mt-2">
                    {Object.entries(KINDS).map(([type, K]) => (
                      <li key={type}><button type="button" onClick={() => add(type)} className="w-full h-full text-left rounded-lg border border-overlay/8 bg-surface-card p-2 hover:border-primary/40">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-ink-1"><K.icon size={13} className="text-primary-light shrink-0" aria-hidden="true" /><span>{K.label}</span></span>
                        <span className="block text-[11px] text-ink-3 mt-0.5">{K.hint}</span>
                      </button></li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <section aria-label="Aperçu" className="xl:sticky xl:top-4 min-w-0 space-y-2">
            <div className="flex items-center gap-1">
              <h2 className="text-xs font-semibold text-ink-3 mr-auto">Aperçu</h2>
              {[[false, 'Ordinateur', Monitor], [true, 'Téléphone', Smartphone]].map(([v, label, Icon]) => (
                <button key={label} type="button" onClick={() => setPhone(v)} aria-pressed={phone === v} className={`tap inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs ${phone === v ? 'bg-primary/15 text-primary-light' : 'text-ink-3 hover:text-ink-1'}`}><Icon size={13} aria-hidden="true" /><span>{label}</span></button>
              ))}
            </div>
            <div className="rounded-2xl border border-overlay/8 bg-base p-4 xl:max-h-[calc(100vh-10rem)] overflow-y-auto">
              <div data-no-translate lang={MEMBER_LANG} className={`mx-auto ${phone ? 'max-w-sm' : page.width === 'wide' ? 'max-w-6xl' : 'max-w-3xl'}`}>
                {!blocks.length ? <div className="h-40" /> : (
                  <PortalHome page={page} ctx={{ ...ctx, guildId: '0', tickets: SAMPLE, editing: true }} wrap={(b, view) => (
                    <div className={`relative rounded-2xl ${open === b.id ? 'outline-2 outline-offset-4 outline-primary' : ''}`}>
                      <div inert>{view}{b.type === 'status' && !ctx.status && <div className="h-10 rounded-2xl border border-dashed border-overlay/15" />}</div>
                      <button type="button" onClick={() => setOpen(b.id)} tabIndex={-1} aria-hidden="true" className="absolute inset-0 rounded-2xl cursor-pointer" />
                    </div>
                  )} />
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
