import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Loader2, Undo2 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../api';
import ObjectPicker from '../ObjectPicker';
import { SECONDARY } from '../RecordPage';
import { failed, isPoor, markSearch, usefulOf, votesOf } from './kbShared';
import { confirmToast } from '../../utils/confirmToast';
import { fmtDate } from '../../utils/format';

// What readers say and look for (v5.6; v19.3): each comment and each search without result is dealt with
// one by one, and keeps who did it. Nothing says who the reader was.
const CARD = 'rounded-2xl border border-overlay/6 bg-surface-card p-4';
const SMALL = 'inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-overlay/10 text-xs text-ink-2 hover:text-ink-1';
const None = ({ children }) => <p className="mt-3 text-xs text-ink-3">{children}</p>;

export function Views({ label, value, onChange, options }) {
  return (
    <div role="group" aria-label={label} className="mt-2 flex flex-wrap gap-1.5">
      {options.map(([id, name, n]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}
        className={`px-2.5 py-1 rounded-lg border text-xs ${value === id ? 'border-primary/40 bg-primary/15 text-ink-1 font-medium' : 'border-overlay/8 text-ink-3 hover:text-ink-1'}`}><span>{name}</span>{n > 0 && <span className="ml-1.5 tabular-nums text-ink-3">{n}</span>}</button>)}
    </div>
  );
}

// One comment, on its article or in the list of all of them
export function Comment({ f, may, onDone, article = false }) {
  const set = async handled => { try { await api.patch(`/faq/feedback/${f.id}`, { handled }); onDone(); } catch (err) { failed(err); } };
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-1.5 py-2.5 text-sm">
      <div className="flex-1 min-w-48">
        {article && <Link to={`/faq/${f.faq_id}`} translate="no" className="text-xs text-primary-light hover:underline">{f.question}</Link>}
        <p translate="no" className="whitespace-pre-wrap wrap-anywhere text-ink-1">{f.comment}</p>
        <p className="text-xs text-ink-3"><span>{f.helpful ? 'Utile' : 'Pas utile'}</span> · <time>{fmtDate(f.created_at)}</time>{f.handled_at && <> · <span>{`Traité par ${f.handled_by_tag || '—'}`}</span></>}</p>
      </div>
      {may && (f.handled_at ? <button type="button" onClick={() => set(false)} className={SMALL}><Undo2 size={12} aria-hidden="true" />À traiter de nouveau</button>
        : <button type="button" onClick={() => set(true)} className={SMALL}><Check size={12} aria-hidden="true" />Marquer comme traité</button>)}
    </li>
  );
}

function Search({ m, entries, canManage, reload }) {
  const [picking, setPicking] = useState(false);
  const act = async (fn, ok) => { try { await fn(); toast.success(ok); await reload(); } catch (err) { failed(err); } };
  // The words become keywords of the article: the next reader finds it
  const attach = a => act(async () => {
    const e = entries.find(x => x.id === a.id), known = String(e.keywords || '').split(',').map(k => k.trim()).filter(Boolean);
    if (!known.some(k => k.toLowerCase() === m.query)) await api.patch(`/faq/${e.id}`, { keywords: [...known, m.query].join(', ') });
    await markSearch(m.query, 'done', e.id);
  }, 'Ces mots mènent maintenant à cet article');
  const find = q => Promise.resolve(entries.filter(e => ['public', 'members', 'organization'].includes(e.visibility) && !e.translation_of && e.question.toLowerCase().includes(q.toLowerCase())).slice(0, 8).map(e => ({ id: e.id, name: e.question })));
  return (
    <li className="py-2.5 space-y-1.5 text-xs text-ink-3">
      <p className="flex items-baseline gap-2"><span className="min-w-0 flex-1 wrap-anywhere text-sm text-ink-1" translate="no">{m.query}</span><span className="tabular-nums">{`${m.misses} recherche(s)`}</span></p>
      <p><span>{`La dernière le ${fmtDate(m.last_at)}`}</span>{m.again && <> · <strong className="font-medium text-amber-300">{`Cherché de nouveau ${m.since} fois depuis qu'elle a été traitée`}</strong></>}</p>
      {m.state === 'open' && m.answer && <p className="text-ink-2"><span>Un article y répond maintenant :</span> <Link to={`/faq/${m.answer.id}`} translate="no" className="text-primary-light hover:underline">{m.answer.question}</Link></p>}
      {m.state !== 'open' && <p><span>{m.state === 'done' ? `Traitée par ${m.by || '—'}` : `Écartée par ${m.by || '—'}`}</span>{m.article && <> · <Link to={`/faq/${m.article.id}`} translate="no" className="text-primary-light hover:underline">{m.article.question}</Link></>}</p>}
      {canManage && (m.state === 'open' ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {m.answer ? <button type="button" onClick={() => act(() => markSearch(m.query, 'done', m.answer.id), 'Recherche traitée')} className={SMALL}><Check size={12} aria-hidden="true" />Marquer comme traitée</button>
            : <Link to={`/faq/nouveau?titre=${encodeURIComponent(m.query)}&recherche=${encodeURIComponent(m.query)}`} className={SMALL}>Écrire l'article</Link>}
          {!m.answer && <button type="button" aria-expanded={picking} onClick={() => setPicking(!picking)} className={SMALL}>Un article existe déjà…</button>}
          <button type="button" onClick={() => act(() => markSearch(m.query, 'ignored'), 'Recherche écartée')} className={SMALL}>Écarter</button>
          {picking && !m.answer && <div className="w-full max-w-sm"><ObjectPicker autoFocus onPick={attach} search={find} label="Article qui répond à cette recherche" placeholder="Titre de l'article" /><p className="mt-1">Ces mots seront ajoutés à ses mots-clés : la prochaine recherche le trouvera.</p></div>}
        </div>
      ) : <button type="button" onClick={() => act(() => markSearch(m.query, 'open'), 'Remise dans la liste')} className={SMALL}><Undo2 size={12} aria-hidden="true" />Remettre dans la liste</button>)}
    </li>
  );
}

export default function KbReaders({ data, reload: reloadBase, canManage, me }) {
  const { entries } = data;
  const [d, setD] = useState(null), [said, setSaid] = useState('todo'), [looked, setLooked] = useState('open');
  const load = () => api.get('/faq/insights').then(r => setD(r.data && Array.isArray(r.data.misses) ? r.data : false)).catch(() => setD(false));
  useEffect(() => { load(); }, []);
  const reload = () => Promise.all([load(), reloadBase()]);
  const sum = k => entries.reduce((n, e) => n + (e[k] || 0), 0), shown = sum('shown_count'), solved = sum('solved_count'), votes = entries.reduce((n, e) => n + votesOf(e), 0);
  const wipe = async () => { if (!await confirmToast('Effacer la liste des recherches sans résultat ?')) return; try { await api.delete('/faq/insights/searches'); reload(); } catch (err) { failed(err); } };
  const comments = (d?.feedback || []).filter(f => (said === 'todo') === !f.handled_at), todo = (d?.feedback || []).filter(f => !f.handled_at).length;
  const misses = d ? d.misses.map(m => ({ state: 'open', ...m })) : [], of = s => misses.filter(m => m.state === s);
  const poor = entries.filter(isPoor);
  return (
    <div className="space-y-4 max-w-5xl">
      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[['Lectures en 30 jours', sum('reads')], ['Avis utiles', votes ? `${Math.round((sum('helpful_yes') / votes) * 100)} % (${votes} avis)` : '—'], ['Réponses proposées', shown], ['Questions résolues sans ticket', `${solved}${shown ? ` (${Math.round((solved / shown) * 100)} %)` : ''}`]].map(([label, value]) => (
          <div key={label} className={CARD}><dt className="text-[11px] text-ink-3">{label}</dt><dd className="text-xl font-bold text-ink-1 tabular-nums mt-1">{value}</dd></div>
        ))}
      </dl>
      {d === null ? <Loader2 size={16} className="animate-spin text-ink-4" /> : !d ? <p className="text-sm text-ink-3">Indisponible.</p> : (
        <div className="grid gap-4 lg:grid-cols-2 items-start">
          <section className={CARD} aria-label="Recherches sans résultat">
            <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold text-ink-1">Recherches sans résultat</h2>{canManage && misses.length > 0 && <button type="button" onClick={wipe} className="text-xs text-ink-3 hover:text-ink-1 underline">Effacer la liste</button>}</div>
            <Views label="Recherches montrées" value={looked} onChange={setLooked} options={[['open', 'Sans réponse', of('open').length], ['done', 'Traitées', of('done').length], ['ignored', 'Écartées', of('ignored').length]]} />
            {of(looked).length ? <ul className="mt-2 divide-y divide-overlay/5">{of(looked).map(m => <Search key={m.query} m={m} entries={entries} canManage={canManage} reload={reload} />)}</ul> : <None>{looked === 'open' ? 'Rien pour l\'instant.' : 'Aucune.'}</None>}
          </section>
          <div className="space-y-4">
            <section className={CARD} aria-label="Avis des lecteurs"><h2 className="text-sm font-semibold text-ink-1">Avis des lecteurs</h2>
              <Views label="Avis montrés" value={said} onChange={setSaid} options={[['todo', 'À traiter', todo], ['done', 'Traités', d.feedback.length - todo]]} />
              {comments.length ? <ul className="mt-2 divide-y divide-overlay/5">{comments.map(f => <Comment key={f.id} f={f} article may={canManage || String(f.owner_id) === String(me)} onDone={reload} />)}</ul> : <None>Aucun commentaire.</None>}
            </section>
            {poor.length > 0 && <section className={CARD}><h2 className="text-sm font-semibold text-ink-1">Jugés peu utiles</h2>
              <ul className="mt-2 divide-y divide-overlay/5">{poor.map(a => <li key={a.id} className="flex flex-wrap items-center gap-2 py-1.5 text-xs"><Link to={`/faq/${a.id}?onglet=avis`} translate="no" className="min-w-0 flex-1 text-ink-2 hover:text-primary-light">{a.question}</Link><span className="text-ink-3 tabular-nums">{`${usefulOf(a)} % sur ${votesOf(a)} avis`}</span></li>)}</ul></section>}
            {d.useful?.length > 0 && <section className={CARD}><h2 className="text-sm font-semibold text-ink-1">Les plus utiles</h2>
              <ul className="mt-2 divide-y divide-overlay/5">{d.useful.map(a => <li key={a.id} className="flex gap-2 py-1.5 text-xs"><Link to={`/faq/${a.id}`} translate="no" className="min-w-0 flex-1 text-ink-2 hover:text-primary-light">{a.question}</Link><span className="text-ink-3 tabular-nums">{`${a.helpful_yes} oui · ${a.helpful_no} non`}</span></li>)}</ul></section>}
            {d.review.length > 0 && <Link to="/faq?onglet=a-traiter&quoi=relire" className={SECONDARY}>Voir les articles à relire</Link>}
          </div>
        </div>
      )}
    </div>
  );
}
