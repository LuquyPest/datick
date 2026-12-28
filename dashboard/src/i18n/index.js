// Dashboard language (French source; English, Spanish, German, Italian and Portuguese
// translations, v11.5). The interface is written in French; in another language, a French → that
// language dictionary is applied to what is displayed — text nodes and the
// placeholder / title / aria-label / alt attributes — including what React renders later
// (MutationObserver). User content is never translated: messages, subjects, names and notes are
// rendered inside [translate="no"] (MessageContent, data cells), and the member space, guest and
// status pages carry data-no-translate. Missing entries simply stay in French.
const KEY = 'uiLang';
const ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE', 'INPUT']);

export const LANGS = ['fr', 'en', 'es', 'de', 'it', 'pt'];
export const LANG_NAMES = { fr: 'Français', en: 'English', es: 'Español', de: 'Deutsch', it: 'Italiano', pt: 'Português' };
const LOCALES = { fr: 'fr-FR', en: 'en-GB', es: 'es-ES', de: 'de-DE', it: 'it-IT', pt: 'pt-PT' };
const DICTS = { en: () => import('./en.js'), es: () => import('./es.js'), de: () => import('./de.js'), it: () => import('./it.js'), pt: () => import('./pt.js') };
const supported = l => LANGS.includes(l);

// Nobody chose yet: the browser language when it is one of ours, English otherwise
const browserLang = () => {
  try { const l = String(navigator.language || '').slice(0, 2).toLowerCase(); return supported(l) ? l : 'en'; } catch { return 'fr'; }
};
let lang = 'fr';
try { const saved = localStorage.getItem(KEY); lang = supported(saved) ? saved : browserLang(); } catch { lang = browserLang(); }

export const getLang = () => lang;
export const uiLocale = () => LOCALES[lang] || 'fr-FR';

// Saves the choice and reloads the page (every text and date is rendered again in that language)
export async function setLang(next, { persist } = {}) {
  if (!supported(next)) return;
  try { localStorage.setItem(KEY, next); } catch { /* storage unavailable */ }
  if (persist) await persist(next).catch(() => {});
  if (next !== lang) window.location.reload();
}

// Account preference read at sign-in (another browser, or after clearing the storage)
export function adoptAccountLang(accountLang) {
  if (supported(accountLang) && accountLang !== lang) {
    try { localStorage.setItem(KEY, accountLang); } catch { /* storage unavailable */ }
    window.location.reload();
  }
}

let exact = null;
let patterns = [];
const norm = s => s.replace(/\s+/g, ' ').trim();

function compile(entries, templates) {
  exact = new Map(entries.map(([fr, en]) => [norm(fr), en]));
  // « {} ticket(s) trouvé(s) » → /^(.+?) ticket\(s\) trouvé\(s\)$/ ; English uses {1}, {2}…
  // The most precise template first: « Supprimer la vue « {} » ? » before « Supprimer {} » (v12)
  const fixed = fr => norm(fr).replaceAll('{}', '').length;
  patterns = [...templates].sort((a, b) => fixed(b[0]) - fixed(a[0]) || a[0].split('{}').length - b[0].split('{}').length).map(([fr, en]) => {
    const src = norm(fr).split('{}').map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)');
    return [new RegExp(`^${src}$`), en];
  });
}

function translateString(s) {
  const key = norm(s);
  if (!key || !/[A-Za-zÀ-ÿ]/.test(key)) return null;
  let en = exact.get(key);
  if (en === undefined) {
    for (const [re, tpl] of patterns) {
      const m = re.exec(key);
      if (m) { en = tpl.replace(/\{(\d)\}/g, (_, i) => translateString(m[Number(i)]) ?? m[Number(i)]); break; }
    }
  }
  if (en === undefined) return null;
  const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
  return lead + en + trail;
}

// A whole sentence, for the components that cut it up before showing it (descriptions of the API)
// (in French, no dictionary is loaded)
export const translateText = s => (exact && translateString(String(s || ''))) ?? String(s || '');

// The same for one other language: what a preview shows speaks like the page previewed (v22.5)
export async function wordsIn(l) {
  const words = DICTS[l] ? new Map((await DICTS[l]()).ENTRIES.map(([fr, x]) => [norm(fr), x])) : new Map();
  return s => words.get(norm(s)) ?? s;
}

const done = new WeakMap(); // text node → the English text we wrote (to ignore our own mutations)

// forAttrs: what is typed in a field is never translated, but its placeholder and its label are (v12)
function excluded(el, forAttrs = false) {
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
    const field = forAttrs && e === el && (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA');
    if ((SKIP_TAGS.has(e.tagName) && !field) || e.getAttribute('translate') === 'no' || e.hasAttribute('data-no-translate') || e.isContentEditable) return true;
  }
  return false;
}

function translateTextNode(node) {
  if (done.get(node) === node.nodeValue) return;
  if (!node.parentElement || excluded(node.parentElement)) return;
  const en = translateString(node.nodeValue);
  if (en !== null && en !== node.nodeValue) { node.nodeValue = en; done.set(node, en); }
}

function translateAttrs(el) {
  if (excluded(el, true)) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v || el.dataset[`i18n${a.replace('-', '')}`] === v) continue;
    const en = translateString(v);
    if (en !== null && en !== v) { el.setAttribute(a, en); el.dataset[`i18n${a.replace('-', '')}`] = en; }
  }
}

function translateTree(root) {
  if (root.nodeType === 3) return translateTextNode(root);
  if (root.nodeType !== 1) return;
  translateAttrs(root);
  if (excluded(root)) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === 3) translateTextNode(n); else translateAttrs(n);
  }
}

// Starts translating the whole page (any language but French)
export async function startTranslation() {
  if (!DICTS[lang]) return;
  const { ENTRIES, TEMPLATES } = await DICTS[lang]();
  compile(ENTRIES, TEMPLATES);
  document.documentElement.lang = lang;
  translateTree(document.body);
  const titleEn = translateString(document.title);
  if (titleEn) document.title = titleEn;
  new MutationObserver(mutations => {
    for (const m of mutations) {
      if (m.type === 'characterData') translateTextNode(m.target);
      else if (m.type === 'attributes') translateAttrs(m.target);
      else m.addedNodes.forEach(translateTree);
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

