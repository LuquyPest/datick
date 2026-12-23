import toast from 'react-hot-toast';
import { getLang } from '../i18n';
import { fmtDay } from './format';

// The inventory (v7, utils/assets.js of the server): words and small tools shared by its pages
export const ASSET_STATUS = { in_use: 'En service', in_stock: 'En stock', maintenance: 'En maintenance', retired: 'Retiré' };
export const STATUS_OPTIONS = Object.entries(ASSET_STATUS).map(([value, label]) => ({ value, label }));
export const ASSET_RELATIONS = { depends_on: ['Dépend de', 'Nécessaire à'], installed_on: ['Installé sur', 'Héberge'], part_of: ['Fait partie de', 'Comprend'] };
// v8: what ends soon (30 days) or is over the seats
export const soon = d => !!d && (new Date(`${d}T00:00:00`) - Date.now()) / 864e5 <= 30;
export function lifecycleBadges(a) {
  const out = [];
  if (soon(a.warrantyEndsOn)) out.push(`garantie ${fmtDay(a.warrantyEndsOn)}`);
  if (soon(a.supportEndsOn)) out.push(`support ${fmtDay(a.supportEndsOn)}`);
  if (soon(a.licenceExpiresOn)) out.push(`licence ${fmtDay(a.licenceExpiresOn)}`);
  if (a.seats != null && a.seatsUsed > a.seats) out.push(`${a.seatsUsed}/${a.seats} sièges`);
  return out;
}
export const nextEnd = a => [a.warrantyEndsOn, a.supportEndsOn, a.licenceExpiresOn].filter(Boolean).sort()[0] || '';
export const withIcon = x => `${x.typeIcon ? `${x.typeIcon} ` : ''}${x.name}`;

// v12.4: labels with a QR code, on a page of their own that this one sends to the printer
export function printLabels(params) {
  const q = new URLSearchParams(Object.entries({ ...params, lang: getLang() }).filter(([, v]) => v));
  const w = window.open(`/api/assets/labels?${q}`, '_blank');
  if (!w) { toast.error('Le navigateur a bloqué la nouvelle fenêtre'); return; }
  w.addEventListener('load', () => w.print());
}
