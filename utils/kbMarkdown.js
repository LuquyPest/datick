// v12 (ROADMAP 3.1): the knowledge base in Markdown files, out and in.
// One file per article: a front matter (« --- » lines) with the title and the settings that make
// sense from one space to another (organisation, team and grades by their name), then the text.
//
//   ---
//   title: "Changer son mot de passe"
//   category: "Compte > Connexion"
//   visibility: members
//   keywords: "mot de passe, mdp"
//   lang: fr
//   status: published
//   id: 12
//   ---
//   Le texte de l'article, en Markdown.
//
// Export: one .md, or a .zip of them (utils/reportExport.js zip). Import: .md files or a .zip
// (stored or deflated entries), 500 articles and 5 MB at most; every article is created, never
// merged into an existing one; one whose title already exists is skipped.
const zlib = require('zlib');

const MAX_FILES = 500, MAX_BYTES = 5 * 1024 * 1024, ANSWER_MAX = 5000;
const VISIBILITIES = ['members', 'public', 'staff', 'organization', 'team', 'grades'];
const LANGS = ['fr', 'en', 'es', 'de', 'it', 'pt'];

const q = v => JSON.stringify(String(v ?? ''));
const slug = s => String(s || 'article').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'article';
const ymd = d => (d ? (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10) : null);

async function names(db) {
  const map = async sql => new Map((await db(sql).catch(() => [])).map(r => [r.id, r.name]));
  return { orgs: await map('SELECT id, name FROM organizations'), teams: await map('SELECT id, name FROM teams'), grades: await map('SELECT id, name FROM grades') };
}

function toMarkdown(a, n) {
  const lines = ['---', `title: ${q(a.question)}`];
  if (a.category) lines.push(`category: ${q(a.category)}`);
  lines.push(`visibility: ${a.visibility || 'members'}`);
  if (a.visibility === 'organization' && n.orgs.get(a.organization_id)) lines.push(`organization: ${q(n.orgs.get(a.organization_id))}`);
  if (a.visibility === 'team' && n.teams.get(a.team_id)) lines.push(`team: ${q(n.teams.get(a.team_id))}`);
  if (a.visibility === 'grades') lines.push(`grades: [${require('./kbAccess').gradeList(a.view_grade_ids).map(id => n.grades.get(id)).filter(Boolean).map(q).join(', ')}]`);
  if (a.keywords) lines.push(`keywords: ${q(a.keywords)}`);
  if (a.lang) lines.push(`lang: ${a.lang}`);
  lines.push(`status: ${a.status === 'published' ? 'published' : 'draft'}`);
  if (a.review_at) lines.push(`review: ${ymd(a.review_at)}`);
  if (a.expires_at) lines.push(`expires: ${ymd(a.expires_at)}`);
  lines.push(`id: ${a.id}`);
  if (a.translation_of) lines.push(`translation_of: ${a.translation_of}`);
  lines.push('---', '');
  return `${lines.join('\n')}${String(a.answer || '').replace(/\r\n/g, '\n')}\n`;
}
const fileName = a => `${String(a.id).padStart(4, '0')}-${slug(a.question)}.md`;

async function exportArticles(db, filter) {
  const rows = await db(`SELECT * FROM faq_entries WHERE ${filter.sql} ORDER BY id LIMIT 5000`, filter.params);
  const n = await names(db);
  return rows.map(a => [fileName(a), toMarkdown(a, n)]);
}

// ── Reading ──
// The front matter: « key: value » lines; a value in double quotes is JSON, [a, b] a list
function parse(text) {
  const src = String(text || '').replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const m = src.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const meta = {};
  if (m) {
    for (const line of m[1].split('\n')) {
      const kv = line.match(/^([A-Za-z_]+):\s*(.*)$/);
      if (!kv) continue;
      let v = kv[2].trim();
      if (/^\[.*\]$/.test(v)) v = v.slice(1, -1).split(',').map(x => x.trim()).filter(Boolean).map(x => (/^".*"$/.test(x) ? (() => { try { return JSON.parse(x); } catch { return x.slice(1, -1); } })() : x));
      else if (/^".*"$/.test(v)) { try { v = JSON.parse(v); } catch { v = v.slice(1, -1); } } else if (/^'.*'$/.test(v)) v = v.slice(1, -1);
      meta[kv[1].toLowerCase()] = v;
    }
  }
  const body = (m ? m[2] : src).replace(/^\n+/, '').replace(/\s+$/, '');
  // Without a title: the first « # » heading, taken out of the text
  if (!meta.title) {
    const h = body.match(/^#\s+(.+)\n?/);
    if (h) return { meta: { ...meta, title: h[1].trim() }, body: body.slice(h[0].length).replace(/^\n+/, '') };
  }
  return { meta, body };
}

// The entries of a .zip (stored or deflated), from its central directory
function unzip(buf) {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('Archive zip illisible');
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = [];
  let total = 0;
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('Archive zip illisible');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nlen).toString('utf8');
    p += 46 + nlen + xlen + clen;
    if (!/\.(md|markdown)$/i.test(name) || name.includes('__MACOSX')) continue;
    if (out.length >= MAX_FILES) throw new Error(`${MAX_FILES} articles au plus`);
    total += size;
    if (size > MAX_BYTES || total > MAX_BYTES) throw new Error('Archive trop lourde (5 Mo de texte au plus)');
    const start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const data = buf.slice(start, start + csize);
    const content = method === 0 ? data : method === 8 ? zlib.inflateRawSync(data, { maxOutputLength: MAX_BYTES }) : null;
    if (!content) throw new Error('Méthode de compression non prise en charge');
    out.push({ name, content: content.toString('utf8') });
  }
  return out;
}

// files: [{ name, buffer }] → { created: [{ id, title }], skipped: [{ name, reason }] }
async function importFiles(db, files, { actor, status: forced = null } = {}) {
  let docs = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) docs.push(...unzip(f.buffer));
    else if (/\.(md|markdown|txt)$/i.test(f.name)) docs.push({ name: f.name, content: f.buffer.toString('utf8') });
  }
  if (docs.length > MAX_FILES) return { error: `${MAX_FILES} articles au plus` };
  if (!docs.length) return { error: 'Aucun fichier Markdown (.md) trouvé' };
  const byName = async (sql, v) => (v ? (await db(sql, [String(v)]).catch(() => []))[0]?.id || null : null);
  const existing = new Set((await db('SELECT question FROM faq_entries').catch(() => [])).map(r => r.question));
  const created = [], skipped = [], idMap = new Map(), translations = [];
  for (const d of docs) {
    const { meta, body } = parse(d.content);
    const title = String(meta.title || '').trim().slice(0, 200);
    if (!title) { skipped.push({ name: d.name, reason: 'Sans titre' }); continue; }
    if (!body.trim()) { skipped.push({ name: d.name, reason: 'Sans texte' }); continue; }
    if (body.length > ANSWER_MAX) { skipped.push({ name: d.name, reason: `Texte trop long (${ANSWER_MAX} caractères au plus)` }); continue; }
    if (existing.has(title)) { skipped.push({ name: d.name, reason: 'Un article porte déjà ce titre' }); continue; }
    let visibility = VISIBILITIES.includes(meta.visibility) ? meta.visibility : 'members';
    const orgId = visibility === 'organization' ? await byName('SELECT id FROM organizations WHERE name = ?', meta.organization) : null;
    const teamId = visibility === 'team' ? await byName('SELECT id FROM teams WHERE name = ?', meta.team) : null;
    let grades = [];
    if (visibility === 'grades') {
      const list = (Array.isArray(meta.grades) ? meta.grades : [meta.grades]).filter(Boolean).map(String);
      grades = list.length ? (await db('SELECT id FROM grades WHERE name IN (?)', [list]).catch(() => [])).map(r => r.id) : [];
    }
    // A target missing here: the article stays within the staff (never wider than intended)
    if ((visibility === 'organization' && !orgId) || (visibility === 'team' && !teamId) || (visibility === 'grades' && !grades.length)) visibility = 'staff';
    const status = forced || (meta.status === 'published' ? 'published' : 'draft');
    const date = v => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);
    const r = await db(`INSERT INTO faq_entries (question, answer, keywords, category, visibility, active, created_by_tag, status, organization_id, team_id, view_grade_ids, review_at, expires_at, lang, owner_id, owner_tag)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [title, body, String(meta.keywords || '').slice(0, 500), String(meta.category || '').replace(/\s+/g, ' ').slice(0, 255), visibility, actor?.tag || null, status,
      orgId, teamId, grades.length ? JSON.stringify(grades) : null, date(meta.review), date(meta.expires), LANGS.includes(meta.lang) ? meta.lang : null,
      actor?.id ? String(actor.id) : null, actor?.tag || null]);
    if (meta.category) await require('./kbTree').syncArticle(db, r.insertId).catch(() => null);
    existing.add(title);
    if (meta.id) idMap.set(String(meta.id), r.insertId);
    if (meta.translation_of) translations.push([r.insertId, String(meta.translation_of)]);
    created.push({ id: r.insertId, title });
  }
  // Translations: linked when their original came in the same import
  for (const [id, of] of translations) if (idMap.has(of) && idMap.get(of) !== id) await db('UPDATE faq_entries SET translation_of = ? WHERE id = ?', [idMap.get(of), id]);
  return { created, skipped };
}

module.exports = { toMarkdown, fileName, exportArticles, parse, unzip, importFiles, names, MAX_FILES, MAX_BYTES };
