// Checks that each dashboard language has the same French keys as en.js, in the same order, and that
// every template keeps its numbered parts ({1}, {2}…). Run by the CI before the build.
const en = await import('../src/i18n/en.js');
const LANGS = ['es', 'de', 'it', 'pt'];
const parts = s => (s.match(/\{\d+\}/g) || []).sort().join();
let errors = 0;
const fail = msg => { errors++; if (errors <= 30) console.error(msg); };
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
if (errors) { console.error(`${errors} écart(s) : ajoute dans chaque langue les textes ajoutés à en.js.`); process.exit(1); }
console.log(`Traductions complètes : ${LANGS.join(', ')} (${en.ENTRIES.length} textes, ${en.TEMPLATES.length} modèles)`);
