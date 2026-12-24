// Wall screens (v21.4, page /noc?ecran=): what a screen hung in the office shows. A screen is a board of
// the kind « wall » (utils/dashboards.js): same sharing, same versions. Its settings: the views it turns
// between — a team and blocks of the live figures (utils/nocBoard.js), or a board —, how long each one
// stays, the levels from which a figure is coloured, and how large the text is.
// Without a screen, /noc shows what it always did.
const D = require('./dashboards');

const BLOCKS = ['open', 'waiting', 'breached', 'urgent', 'openedToday', 'closedToday', 'median', 'p90', 'incidents', 'teams', 'oldest'];
const LEVELS = ['open', 'unassigned', 'waiting', 'oldest', 'breached', 'urgent']; // oldest: minutes waited by the oldest
const DEFAULT_LEVELS = { waiting: { warn: 1, bad: null }, breached: { warn: null, bad: 1 }, urgent: { warn: 1, bad: null } };
const SIZES = ['normal', 'large', 'huge'];
const MAX_VIEWS = 8;

const bounded = (v, min, max, def) => { const n = Math.round(Number(v)); return Number.isFinite(n) && v !== null && v !== '' ? Math.min(max, Math.max(min, n)) : def; };
const level = v => (v === null || v === undefined || v === '' ? null : Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 100000 ? Number(v) : NaN);

function cleanScreen(input = {}) {
  const c = D.cleanCommon(input);
  if (c.error) return c.error === 'Nom du tableau requis' ? { error: 'Nom de l\'écran requis' } : c;
  const s = input.settings && typeof input.settings === 'object' ? input.settings : {};
  const raw = Array.isArray(s.views) ? s.views : [];
  if (!raw.length) return { error: 'Un écran a au moins une vue' };
  if (raw.length > MAX_VIEWS) return { error: `${MAX_VIEWS} vues au plus` };
  const views = [];
  for (const v of raw) {
    const name = typeof v?.name === 'string' ? v.name.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    if (v?.board) {
      if (!Number.isInteger(Number(v.board)) || Number(v.board) < 1) return { error: 'Tableau introuvable dans les vues de l\'écran' };
      views.push({ name, board: Number(v.board) });
      continue;
    }
    const blocks = [...new Set(Array.isArray(v?.blocks) ? v.blocks : [])].filter(b => BLOCKS.includes(b));
    if (!blocks.length) return { error: 'Une vue de l\'écran n\'affiche rien : choisis au moins un bloc' };
    views.push({ name, team: Number.isInteger(Number(v.team)) && Number(v.team) > 0 ? Number(v.team) : null, blocks });
  }
  const levels = {};
  for (const k of LEVELS) {
    const warn = level(s.levels?.[k]?.warn), bad = level(s.levels?.[k]?.bad);
    if (Number.isNaN(warn) || Number.isNaN(bad)) return { error: 'Seuil invalide : un nombre entier, à partir de 1' };
    if (warn && bad && warn > bad) return { error: 'Le seuil orange doit venir avant le rouge' };
    if (warn || bad) levels[k] = { warn, bad };
  }
  return { value: { ...c.value, settings: { views, seconds: bounded(s.seconds, 10, 600, 30), size: SIZES.includes(s.size) ? s.size : 'normal', levels, hideSubjects: s.hideSubjects === true } } };
}

const list = (db, userId) => D.listBoards(db, userId, 'wall');
const save = (db, id, input, userId, opts = {}) => D.saveBoard(db, id, input, userId, { ...opts, kind: 'wall', clean: cleanScreen });
const remove = (db, id, userId) => D.deleteBoard(db, id, userId, 'wall');

module.exports = { BLOCKS, LEVELS, DEFAULT_LEVELS, SIZES, MAX_VIEWS, cleanScreen, list, save, remove };
