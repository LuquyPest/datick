import { translateText } from '../../i18n';
import { PLACEHOLDERS, bare } from './articleTemplates';
import { day } from './kbShared';

// v19.3: what is worth a look before an article is published, told while it is written. Advice, never a
// refusal: what stops an article is checked by the server (web/routes/faq.js).
const plain = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const LONG = 1200;

export function checksOf(form, { id = null, entries = [] } = {}) {
  const out = [], text = form.answer || '', title = plain(form.question);
  const say = (key, message) => out.push({ key, message });
  if (!form.question.trim()) say('title', 'Il manque un titre.');
  if (!text.trim()) say('text', 'Il manque un texte.');
  if (title && entries.some(e => e.id !== id && e.id !== form.translation_of && e.translation_of !== id && plain(e.question) === title && (e.lang || null) === (form.lang || null))) say('same', 'Un autre article porte déjà ce titre.');
  const left = new Set(PLACEHOLDERS.map(p => translateText(p)));
  if (left.has(form.question.trim()) || text.split('\n').some(l => left.has(bare(l)))) say('template', 'Un passage du modèle reste à écrire.');
  if (text.length > LONG && !/^#{1,3} /m.test(text)) say('headings', 'Un long texte sans sous-titre se lit mal : coupe-le en parties.');
  if (/!\[\s*(image)?\s*\]\(/i.test(text)) say('alt', 'Une image n\'a pas de description : les personnes qui ne la voient pas ne sauront pas ce qu\'elle montre.');
  if (['public', 'members', 'organization'].includes(form.visibility) && /\/faq\/\d+/.test(text)) say('link', 'Un lien mène à une page de l\'équipe, que les lecteurs ne peuvent pas ouvrir.');
  if (!form.category) say('category', 'Sans catégorie, il se range à la fin de la base.');
  if (!form.keywords.trim()) say('keywords', 'Ajoute les mots que les lecteurs tapent : ils le trouvent même si le texte en emploie d\'autres.');
  if (form.expires_at && day(form.expires_at) <= new Date().toISOString().slice(0, 10)) say('expired', 'Sa date d\'expiration est passée : aucun lecteur ne le verra.');
  return out;
}
