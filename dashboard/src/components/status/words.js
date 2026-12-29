import toast from 'react-hot-toast';
import { getLang } from '../../i18n';

// The words and colours of the status page (v23.3), shared by its settings and by the incidents
export const STATUS_LABELS = { operational: 'Opérationnel', degraded: 'Dégradé', partial_outage: 'Panne partielle', major_outage: 'Panne majeure', maintenance: 'Maintenance' };
export const MAINTENANCE = { draft: 'Brouillon', planned: 'Prévue', running: 'En cours', done: 'Terminée', cancelled: 'Annulée' };
const GREEN = 'text-emerald-300 border-emerald-500/25 bg-emerald-500/8', AMBER = 'text-amber-300 border-amber-500/25 bg-amber-500/8', RED = 'text-red-300 border-red-500/25 bg-red-500/8', SKY = 'text-sky-300 border-sky-500/25 bg-sky-500/8';
export const STATE_TONES = { operational: GREEN, degraded: AMBER, partial_outage: AMBER, major_outage: RED, maintenance: SKY };
export const lang = () => getLang();
export const when = { dateStyle: 'medium', timeStyle: 'short' };
export const BOX = 'rounded-xl border border-overlay/8 bg-surface p-3';
export const failed = err => { toast.error(err.response?.data?.error || 'Erreur'); return false; };
