import { cleanLinks } from '../components/PortalBranding';
import { TICKET_BUTTONS } from '../utils/ticketButtons';

// What a settings page sends (v22.0). `sendable` gives every setting as the server expects it, the value
// shown by default included; `changedKeys` compares two states written that way: a default shown by the
// page, 0 for « no », an empty list for none are not changes. Only the keys that changed are sent, each
// with the value the page showed (utils/configGuard.js on the server).
const none = v => (v === '' ? null : v || null);
const text = v => v?.trim?.() || null;
const flag = v => (v ? 1 : 0);

export function sendable(cfg) {
  const subjects = cfg.ticketSubjects || [];
  return {
    ticketPrefix: cfg.ticketPrefix ?? null, welcomeMessage: cfg.welcomeMessage || null, closeMessage: cfg.closeMessage || null,
    botLanguage: cfg.botLanguage || 'fr', staffLanguage: cfg.staffLanguage || 'fr', messageColors: cfg.messageColors || null,
    require2fa: cfg.require2fa || 'none', idleTimeoutMinutes: cfg.idleTimeoutMinutes ?? 0, idleTimeoutFounderMinutes: cfg.idleTimeoutFounderMinutes ?? 0, offlineReadingEnabled: !!cfg.offlineReadingEnabled,
    memberReopenDays: cfg.memberReopenDays ?? 7, notifyMemberStage: flag(cfg.notifyMemberStage), ecoWatchEnabled: flag(cfg.ecoWatchEnabled), ecoWatchChannelId: cfg.ecoWatchChannelId || null,
    memberPortalEnabled: cfg.memberPortalEnabled === undefined || cfg.memberPortalEnabled ? 1 : 0, portalEmailOpen: flag(cfg.portalEmailOpen), portalLogo: cfg.portalLogo || null,
    portalColor: /^#[0-9a-fA-F]{6}$/.test(cfg.portalColor || '') ? cfg.portalColor : null, portalWelcome: text(cfg.portalWelcome),
    // v12 (ROADMAP 2.8): name, tab icon, links and legal texts of the portal
    portalName: text(cfg.portalName), portalFavicon: cfg.portalFavicon || null, portalLinks: cleanLinks(cfg.portalLinks),
    portalTermsText: text(cfg.portalTermsText), portalTermsUrl: text(cfg.portalTermsUrl), portalPrivacyText: text(cfg.portalPrivacyText), portalPrivacyUrl: text(cfg.portalPrivacyUrl),
    lowRatingThreshold: cfg.lowRatingThreshold ?? 2, ticketSubjects: subjects, subjectSla: Object.fromEntries(Object.entries(cfg.subjectSla || {}).filter(([k]) => subjects.includes(k))),
    ticketTypesEnabled: flag(cfg.ticketTypesEnabled), resolutionEnabled: flag(cfg.resolutionEnabled), closeChildrenWithParent: flag(cfg.closeChildrenWithParent),
    secretMode: ['off', 'warn', 'mask'].includes(cfg.secretMode) ? cfg.secretMode : 'warn',
    aiEnabled: flag(cfg.aiEnabled), aiTranslate: flag(cfg.aiTranslate), kbSemantic: flag(cfg.kbSemantic), aiInstructions: text(cfg.aiInstructions),
    priorityMatrixEnabled: flag(cfg.priorityMatrixEnabled), priorityMatrix: Array.isArray(cfg.priorityMatrix) && cfg.priorityMatrix.length === 5 ? cfg.priorityMatrix : null,
    resolutionAutocloseDays: Number.isInteger(cfg.resolutionAutocloseDays) ? cfg.resolutionAutocloseDays : 7,
    ticketTypeLabels: { incident: text(cfg.ticketTypeLabels?.incident) || 'Incident', request: text(cfg.ticketTypeLabels?.request) || 'Demande' },
    // Only the subjects that still exist; « request » kept only on a sub-category (it overrides its category)
    subjectTypes: Object.fromEntries(Object.entries(cfg.subjectTypes || {}).filter(([k, v]) => subjects.includes(k) && (v === 'incident' || (v === 'request' && k.includes(' › '))))),
    maxTicketsPerDay: cfg.maxTicketsPerDay ?? 3, inactiveWarningHours: cfg.inactiveWarningHours ?? 48, inactiveHours: cfg.inactiveHours ?? 72, replyRateLimitSeconds: cfg.replyRateLimitSeconds ?? 3,
    ticketCategoryId: none(cfg.ticketCategoryId), waitingCategoryId: none(cfg.waitingCategoryId), inProgressCategoryId: none(cfg.inProgressCategoryId),
    ticketButtons: cfg.ticketButtons || TICKET_BUTTONS, ticketMode: cfg.ticketMode || 'auto', threadParentChannelId: none(cfg.threadParentChannelId),
    supportRoleIds: cfg.supportRoleIds || [], chiefRoleIds: cfg.chiefRoleIds || [], supportGradeId: cfg.supportGradeId || null, chiefGradeId: cfg.chiefGradeId || null,
    closeLogChannelId: none(cfg.closeLogChannelId), claimLogChannelId: none(cfg.claimLogChannelId), moveLogChannelId: none(cfg.moveLogChannelId), addUserLogChannelId: none(cfg.addUserLogChannelId), removeUserLogChannelId: none(cfg.removeUserLogChannelId),
    weeklyReportChannelId: none(cfg.weeklyReportChannelId), monthlyReportChannelId: none(cfg.monthlyReportChannelId), spamAlertChannelId: none(cfg.spamAlertChannelId), escalationAlertChannelId: none(cfg.escalationAlertChannelId),
    publicStatsChannelId: none(cfg.publicStatsChannelId), publicStatsTargetHours: cfg.publicStatsTargetHours ?? 2,
    escalationAlertHours: cfg.escalationAlertHours ?? 24, escalationCloseHours: cfg.escalationCloseHours ?? 72,
    webhookUrl: none(cfg.webhookUrl),
    // v20.3: never sent back by the server. Typed: replaced; taken away: emptied; else left as it is
    webhookSecret: cfg.webhookSecret ? cfg.webhookSecret : cfg.webhookSecretSet ? undefined : null,
    intakeFormEnabled: flag(cfg.intakeFormEnabled), staffReminderEnabled: flag(cfg.staffReminderEnabled), staffReminderHours: cfg.staffReminderHours ?? 4,
    userInactiveEnabled: flag(cfg.userInactiveEnabled), userInactiveWarnHours: cfg.userInactiveWarnHours ?? 24, userInactiveCloseHours: cfg.userInactiveCloseHours ?? 72,
    internalNotesEnabled: cfg.internalNotesEnabled === undefined || cfg.internalNotesEnabled ? 1 : 0, monthlyGoalsEnabled: flag(cfg.monthlyGoalsEnabled), leaderboardEnabled: cfg.leaderboardEnabled === undefined || cfg.leaderboardEnabled ? 1 : 0,
    webhooksEnabled: flag(cfg.webhooksEnabled), webhookEvents: cfg.webhookEvents || ['ticket_open', 'ticket_close', 'ticket_claim'], apiKeysEnabled: flag(cfg.apiKeysEnabled),
  };
}

// The same value whatever its writing (as canon, utils/configGuard.js)
function canon(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (Array.isArray(v)) return v.length ? v.map(canon) : null;
  if (typeof v === 'object') {
    const keys = Object.keys(v).filter(k => canon(v[k]) !== null).sort();
    return keys.length ? Object.fromEntries(keys.map(k => [k, canon(v[k])])) : null;
  }
  return v;
}
export const sameValue = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
export function changedKeys(saved, cfg) {
  const a = sendable(saved), b = sendable(cfg);
  return Object.keys(b).filter(k => (k === 'webhookSecret' ? b[k] !== a[k] : !sameValue(a[k], b[k])));
}
// The value the page showed: the number of its last change for the secret, whose value never comes back
export const expectedOf = (saved, keys) => Object.fromEntries(keys.map(k => [k, k === 'webhookSecret' ? saved.webhookSecretRev || 0 : saved[k] ?? null]));
// Undone together: the time limits and the types belong to the subjects
export const together = k => (['ticketSubjects', 'subjectSla', 'subjectTypes'].includes(k) ? ['ticketSubjects', 'subjectSla', 'subjectTypes'] : k === 'webhookSecret' ? ['webhookSecret', 'webhookSecretSet'] : [k]);
