import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck, ShieldAlert, ShieldQuestion, Loader2, Download, Upload, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../api';
import { fmtDate } from '../utils/format';

// Tamper-evident journal (v12, ROADMAP 4.5; utils/auditChain.js): state, check, proof, new chain
const PROBLEMS = {
  modified: 'Lignes modifiées hors de Datick',
  deleted: 'Lignes supprimées hors de Datick',
  missing: 'Sceaux manquants',
  unsealed: 'Lignes ajoutées hors de Datick',
  end: 'La fin de la chaîne ne correspond pas',
  signature: 'La signature de la chaîne n\'est pas valide',
  replaced: 'La chaîne a été remplacée par une autre',
  rollback: 'Le journal est revenu à un état plus ancien',
};
const COUNTED = new Set(['modified', 'deleted', 'missing', 'unsealed']);
const PROOF = {
  match: ['ok', 'Le journal contient toujours, sans changement, tout ce qu\'il contenait à la date de cette preuve.'],
  changed: ['bad', 'Le journal a changé depuis cette preuve : ce qu\'il contenait alors n\'est plus le même.'],
  other: ['bad', 'Cette preuve vient d\'une autre chaîne : celle d\'un autre espace, ou celle d\'avant un redémarrage.'],
  purged: ['info', 'Les lignes de cette preuve ont été effacées par la durée de conservation : elle ne peut plus être comparée.'],
};
const card = 'bg-overlay/2 rounded-2xl border border-overlay/6 p-5 space-y-3';
const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-overlay/[0.07] bg-surface text-xs text-ink-2 hover:text-ink-1 disabled:opacity-60';

export default function AuditIntegrity({ founder }) {
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  const [proof, setProof] = useState(null);
  const [reason, setReason] = useState('');
  const file = useRef(null);
  const failed = err => toast.error(err.response?.data?.error || 'Erreur');

  const load = useCallback(() => api.get('/audit/chain').then(r => setS(r.data)).catch(failed), []);
  useEffect(() => { load(); }, [load]);
  // A long check goes on in the background
  useEffect(() => { if (!s?.running) return undefined; const t = setTimeout(load, 3000); return () => clearTimeout(t); }, [s, load]);

  const act = async fn => { setBusy(true); try { setS((await fn()).data); } catch (err) { failed(err); } finally { setBusy(false); } };
  const compare = async e => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setProof(null);
    let body;
    try { body = JSON.parse(await f.text()); } catch { toast.error('Ce fichier n\'est pas une preuve du journal'); return; }
    api.post('/audit/chain/proof', body).then(r => setProof(r.data)).catch(failed);
  };

  if (!s) return <p className="text-xs text-ink-4">Chargement…</p>;
  const c = s.lastCheck;
  const working = busy || s.running;
  const Icon = !c ? ShieldQuestion : c.ok ? ShieldCheck : ShieldAlert;

  return (
    <div className="space-y-4 max-w-3xl">
      <div className={card}>
        <div className="flex items-start gap-3">
          <Icon size={22} className={`shrink-0 ${!c ? 'text-ink-3' : c.ok ? 'text-emerald-400' : 'text-red-400'}`} />
          <div className="flex-1 min-w-0" role="status">
            <h2 className="text-sm font-semibold text-ink-1">{!c ? 'Journal pas encore vérifié' : c.ok ? 'Journal intact' : 'Journal modifié hors de Datick'}</h2>
            {c && <p className="text-xs text-ink-3 mt-0.5">{`Dernière vérification : ${fmtDate(c.at)} · ${c.checked} ligne(s) contrôlée(s)`}</p>}
            {c?.redacted > 0 && <p className="text-xs text-ink-3 mt-0.5">{`${c.redacted} ligne(s) avec des données personnelles effacées par Datick`}</p>}
          </div>
          <button onClick={() => act(() => api.post('/audit/chain/verify'))} disabled={working} className={btn}>
            {working ? <Loader2 size={13} className="animate-spin" /> : <ShieldCheck size={13} />} {working ? 'Vérification en cours…' : 'Vérifier maintenant'}
          </button>
        </div>
        {c && !c.ok && (
          <div className="space-y-2">
            <ul className="text-xs text-red-300 space-y-1">
              {Object.entries(c.problems).map(([k, n]) => (
                <li key={k} className="flex gap-2"><span>{PROBLEMS[k] || k}</span>{COUNTED.has(k) && <span className="tabular-nums font-semibold">{n}</span>}</li>
              ))}
            </ul>
            {c.samples.length > 0 && (
              <ul className="text-xs text-ink-3 space-y-0.5 tabular-nums">
                {c.samples.map(x => <li key={`${x.type}-${x.seq}`}>{`Ligne ${x.auditId}`}{x.action && <span translate="no"> · {x.action}</span>}{x.at && <span> · {x.at}</span>}</li>)}
              </ul>
            )}
          </div>
        )}
        {s.started && <p className="text-xs text-ink-4">{`${s.sealed} ligne(s) scellée(s) · ${s.pending} en attente · chaîne commencée le ${fmtDate(s.startedAt)}`}</p>}
        <p className="text-xs text-ink-4">Chaque ligne est liée à la précédente, et la fin de la chaîne est signée avec une clé qui n'est pas dans la base. Une ligne changée ou supprimée dans la base se voit à la vérification suivante, faite chaque nuit. Les lignes écrites avant le début de la chaîne ont été scellées telles qu'elles étaient ce jour-là.</p>
      </div>

      <div className={card}>
        <h2 className="text-sm font-semibold text-ink-1">Preuve à garder ailleurs</h2>
        <p className="text-xs text-ink-3">Un petit fichier signé qui fixe l'état du journal aujourd'hui, sans aucune donnée du journal. Garde-le hors du serveur : comparé plus tard, il montre si le journal a changé depuis, même par quelqu'un qui administre le serveur.</p>
        <div className="flex gap-2 flex-wrap">
          <a href="/api/audit/chain/proof" className={btn}><Download size={13} /> Télécharger une preuve</a>
          <button onClick={() => file.current?.click()} className={btn}><Upload size={13} /> Comparer une preuve</button>
          <input ref={file} type="file" accept="application/json,.json" onChange={compare} className="hidden" aria-label="Fichier de preuve" />
        </div>
        {proof && (
          <div role="status" className={`text-xs rounded-xl border p-3 ${{ ok: 'border-emerald-500/25 text-emerald-300', bad: 'border-red-500/25 text-red-300', info: 'border-overlay/10 text-ink-2' }[PROOF[proof.result][0]]}`}>
            <p>{PROOF[proof.result][1]}</p>
            <p className="mt-1">{`Preuve du ${fmtDate(proof.at)}`}</p>
          </div>
        )}
      </div>

      {founder && c && !c.ok && (
        <div className={card}>
          <h2 className="text-sm font-semibold text-ink-1">Redémarrer la chaîne</h2>
          <p className="text-xs text-ink-3">Une fois la cause comprise. Le journal garde ses lignes telles qu'elles sont, une nouvelle chaîne commence, et le redémarrage est inscrit au journal avec ton explication et ce qui a été trouvé.</p>
          <label htmlFor="chain-reason" className="text-xs text-ink-3 block">Explication</label>
          <input id="chain-reason" value={reason} maxLength={300} onChange={e => setReason(e.target.value)} className="w-full bg-surface border border-overlay/8 text-ink-1 rounded-lg px-3 py-2 text-sm" />
          <button disabled={working || !reason.trim()} onClick={() => act(() => api.post('/audit/chain/restart', { reason })).then(() => setReason(''))} className={btn}><RotateCcw size={13} /> Redémarrer la chaîne</button>
        </div>
      )}
    </div>
  );
}
