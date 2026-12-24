import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { RefreshCw, Loader2, Search, Trash2, ChevronDown, ChevronRight, X, BellRing, Send, CheckCircle2, RotateCcw, AlertTriangle } from 'lucide-react';
import api from '../../api';
import toast from 'react-hot-toast';
import { confirmToast } from '../../utils/confirmToast';
import { fmtDate } from '../../utils/format';
import ChartData from '../../components/ChartData';
import Pagination from '../../components/Pagination';
import { useParam } from '../../components/Connections';
import { SECONDARY } from '../../components/RecordPage';

const PAGE = 50;
const PERIODS = [[24, '24 h'], [168, '7 jours'], [720, '30 jours'], [0, 'Tout']];
const STATES = [['waiting', 'À traiter'], ['handled', 'Traitées'], ['all', 'Toutes']];
const card = 'glass-dark rounded-2xl border border-overlay/8';
// The state of an error: an icon and a word, never a colour alone
export const STATE = {
  open: ['À traiter', AlertTriangle, 'text-amber-400'], back: ['Revenue', RotateCcw, 'text-red-400'], handled: ['Traitée', CheckCircle2, 'text-emerald-400'],
};
export function StateTag({ state }) {
  const [label, Icon, tone] = STATE[state];
  return <span className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${tone}`}><Icon size={13} aria-hidden="true" />{label}</span>;
}

// Last 24 hours, one bar per hour (rows: { ago: hours ago, n }).
function hourlySeries(rows) {
  const byAgo = new Map(rows.map(r => [Number(r.ago), Number(r.n)]));
  const out = [];
  for (let ago = 23; ago >= 0; ago--) {
    const d = new Date(Date.now() - ago * 3600000);
    out.push({ label: `${d.getHours()}h`, n: byAgo.get(ago) || 0 });
  }
  return out;
}

// Error spike alert (Discord DM and/or webhook), checked every 5 minutes by the bot.
function AlertSettings() {
  const [open, setOpen] = useState(false);
  const [cfg, setCfg] = useState(null);
  const [ids, setIds] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || cfg) return;
    api.get('/instance/settings/error-alert').then(r => { setCfg(r.data); setIds(r.data.discordUserIds.join(', ')); })
      .catch(err => toast.error(err.response?.data?.error || 'Erreur chargement'));
  }, [open, cfg]);

  const payload = () => ({
    ...cfg,
    threshold: Number(cfg.threshold), windowMinutes: Number(cfg.windowMinutes), discordDownMinutes: Number(cfg.discordDownMinutes ?? 5),
    discordUserIds: ids.split(/[\s,;]+/).filter(Boolean),
    webhookUrl: cfg.webhookUrl?.trim() || null,
  });
  const save = async () => {
    setBusy(true);
    try { const r = await api.put('/instance/settings/error-alert', payload()); setCfg(r.data); toast.success('Alerte enregistrée'); }
    catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const test = async () => {
    setBusy(true);
    try {
      await api.put('/instance/settings/error-alert', payload());
      const r = await api.post('/instance/settings/error-alert/test');
      const wh = r.data.webhook ? (r.data.webhook.status >= 200 && r.data.webhook.status < 300 ? 'webhook OK' : 'webhook en échec') : null;
      toast.success([`${r.data.dm} MP envoyé(s)`, wh].filter(Boolean).join(' · '));
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const input = 'w-full px-3 py-2 rounded-xl bg-overlay/4 border border-overlay/8 text-xs text-ink-1 outline-hidden focus:border-primary/50';

  return (
    <div className="glass-dark rounded-2xl border border-overlay/8">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="w-full px-5 py-3.5 flex items-center gap-2.5 text-left">
        <BellRing size={15} className="text-primary-light" />
        <span className="flex-1">
          <span className="text-sm font-semibold text-ink-1">Alerte en cas de pic d'erreurs</span>
        </span>
        {open ? <ChevronDown size={14} className="text-ink-4" /> : <ChevronRight size={14} className="text-ink-4" />}
      </button>
      {open && (cfg === null ? (
        <div className="flex justify-center py-6"><Loader2 size={16} className="animate-spin text-ink-3" /></div>
      ) : (
        <div className="px-5 pb-5 space-y-3 border-t border-overlay/6 pt-4">
          <label className="flex items-center gap-2 text-xs text-ink-2 cursor-pointer">
            <input type="checkbox" checked={cfg.enabled} onChange={e => setCfg(c => ({ ...c, enabled: e.target.checked }))} />
            Alerte activée
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-[11px] text-ink-3">Seuil (nombre d'erreurs)
              <input type="number" min={1} value={cfg.threshold} onChange={e => setCfg(c => ({ ...c, threshold: e.target.value }))} className={input} />
            </label>
            <label className="space-y-1 text-[11px] text-ink-3">Sur une fenêtre de (minutes)
              <input type="number" min={1} value={cfg.windowMinutes} onChange={e => setCfg(c => ({ ...c, windowMinutes: e.target.value }))} className={input} />
            </label>
          </div>
          <label className="block space-y-1 text-[11px] text-ink-3">Prévenir aussi si le bot est déconnecté de Discord depuis plus de (minutes, 0 = jamais) — indépendant de la case ci-dessus, aux mêmes destinataires ; pendant une coupure, seul le webhook est fiable
            <input type="number" min={0} max={1440} value={cfg.discordDownMinutes ?? 5} onChange={e => setCfg(c => ({ ...c, discordDownMinutes: e.target.value }))} className={input} />
          </label>
          <label className="block space-y-1 text-[11px] text-ink-3">IDs Discord à prévenir en MP (séparés par des virgules ; vide = le propriétaire)
            <input value={ids} onChange={e => setIds(e.target.value)} placeholder="123456789012345678" className={`${input} font-mono`} />
          </label>
          <label className="block space-y-1 text-[11px] text-ink-3">URL de webhook (Discord ou autre, https)
            <input value={cfg.webhookUrl || ''} onChange={e => setCfg(c => ({ ...c, webhookUrl: e.target.value }))} placeholder="https://discord.com/api/webhooks/…" className={input} />
          </label>
          <div className="flex gap-2 justify-end">
            <button onClick={test} disabled={busy} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs text-ink-2 border border-overlay/8 hover:bg-overlay/5 disabled:opacity-50">
              <Send size={12} /> Envoyer un test
            </button>
            <button onClick={save} disabled={busy} className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-primary hover:bg-primary-light disabled:opacity-50">
              Enregistrer
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// The same error, once: what it says, since when, how often, where; the rest on its page
function Group({ g, busy, onHandled }) {
  return (
    <li className="px-4 sm:px-5 py-3 flex flex-wrap items-start gap-x-4 gap-y-2">
      <div className="flex-1 min-w-56">
        <Link to={`/instance/errors/${g.id}`} className="text-sm font-medium text-ink-1 hover:text-primary-light wrap-anywhere line-clamp-3" translate="no">{g.message}</Link>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-3">
          <StateTag state={g.state} />
          <span className="font-mono wrap-anywhere" translate="no">{g.context}</span>
          <span>{g.firstAt === g.lastAt ? `Le ${fmtDate(g.lastAt)}` : `Du ${fmtDate(g.firstAt)} au ${fmtDate(g.lastAt)}`}</span>
          {g.spaces.some(s => s.id) && <span translate="no" className="wrap-anywhere">{g.spaces.filter(s => s.id).slice(0, 3).map(s => s.name).join(', ')}{g.spaces.filter(s => s.id).length > 3 ? ` +${g.spaces.filter(s => s.id).length - 3}` : ''}</span>}
          {g.note && <span translate="no" className="italic wrap-anywhere">{g.note}</span>}
        </p>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-right"><span className="block text-lg font-bold text-ink-1 tabular-nums leading-tight">{g.n}</span><span className="block text-[11px] text-ink-3">fois</span></span>
        <button type="button" disabled={busy} onClick={() => onHandled(g)} aria-label={`${g.state === 'handled' ? 'Rouvrir' : 'Marquer comme traitée'} : ${g.message.slice(0, 80)}`} className={SECONDARY}>{g.state === 'handled' ? <><RotateCcw size={13} aria-hidden="true" />Rouvrir</> : <><CheckCircle2 size={13} aria-hidden="true" />Traitée</>}</button>
      </div>
    </li>
  );
}

// Instance → Erreurs (v21.5, utils/errorGroups.js): what is still to deal with first
export default function Errors() {
  const [state, setState] = useParam('etat'), [hoursText, setHours] = useParam('periode'), [guildId, setGuild] = useParam('espace'), [context, setContext] = useParam('source'), [q, setQ] = useParam('q');
  const [search, setSearch] = useState(q), [page, setPage] = useState(1), [data, setData] = useState(null), [guilds, setGuilds] = useState([]), [busy, setBusy] = useState(false);
  const hours = hoursText === '' ? 168 : Number(hoursText) || 0, view = STATES.some(([id]) => id === state) ? state : 'waiting';
  useEffect(() => { api.get('/instance/guilds').then(r => setGuilds(r.data)).catch(() => {}); }, []);
  useEffect(() => { const t = setTimeout(() => { if (search !== q) setQ(search); }, 300); return () => clearTimeout(t); }, [search, q, setQ]);
  const params = useMemo(() => Object.fromEntries(Object.entries({ hours, guild_id: guildId, context, q }).filter(([, v]) => v)), [hours, guildId, context, q]);
  useEffect(() => { setPage(1); }, [params, view]);
  const load = useCallback(() => api.get('/instance/error-groups', { params: { ...params, state: view, limit: PAGE, offset: (page - 1) * PAGE } })
    .then(r => setData(r.data)).catch(err => { toast.error(err.response?.data?.error || 'Erreur chargement'); setData(d => d || false); }), [params, view, page]);
  useEffect(() => { load(); }, [load]);

  const hourly = useMemo(() => hourlySeries(data?.hourly || []), [data]);
  const filtered = guildId || context || q || hours || view !== 'all';
  const handled = async g => {
    setBusy(true);
    const on = g.state !== 'handled';
    try {
      const { data: after } = await api.post(`/instance/error-groups/${g.id}/handled`, { handled: on, lastId: g.lastId });
      if (on && after.state !== 'handled') toast('Une occurrence vient d\'arriver : l\'erreur reste à traiter.');
      else toast.success(on ? 'Erreur traitée : elle se rouvrira si elle revient' : 'Erreur rouverte');
      await load();
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
    setBusy(false);
  };
  const clear = async () => {
    if (!await confirmToast(filtered ? `Supprimer les ${data.entries} erreur(s) correspondant aux filtres ?` : `Supprimer les ${data.entries} erreur(s) du journal ?`)) return;
    try {
      const r = await api.delete('/instance/error-logs', { params: { ...params, state: view } });
      toast.success(`${r.data.deleted} erreur(s) supprimée(s)`);
      load();
    } catch (err) { toast.error(err.response?.data?.error || 'Erreur'); }
  };
  const input = 'px-3 py-2 rounded-xl bg-overlay/4 border border-overlay/8 text-xs text-ink-1 outline-hidden focus:border-primary/50';
  const count = { waiting: data ? data.counts.open + data.counts.back : 0, handled: data?.counts.handled };

  return (
    <div className="p-4 sm:p-6 space-y-5 max-w-6xl">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold text-ink-1">Erreurs</h1>
          <p className="text-sm text-ink-3">La même erreur n'apparaît qu'une fois. Marquée « traitée », elle se rouvre d'elle-même si elle revient. Clés, adresses et textes écrits sont masqués.</p>
        </div>
        <button type="button" onClick={load} className="p-2 rounded-lg text-ink-3 hover:text-ink-1 hover:bg-overlay/5" title="Actualiser" aria-label="Actualiser"><RefreshCw size={15} /></button>
      </div>

      {data === null ? (
        <div className="flex justify-center py-16"><Loader2 size={20} className="animate-spin text-ink-3" /></div>
      ) : data === false ? <p role="alert" className="text-sm text-ink-3">Indisponible.</p> : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="État" className="flex flex-wrap gap-1 p-1 rounded-xl bg-overlay/4 border border-overlay/6">
              {STATES.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={view === id} onClick={() => setState(id === 'waiting' ? '' : id)} className={`px-3 py-1.5 rounded-lg text-xs font-medium ${view === id ? 'bg-primary/15 text-ink-1' : 'text-ink-3 hover:text-ink-2'}`}>
                  {label}{count[id] > 0 && <span className="ml-1.5 tabular-nums">{count[id]}</span>}
                </button>
              ))}
            </div>
            <div role="group" aria-label="Période" className="flex flex-wrap gap-1 p-1 rounded-xl bg-overlay/4 border border-overlay/6">
              {PERIODS.map(([h, label]) => (
                <button key={h} type="button" aria-pressed={hours === h} onClick={() => setHours(h === 168 ? '' : String(h))} className={`px-3 py-1.5 rounded-lg text-xs font-medium ${hours === h ? 'bg-primary/15 text-ink-1' : 'text-ink-3 hover:text-ink-2'}`}>{label}</button>
              ))}
            </div>
            {guilds.length > 1 && <select value={guildId} onChange={e => setGuild(e.target.value)} className={`${input} max-w-56`} aria-label="Espace">
              <option value="">Tous les espaces</option>
              <option value="none">Global (sans espace)</option>
              {guilds.map(g => <option key={g.guild_id} value={g.guild_id} translate="no">{g.guild_name}</option>)}
            </select>}
            <div className={`${input} flex items-center gap-2 flex-1 min-w-48 max-w-xs`}>
              <Search size={13} className="text-ink-4" aria-hidden="true" />
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Rechercher dans les messages…" aria-label="Rechercher dans les messages…" className="flex-1 min-w-0 bg-transparent outline-hidden placeholder-ink-4" />
            </div>
            {context && (
              <button type="button" onClick={() => setContext('')} title="Retirer ce filtre" className="flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs text-ink-2 bg-overlay/4 border border-overlay/8">
                <span className="font-mono" translate="no">{context}</span> <X size={12} aria-hidden="true" />
              </button>
            )}
            <button type="button" onClick={clear} disabled={!data.entries}
              className="ml-auto flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-400 bg-red-500/10 border border-red-500/20 hover:bg-red-500/20 disabled:opacity-40">
              <Trash2 size={12} aria-hidden="true" /> {filtered ? 'Vider la sélection' : 'Vider le journal'}
            </button>
          </div>

          <section className={`${card} overflow-hidden`} aria-label="Erreurs regroupées">
            <p role="status" className="px-5 py-3 border-b border-overlay/6 text-xs text-ink-3">{`${data.total} erreur(s) différente(s), ${data.entries} occurrence(s)`}</p>
            {data.groups.length === 0 ? (
              <p className="px-5 py-10 text-sm text-ink-3 text-center">{view === 'waiting' && !context && !q && !guildId ? 'Aucune erreur à traiter sur cette période' : 'Aucune erreur pour ces filtres'}</p>
            ) : <ul className="divide-y divide-overlay/4">{data.groups.map(g => <Group key={g.id} g={g} busy={busy} onHandled={handled} />)}</ul>}
          </section>
          {data.total > PAGE && <Pagination page={page} pages={Math.ceil(data.total / PAGE)} onChange={setPage} />}

          <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-4">
            <div className={`${card} p-5`}>
              <h2 className="text-sm font-semibold text-ink-1 mb-3">Erreurs par heure (24 h)</h2>
              <ResponsiveContainer width="100%" height={150}>
                <BarChart data={hourly} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'var(--text-3)', fontSize: 10 }} axisLine={false} tickLine={false} interval={2} />
                  <YAxis allowDecimals={false} tick={{ fill: 'var(--text-3)', fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={v => [v, 'Erreurs']} cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                    contentStyle={{ background: 'var(--color-surface-elevated)', border: '1px solid var(--border)', borderRadius: 12, fontSize: 12 }} />
                  <Bar dataKey="n" fill="var(--viz-2)" radius={[4, 4, 0, 0]} maxBarSize={14} />
                </BarChart>
              </ResponsiveContainer>
              <ChartData label="Erreurs par heure (24 h)" data={hourly} x={['Heure', 'label']} series={[['Erreurs', 'n']]} />
            </div>
            <div className={`${card} p-5`}>
              <h2 className="text-sm font-semibold text-ink-1 mb-3">Sources fréquentes (7 jours)</h2>
              {data.contexts.length === 0 ? (
                <p className="text-xs text-ink-4 py-4 text-center">Aucune erreur</p>
              ) : (
                <ul className="space-y-1">
                  {data.contexts.map(c => (
                    <li key={c.context}>
                      <button type="button" aria-pressed={context === c.context} onClick={() => setContext(context === c.context ? '' : c.context)}
                        className={`w-full flex items-center gap-2 px-2 py-1 rounded-lg text-xs text-left
                                    ${context === c.context ? 'bg-primary/15 text-ink-1' : 'text-ink-2 hover:bg-overlay/4'}`}>
                        <span className="font-mono truncate flex-1" translate="no" title={c.context}>{c.context}</span>
                        <span className="tabular-nums text-ink-1">{c.n}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
      <AlertSettings />
    </div>
  );
}
