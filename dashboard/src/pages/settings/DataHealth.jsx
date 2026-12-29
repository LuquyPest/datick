import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Archive, FlaskConical, HardDrive, Hourglass, Loader2, ScrollText, Upload } from 'lucide-react';
import api from '../../api';
import { fmtDate } from '../../utils/format';
import { WAITING, size } from '../../utils/dataHealth';
import { KIND_NAMES, SOURCE_NAMES } from '../../utils/imports';
import Waiting from '../../components/Waiting';

// Réglages → Données et sauvegardes → État des données (v20.4, utils/dataHealth.js)
const Fact = ({ label, children }) => <div className="flex items-baseline justify-between gap-3"><dt className="text-ink-3">{label}</dt><dd className="text-right text-ink-1 wrap-anywhere">{children}</dd></div>;
function Card({ icon: Icon, title, to, card, foot, children }) {
  return (
    <li className="rounded-2xl border border-overlay/6 bg-surface-card p-4 space-y-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><Icon size={16} className="shrink-0 text-primary-light" aria-hidden="true" /><Link to={to} className="text-ink-1 hover:text-primary-light hover:underline">{title}</Link></h2>
      {card ? <dl className="space-y-1.5 text-xs">{children(card)}</dl> : <p className="text-xs text-ink-3">Indisponible pour l'instant.</p>}
      {card && foot?.(card)}
    </li>
  );
}
const When = ({ at }) => (at ? <time>{fmtDate(at)}</time> : <span className="text-ink-3">Jamais</span>);
const MODE = { off: 'Conservés', anonymize: 'Anonymisés', delete: 'Supprimés' };

export default function DataHealth() {
  const [d, setD] = useState(null);
  useEffect(() => { api.get('/data-health').then(r => setD(r.data)).catch(() => setD(false)); }, []);
  if (d === null) return <div className="py-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" aria-label="Chargement" /></div>;
  if (d === false) return <p role="alert" className="text-sm text-ink-3">Indisponible.</p>;
  const c = d.cards;
  return (
    <div className="space-y-5">
      <Waiting items={d.waiting} words={WAITING} calm="Rien n'attend : les données de l'espace sont en ordre." />
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Card icon={Archive} title="Sauvegardes" to="/reglages/sauvegarde" card={c.backup}>{b => <>
          <Fact label="Planifiée">{b.enabled ? (b.frequency === 'weekly' ? 'Chaque semaine' : 'Chaque jour') : 'Non'}</Fact>
          <Fact label="Dernier envoi réussi"><When at={b.sent?.at} />{b.sent && <span className="text-ink-3">{` · ${size(b.sent.size)}`}</span>}</Fact>
          <Fact label="Dernière vérification"><When at={b.check?.at} />{b.check && <>{' · '}<span className={b.check.ok ? 'text-emerald-400' : 'text-red-400'}>{b.check.ok ? 'Lisible' : 'Illisible'}</span></>}</Fact>
          <Fact label="Dernier téléchargement"><When at={b.downloadedAt} /></Fact>
        </>}</Card>
        <Card icon={HardDrive} title="Fichiers" to="/reglages/integrations?etape=pieces" card={c.files} foot={f => f.share !== null && <div role="progressbar" aria-label="Place prise" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(f.share * 100))} className="h-1.5 rounded-full bg-overlay/8 overflow-hidden"><div className={`h-full ${f.share >= 0.8 ? 'bg-amber-400' : 'bg-primary'}`} style={{ width: `${Math.min(100, f.share * 100)}%` }} /></div>}>{f => <>
          <Fact label="Pièces jointes et images">{f.files}</Fact>
          <Fact label="Place prise">{size(f.bytes)}</Fact>
          <Fact label="Limite de l'espace">{f.limitMb ? size(f.limitMb * 1048576) : 'Aucune'}</Fact>
        </>}</Card>
        <Card icon={ScrollText} title="Journal" to="/audit" card={c.journal}>{j => <>
          <Fact label="Lignes">{j.lines}</Fact>
          <Fact label="Dernière vérification"><When at={j.checkedAt} /></Fact>
          <Fact label="Intégrité">{j.ok === null ? <span className="text-ink-3">Pas encore vérifiée</span> : <span className={j.ok ? 'text-emerald-400' : 'text-red-400'}>{j.ok ? 'Intact' : 'Modifié hors de Datick'}</span>}</Fact>
        </>}</Card>
        <Card icon={Hourglass} title="Conservation des tickets" to="/reglages/donnees-personnelles?partie=conservation" card={c.retention}>{r => <>
          <Fact label="Tickets fermés">{MODE[r.mode]}{r.mode !== 'off' && <span className="text-ink-3">{` après ${r.months} mois`}</span>}</Fact>
          {r.mode !== 'off' && <Fact label="Concernés aujourd'hui">{r.due}</Fact>}
          <Fact label="Dernier passage"><When at={r.last} /></Fact>
        </>}</Card>
        <Card icon={Upload} title="Imports" to="/reglages/import" card={c.imports}>{i => <>
          <Fact label="Dernier import"><When at={i.last?.at} /></Fact>
          {i.last && <><Fact label="Origine"><span>{SOURCE_NAMES[i.last.source] || i.last.source}</span>{' · '}<span>{KIND_NAMES[i.last.kind] || i.last.kind}</span></Fact>
            <Fact label="Résultat">{`${i.last.created} ajouté(s), ${i.last.refused} refusé(s)`}</Fact></>}
        </>}</Card>
        <Card icon={FlaskConical} title="Espace d'essai" to="/reglages/essai" card={c.test}>{t => <Fact label="Créé le">{t.exists ? <When at={t.at} /> : <span className="text-ink-3">Aucun</span>}</Fact>}</Card>
      </ul>
    </div>
  );
}
