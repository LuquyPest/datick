import React from 'react';
import { Eye, Globe, Mail, MessageSquare } from 'lucide-react';
import { INCIDENT_STATE, TONES } from '../../utils/changeLabels';
import { Pill } from '../StageTrack';
import { STATE_TONES, STATUS_LABELS } from '../status/words';

// v19.5: what people will read before it leaves (POST /api/incidents/…/preview) — the very text the server
// will send, and to how many. Nothing has been sent while this is on screen.
const rich = text => String(text || '').split(/(\*\*[^*\n]+\*\*)/).map((s, i) => (/^\*\*.+\*\*$/.test(s) ? <strong key={i}>{s.slice(2, -2)}</strong> : s));
const BOX = 'rounded-xl border border-overlay/8 bg-surface p-3 space-y-1';
const Head = ({ icon: Icon, children }) => <h3 className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-ink-1"><Icon size={13} aria-hidden="true" className="text-ink-3" />{children}</h3>;

export default function AnnouncePreview({ p, children }) {
  const reach = { update: `${p.people} demandeur(s), sur ${p.tickets} ticket(s) ouverts`, resolve: `${p.people} membre(s) touché(s)`, open: 'À chaque nouveau ticket concerné' }[p.kind];
  return (
    <section aria-label="Aperçu du message" className="rounded-2xl border border-primary/30 bg-surface-card p-4 space-y-3">
      <div><h2 className="flex items-center gap-1.5 text-sm font-semibold text-ink-1"><Eye size={14} aria-hidden="true" className="text-primary-light" />Aperçu</h2>
        <p className="text-xs text-ink-3">Rien n'est encore parti. Chaque personne le reçoit dans sa langue quand elle est connue.</p></div>
      <div className="grid gap-3 md:grid-cols-2 items-start">
        <div className="space-y-2">
          <Head icon={MessageSquare}><span>Aux demandeurs</span>{p.notice && <span className="font-normal text-ink-3">{reach}</span>}</Head>
          {p.notice ? <div className={BOX}><p className="text-sm font-semibold text-ink-1" translate="no">{p.notice.title}</p><p className="text-sm text-ink-2 whitespace-pre-wrap wrap-anywhere" translate="no">{rich(p.notice.description)}</p>{p.notice.footer && <p className="text-[11px] text-ink-3" translate="no">{p.notice.footer}</p>}</div>
            : <p className="text-xs text-ink-3">Personne n'est prévenu.</p>}
        </div>
        <div className="space-y-2">
          <Head icon={Globe}><span>Sur la page de statut</span></Head>
          {!p.page ? <p className="text-xs text-ink-3">Rien n'y est publié.</p>
            : <>
              <div className={BOX}><p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink-1"><span translate="no">{p.page.title}</span><Pill tone={TONES[p.state]}>{INCIDENT_STATE[p.state]}</Pill></p><p className="text-sm text-ink-2 whitespace-pre-wrap wrap-anywhere" translate="no">{p.page.message}</p></div>
              {p.page.components?.length > 0 && <ul className="space-y-1 text-xs">{p.page.components.map(c => <li key={c.id} className="flex flex-wrap items-center gap-1.5"><span className="text-ink-1 wrap-anywhere" translate="no">{c.name}</span>
                {c.from !== c.to && <><Pill tone={STATE_TONES[c.from]}>{STATUS_LABELS[c.from]}</Pill><span aria-hidden="true">→</span></>}<Pill tone={STATE_TONES[c.to]}>{STATUS_LABELS[c.to]}</Pill>{c.by && <span className="text-ink-3 wrap-anywhere"><span>tenu par</span> <span translate="no">{c.by}</span></span>}</li>)}</ul>}
              {!p.page.online && <p className="text-xs text-amber-300">La page de statut est coupée : ce texte n'y sera pas visible.</p>}
            </>}
        </div>
      </div>
      {p.page?.mail && p.page.subscribers > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-ink-2 hover:text-ink-1 inline-flex items-center gap-1.5"><Mail size={13} aria-hidden="true" className="text-ink-3" />{`E-mail aux ${p.page.subscribers} abonné(s)`}</summary>
          <div className={`${BOX} mt-2`}><p className="font-semibold text-ink-1" translate="no">{p.page.mail.subject}</p><p className="text-ink-2 whitespace-pre-wrap wrap-anywhere" translate="no">{p.page.mail.text}</p></div>
        </details>
      )}
      {p.kind === 'open' && p.matching > 0 && <p className="text-xs text-ink-2">{`${p.matching} ticket(s) déjà ouverts sont concernés : lie-les ensuite depuis « Tickets touchés », ils recevront les mises à jour.`}</p>}
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </section>
  );
}
