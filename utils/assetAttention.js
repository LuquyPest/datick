// What waits for someone in the inventory (v19.4, conception/v19-parc.md): one list for the dates that end,
// the licences over their seats, the elements nobody has or no source sees any more, the repairs and the
// loans that are late, the low stocks, the contracts and the sources.
// A line can be set aside, for a time or until it changes: what is kept is the value that was seen (the
// date, the seats used…), so a new value brings the line back.
const { ymd } = require('./contracts');

const DAYS = 30, STUCK = 14, PAGE = 50;
const LOAN_OUT = 'EXISTS (SELECT 1 FROM asset_loans l WHERE l.asset_id = a.id AND l.out_at IS NOT NULL AND l.returned_at IS NULL AND l.cancelled_at IS NULL)';
const ALIVE = "a.status <> 'retired'";
const LAST_SEEN = '(SELECT MAX(x.seen_at) FROM asset_sightings x WHERE x.asset_id = a.id)';
const USED = '(SELECT COUNT(*) FROM asset_assignments x WHERE x.licence_id = a.id)';
const OF_ASSET = 'assets a JOIN asset_types t ON t.id = a.type_id LEFT JOIN contacts c ON c.id = a.owner_contact_id LEFT JOIN organizations o ON o.id = a.owner_org_id';
const ASSET_COLS = "a.id AS ref, a.id AS asset_id, a.name, t.icon, t.name AS detail, COALESCE(c.display_name, o.name) AS person";
const ends = col => ({ from: OF_ASSET, cols: `${ASSET_COLS}, a.${col} AS day`, where: `${ALIVE} AND a.${col} <= CURDATE() + INTERVAL ${DAYS} DAY`, ref: 'a.id', value: `a.${col}`, order: `a.${col}, a.name` });
const loans = (where, value) => ({ from: `asset_loans l JOIN assets a ON a.id = l.asset_id JOIN asset_types t ON t.id = a.type_id LEFT JOIN contacts c ON c.id = l.contact_id LEFT JOIN dashboard_users u ON u.user_id = l.staff_id`,
  cols: `l.id AS ref, a.id AS asset_id, a.name, t.icon, t.name AS detail, COALESCE(c.display_name, u.username) AS person, ${value} AS day`, where: `l.returned_at IS NULL AND l.cancelled_at IS NULL AND ${where}`, ref: 'l.id', value, order: `${value}, a.name` });

// The order is the one of the page: what is late first
const KINDS = {
  loan_late: loans('l.out_at IS NOT NULL AND l.due_on < CURDATE()', 'l.due_on'),
  loan_due: loans('l.out_at IS NULL AND l.starts_on <= CURDATE()', 'l.starts_on'),
  repair: { from: `${OF_ASSET} LEFT JOIN asset_repairs p ON p.asset_id = a.id AND p.returned_on IS NULL`, cols: `${ASSET_COLS}, p.expected_on AS day, a.status_since AS since, p.reason AS note, p.provider`,
    where: `a.status = 'maintenance' AND (p.expected_on < CURDATE() OR (p.expected_on IS NULL AND a.status_since < NOW() - INTERVAL ${STUCK} DAY))`, ref: 'a.id', value: 'COALESCE(p.expected_on, DATE(a.status_since))', order: 'COALESCE(p.expected_on, a.status_since), a.name' },
  licence: ends('licence_expires_on'),
  seats: { from: OF_ASSET, cols: `${ASSET_COLS}, ${USED} AS used, a.seats AS total_seats`, where: `${ALIVE} AND a.seats < ${USED}`, ref: 'a.id', value: `CONCAT(${USED}, '/', a.seats)`, order: 'a.name' },
  warranty: ends('warranty_ends_on'),
  support: ends('support_ends_on'),
  contract: { from: 'contracts k JOIN organizations o ON o.id = k.organization_id',
    cols: 'k.id AS ref, NULL AS asset_id, k.name, NULL AS icon, o.name AS detail, NULL AS person, k.ends_on AS day, o.id AS org_id, k.quota_alerted_at IS NOT NULL AS quota_low',
    where: `k.starts_on <= CURDATE() AND (k.ends_on IS NULL OR k.ends_on >= CURDATE() - INTERVAL ${DAYS} DAY)
      AND ((k.quota_alerted_at IS NOT NULL AND (k.ends_on IS NULL OR k.ends_on >= CURDATE())) OR (k.auto_renew = 0 AND k.ends_on <= CURDATE() + INTERVAL IF(k.alert_days > 0, k.alert_days, ${DAYS}) DAY
        AND NOT EXISTS (SELECT 1 FROM contracts n WHERE n.organization_id = k.organization_id AND n.id <> k.id AND n.starts_on > k.starts_on AND (n.ends_on IS NULL OR n.ends_on > k.ends_on))))`,
    ref: 'k.id', value: "CONCAT(COALESCE(k.ends_on, ''), IF(k.quota_alerted_at IS NULL, '', '+'))", order: 'k.ends_on IS NULL, k.ends_on, k.name' },
  stock: { from: 'consumables s', cols: 's.id AS ref, NULL AS asset_id, s.name, NULL AS icon, s.reference AS detail, NULL AS person, s.stock AS used, s.alert_at AS total_seats', where: 's.alert_at IS NOT NULL AND s.stock <= s.alert_at', ref: 's.id', value: 's.stock', order: 's.stock, s.name' },
  owner: { from: OF_ASSET, cols: `${ASSET_COLS}, a.status_since AS since`, ref: 'a.id', value: "''", order: 'a.status_since, a.name',
    where: `a.status = 'in_use' AND a.seats IS NULL AND a.owner_contact_id IS NULL AND (t.owner_rule = 'person' OR (t.owner_rule = 'any' AND a.owner_org_id IS NULL))
      AND NOT ${LOAN_OUT} AND NOT EXISTS (SELECT 1 FROM asset_relations r WHERE r.from_id = a.id AND r.kind IN ('part_of', 'installed_on'))` },
  unseen: { from: OF_ASSET, cols: `${ASSET_COLS}, ${LAST_SEEN} AS since`, where: `${ALIVE} AND ${LAST_SEEN} < NOW() - INTERVAL ${DAYS} DAY`, ref: 'a.id', value: `DATE(${LAST_SEEN})`, order: `${LAST_SEEN}, a.name` },
  serial: { from: OF_ASSET, cols: `${ASSET_COLS}, a.serial AS note`, where: `${ALIVE} AND a.serial IN (SELECT serial FROM assets WHERE serial IS NOT NULL AND status <> 'retired' GROUP BY serial HAVING COUNT(*) > 1)`, ref: 'a.id', value: 'a.serial', order: 'a.serial, a.name' },
  // The sources belong to those who set the space up: nobody else sees them here
  source: { manage: true, from: 'asset_sources s', cols: 's.id AS ref, NULL AS asset_id, s.name, NULL AS icon, s.kind AS detail, NULL AS person, s.last_run_at AS since, s.last_error AS note', where: 's.active = 1 AND s.last_error IS NOT NULL', ref: 's.id', value: 'LEFT(s.last_error, 100)', order: 's.name' },
};
const has = (kind, manage) => Object.hasOwn(KINDS, kind) && (manage || !KINDS[kind].manage);
const shape = kind => r => ({ kind, ref: r.ref, assetId: r.asset_id || null, name: r.name, icon: r.icon || '', detail: r.detail || '', person: r.person || null, value: String(r.val ?? ''),
  on: ymd(r.day), since: r.since || null, note: r.note || '', provider: r.provider || '', orgId: r.org_id || null, quota: !!Number(r.quota_low || 0), used: r.used == null ? null : Number(r.used), limit: r.total_seats == null ? null : Number(r.total_seats) });

const asText = v => `CONVERT(${v} USING utf8mb4) COLLATE utf8mb4_unicode_ci`;
const waiting = (kind, k) => `(${k.where}) AND NOT EXISTS (SELECT 1 FROM asset_set_aside z WHERE z.kind = '${kind}' AND z.ref = ${k.ref} AND ${asText('z.value')} = ${asText(`COALESCE(${k.value}, '')`)} AND (z.until_on IS NULL OR z.until_on > CURDATE()))`;
async function page(db, kind, { limit = PAGE, offset = 0, only = null } = {}) {
  const k = KINDS[kind], where = `${waiting(kind, k)}${only ? ` AND ${k.ref} = ?` : ''}`, params = only ? [only] : [];
  const [{ n }] = await db(`SELECT COUNT(*) AS n FROM ${k.from} WHERE ${where}`, params);
  const rows = Number(n) && limit ? await db(`SELECT ${k.cols}, ${asText(k.value)} AS val FROM ${k.from} WHERE ${where} ORDER BY ${k.order} LIMIT ? OFFSET ?`, [...params, limit, offset]) : [];
  return { kind, total: Number(n), items: rows.map(shape(kind)) };
}
// → { groups: [{ kind, total, items }], total, aside }. « each »: how many lines of each kind
async function overview(db, { manage = false, each = 5 } = {}) {
  const groups = [];
  for (const kind of Object.keys(KINDS)) if (has(kind, manage)) groups.push(await page(db, kind, { limit: each }));
  const filled = groups.filter(g => g.total);
  return { groups: filled, total: filled.reduce((n, g) => n + g.total, 0), aside: (await setAsideList(db, { manage })).length };
}

// ── Set aside ──
// days: a number, or null until the line changes
async function setAside(db, kind, ref, { days = null } = {}, actor, { manage = false } = {}) {
  if (!has(kind, manage)) return { error: 'Sujet inconnu', status: 404 };
  if (days !== null && (!Number.isInteger(days) || days < 1 || days > 365)) return { error: 'De 1 à 365 jours' };
  const [item] = (await page(db, kind, { only: Number(ref) || 0, limit: 1 })).items;
  if (!item) return { error: 'Cette ligne n\'attend plus rien', status: 404 };
  await db(`INSERT INTO asset_set_aside (kind, ref, value, until_on, actor_tag) VALUES (?, ?, ?, ${days ? 'CURDATE() + INTERVAL ? DAY' : 'NULL'}, ?)
    ON DUPLICATE KEY UPDATE value = VALUES(value), until_on = VALUES(until_on), actor_tag = VALUES(actor_tag), created_at = NOW()`, [kind, item.ref, item.value.slice(0, 100), ...(days ? [days] : []), String(actor?.username || actor?.tag || 'Système').slice(0, 100)]);
  return { ok: true, name: item.name };
}
async function bringBack(db, kind, ref) {
  const r = await db('DELETE FROM asset_set_aside WHERE kind = ? AND ref = ?', [String(kind), Number(ref) || 0]);
  return r.affectedRows ? { ok: true } : { error: 'Introuvable', status: 404 };
}
// Only those that would still be waiting: the others have no use any more
async function setAsideList(db, { manage = false } = {}) {
  const rows = await db('SELECT kind, ref, value, until_on, actor_tag, created_at FROM asset_set_aside WHERE until_on IS NULL OR until_on > CURDATE() ORDER BY created_at DESC LIMIT 500');
  const out = [];
  for (const kind of new Set(rows.map(r => r.kind))) {
    if (!has(kind, manage)) continue;
    const k = KINDS[kind], mine = rows.filter(r => r.kind === kind);
    const now = new Map((await db(`SELECT ${k.cols}, ${asText(k.value)} AS val FROM ${k.from} WHERE (${k.where}) AND ${k.ref} IN (?)`, [mine.map(r => r.ref)])).map(r => [r.ref, shape(kind)(r)]));
    for (const r of mine) { const x = now.get(r.ref); if (x && x.value.slice(0, 100) === r.value) out.push({ ...x, until: ymd(r.until_on), by: r.actor_tag, asideAt: r.created_at }); }
  }
  return out.sort((a, b) => new Date(b.asideAt) - new Date(a.asideAt));
}

module.exports = { KINDS: Object.keys(KINDS), PAGE, has, page, overview, setAside, bringBack, setAsideList };
