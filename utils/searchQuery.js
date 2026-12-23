// Operators typed in the ticket search box, e.g. « tag:VIP de:pseudo avant:2026-10-01 étape:attente
// remboursement ». Keys and values ignore accents and case; a value with spaces goes in quotes
// (tag:"Très urgent"). Words that are not operators search the subject, as before.
// v12 (ROADMAP 1.12):
//   - OR inside an operator, values separated by commas: tag:VIP,Gold  priorité:urgente,normale
//   - NOT with a leading minus: -tag:VIP  -équipe:N2  -remboursement
//   - new keys: org: (with its sub-organisations), équipe:, sla:dépassé, type:incident|demande,
//     champ:"Pays=France,Belgique" (custom field, value contained)
//   « aucune » / « aucun » for org: and équipe: means « without one ».
const norm = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const KEYS = {
  tag: 'tag', etiquette: 'tag',
  de: 'from', par: 'from', membre: 'from', from: 'from', auteur: 'from',
  avant: 'before', before: 'before', jusqua: 'before',
  apres: 'after', after: 'after', depuis: 'after',
  etape: 'stage', stage: 'stage',
  priorite: 'priority', prio: 'priority', priority: 'priority',
  statut: 'status', status: 'status', etat: 'status',
  assigne: 'assignee', assignee: 'assignee', pour: 'assignee',
  sujet: 'subject', subject: 'subject', titre: 'subject',
  org: 'org', organisation: 'org', organization: 'org', client: 'org', entreprise: 'org',
  equipe: 'team', team: 'team',
  sla: 'sla', delai: 'sla',
  type: 'type',
  champ: 'field', field: 'field',
};
const VALUES = {
  stage: { ouvert: 'open', open: 'open', attente: 'waiting', 'en attente': 'waiting', waiting: 'waiting', cours: 'in_progress', 'en cours': 'in_progress', in_progress: 'in_progress' },
  priority: { faible: 'low', basse: 'low', low: 'low', normale: 'normal', normal: 'normal', urgente: 'urgent', urgent: 'urgent', haute: 'urgent' },
  status: { ouvert: 'open', ouverts: 'open', open: 'open', ferme: 'closed', fermes: 'closed', closed: 'closed' },
  sla: { depasse: 'breached', depasses: 'breached', breached: 'breached', 'hors delai': 'breached', retard: 'breached', overdue: 'breached' },
  type: { incident: 'incident', incidents: 'incident', demande: 'request', demandes: 'request', request: 'request' },
};
const NONE = new Set(['aucune', 'aucun', 'none', 'sans']);
const LABELS = { stage: 'statut', priority: 'priorité', status: 'statut', before: 'avant', after: 'après', sla: 'sla', type: 'type', field: 'champ' };
const MAX_VALUES = 10;

// YYYY-MM-DD or DD/MM/YYYY → YYYY-MM-DD (null when invalid)
function parseDate(v) {
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) { const fr = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v); if (fr) m = [null, fr[3], fr[2].padStart(2, '0'), fr[1].padStart(2, '0')]; }
  if (!m) return null;
  const d = new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.getUTCDate() !== Number(m[3]) ? null : `${m[1]}-${m[2]}-${m[3]}`;
}

const uniq = list => [...new Set(list.map(v => v.trim().slice(0, 100)).filter(Boolean))].slice(0, MAX_VALUES);
const split = raw => uniq(raw.split(','));
// tag:VIP,"Très urgent" → ['VIP', 'Très urgent']: commas inside quotes stay in the value
function splitQuoted(raw) {
  const out = [];
  let cur = '', quoted = false;
  for (const ch of raw) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return uniq(out);
}

// Returns { text, notWords, filters: { before, after }, clauses: [{ key, values, not }], error }
// (filters.tag / from / subject / status / priority / stage / assignee are kept for older callers)
function parseSearch(input) {
  const filters = { tag: [], from: [], subject: [] };
  const clauses = [];
  const words = [], notWords = [];
  // -?  key:value (a value is made of "quoted" parts and plain characters)  |  "phrase"  |  word
  const re = /(-?)(?:([^\s:"]+):((?:"[^"]*"|[^\s"])+)|"([^"]*)"|(\S+))/g;
  let m;
  while ((m = re.exec(String(input || '').slice(0, 300)))) {
    const not = m[1] === '-';
    let key = m[2] !== undefined ? KEYS[norm(m[2])] : null;
    if (!key) {
      const w = m[2] !== undefined ? `${m[2]}:${m[3].replace(/"/g, '')}` : (m[4] ?? m[5]);
      if (!w || w === '-') continue;
      (not ? notWords : words).push(w.slice(0, 100));
      continue;
    }
    const raw = m[3].trim();
    const plain = raw.replace(/"/g, '').trim();
    if (!plain) continue;
    if (key === 'before' || key === 'after') {
      if (not) return { error: `« -${LABELS[key]} » n'existe pas : utilise ${key === 'before' ? '« après »' : '« avant »'}` };
      const d = parseDate(plain);
      if (!d) return { error: `Date invalide pour « ${LABELS[key]} » : ${plain} (format 2026-10-01 ou 01/10/2026)` };
      filters[key] = d;
      continue;
    }
    if (key === 'field') {
      const eq = plain.indexOf('=');
      const label = eq > 0 ? plain.slice(0, eq).trim().slice(0, 80) : '';
      const values = eq > 0 ? split(plain.slice(eq + 1)) : [];
      if (!label || !values.length) return { error: `Champ attendu sous la forme champ:"Nom=valeur" : ${plain}` };
      clauses.push({ key, label, values, not });
      continue;
    }
    let values = splitQuoted(raw);
    if (!values.length) continue;
    // v18.4: « statut:attente »: a status of an open ticket (étape: still works); ouvert and fermé stay its state
    if (key === 'status' && values.every(v => ['waiting', 'in_progress'].includes(VALUES.stage[norm(v)]))) key = 'stage';
    if (VALUES[key]) {
      const mapped = [];
      for (const v of values) {
        const x = VALUES[key][norm(v).replace(/_/g, ' ')] || VALUES[key][norm(v)];
        if (!x) return { error: `Valeur inconnue pour « ${LABELS[key]} » : ${v}` };
        mapped.push(x);
      }
      values = [...new Set(mapped)];
    }
    if (key === 'org' || key === 'team') values = values.map(v => (NONE.has(norm(v)) ? null : v));
    clauses.push({ key, values, not });
    // Older shape: the first positive value of a single-valued key
    if (!not) {
      if (key === 'tag' || key === 'from' || key === 'subject') filters[key].push(...values);
      else if (['status', 'priority', 'stage', 'assignee'].includes(key) && values.length === 1 && !filters[key]) filters[key] = values[0];
    }
  }
  return { text: words.join(' ').trim(), notWords, filters, clauses, error: null };
}

const like = v => `%${String(v).replace(/[%_\\]/g, '\\$&')}%`;
const SNOWFLAKE_RE = /^\d{17,20}$/;
// NOT that also keeps the rows where the condition is NULL (no organisation, no team…)
const negate = c => `NOT IFNULL((${c}), 0)`;

// Assignee names of the clauses (other than moi / personne), to look up before buildWhere
function assigneeNames(clauses) {
  const out = new Set();
  for (const c of clauses) if (c.key === 'assignee') for (const v of c.values) if (!['moi', 'me', 'personne', 'aucun', 'none'].includes(norm(v)) && !SNOWFLAKE_RE.test(v)) out.add(v);
  return [...out];
}

// SQL for the clauses on the `tickets` table (not aliased).
// ctx: { me: user id, staff: { lowercased username → user id }, breached: { sql, params } }
// → { where: [sql…], params: […] }
function buildWhere(clauses, ctx = {}) {
  const where = [], params = [];
  for (const c of clauses) {
    const p = [];
    let sql;
    const v = c.values;
    switch (c.key) {
      case 'tag':
        sql = 'EXISTS (SELECT 1 FROM ticket_tag_assignments ta JOIN ticket_tags tg ON tg.id = ta.tag_id WHERE ta.ticket_id = tickets.id AND tg.name IN (?))';
        p.push(v);
        break;
      case 'from':
        sql = '(' + v.map(x => { if (SNOWFLAKE_RE.test(x)) { p.push(x); return 'owner_id = ?'; } p.push(like(x)); return 'owner_tag LIKE ?'; }).join(' OR ') + ')';
        break;
      case 'subject':
        sql = '(' + v.map(x => { p.push(like(x)); return 'subject LIKE ?'; }).join(' OR ') + ')';
        break;
      case 'status': sql = 'status IN (?)'; p.push(v); break;
      case 'priority': sql = 'priority IN (?)'; p.push(v); break;
      case 'stage': sql = 'stage IN (?)'; p.push(v); break;
      case 'type': sql = 'ticket_type IN (?)'; p.push(v); break;
      case 'org': case 'team': {
        const names = v.filter(x => x !== null), parts = [];
        if (v.includes(null)) parts.push(c.key === 'org' ? 'organization_id IS NULL' : 'team_id IS NULL');
        if (names.length && c.key === 'org') {
          // With its sub-organisations, like the organisation filter
          parts.push('organization_id IN (SELECT o.id FROM organizations o LEFT JOIN organizations op ON op.id = o.parent_id WHERE o.name IN (?) OR op.name IN (?))');
          p.push(names, names);
        } else if (names.length) { parts.push('team_id IN (SELECT id FROM teams WHERE name IN (?))'); p.push(names); }
        sql = '(' + parts.join(' OR ') + ')';
        break;
      }
      case 'sla':
        if (!ctx.breached) continue;
        sql = `(${ctx.breached.sql})`; p.push(...ctx.breached.params);
        break;
      case 'field':
        // v12 (ROADMAP 2.6): the fields hidden from this person never match (nor « -champ: » excludes)
        sql = 'EXISTS (SELECT 1 FROM ticket_field_values fv JOIN ticket_fields f ON f.id = fv.field_id WHERE fv.ticket_id = tickets.id AND f.label = ?'
          + (ctx.hiddenFields?.length ? ' AND f.id NOT IN (?)' : '') + ' AND ('
          + v.map(() => 'fv.value LIKE ?').join(' OR ') + '))';
        p.push(c.label, ...(ctx.hiddenFields?.length ? [ctx.hiddenFields] : []), ...v.map(like));
        break;
      case 'assignee': {
        const ids = [], parts = [];
        for (const x of v) {
          const n = norm(x);
          if (n === 'moi' || n === 'me') ids.push(ctx.me);
          else if (['personne', 'aucun', 'none'].includes(n)) parts.push('NOT EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = tickets.id)');
          else ids.push(SNOWFLAKE_RE.test(x) ? x : ctx.staff?.[x.toLowerCase()]);
        }
        const known = ids.filter(Boolean);
        if (known.length) { parts.push('EXISTS (SELECT 1 FROM ticket_assignees a WHERE a.ticket_id = tickets.id AND a.user_id IN (?))'); p.push(known); }
        if (!parts.length) continue;
        sql = '(' + parts.join(' OR ') + ')';
        break;
      }
      default: continue;
    }
    where.push(c.not ? negate(sql) : sql);
    params.push(...p);
  }
  return { where, params };
}

module.exports = { parseSearch, buildWhere, assigneeNames, norm };
