import React from 'react';
import { CalendarClock, ShieldCheck } from 'lucide-react';
import { STR } from '../../i18n/member';

// What a requester is told before filling the form of a service (v19.2): its usual delay, the agreement
// asked first. On the page of the request, the public form, and the preview of the settings.
export default function ServiceFacts({ service }) {
  const { delayDays, approval } = service;
  if (!delayDays && !approval) return null;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-2">
      {delayDays > 0 && <li className="inline-flex items-center gap-1.5"><CalendarClock size={13} aria-hidden="true" className="shrink-0 text-ink-3" />{delayDays === 1 ? STR.service.delayOne : STR.service.delay.replace('{n}', delayDays)}</li>}
      {approval && <li className="inline-flex items-center gap-1.5"><ShieldCheck size={13} aria-hidden="true" className="shrink-0 text-ink-3" />{approval === 'org' ? STR.service.approvalOrg : STR.service.approval}</li>}
    </ul>
  );
}
