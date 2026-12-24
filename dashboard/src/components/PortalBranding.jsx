import React, { useId, useRef } from 'react';
import { Image as ImageIcon, Link2, MessageSquareText, Palette, Plus, ScrollText, ShieldCheck, Trash2, Upload } from 'lucide-react';
import Folds from './Fold';
import toast from 'react-hot-toast';
import { contrastRatio, readableText } from '../utils/color';

// Image → square PNG data URL of at most `size` px (stored in the configuration, no external host)
function resizeToDataUrl(file, size = 256) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, size / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('Image illisible'));
    img.src = URL.createObjectURL(file);
  });
}

// Keys of the space's settings (Réglages); an organisation uses the plain names (utils/portalBranding.js)
export const SPACE_KEYS = {
  name: 'portalName', logo: 'portalLogo', favicon: 'portalFavicon', color: 'portalColor', welcome: 'portalWelcome',
  links: 'portalLinks', termsText: 'portalTermsText', termsUrl: 'portalTermsUrl', privacyText: 'portalPrivacyText', privacyUrl: 'portalPrivacyUrl',
};
export const PLAIN_KEYS = Object.fromEntries(Object.keys(SPACE_KEYS).map(k => [k, k]));
const MAX_LINKS = 5;
const INPUT = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-2.5 py-1.5 text-xs';
const notHttps = v => !!v && !/^https:\/\/\S+$/i.test(v.trim());

// What is sent to the server: rows left empty are dropped, the rest trimmed
export function cleanLinks(links) {
  return (Array.isArray(links) ? links : []).map(l => ({ label: String(l?.label || '').trim(), url: String(l?.url || '').trim() })).filter(l => l.label || l.url);
}

function ImagePicker({ value, onChange, size, max, label, hint, empty }) {
  const fileRef = useRef(null);
  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|gif|x-icon|vnd\.microsoft\.icon)$/.test(file.type)) return toast.error('Image PNG, JPEG, WebP ou GIF attendue');
    try {
      const url = await resizeToDataUrl(file, size);
      if (url.length > max) return toast.error('Image trop lourde même réduite, choisis-en une plus simple');
      onChange(url);
    } catch (err) { toast.error(err.message); }
  };
  return (
    <div className="flex flex-wrap items-center gap-3">
      {value
        ? <img src={value} alt={label} className="w-12 h-12 rounded-xl object-cover border border-overlay/8" />
        : <span className="w-12 h-12 rounded-xl border border-dashed border-overlay/15 text-[10px] text-ink-3 flex items-center justify-center text-center leading-tight px-1">{empty}</span>}
      <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-overlay/8 text-xs text-ink-2 hover:text-ink-1">
        <Upload size={12} /> {hint}
      </button>
      {value && (
        <button type="button" onClick={() => onChange(null)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-ink-3 hover:text-red-400">
          <Trash2 size={12} /> Retirer
        </button>
      )}
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={onFile} className="hidden" aria-label={label} />
    </div>
  );
}

// Portal appearance: logo, tab icon, name, accent colour, welcome text, links, terms and privacy
// policy, one subject open at a time (v20.1). For the space (Réglages) or for an organisation (its own values win, empty = the space's).
export default function PortalBranding({ cfg, set, keys = SPACE_KEYS, title = 'Apparence', org = false }) {
  const v = k => cfg?.[keys[k]];
  const put = (k, val) => set(keys[k], val);
  const color = v('color') || '#6c5ce7';
  const text = readableText(color);
  const ratio = contrastRatio(color, text);
  const links = Array.isArray(v('links')) ? v('links') : [];
  const idp = useId();

  const set1 = k => !!v(k), legal = k => !!(v(`${k}Url`) || v(`${k}Text`));
  const inherited = org ? 'Comme l\'espace' : null;
  const area = 'w-full bg-surface border border-overlay/8 text-ink-1 placeholder-ink-4 rounded-lg px-3 py-2';
  const items = [
    { id: 'identite', title: 'Nom et logo', icon: ImageIcon, summary: v('name') ? <span translate="no">{v('name')}</span> : inherited || 'Le nom et l\'icône du serveur', content: (
      <div className="space-y-3">
        <label className="block">
          <span className="text-xs text-ink-3">Nom affiché</span>
          <input value={v('name') || ''} onChange={e => put('name', e.target.value || null)} maxLength={80} placeholder={org ? 'Nom de l\'espace' : 'Nom du serveur'} className={`mt-1 ${INPUT}`} />
        </label>
        <ImagePicker value={v('logo')} onChange={val => put('logo', val)} size={256} max={200000} label="Logo"
          hint={v('logo') ? 'Changer le logo' : 'Importer un logo'} empty={org ? 'logo de l\'espace' : 'icône Discord'} />
        <ImagePicker value={v('favicon')} onChange={val => put('favicon', val)} size={64} max={50000} label="Icône de l'onglet"
          hint={v('favicon') ? 'Changer l\'icône de l\'onglet' : 'Importer une icône d\'onglet'} empty="icône Datick" />
      </div>) },
    { id: 'couleur', title: 'Couleur', icon: Palette, summary: v('color') ? <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-full border border-overlay/15" style={{ background: color }} aria-hidden="true" /><span className="font-mono">{v('color')}</span></span> : inherited || 'Celle de Datick', content: (
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs text-ink-3" htmlFor={`${idp}color`}>Couleur</label>
        <input id={`${idp}color`} type="color" value={color} onChange={e => put('color', e.target.value)} className="w-9 h-8 rounded-lg border border-overlay/8 bg-transparent cursor-pointer p-0.5" />
        <input value={v('color') || ''} onChange={e => put('color', e.target.value || null)} placeholder="#6c5ce7" maxLength={7} aria-label="Couleur (hexadécimal)"
          className="w-24 bg-surface border border-overlay/8 text-ink-1 rounded-lg px-2 py-1.5 text-xs font-mono" />
        <span className="px-3 py-1.5 rounded-lg text-xs font-semibold" style={{ background: color, color: text }}>Aperçu du bouton</span>
        {ratio < 4.5 && <span className="text-[11px] text-amber-400">{`Contraste faible (${ratio.toFixed(1)}:1) : texte difficile à lire`}</span>}
      </div>) },
    { id: 'accueil', title: 'Message d\'accueil', icon: MessageSquareText, summary: v('welcome') ? <span translate="no" className="line-clamp-1">{v('welcome')}</span> : inherited || 'Aucun', content: (
      <label className="block">
        <span className="sr-only">Message d'accueil</span>
        <textarea value={v('welcome') || ''} onChange={e => put('welcome', e.target.value || null)} maxLength={500} rows={3} className={`${area} text-sm`} />
      </label>) },
    { id: 'liens', title: 'Liens', icon: Link2, summary: links.length ? `${links.length} lien(s)` : inherited || 'Aucun', content: (
      <div className="space-y-1.5">
        {links.map((l, i) => (
          <div key={i} className="flex flex-wrap gap-2 items-center">
            <input value={l.label || ''} onChange={e => put('links', links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} maxLength={60}
              placeholder="Statut du service" aria-label="Libellé du lien" className={`${INPUT} sm:w-40!`} />
            <input value={l.url || ''} onChange={e => put('links', links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} maxLength={500}
              placeholder="https://" aria-label="Adresse du lien" aria-invalid={notHttps(l.url) || undefined} className={`${INPUT} font-mono w-auto! flex-1 min-w-40`} />
            <button type="button" onClick={() => put('links', links.filter((_, j) => j !== i))} aria-label="Retirer le lien" className="tap p-1 text-ink-3 hover:text-red-400"><Trash2 size={12} /></button>
          </div>
        ))}
        {links.some(l => notHttps(l.url)) && <p className="text-[11px] text-amber-400">Seules les adresses https:// sont acceptées</p>}
        {links.length < MAX_LINKS && (
          <button type="button" onClick={() => put('links', [...links, { label: '', url: '' }])} className="tap text-xs text-ink-3 hover:text-ink-1 inline-flex items-center gap-1">
            <Plus size={11} /> Ajouter un lien
          </button>
        )}
      </div>) },
    ...[['terms', 'Conditions d\'utilisation', 'Adresse des conditions d\'utilisation', 'Texte des conditions d\'utilisation', ScrollText],
      ['privacy', 'Politique de confidentialité', 'Adresse de la politique de confidentialité', 'Texte de la politique de confidentialité', ShieldCheck]].map(([kind, label, urlLabel, textLabel, icon]) => ({
      id: kind, title: label, icon, summary: legal(kind) ? (set1(`${kind}Url`) ? <span translate="no">{v(`${kind}Url`)}</span> : 'Texte affiché au pied des pages') : inherited || 'Rien d\'affiché', content: (
        <div className="space-y-1.5">
          <input value={v(`${kind}Url`) || ''} onChange={e => put(`${kind}Url`, e.target.value || null)} maxLength={500} placeholder="https://"
            aria-label={urlLabel} aria-invalid={notHttps(v(`${kind}Url`)) || undefined} className={`${INPUT} font-mono`} />
          {notHttps(v(`${kind}Url`)) && <p className="text-[11px] text-amber-400">Seules les adresses https:// sont acceptées</p>}
          <textarea value={v(`${kind}Text`) || ''} onChange={e => put(`${kind}Text`, e.target.value || null)} maxLength={20000} rows={5}
            placeholder="Ou le texte lui-même (texte brut)" aria-label={textLabel} className={`${area} text-xs`} />
          <p className="text-[11px] text-ink-3">Avec une adresse, un lien s'affiche ; sinon, le texte se déplie au pied des pages de l'espace client, de la base de connaissances publique et du widget.</p>
        </div>) })),
  ];

  return (
    <div className="space-y-2">
      <h2 className="text-sm font-semibold text-ink-1">{title}</h2>
      {org && <p className="text-xs text-ink-3">Laisse un champ vide pour garder la valeur de l'espace. Ces réglages s'appliquent aux membres rattachés à l'organisation (et à ses sous-organisations).</p>}
      <Folds items={items} first="identite" heading="h3" />
    </div>
  );
}
