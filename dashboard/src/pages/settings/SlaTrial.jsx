import React from 'react';
import { Loader2 } from 'lucide-react';
import Trial from '../../components/sla/Trial';
import { useSlaContext } from '../../components/sla/shared';

// Réglages → SLA et horaires → Essai (v19.0): « which objective for this ticket, until when, and why »
export default function SlaTrial() {
  const ctx = useSlaContext();
  return ctx.ready ? <div><Trial ctx={ctx} wide /></div> : <Loader2 size={16} className="animate-spin text-ink-4" />;
}
