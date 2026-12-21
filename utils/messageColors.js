// v12.1: colours of the messages of a ticket (requester, staff reply, internal note). Each person
// chooses theirs (Profil → Affichage, display.messageColors); a space can impose its own
// (Réglages → Nom, langue et messages, guild_config.message_colors): they then win for everyone.
// A colour is a name from a short list, never a free value: each one is readable in both themes.
const { parseJsonField } = require('./jsonField');

const KINDS = ['user', 'reply', 'note'];
const TONES = ['primary', 'neutral', 'blue', 'sky', 'teal', 'emerald', 'amber', 'orange', 'rose', 'violet'];

// A choice is valid when it is an object holding only known kinds and known colours (one at least)
function valid(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0
    && Object.entries(v).every(([k, t]) => KINDS.includes(k) && TONES.includes(t));
}

// The colours imposed by the space, or null (each person chooses)
async function spaceColors(db) {
  const [row] = await db('SELECT message_colors FROM guild_config WHERE id = 1').catch(() => []);
  const v = parseJsonField(row?.message_colors, null);
  return valid(v) ? v : null;
}

module.exports = { KINDS, TONES, valid, spaceColors };
