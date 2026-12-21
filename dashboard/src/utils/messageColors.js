// v12.1: colours of the messages of a ticket. Each person chooses theirs (Profil → Affichage);
// a space can impose its own (Réglages → Nom, langue et messages), sent with each ticket.
// Same names as the server (utils/messageColors.js). The classes are written out in full so that
// Tailwind keeps them; each colour stays readable in the dark and the light theme.
export const MESSAGE_KINDS = ['user', 'reply', 'note'];
export const MESSAGE_TONES = ['primary', 'neutral', 'blue', 'sky', 'teal', 'emerald', 'amber', 'orange', 'rose', 'violet'];
export const KIND_LABELS = { user: 'Messages du demandeur', reply: 'Réponses du staff', note: 'Notes internes' };
export const TONE_LABELS = {
  primary: 'Couleur de l\'interface', neutral: 'Neutre', blue: 'Bleu', sky: 'Bleu ciel', teal: 'Bleu-vert', emerald: 'Vert',
  amber: 'Ambre', orange: 'Orange', rose: 'Rose', violet: 'Violet',
};
export const DEFAULT_MESSAGE_COLORS = { user: 'primary', reply: 'neutral', note: 'amber' };

const CARD = {
  primary: 'bg-primary/6 border-primary/25', neutral: 'bg-surface-card border-overlay/8',
  blue: 'bg-blue-500/8 border-blue-500/25', sky: 'bg-sky-500/8 border-sky-500/25', teal: 'bg-teal-500/8 border-teal-500/25',
  emerald: 'bg-emerald-500/8 border-emerald-500/25', amber: 'bg-amber-500/8 border-amber-500/30', orange: 'bg-orange-500/8 border-orange-500/25',
  rose: 'bg-rose-500/8 border-rose-500/25', violet: 'bg-violet-500/8 border-violet-500/25',
};
const SWATCH = {
  primary: 'bg-primary', neutral: 'bg-ink-4', blue: 'bg-blue-500', sky: 'bg-sky-500', teal: 'bg-teal-500', emerald: 'bg-emerald-500',
  amber: 'bg-amber-500', orange: 'bg-orange-500', rose: 'bg-rose-500', violet: 'bg-violet-500',
};

export const cardClass = tone => CARD[tone] || CARD.neutral;
export const swatchClass = tone => SWATCH[tone] || SWATCH.neutral;

// The colours to use: those of the space when it imposes them, otherwise the person's, otherwise the default ones
export function resolveMessageColors(personal, imposed) {
  const pick = v => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([k, t]) => MESSAGE_KINDS.includes(k) && MESSAGE_TONES.includes(t))) : {});
  return { ...DEFAULT_MESSAGE_COLORS, ...(imposed ? pick(imposed) : pick(personal)) };
}
