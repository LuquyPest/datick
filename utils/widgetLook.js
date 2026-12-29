// The look and the words of the web widget (v23.2, conception/v23-chat.md): the button on the site (text,
// colour, side) and the first lines of its page. Everything is optional: what is left empty stays as it was
// (« Support », the colour of the member space, on the right, the texts of utils/i18n.js in the visitor's
// language). What the code pasted on a site already says (data-label, data-color, data-side) comes first.
const { parseJsonField } = require('./jsonField');

const COLOR_RE = /^#[0-9a-f]{6}$/i;
const DEFAULT_COLOR = '#5865f2';
const MAX = { label: 40, title: 80, intro: 300, away: 500 };
const EMPTY = { label: '', title: '', intro: '', away: '', color: '', side: 'right' };

const line = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const shape = o => ({ ...EMPTY, ...(o && typeof o === 'object' ? Object.fromEntries(Object.keys(EMPTY).filter(k => typeof o[k] === 'string').map(k => [k, o[k]])) : {}) });
async function lookOf(db) {
  const [c] = await db('SELECT widget_look, portal_color FROM guild_config WHERE id = 1').catch(() => []);
  return { look: shape(parseJsonField(c?.widget_look, null)), portalColor: COLOR_RE.test(c?.portal_color || '') ? c.portal_color : null };
}
function clean(input = {}) {
  const v = { label: line(input.label, MAX.label), title: line(input.title, MAX.title), color: String(input.color || '').trim().toLowerCase(), side: input.side === 'left' ? 'left' : 'right' };
  for (const k of ['intro', 'away']) v[k] = typeof input[k] === 'string' ? input[k].trim().slice(0, MAX[k]) : '';
  if (v.color && !COLOR_RE.test(v.color)) return { error: 'Couleur attendue sous la forme #5865f2' };
  return { value: v };
}

// White or dark text over a colour, whichever is readable (WCAG 1.4.3), as in the member space
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function inkOn(hex) {
  if (!COLOR_RE.test(hex || '')) return '#ffffff';
  const l = luminance(hex), white = 1.05 / (l + 0.05), dark = (l + 0.05) / (luminance('#111827') + 0.05);
  return Math.max(white, dark) < 4.5 ? '#000000' : white >= dark ? '#ffffff' : '#111827';
}
// The colour of the page: the widget's, else the member space's
const colorOf = ({ look, portalColor }) => look.color || portalColor || DEFAULT_COLOR;

// What the button of the site needs, public: nothing else of the settings
const buttonOf = ({ look }) => ({ label: look.label || null, color: look.color || null, ink: look.color ? inkOn(look.color) : null, side: look.side });

module.exports = { MAX, EMPTY, DEFAULT_COLOR, COLOR_RE, shape, lookOf, clean, inkOn, colorOf, buttonOf };
