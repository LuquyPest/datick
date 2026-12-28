// Fields of guild_config each settings page edits (v11): for its own history, restore, export and
// import. Generated from the pages' code (cfg.x / set('x')) and the API's FIELD_MAP.
export const PAGE_FIELDS = {
  "acces": [
    "supportGradeId",
    "chiefGradeId",
    "chiefRoleIds",
    "idleTimeoutFounderMinutes",
    "idleTimeoutMinutes",
    "offlineReadingEnabled",
    "require2fa",
    "supportRoleIds"
  ],
  "catalogue": [],
  "fonctions": [
    "ecoWatchChannelId",
    "ecoWatchEnabled",
    "intakeFormEnabled",
    "internalNotesEnabled",
    "leaderboardEnabled",
    "memberPortalEnabled",
    "monthlyGoalsEnabled",
    "notifyMemberStage",
    "portalEmailOpen",
    "staffReminderEnabled",
    "staffReminderHours",
    "userInactiveCloseHours",
    "userInactiveEnabled",
    "userInactiveWarnHours"
  ],
  "general": [
    "messageColors",
    "botLanguage",
    "closeChildrenWithParent",
    "closeMessage",
    "priorityMatrix",
    "priorityMatrixEnabled",
    "resolutionAutocloseDays",
    "resolutionEnabled",
    "staffLanguage",
    "subjectSla",
    "subjectTypes",
    "ticketPrefix",
    "ticketSubjects",
    "ticketTypeLabels",
    "ticketTypesEnabled",
    "welcomeMessage"
  ],
  "horaires": [],
  "integrations": [
    "apiKeysEnabled",
    "webhookEvents",
    "webhookSecret",
    "webhookUrl",
    "webhooksEnabled"
  ],
  "notifications": [],
  "regles": [],
  "salons": [
    "closeLogChannelId",
    "claimLogChannelId",
    "moveLogChannelId",
    "addUserLogChannelId",
    "removeUserLogChannelId",
    "escalationAlertChannelId",
    "monthlyReportChannelId",
    "publicStatsChannelId",
    "publicStatsTargetHours",
    "spamAlertChannelId",
    "weeklyReportChannelId"
  ],
  "sauvegarde": [],
  "tickets": [
    "aiEnabled",
    "aiTranslate",
    "aiInstructions",
    "kbSemantic",
    "escalationAlertHours",
    "escalationCloseHours",
    "inactiveHours",
    "inactiveWarningHours",
    "lowRatingThreshold",
    "maxTicketsPerDay",
    "memberReopenDays",
    "replyRateLimitSeconds",
    "secretMode",
    "threadParentChannelId",
    "ticketMode",
    "ticketButtons",
    "ticketCategoryId",
    "waitingCategoryId",
    "inProgressCategoryId"
  ]
};

// v12: the fields of each block of a page (Réglages is made of blocks of the former tabs). A tab not
// listed here is one block: all its fields. Each field of PAGE_FIELDS belongs to at least one block.
export const PART_FIELDS = {
  general: {
    langue: ['botLanguage', 'staffLanguage'],
    messages: ['closeMessage', 'ticketPrefix', 'welcomeMessage'],
    couleurs: ['messageColors'],
    sujets: ['subjectSla', 'ticketSubjects'],
    cloture: ['closeChildrenWithParent', 'resolutionAutocloseDays', 'resolutionEnabled'],
    priorite: ['priorityMatrix', 'priorityMatrixEnabled'],
    types: ['subjectTypes', 'ticketSubjects', 'ticketTypeLabels', 'ticketTypesEnabled'],
  },
  tickets: {
    secrets: ['secretMode'],
    ia: ['aiEnabled', 'aiTranslate', 'aiInstructions', 'kbSemantic'],
    discord: ['threadParentChannelId', 'ticketMode', 'ticketButtons', 'ticketCategoryId', 'waitingCategoryId', 'inProgressCategoryId'],
    limites: ['inactiveHours', 'inactiveWarningHours', 'lowRatingThreshold', 'maxTicketsPerDay', 'memberReopenDays', 'replyRateLimitSeconds'],
    escalade: ['escalationAlertHours', 'escalationCloseHours'],
  },
  acces: {
    roles: ['chiefRoleIds', 'supportRoleIds', 'supportGradeId', 'chiefGradeId'],
    securite: ['idleTimeoutFounderMinutes', 'idleTimeoutMinutes', 'offlineReadingEnabled', 'require2fa'],
  },
  salons: {
    journaux: ['closeLogChannelId', 'claimLogChannelId', 'moveLogChannelId', 'addUserLogChannelId', 'removeUserLogChannelId'],
    automatisation: ['escalationAlertChannelId', 'monthlyReportChannelId', 'spamAlertChannelId', 'weeklyReportChannelId'],
    stats: ['publicStatsChannelId', 'publicStatsTargetHours'],
  },
  integrations: {
    webhooks: ['apiKeysEnabled', 'webhookEvents', 'webhookSecret', 'webhookUrl', 'webhooksEnabled'],
  },
};

// The fields a page of blocks edits: for its history, export and import
export function pageFields(blocks) {
  const out = [];
  for (const [tab, part] of blocks || []) {
    const own = part && PART_FIELDS[tab] ? (PART_FIELDS[tab][part] || []) : (PAGE_FIELDS[tab] || []);
    for (const f of own) if (!out.includes(f)) out.push(f);
  }
  return out;
}
