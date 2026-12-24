import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Clock, Filter, Loader2, Timer, Trash2 } from 'lucide-react';
import api from '../api';
import { translateText } from '../i18n';
import { ask } from '../utils/ask';
import useEditor from '../hooks/useEditor';
import EditorPage, { StateBadge } from '../components/EditorPage';
import { PRIMARY, SECONDARY } from '../components/RecordPage';
import { INPUT } from '../components/ObjectPicker';
import { CHOICES } from '../components/rules/shared';
import { LevelList, LevelPanel, levelAt, levelOk, newLevel } from '../components/sla/Levels';
import Trial from '../components/sla/Trial';
import { templateOf } from '../components/sla/templates';
import { CARD, Chips, Criteria, Delays, Duration, EMPTY_C, FIELD, Part, TIMES, TODO, pct, rateCls, short, useSlaContext } from '../components/sla/shared';

// Réglages → SLA et horaires → Objectifs → one objective, opened alone (v19.0): what it says on the left, the
// part being set on the right (« partie » in the address), tried there on a ticket. « equipe-3 » is the
// internal limit of a team, on the same page.
const LIST = '/reglages/objectifs-sla';
const PARTS = { tickets: 'Les tickets concernés', delais: 'Les délais', heures: 'Les heures comptées' };
const EMPTY = { name: '', ttoMinutes: 240, nrtMinutes: null, ttrMinutes: 1440, businessHours: true, active: true, conditions: EMPTY_C, escalations: [] };
const levels = l => (l || []).map(({ objective, percent, notify, raisePriority, alertChannel, teamId, followerIds }) => ({ objective, percent, notify, raisePriority, alertChannel, teamId, followerIds }));
const bodyOf = p => ({ name: p.name, ttoMinutes: p.ttoMinutes, ttrMinutes: p.ttrMinutes, nrtMinutes: p.nrtMinutes ?? null, businessHours: p.businessHours, active: p.active, conditions: { ...EMPTY_C, ...p.conditions }, escalations: levels(p.escalations) });
const minutesOf = p => ({ tto: p.ttoMinutes, nrt: p.nrtMinutes, ttr: p.ttrMinutes });
const LINK = <span className="block h-4 ml-6 w-px bg-overlay/25" aria-hidden="true" />;

// The part opened: kept in the address, brought into view on a phone, the keyboard on its title
function usePart(first, known) {
  const [params, setParams] = useSearchParams();
  const panel = useRef(null), heading = useRef(null), [asked, setAsked] = useState(null);
  const key = params.get('partie'), part = known(key) ? key : first;
  const open = (id, focus = false) => { setParams(p => { const n = new URLSearchParams(p); if (id === first) n.delete('partie'); else n.set('partie', id); return n; }, { replace: true }); setAsked({ focus }); };
  useEffect(() => {
    if (!asked) return;
    if (window.innerWidth < 1024) panel.current?.scrollIntoView({ block: 'start' });
    if (asked.focus || !document.activeElement || document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [asked, part]);
  return { part, open, params, panel, heading };
}
const Panel = ({ at, title, children }) => (
  <section ref={at.panel} className={`${CARD} space-y-3 scroll-mt-40 lg:scroll-mt-20`} aria-labelledby="partie">
    <h3 id="partie" ref={at.heading} tabIndex={-1} className="outline-hidden text-sm font-semibold text-ink-1">{title}</h3>{children}
  </section>
);

// Of the last 30 days, and the open tickets (GET /api/sla/overview)
function Results({ row, policy }) {
  if (!row) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">
      <span>{`${row.open} ticket(s) ouvert(s)`}</span>
      {row.soon > 0 && <span className="text-amber-400">{`${row.soon} bientôt dépassé(s)`}</span>}
      {row.late > 0 && <span className="text-red-400">{`${row.late} dépassé(s)`}</span>}
      <span><span>Tenu sur 30 jours :</span>{' '}<strong className={`font-semibold ${rateCls(row.month.rate)}`}>{pct(row.month.rate)}</strong></span>
      <Link to={`/reglages/historique-sla?policy=${policy}`} className="py-1 text-primary-light hover:underline">Voir ses dépassements</Link>
    </div>
  );
}

function useOverview(id, pick) {
  const [row, setRow] = useState(null);
  useEffect(() => { let live = true; setRow(null); api.get('/sla/overview').then(r => { if (live) setRow(pick(r.data) || null); }).catch(() => null); return () => { live = false; }; }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return row;
}
const HoursNote = ({ calendar }) => (calendar ? <p className="text-xs text-ink-3"><span>Horaires de l'espace :</span>{' '}<Link to={`/reglages/horaires/${calendar.id}`} translate="no" className="text-primary-light underline">{calendar.name}</Link></p>
  : <p className="text-xs text-amber-400"><span>L'espace n'a pas d'horaires : le temps compterait jour et nuit.</span>{' '}<Link to="/reglages/horaires" className="underline">Choisir ses horaires</Link></p>);

function Objective({ id }) {
  const navigate = useNavigate(), [params] = useSearchParams();
  const template = id === 'nouveau' ? templateOf(params.get('modele')) : null;
  const [start] = useState(() => (template ? { ...EMPTY, ...template.make(translateText) } : EMPTY));
  const ed = useEditor({ id, empty: start, bodyOf, missing: 'Objectif introuvable', read: () => api.get('/sla-policies').then(r => (r.data.policies || []).find(p => String(p.id) === id)) });
  const ctx = useSlaContext(), row = useOverview(id, d => d.policies?.find(p => String(p.id) === id));
  const p = ed.form;
  const at = usePart('tickets', k => Object.hasOwn(PARTS, k || '') || (p && levelAt(p.escalations, k) >= 0));
  if (ed.failed) return <p role="alert" className="p-6 text-sm text-ink-3">{ed.failed}</p>;
  if (!p) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;

  const { isNew, busy, dirty, set } = ed, minutes = minutesOf(p), c = { ...EMPTY_C, ...p.conditions };
  const need = template?.needs && !c[template.needs].length, delays = !!(p.ttoMinutes || p.ttrMinutes), fine = p.escalations.every(l => levelOk(p.escalations, l));
  const ready = !!p.name.trim() && delays && fine && !need;
  const save = () => ed.act(() => (isNew ? api.post('/sla-policies', bodyOf(p)) : api.put(`/sla-policies/${id}`, bodyOf(p))), isNew ? 'Objectif créé' : 'Objectif enregistré', data => {
    const now = (data.policies || []).find(x => x.id === (data.id || p.id));
    if (now) ed.open(now);
    if (isNew) navigate(now ? `${LIST}/${now.id}` : LIST, { replace: true });
  });
  const remove = async () => { if (await ask(`Supprimer l'objectif « ${ed.saved.name} » ?`)) ed.act(() => api.delete(`/sla-policies/${id}`), 'Objectif supprimé', () => navigate(LIST)); };
  const setC = (k, v) => set({ conditions: { ...c, [k]: v } });
  const i = levelAt(p.escalations, at.part), space = ctx.calendars.find(x => x.id === ctx.spaceCalendarId);
  const subjects = ctx.subjects.filter(s => !s.includes(' › ')), extra = c.subjects.filter(s => !subjects.includes(s));
  const add = () => { set({ escalations: [...p.escalations, newLevel(p.escalations, ['tto', 'nrt', 'ttr'], minutes)] }); at.open(`niveau:${p.escalations.length}`, true); };
  return (
    <EditorPage list={LIST} listLabel="Objectifs" title={p.name || 'Nouvel objectif'} dirty={dirty} previewLabel="Réglage et essai" scroll
      badge={<StateBadge on={ed.saved.active && !isNew} yes="Actif" no={isNew ? 'Pas encore créé' : 'Inactif'} />}
      actions={<button type="button" onClick={save} disabled={busy || !ready || (!dirty && !isNew)} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}{isNew ? 'Créer l\'objectif' : 'Enregistrer'}</button>}
      preview={<>
        <Panel at={at} title={i >= 0 ? 'Le niveau d\'escalade' : PARTS[at.part]}>
          {i >= 0 && <LevelPanel value={p.escalations} index={i} onChange={v => set({ escalations: v })} onRemove={() => { set({ escalations: p.escalations.filter((_, k) => k !== i) }); at.open('delais', true); }} objectives={['tto', 'nrt', 'ttr']} minutes={minutes} ctx={ctx} />}
          {i < 0 && at.part === 'tickets' && (
            <div className="space-y-4">
              <p className="text-xs text-ink-3">Un critère laissé vide prend tout. Quand plusieurs objectifs conviennent, celui qui a le plus de critères l'emporte, puis le premier de la liste.</p>
              {need && <p role="alert" className="text-xs text-amber-400">Ce modèle a besoin d'un choix ici : sans lui, il prendrait tous les tickets.</p>}
              <Chips label="Priorités" options={CHOICES.priority} value={c.priorities} onChange={v => setC('priorities', v)} />
              <Chips label="Types" options={CHOICES.type} value={c.types} onChange={v => setC('types', v)} />
              <Chips label="Canaux" options={CHOICES.channel} value={c.channels} onChange={v => setC('channels', v)} />
              {ctx.orgs.length > 0 ? <Chips own label="Organisations" options={ctx.orgs.map(o => [o.id, o.name])} value={c.organizations} onChange={v => setC('organizations', v)} />
                : template?.needs === 'organizations' && ctx.ready && <p className="text-xs text-ink-3"><span>Il n'y a pas encore d'organisation.</span>{' '}<Link to="/organisations" className="text-primary-light underline">Ajouter une organisation</Link></p>}
              {subjects.length + extra.length > 0 && <Chips own label="Sujets" options={[...subjects, ...extra].map(s => [s, s])} value={c.subjects} onChange={v => setC('subjects', v)} />}
            </div>
          )}
          {i < 0 && at.part === 'delais' && (
            <div className="space-y-4">
              {TIMES.map(([f, label]) => (
                <div key={f} className="space-y-1.5"><p className="text-xs font-medium text-ink-1">{label}</p><Duration label={label} hideLabel value={p[f]} onChange={v => set({ [f]: v })} />
                  <p className="text-xs text-ink-3">{{ ttoMinutes: 'De l\'ouverture à la première réponse de l\'équipe.', nrtMinutes: 'Facultatif. Ensuite, de chaque nouveau message du demandeur à la réponse.', ttrMinutes: 'De l\'ouverture à la résolution. En pause quand le ticket attend le demandeur.' }[f]}</p></div>
              ))}
              {!delays && <p role="alert" className="text-xs text-red-400">Donne un délai de prise en charge ou de résolution : la prochaine réponse ne suffit pas seule.</p>}
            </div>
          )}
          {i < 0 && at.part === 'heures' && (
            <div className="space-y-3">
              {[[true, 'En heures ouvrées', 'Le temps ne compte que quand le support est ouvert : horaires du contrat, sinon de l\'organisation, de l\'équipe, puis de l\'espace.'], [false, 'En continu', 'Le temps compte jour et nuit, tous les jours.']].map(([v, l, hint]) => (
                <label key={l} className="flex items-start gap-2 text-xs text-ink-2"><input type="radio" name="heures" checked={p.businessHours === v} onChange={() => set({ businessHours: v })} className="accent-primary mt-0.5" /><span><span className="block text-ink-1 font-medium">{l}</span><span className="block text-ink-3">{hint}</span></span></label>
              ))}
              {p.businessHours && ctx.ready && <HoursNote calendar={space} />}
            </div>
          )}
        </Panel>
        <Trial policy={{ ...bodyOf(p), id: p.id }} ready={ready} ctx={ctx} />
      </>}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex-1 min-w-52 space-y-1"><span className="block text-xs text-ink-3">Nom de l'objectif</span><input value={p.name} onChange={e => set({ name: e.target.value })} maxLength={60} placeholder="Clients urgents" className={INPUT} /></label>
        <label className="flex items-center gap-1.5 py-2 text-xs text-ink-2"><input type="checkbox" checked={p.active} onChange={e => set({ active: e.target.checked })} className="accent-primary" />Actif</label>
      </div>
      <div>
        <Part id="tickets" kind="Tickets concernés" icon={Filter} open={at.part} onOpen={at.open} badge={need && TODO}><Criteria conditions={c} orgs={ctx.orgs} /></Part>
        {LINK}
        <Part id="delais" kind="Délais" icon={Timer} open={at.part} onOpen={at.open} badge={!delays && TODO}>{delays || p.nrtMinutes ? <span className="flex flex-wrap gap-x-4 gap-y-1"><Delays p={p} /></span> : 'Aucun délai'}</Part>
        {LINK}
        <Part id="heures" kind="Heures comptées" icon={Clock} open={at.part} onOpen={at.open}>{p.businessHours ? 'En heures ouvrées' : 'En continu'}</Part>
        {LINK}
        <LevelList value={p.escalations} objectives={['tto', 'nrt', 'ttr']} minutes={minutes} ctx={ctx} open={at.part} onOpen={at.open} onAdd={add} />
      </div>
      {isNew ? <p className="text-xs text-ink-3">Rien n'est créé avant l'enregistrement. Ensuite, les échéances des tickets ouverts sont calculées à nouveau.</p> : (
        <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-overlay/6"><Results row={row} policy={id} /><button type="button" onClick={remove} disabled={busy} className={`${SECONDARY} ml-auto hover:text-red-400`}><Trash2 size={12} aria-hidden="true" />Supprimer</button></div>
      )}
    </EditorPage>
  );
}

const olaOf = t => ({ olaMinutes: t.olaMinutes || null, calendarId: t.calendarId || null, escalations: t.olaMinutes ? levels(t.escalations) : [] });
function TeamLimit({ teamId }) {
  const ed = useEditor({ id: teamId, empty: { olaMinutes: null, calendarId: null, escalations: [] }, bodyOf: olaOf, missing: 'Équipe introuvable', read: () => api.get('/teams').then(r => r.data.find(t => String(t.id) === teamId)) });
  const ctx = useSlaContext(), row = useOverview(teamId, d => d.teams?.find(t => String(t.id) === teamId));
  const t = ed.form;
  const at = usePart('delais', k => k === 'heures' || (t && levelAt(t.escalations, k) >= 0));
  if (ed.failed) return <p role="alert" className="p-6 text-sm text-ink-3">{ed.failed}</p>;
  if (!t) return <div className="p-10 flex justify-center"><Loader2 size={18} className="animate-spin text-ink-4" /></div>;
  const { busy, dirty, set } = ed, minutes = { ola: t.olaMinutes }, i = levelAt(t.escalations, at.part), space = ctx.calendars.find(x => x.id === ctx.spaceCalendarId);
  const ready = t.escalations.every(l => levelOk(t.escalations, l)), own = ctx.calendars.find(c => c.id === t.calendarId);
  const save = async () => {
    if (!t.olaMinutes && ed.saved.escalations.length && !await ask('Sans délai, l\'escalade de cette équipe est supprimée. Continuer ?')) return;
    ed.act(() => api.put(`/teams/${teamId}/ola`, olaOf(t)), 'Délai interne enregistré', data => ed.open(data.find(x => String(x.id) === teamId)));
  };
  const add = () => { set({ escalations: [...t.escalations, newLevel(t.escalations, ['ola'], minutes)] }); at.open(`niveau:${t.escalations.length}`, true); };
  return (
    <EditorPage list={`${LIST}#delais-internes`} listLabel="Objectifs" title={t.name} dirty={dirty} previewLabel="Réglage et essai" scroll
      badge={<StateBadge on={!!ed.saved.olaMinutes} yes="Délai interne" no="Aucun délai interne" />}
      actions={<button type="button" onClick={save} disabled={busy || !ready || !dirty} className={PRIMARY}>{busy && <Loader2 size={12} className="animate-spin" />}Enregistrer</button>}
      preview={<>
        <Panel at={at} title={i >= 0 ? 'Le niveau d\'escalade' : at.part === 'heures' ? PARTS.heures : 'Le délai interne'}>
          {i >= 0 && <LevelPanel value={t.escalations} index={i} onChange={v => set({ escalations: v })} onRemove={() => { set({ escalations: t.escalations.filter((_, k) => k !== i) }); at.open('delais', true); }} objectives={['ola']} minutes={minutes} ctx={ctx} exceptTeam={t.id} />}
          {i < 0 && at.part === 'delais' && <div className="space-y-2"><Duration label="Délai interne" hideLabel value={t.olaMinutes} onChange={v => set({ olaMinutes: v })} /><p className="text-xs text-ink-3">Le temps dont l'équipe dispose une fois que le ticket lui arrive, jusqu'à la résolution. En pause quand le ticket attend le demandeur. Le demandeur ne le voit pas. Vide : aucun délai.</p></div>}
          {i < 0 && at.part === 'heures' && <div className="space-y-2"><label className="block space-y-1"><span className="block text-xs text-ink-3">Horaires de l'équipe</span><select value={t.calendarId || ''} onChange={e => set({ calendarId: e.target.value ? Number(e.target.value) : null })} className={`${FIELD} w-full`}><option value="">Ceux de l'espace</option>{ctx.calendars.map(c => <option key={c.id} value={c.id} translate="no">{c.name}</option>)}</select></label>
            <p className="text-xs text-ink-3">Ils comptent aussi les objectifs des tickets de cette équipe. Les horaires d'une organisation passent avant.</p>{!t.calendarId && ctx.ready && <HoursNote calendar={space} />}</div>}
        </Panel>
        {t.olaMinutes > 0 && <Trial team={{ id: t.id, ...olaOf(t) }} ready={ready} ctx={ctx} />}
      </>}>
      <div>
        <Part id="delais" kind="Délai interne" icon={Timer} open={at.part} onOpen={at.open}>{t.olaMinutes ? short(t.olaMinutes) : 'Aucun'}</Part>
        {LINK}
        <Part id="heures" kind="Heures comptées" icon={Clock} open={at.part} onOpen={at.open}>{own ? <span translate="no">{own.name}</span> : 'Horaires de l\'espace'}</Part>
        {t.olaMinutes > 0 && <>{LINK}<LevelList value={t.escalations} objectives={['ola']} minutes={minutes} ctx={ctx} open={at.part} onOpen={at.open} onAdd={add} /></>}
      </div>
      <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-overlay/6"><Results row={row} policy={`equipe-${teamId}`} /><Link to="/reglages/equipe?tab=equipes" className="text-xs py-1 text-primary-light hover:underline">Régler l'équipe</Link></div>
    </EditorPage>
  );
}

export default function ObjectivePage() {
  const { objectiveId } = useParams(), team = /^equipe-(\d+)$/.exec(objectiveId);
  return team ? <TeamLimit key={objectiveId} teamId={team[1]} /> : <Objective key={objectiveId} id={objectiveId} />;
}
