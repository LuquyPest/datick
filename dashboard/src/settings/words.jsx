import React from 'react';
import { FIELD_LABELS } from '../components/ConfigHistory';
import { LEVEL_LABELS, URGENCY_LABELS, IMPACT_LABELS } from '../utils/priorityLevels';
import { KIND_LABELS, MESSAGE_KINDS, TONE_LABELS } from '../utils/messageColors';
import { eventLabel } from '../utils/webhookEvents';
import { EVENT_LABELS, RulePhrase } from '../components/NotificationsEditor';
import { sameValue } from './configValues';
import { BUTTON_WORDS } from '../utils/ticketButtons';

// A setting and its value in words (v22.0): in the summary before saving, when two people changed the
// same thing, and in the line that says where a part of a page stands. What people typed is never translated.
export const MODE_WORDS = { auto: 'Salons, puis fils privés', channel: 'Salons uniquement', thread: 'Fils privés uniquement', database: 'Aucun salon : tout dans le dashboard' };
export const SECRET_WORDS = { warn: 'L\'équipe est prévenue', mask: 'Masqués dès la réception', off: 'Rien n\'est signalé' };
export const TWO_FA_WORDS = { none: 'Non imposée', founders: 'Imposée aux fondateurs', staff: 'Imposée à tout le staff' };
export const LANG_WORDS = { fr: 'Français', en: 'Anglais', es: 'Espagnol', de: 'Allemand', it: 'Italien', pt: 'Portugais', auto: 'Automatique' };
const TYPE_WORDS = { incident: 'Incident', request: 'Demande' };
export const labelOf = f => FIELD_LABELS[f] || f;
export const minutesText = m => (!m ? null : m < 60 ? `${m} minutes` : `${m / 60} heure(s)`);

const own = v => <span translate="no" className="whitespace-pre-wrap">{v}</span>;
const YES = /Enabled$|^notify|^portalEmailOpen$|^closeChildrenWithParent$|^kbSemantic$|^aiTranslate$/;
const HOURS = /Hours$/, IMAGES = ['portalLogo', 'portalFavicon'], TEXTS = ['ticketPrefix', 'welcomeMessage', 'closeMessage', 'portalName', 'portalWelcome', 'portalTermsText', 'portalTermsUrl', 'portalPrivacyText', 'portalPrivacyUrl', 'webhookUrl', 'aiInstructions'];

// ctx: { channels, categories, roles, grades } — a list not loaded says nothing about what is missing from it
export function value(field, v, ctx = {}) {
  if (YES.test(field)) return Number(v) || v === true ? 'Activé' : 'Désactivé';
  if (field === 'idleTimeoutMinutes') return minutesText(v) || 'Jamais';
  if (field === 'idleTimeoutFounderMinutes') return minutesText(v) || 'Comme tout le staff';
  if (field === 'ticketMode') return MODE_WORDS[v] || v;
  if (field === 'secretMode') return SECRET_WORDS[v] || v;
  if (field === 'require2fa') return TWO_FA_WORDS[v || 'none'];
  if (field === 'botLanguage' || field === 'staffLanguage') return LANG_WORDS[v] || v;
  if (field === 'supportGradeId' || field === 'chiefGradeId') return v ? own(ctx.grades?.find(g => g.id === v)?.name || `#${v}`) : 'Automatique';
  if (field === 'publicStatsTargetHours') return `${v} h`;
  if (field === 'webhookSecret') return v ? '••••••' : 'Aucun';
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) return 'Aucun';
  if (/ChannelId$|CategoryId$/.test(field)) {
    const all = /CategoryId$/.test(field) ? ctx.categories : ctx.channels, c = all?.find(x => x.id === v);
    return c ? own(/CategoryId$/.test(field) ? c.name : `#${c.name}`) : ctx.gone?.includes(field) ? 'Salon supprimé' : own(v);
  }
  if (IMAGES.includes(field)) return 'Une image';
  if (HOURS.test(field)) return `${v} h`;
  if (field === 'replyRateLimitSeconds') return `${v} s`;
  if (/Days$/.test(field)) return Number(v) ? `${v} jour(s)` : 'Jamais';
  if (field === 'lowRatingThreshold') return Number(v) ? `${v} sur 5` : 'Jamais';
  if (field === 'maxTicketsPerDay') return String(v);
  if (TEXTS.includes(field)) return own(String(v));
  if (field === 'priorityMatrix') return 'Personnalisée';
  const list = (o, title, word) => Object.keys(o).filter(k => o[k]).map((k, i) => <React.Fragment key={k}>{i > 0 && ', '}<span>{title(k)}</span>{' : '}<span>{word(o[k])}</span></React.Fragment>);
  if (field === 'subjectSla') return list(v, own, h => `${h} h`);
  if (field === 'subjectTypes') return list(v, own, t => TYPE_WORDS[t]);
  if (field === 'ticketTypeLabels') return list(v, k => TYPE_WORDS[k], own);
  if (field === 'messageColors') return list(v, k => KIND_LABELS[k], t => TONE_LABELS[t]);
  if (field === 'supportRoleIds' || field === 'chiefRoleIds') return own(v.map(id => `@${ctx.roles?.find(r => r.id === id)?.name || id}`).join(', '));
  if (field === 'ticketButtons') return v.map((b, i) => <React.Fragment key={b}>{i > 0 && ', '}<span>{BUTTON_WORDS[b]}</span></React.Fragment>);
  if (field === 'webhookEvents') return v.map((e, i) => <React.Fragment key={e}>{i > 0 && ', '}<span>{eventLabel(e)}</span></React.Fragment>);
  if (Array.isArray(v)) return own(v.map(x => (x && typeof x === 'object' ? x.label || x.url : x)).join(', '));
  if (typeof v === 'object') return `${Object.keys(v).length} élément(s)`;
  return String(v);
}

// The notifications that come and go, each said on one line
function notifications(before, after) {
  const key = JSON.stringify, a = before || [], b = after || [], said = r => <><span>{EVENT_LABELS[r.event]}</span>{' : '}<RulePhrase r={r} /></>;
  return [...b.filter(x => !a.some(y => key(x) === key(y))).map(x => ({ what: 'Ajouté', after: said(x) })), ...a.filter(x => !b.some(y => key(x) === key(y))).map(x => ({ what: 'Retiré', before: said(x) }))];
}

// What changes, line by line: [{ what?, before, after }]. A list says what comes and what goes
const lists = { ticketSubjects: x => own(x), webhookEvents: x => eventLabel(x), ticketButtons: x => BUTTON_WORDS[x] };
export function lines(field, before, after, ctx = {}) {
  if (field === 'notificationRules') return notifications(before, after);
  const role = id => own(`@${ctx.roles?.find(r => r.id === id)?.name || id}`);
  const name = field === 'supportRoleIds' || field === 'chiefRoleIds' ? role : lists[field];
  if (name) {
    const a = before || [], b = after || [], out = [...b.filter(x => !a.includes(x)).map(x => ({ what: 'Ajouté', after: name(x) })), ...a.filter(x => !b.includes(x)).map(x => ({ what: 'Retiré', before: name(x) }))];
    return out.length ? out : [{ after: 'L\'ordre change' }];
  }
  const each = (keys, title, word, empty) => keys.filter(k => !sameValue(before?.[k], after?.[k])).map(k => ({ what: title(k), before: before?.[k] ? word(before[k]) : empty, after: after?.[k] ? word(after[k]) : empty }));
  const all = [...new Set([...Object.keys(before || {}), ...Object.keys(after || {})])];
  if (field === 'subjectSla') return each(all, own, h => `${h} h`, 'Celui du statut');
  if (field === 'subjectTypes') return each(all, own, t => TYPE_WORDS[t], 'Par défaut');
  if (field === 'ticketTypeLabels') return each(['incident', 'request'], k => TYPE_WORDS[k], own, 'Par défaut');
  if (field === 'messageColors') return before && after ? each(MESSAGE_KINDS, k => KIND_LABELS[k], t => TONE_LABELS[t], 'Par défaut')
    : [{ before: before ? 'Imposées par l\'espace' : 'Au choix de chacun', after: after ? 'Imposées par l\'espace' : 'Au choix de chacun' }];
  if (field === 'priorityMatrix' && Array.isArray(before) && Array.isArray(after)) {
    return after.flatMap((row, u) => row.map((v, i) => (v === before[u]?.[i] ? null : { what: <><span>{URGENCY_LABELS[u + 1]}</span>{' × '}<span>{IMPACT_LABELS[i + 1]}</span></>, before: LEVEL_LABELS[before[u]?.[i]], after: LEVEL_LABELS[v] })).filter(Boolean));
  }
  if (field === 'priorityMatrix') return [{ before: before ? 'Personnalisée' : 'Celle de Datick', after: after ? 'Personnalisée' : 'Celle de Datick' }];
  if (field === 'portalLinks') return [{ before: value(field, before, ctx), after: value(field, after, ctx) }];
  return [{ before: value(field, before, ctx), after: value(field, after, ctx) }];
}
