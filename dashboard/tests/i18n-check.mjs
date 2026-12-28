// Checks that each dashboard language has the same French keys as en.js, in the same order, and that
// every template is written with {} in French and keeps its numbered parts ({1}, {2}…). Run by the CI before the build.
const en = await import('../src/i18n/en.js');
const LANGS = ['es', 'de', 'it', 'pt'];
const parts = s => (s.match(/\{\d+\}/g) || []).sort().join();
let errors = 0;
const fail = msg => { errors++; if (errors <= 30) console.error(msg); };
// In the French text a variable part is {} : {1} would be looked for as written, and never found (v12)
for (const [fr] of en.TEMPLATES) if (/\{\d+\}/.test(fr)) fail(`en.TEMPLATES : « ${fr} » — écris {} dans le texte français`);
// Two templates with the same French text, or one hidden by another, would leave a sentence half translated:
// same order as src/i18n/index.js, the most precise first (v12)
const norm = s => s.replace(/\s+/g, ' ').trim();
const fixed = fr => norm(fr).replaceAll('{}', '').length;
const exact = new Set(en.ENTRIES.map(([fr]) => norm(fr)));
const sorted = en.TEMPLATES.map(([fr]) => norm(fr)).sort((a, b) => fixed(b) - fixed(a) || a.split('{}').length - b.split('{}').length)
  .map(fr => [fr, new RegExp(`^${fr.split('{}').map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`)]);
for (const [fr] of sorted) {
  const sample = fr.replaceAll('{}', '7x');
  const winner = sorted.find(([, re]) => re.test(sample))[0];
  if (!exact.has(sample) && winner !== fr) fail(`en.TEMPLATES : « ${fr} » n'est jamais utilisé, « ${winner} » passe avant`);
}
// v17.1: one line per French text. A word written twice had two translations, and only one was ever shown
const seen = new Set();
for (const [fr] of [...en.ENTRIES, ...en.TEMPLATES]) {
  const k = fr.replace(/\s+/g, ' ').trim();
  if (seen.has(k)) fail(`en : « ${fr} » est écrit deux fois`);
  seen.add(k);
}
// A part is numbered in a translation: a bare « {} » was shown as it is
for (const lang of ['en', ...LANGS]) for (const [fr, t] of (await import(`../src/i18n/${lang}.js`)).TEMPLATES) if (t.includes('{}')) fail(`${lang} : « ${fr} » : écris {1}, {2}… dans la traduction`);
for (const lang of LANGS) {
  const d = await import(`../src/i18n/${lang}.js`);
  for (const key of ['ENTRIES', 'TEMPLATES']) {
    const a = en[key], b = d[key];
    if (a.length !== b.length) fail(`${lang}.${key}: ${b.length} lignes au lieu de ${a.length}`);
    a.forEach(([fr, eng], i) => {
      if (!b[i]) return;
      if (b[i][0] !== fr) fail(`${lang}.${key}[${i}]: clé « ${b[i][0]} » au lieu de « ${fr} »`);
      else if (typeof b[i][1] !== 'string' || !b[i][1].trim()) fail(`${lang}.${key}[${i}]: traduction vide pour « ${fr} »`);
      else if (key === 'TEMPLATES' && parts(b[i][1]) !== parts(eng)) fail(`${lang}.${key}[${i}]: parties variables différentes pour « ${fr} »`);
    });
  }
}
// The privacy notice (src/i18n/privacy.js): the same sections and lines in every language, none left in French
const { TEXTS } = await import('../src/i18n/privacy.js');
const lines = (v, at = '') => (typeof v === 'string' ? [[at, v]] : Object.entries(v).flatMap(([k, x]) => lines(x, `${at}/${k}`)));
const base = lines(TEXTS.fr);
for (const lang of ['en', ...LANGS]) {
  const other = lines(TEXTS[lang] || {});
  if (other.map(([k]) => k).join() !== base.map(([k]) => k).join()) fail(`privacy.${lang} : pas les mêmes lignes qu'en français`);
  other.forEach(([k, x]) => { const f = base.find(([b]) => b === k)?.[1] || ''; if (!x.trim() || (f.length > 20 && x === f) || x.includes('{name}') !== f.includes('{name}')) fail(`privacy.${lang}${k} : à traduire`); });
}
// v22.5: the pages a client opens from a link (src/i18n/clientPages.js): six texts per line, the same variable parts.
// Read as text: the file needs a browser
const { readFileSync } = await import('node:fs');
const source = readFileSync(new URL('../src/i18n/clientPages.js', import.meta.url), 'utf8');
const texts = new Function(`return {${source.split('export const TEXTS = {')[1].split('\n};')[0]}}`)();
const vars = s => (s.match(/\{\w+\}/g) || []).sort().join();
for (const [key, list] of Object.entries(texts)) {
  if (list.length !== 6 || list.some(x => typeof x !== 'string' || !x.trim())) fail(`clientPages.${key} : six textes attendus, dans l'ordre fr, en, es, de, it, pt`);
  else if (list.some(x => vars(x) !== vars(list[0]))) fail(`clientPages.${key} : parties variables différentes`);
  else if (list[0].length > 20 && list.slice(1).includes(list[0])) fail(`clientPages.${key} : à traduire`);
}
if (errors) { console.error(`${errors} écart(s) : ajoute dans chaque langue les textes ajoutés à en.js.`); process.exit(1); }
console.log(`Traductions complètes : ${LANGS.join(', ')} (${en.ENTRIES.length} textes, ${en.TEMPLATES.length} modèles)`);
