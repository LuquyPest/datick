import React, { useEffect, useState } from 'react';
import { Loader2, Plus, Power, RefreshCw, Trash2 } from 'lucide-react';
import api from '../api';
import toast from 'react-hot-toast';
import useLeaveGuard from '../hooks/useLeaveGuard';
import TestButton from './TestButton';
import { Connections, SaveStep, Steps, useIntegrations, useParam } from './Connections';
import { Copyable, INPUT } from './MessagingSettings';
import { PRIMARY, SECONDARY } from './RecordPage';
import { ask } from '../utils/ask';

// Paramètres → Intégrations → Supervision (v7, utils/monitoringAlerts.js; v20.3: each source opens, may be
// changed, and an alert can be tried without opening a ticket)
const PRIO = { low: 'Basse', normal: 'Normale', urgent: 'Urgente' };
const EMPTY = { name: '', kind: 'alertmanager', priority: 'urgent', teamId: '', subject: '', autoClose: true };
const WHERE = {
  alertmanager: 'Dans alertmanager.yml : un « receiver » avec « webhook_configs » et cette adresse, « send_resolved » laissé à true.',
  grafana: 'Dans Grafana : Alerting → Contact points → Webhook, puis colle cette adresse.',
  uptimekuma: 'Dans Uptime Kuma : Paramètres → Notifications → Webhook, corps « application/json », puis colle cette adresse.',
  zabbix: 'Dans Zabbix : Alertes → Types de média → Webhook, qui envoie du JSON à cette adresse.',
  generic: 'Tout outil capable d\'envoyer du JSON en POST à cette adresse.',
};
const EXAMPLES = {
  alertmanager: { alerts: [{ status: 'firing', labels: { alertname: 'DisquePlein', severity: 'critical', instance: 'srv-1' }, annotations: { summary: 'Disque plein sur srv-1' } }] },
  grafana: { alerts: [{ status: 'firing', labels: { alertname: 'Latence' }, annotations: { summary: 'Latence trop haute' } }] },
  uptimekuma: { monitor: { id: 1, name: 'Site web' }, heartbeat: { status: 0 }, msg: 'Pas de réponse' },
};

function Form({ kinds, teams, value: f, set }) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2">
      <label className="block text-[11px] font-semibold text-ink-3">Nom de la source<input value={f.name} onChange={e => set('name', e.target.value)} maxLength={60} placeholder="Prometheus production" className={`${INPUT} mt-1 font-normal`} /></label>
      <label className="block text-[11px] font-semibold text-ink-3">Outil de supervision<select value={f.kind} onChange={e => set('kind', e.target.value)} className={`${INPUT} mt-1 font-normal`}>{Object.entries(kinds).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="block text-[11px] font-semibold text-ink-3">Priorité des tickets<select value={f.priority} onChange={e => set('priority', e.target.value)} className={`${INPUT} mt-1 font-normal`}>{Object.entries(PRIO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="block text-[11px] font-semibold text-ink-3">Équipe des tickets<select value={f.teamId || ''} onChange={e => set('teamId', e.target.value)} className={`${INPUT} mt-1 font-normal`}><option value="">Aucune</option>{teams.map(t => <option key={t.id} value={t.id} translate="no">{t.name}</option>)}</select></label>
      <label className="block text-[11px] font-semibold text-ink-3 sm:col-span-2">Sujet des tickets (sinon, le titre de l'alerte)<input value={f.subject} onChange={e => set('subject', e.target.value)} maxLength={100} className={`${INPUT} mt-1 font-normal`} /></label>
      <label className="flex items-center gap-1.5 text-xs text-ink-2 sm:col-span-2"><input type="checkbox" checked={f.autoClose} onChange={e => set('autoClose', e.target.checked)} className="accent-primary" />Fermer à la fin de l'alerte</label>
    </div>
  );
}

// What a call of the tool would open: read by the server, nothing written
function Preview({ s }) {
  const [text, setText] = useState(EXAMPLES[s.kind] ? JSON.stringify(EXAMPLES[s.kind], null, 2) : '');
  const [r, setR] = useState(null);
  const run = () => api.post(`/monitoring-sources/${s.id}/preview`, { payload: text }).then(x => setR(x.data)).catch(err => setR({ error: err.response?.data?.error || 'Erreur' }));
  return (
    <>
      <label className="block text-[11px] font-semibold text-ink-3">Une alerte telle que l'outil l'envoie (JSON)
        <textarea value={text} onChange={e => { setText(e.target.value); setR(null); }} rows={6} spellCheck={false} translate="no" className={`${INPUT} mt-1 font-mono font-normal`} />
      </label>
      <button type="button" onClick={run} disabled={!text.trim()} className={SECONDARY}>Voir ce qui se passerait</button>
      <div role="status">
        {r?.error && <p className="text-xs text-red-400">{r.error}</p>}
        {r?.alerts && <ul className="space-y-1.5">{r.alerts.map((a, i) => (
          <li key={i} className="rounded-xl border border-overlay/8 px-3 py-2 text-xs text-ink-2">
            <p className="font-semibold text-ink-1" translate="no">{a.subject}</p>
            <p>{a.firing ? (a.ticketId ? <><span>S'ajoute au ticket déjà ouvert</span> <span>{`#${a.ticketId}`}</span></> : <><span>Ouvre un ticket, priorité</span> <span>{PRIO[r.priority]}</span>{r.team && <>{' · '}<span translate="no">{r.team}</span></>}</>)
              : a.ticketId ? <><span>{r.autoClose ? 'Ferme le ticket' : 'Note la fin de l\'alerte sur le ticket'}</span> <span>{`#${a.ticketId}`}</span></> : <span>Fin d'une alerte sans ticket ouvert : rien ne se passe.</span>}</p>
          </li>
        ))}</ul>}
      </div>
    </>
  );
}

function Source({ s, kinds, teams, act, active, reload }) {
  const [f, setF] = useState(s), [touched, setTouched] = useState(false), [busy, setBusy] = useState(false);
  useLeaveGuard(touched);
  const save = async (more, ok) => { setBusy(true); if (await act(api.put(`/monitoring-sources/${s.id}`, { ...f, teamId: f.teamId || null, active: s.active, ...more }), ok)) setTouched(false); setBusy(false); };
  const steps = [
    { id: 'adresse', title: 'Donner l\'adresse à l\'outil', done: !!s.lastAt, body: <>
      <p className="text-xs text-ink-3">{WHERE[s.kind]}</p>
      <Copyable label="Adresse secrète de la source (POST)" value={s.url} />
      <button type="button" disabled={busy} onClick={async () => await ask('Changer l\'adresse ? L\'actuelle cesse aussitôt de marcher : il faudra coller la nouvelle chez le service.') && save({ newSecret: true }, 'Nouvelle adresse')} className={SECONDARY}><RefreshCw size={12} aria-hidden="true" />Nouvelle adresse</button>
      <p className="text-xs text-ink-3">L'étape se termine au premier appel de l'outil.</p></> },
    { id: 'apercu', title: 'Essayer sans ouvrir de ticket', optional: true, body: <Preview s={s} /> },
    { id: 'essai', title: 'Essayer pour de vrai', optional: true, body: <>
      <p className="text-xs text-ink-3">Un ticket de test est ouvert avec ces réglages, puis l'alerte se termine.</p>
      <TestButton url={`/monitoring-sources/${s.id}/test`} label="Envoyer une alerte de test" describe={d => `Ticket #${d.ticketId} ouvert${d.closed ? ' puis fermé à la fin de l\'alerte' : ', une note marque la fin de l\'alerte'}.`} onDone={reload} /></> },
    { id: 'tickets', title: 'Tickets ouverts par cette source', done: true, hint: `${PRIO[s.priority]}${s.autoClose ? ' · fermé à la fin de l\'alerte' : ''}`, body: <>
      <Form kinds={kinds} teams={teams} value={f} set={(k, v) => { setTouched(true); setF(x => ({ ...x, [k]: v })); }} />
      <SaveStep busy={busy} dirty={touched} disabled={!f.name.trim() || !touched} onClick={() => save({}, 'Source enregistrée')} /></> },
  ];
  return (
    <>
      <Steps steps={steps} active={active} label="Brancher cette source" />
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} onClick={() => save({ active: !s.active }, s.active ? 'Source en pause' : 'Source en service')} className={SECONDARY}><Power size={12} aria-hidden="true" />{s.active ? 'Mettre en pause' : 'Mettre en service'}</button>
        <button type="button" onClick={async () => await ask(`Supprimer la source « ${s.name} » ?`) && act(api.delete(`/monitoring-sources/${s.id}`))} aria-label={`Supprimer la source « ${s.name} »`} className={`${SECONDARY} hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button>
      </div>
    </>
  );
}

export default function MonitoringSettings() {
  const [d, setD] = useState(null), [teams, setTeams] = useState([]), [f, setF] = useState(null);
  const integrations = useIntegrations(), [, setOpen] = useParam('branchement');
  useEffect(() => {
    api.get('/monitoring-sources').then(r => setD(Array.isArray(r.data?.sources) ? r.data : false)).catch(() => setD(false));
    api.get('/teams').then(r => setTeams(Array.isArray(r.data) ? r.data : [])).catch(() => {});
  }, []);
  if (d === null) return <Loader2 size={16} className="animate-spin text-ink-4" />;
  if (!d) return <p className="text-xs text-ink-3">Indisponible.</p>;
  const act = async (p, ok) => { try { const r = await p; if (Array.isArray(r.data?.sources)) setD(r.data); integrations.reload(); if (ok) toast.success(ok); return r.data; } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); return null; } };
  const add = async () => {
    const known = new Set(d.sources.map(s => s.id)), r = await act(api.post('/monitoring-sources', { ...f, teamId: f.teamId || null }), 'Source ajoutée');
    if (!r) return;
    setF(null); setOpen(String(r.sources?.find(s => !known.has(s.id))?.id || ''));
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-ink-3">Une alerte qui se déclenche ouvre un ticket (ou complète celui de la même alerte) ; sa fin le résout. Chaque source a son adresse secrète, à coller comme webhook dans l'outil.</p>
      {d.sources.length ? <Connections label="Sources de supervision" integrations={integrations} items={d.sources.map(s => ({ id: `monitoring:${s.id}`, key: String(s.id), kind: 'monitoring', name: s.name, hint: d.kinds[s.kind], body: on => <Source key={s.id} s={s} kinds={d.kinds} teams={teams} act={act} active={on} reload={integrations.reload} /> }))} />
        : !f && <p className="rounded-xl border border-overlay/8 px-4 py-6 text-center text-sm text-ink-3">Aucune source : ajoute l'outil qui surveille tes serveurs.</p>}
      {f ? <div className="rounded-2xl border border-overlay/15 bg-surface-card p-4 space-y-3"><h3 className="text-sm font-semibold text-ink-1">Nouvelle source</h3>
        <Form kinds={d.kinds} teams={teams} value={f} set={(k, v) => setF(x => ({ ...x, [k]: v }))} />
        <SaveStep disabled={!f.name.trim()} onClick={add} label="Ajouter la source"><button type="button" onClick={() => setF(null)} className={SECONDARY}>Annuler</button></SaveStep></div>
        : <button type="button" onClick={() => setF(EMPTY)} className={PRIMARY}><Plus size={13} aria-hidden="true" />Nouvelle source</button>}
    </div>
  );
}
