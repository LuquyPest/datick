import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ExternalLink, HelpCircle, Search } from 'lucide-react';
import MessageContent from './MessageContent';
import ArticleContent from './kb/ArticleContent';
import ArticleFeedback from './kb/ArticleFeedback';
import api from '../api';
import { readableText } from '../utils/color';
import { STR } from '../i18n/member';

// Home page of the member space (v14, utils/portalHome.js): the blocks arranged by the space, shown
// the same way to the client and in the preview of the editor. Texts are the space's own: plain
// text, never translated. The width of the page decides of the columns, not that of the screen: the
// preview shows a telephone faithfully.
const T = STR.homePage;
const CARD = 'bg-surface-card border border-overlay/6 rounded-2xl';
const COLUMNS = { 1: '', 2: '@md:grid-cols-2', 3: '@md:grid-cols-2 @3xl:grid-cols-3', 4: '@md:grid-cols-2 @3xl:grid-cols-4' };
const HEIGHT = { small: 'py-6', medium: 'py-10', large: 'py-20' };
const STATE = { operational: 'bg-emerald-500', maintenance: 'bg-sky-500', degraded: 'bg-amber-500', partial_outage: 'bg-orange-500', major_outage: 'bg-red-500' };
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const matches = (words, s) => words.every(w => norm(s).includes(w));

// Where a button or a link goes: a page of the member space, a request, or an https address
function Go({ to, guildId, className, style, tile = false, children }) {
  const g = `guild=${guildId}`, service = /^service:(\d+)$/.exec(to || '');
  const path = service ? `/espace/nouveau?${g}&service=${service[1]}` : { new: `/espace/nouveau?${g}`, tickets: '/espace/tickets', help: `/espace/aide?${g}`, organization: '/espace/organisation' }[to];
  if (path) return <Link to={path} className={className} style={style}>{children}</Link>;
  if (!/^https:\/\/\S+$/i.test(to || '')) return null;
  return <a href={to} target="_blank" rel="noopener noreferrer" className={`${className} ${tile ? 'relative pr-9' : ''}`} style={style}>{children}<ExternalLink size={12} className={`opacity-70 ${tile ? 'absolute top-4 right-4 text-ink-3' : 'inline ml-1.5'}`} aria-hidden="true" /><span className="sr-only">{STR.portalOpensNew}</span></a>;
}

// space: the space whose articles they are, for a signed-in member (v19.3) — opening one counts as a read, and
// asks whether it helped. Without it (a preview, a public form), the list only shows
export function FaqList({ entries, query = '', space = null }) {
  const read = useRef(new Set());
  const at = e => { const g = e.space?.id || space; return g ? `/member/guilds/${g}/faq/${e.article || e.id}` : null; };
  const opened = (e, on) => { const url = at(e); if (!on || !url || read.current.has(url)) return; read.current.add(url); api.post(`${url}/read`).catch(() => {}); };
  const words = norm(query).split(/\s+/).filter(w => w.length > 1);
  const shown = words.length ? entries.filter(e => matches(words, `${e.question} ${e.answer}`)) : entries;
  if (!shown.length) return <p className="text-sm text-ink-4">{STR.faqNone}</p>;
  return (
    <ul className="space-y-2">
      {shown.map(e => (
        <li key={e.id}>
          <details onToggle={ev => opened(e, ev.currentTarget.open)} className="bg-surface-card border border-overlay/6 rounded-xl px-4 py-3 group">
            <summary className="cursor-pointer text-sm font-medium text-ink-1 list-none flex items-center gap-2">
              <HelpCircle size={14} className="text-primary-light shrink-0" />{e.question}
              {e.category && <span className="ml-auto text-[11px] font-normal text-ink-3">{e.category}</span>}
            </summary>
            <ArticleContent text={e.answer} heading={4} labels={STR.article} className="text-sm text-ink-2 mt-2 leading-relaxed" />
            {at(e) && <ArticleFeedback send={(helpful, comment) => api.post(`${at(e)}/feedback`, { helpful, comment })} className="mt-3 pt-3 border-t border-overlay/6 space-y-2" />}
          </details>
        </li>
      ))}
    </ul>
  );
}

// Articles sharing distinctive words with what is being written: maybe no request is needed
export function suggestArticles(articles, text) {
  const words = norm(text).split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 4);
  return words.length ? articles.filter(e => words.filter(w => norm(`${e.question} ${e.answer}`).includes(w)).length >= Math.min(2, words.length)).slice(0, 3) : [];
}

const Tile = ({ icon, label, description }) => (
  <span className="flex items-start gap-3">
    {icon && <span className="text-2xl leading-none" aria-hidden="true">{icon}</span>}
    <span className="min-w-0">
      <span className="block text-sm font-semibold text-ink-1 wrap-break-word">{label}</span>
      {description && <span className="block text-xs text-ink-3 mt-1 wrap-break-word">{description}</span>}
    </span>
  </span>
);
const TILE = `${CARD} block h-full p-4 hover:border-primary/40 transition-colors`;

// onPick: the page opens the form itself (pages/portal/NewTicket.jsx); otherwise a link to it, or to what
// linkTo says (the settings, pages/settings/Catalog.jsx)
function ServiceTiles({ services, guildId, columns = 3, onPick, linkTo }) {
  const tile = s => <Tile icon={s.icon} label={s.name} description={s.description} />;
  return (
    <ul className={`grid gap-3 ${COLUMNS[columns]}`}>
      {services.map(s => <li key={s.id}>{onPick ? <button type="button" onClick={() => onPick(s)} className={`${TILE} w-full text-left`}>{tile(s)}</button> : linkTo ? <Link to={linkTo(s)} className={TILE}>{tile(s)}</Link> : <Go to={`service:${s.id}`} guildId={guildId} className={TILE}>{tile(s)}</Go>}</li>)}
    </ul>
  );
}

// The services by category (v15.5): past a screenful, each category folds, the first one open
const MANY = 7;
export function ServiceGroups({ services, guildId, columns, onPick, linkTo, heading: Heading = 'h2' }) {
  const groups = [...new Set(services.map(s => s.category || ''))].map(c => [c, services.filter(s => (s.category || '') === c)]);
  const fold = services.length > MANY && groups.length > 1;
  return groups.map(([c, list], i) => {
    const tiles = <ServiceTiles services={list} guildId={guildId} columns={columns} onPick={onPick} linkTo={linkTo} />;
    if (!fold) return <div key={c} className="space-y-2">{c && <Heading className="text-xs font-semibold text-ink-3">{c}</Heading>}{tiles}</div>;
    return (
      <details key={c} open={i === 0} className={`${CARD} px-4 py-3`}>
        <summary className="cursor-pointer text-sm font-semibold text-ink-1"><Heading className="inline">{c || STR.find.others}</Heading> <span className="font-normal text-ink-3">({list.length})</span></summary>
        <div className="mt-3">{tiles}</div>
      </details>
    );
  });
}

function Banner({ b, ctx }) {
  const color = b.color || ctx.color || '#6c5ce7';
  // Over a picture, a dark veil keeps the text readable whatever the picture
  const Heading = b.id === ctx.mainId ? 'h1' : 'h2';
  const ink = b.image ? '#ffffff' : readableText(color);
  return (
    <div className={`relative overflow-hidden rounded-2xl px-6 @2xl:px-10 ${HEIGHT[b.size]} ${b.align === 'center' ? 'text-center' : ''}`} style={{ background: b.image ? '#111827' : color, color: ink }}>
      {b.image && <><img src={b.image} alt="" className="absolute inset-0 w-full h-full object-cover" /><span className="absolute inset-0 bg-black/60" /></>}
      <div className={`relative max-w-2xl space-y-2 ${b.align === 'center' ? 'mx-auto' : ''}`}>
        {b.title && <Heading className="text-2xl @2xl:text-3xl font-bold wrap-break-word">{b.title}</Heading>}
        {b.text && <p className="text-sm @2xl:text-[1rem] whitespace-pre-wrap wrap-break-word">{b.text}</p>}
        {b.button && <Go to={b.to} guildId={ctx.guildId} className="inline-flex items-center mt-3 px-4 py-2.5 rounded-xl text-sm font-semibold" style={{ background: ink, color: ink === '#ffffff' ? '#111827' : '#ffffff' }}>{b.button}</Go>}
      </div>
    </div>
  );
}

// One search for the services and the articles (v15.5), on every page of the member space that has some.
// onFocus: the page loads them then; onQuery: it hides its own list meanwhile
export function PortalSearch({ services: allServices, articles: allArticles, guildId, label = STR.find.label, onPick, onFocus, onQuery, loading = false, space = null }) {
  const [query, setQuery] = useState('');
  const [close, setClose] = useState({ q: '', ids: [] });
  const words = norm(query).split(/\s+/).filter(w => w.length > 1);
  const services = words.length ? allServices.filter(s => matches(words, `${s.name} ${s.description || ''} ${s.category || ''}`)).slice(0, 6) : [];
  const seen = words.length ? allArticles.filter(e => matches(words, `${e.question} ${e.answer || ''} ${e.category || ''}`)).slice(0, 6) : [];
  const none = words.length > 0 && !loading && !services.length && !seen.length;
  const articles = none && close.q === query ? allArticles.filter(a => close.ids.includes(a.id)) : seen;
  // v19.3: nothing on the page. The articles the team gave these words to, or one more search in vain, told
  // once the reader stops typing
  useEffect(() => {
    if (!none || !space || query.trim().length < 3 || close.q === query) return undefined;
    const t = setTimeout(() => api.post(`/member/guilds/${space}/faq/searches`, { q: query }).then(r => r.data?.ids).catch(() => null).then(ids => setClose({ q: query, ids: Array.isArray(ids) ? ids : [] })), 1500);
    return () => clearTimeout(t);
  }, [none, space, query, close.q]);
  const several = [...services, ...articles].some(x => x.space);
  const change = v => { setQuery(v); onQuery?.(norm(v).split(/\s+/).some(w => w.length > 1)); };
  return (
    <div className="space-y-3">
      <div className="relative">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-4 pointer-events-none" aria-hidden="true" />
        <input type="search" value={query} onFocus={onFocus} onChange={e => change(e.target.value)} aria-label={label} placeholder={label}
          className={`${CARD} w-full pl-11 pr-4 py-3.5 text-[1rem] text-ink-1 placeholder-ink-4 focus:outline-hidden focus:border-primary/50`} />
      </div>
      <div role="status" className={words.length && !loading && !services.length && !articles.length ? 'text-sm text-ink-3' : 'sr-only'}>
        {words.length && !loading ? (services.length || articles.length ? T.found.replace('{n}', services.length + articles.length) : <>{STR.faqNone} {guildId && !onPick && <Go to="new" guildId={guildId} className="text-primary-light underline">{STR.tabs.new}</Go>}</>) : null}
      </div>
      {services.length > 0 && <div className="space-y-2"><p className="text-xs font-semibold text-ink-3">{STR.find.services}</p>
        {several ? <ul className="space-y-2">{services.map(s => <li key={`${s.space.id}-${s.id}`}><Go to={`service:${s.id}`} guildId={s.space.id} className={TILE}><Tile icon={s.icon} label={s.name} description={s.space.name} /></Go></li>)}</ul>
          : <ServiceTiles services={services} guildId={guildId} onPick={onPick} />}</div>}
      {articles.length > 0 && <div className="space-y-2"><p className="text-xs font-semibold text-ink-3">{STR.find.articles}</p><FaqList space={space} entries={articles.map(a => (a.space ? { ...a, article: a.id, id: `${a.space.id}-${a.id}`, category: a.space.name } : a))} /></div>}
    </div>
  );
}
const SearchBox = ({ b, ctx }) => <PortalSearch services={ctx.services} articles={ctx.articles} guildId={ctx.guildId} space={ctx.editing ? null : ctx.guildId} label={b.hint || T.search} />;

function Services({ b, ctx }) {
  const list = b.ids.length ? b.ids.map(id => ctx.services.find(s => s.id === id)).filter(Boolean) : ctx.services;
  const Sub = b.title ? 'h3' : 'h2';
  return (
    <div className="space-y-4">
      {b.grouped ? <ServiceGroups services={list} guildId={ctx.guildId} columns={b.columns} heading={Sub} /> : <ServiceTiles services={list} guildId={ctx.guildId} columns={b.columns} />}
      {(b.other || !list.length) && <Go to="new" guildId={ctx.guildId} className="tap inline-block text-sm text-primary-light underline">{list.length ? STR.otherRequest : STR.tabs.new}</Go>}
    </div>
  );
}

const More = ({ to, guildId, children }) => <Go to={to} guildId={guildId} className="tap inline-flex items-center gap-1.5 text-sm text-primary-light underline">{children}<ArrowRight size={13} aria-hidden="true" /></Go>;

function Tickets({ b, ctx }) {
  const list = ctx.tickets.slice(0, b.count);
  return (
    <div className="space-y-2">
      {!list.length && <p className="text-sm text-ink-3">{STR.none}</p>}
      <ul className="space-y-2">
        {list.map(t => (
          <li key={t.id}>
            <Link to={`/espace/${ctx.guildId}/${t.id}`} className={`${CARD} flex items-center gap-3 px-4 py-3 hover:border-primary/40 transition-colors`}>
              <span className="min-w-0 flex-1 text-sm text-ink-1"><span className="block truncate"><span className="font-mono text-ink-4 mr-1.5">#{t.id}</span>{t.subject || '—'}</span>{ctx.news?.(t) && <span className="block text-xs text-ink-3">{ctx.news(t)}</span>}</span>
              {ctx.badge?.(t)}
            </Link>
          </li>
        ))}
      </ul>
      {list.length > 0 && <More to="tickets" guildId={ctx.guildId}>{T.allTickets}</More>}
    </div>
  );
}

function Articles({ b, ctx }) {
  const list = ctx.articles.filter(a => !b.category || a.category === b.category || String(a.category || '').startsWith(`${b.category} › `)).slice(0, b.count);
  if (!list.length) return <p className="text-sm text-ink-3">{STR.faqEmpty}</p>;
  return <div className="space-y-2"><FaqList space={ctx.editing ? null : ctx.guildId} entries={list.map(a => ({ ...a, category: b.category ? null : a.category }))} /><More to="help" guildId={ctx.guildId}>{T.allHelp}</More></div>;
}

function Status({ ctx }) {
  if (!ctx.status) return null;
  const { status, components, incidents } = ctx.status;
  return (
    <div className={`${CARD} p-4 space-y-3`}>
      <p className="flex items-center gap-2 text-sm font-semibold text-ink-1"><span className={`w-2.5 h-2.5 rounded-full ${STATE[status]}`} aria-hidden="true" />{status === 'operational' ? T.allGood : T.trouble}</p>
      {incidents.length > 0 && <ul className="space-y-1">{incidents.map(i => <li key={i.id} className="text-sm text-ink-2 wrap-break-word">{i.title}</li>)}</ul>}
      {components.length > 0 && (
        <ul className="space-y-1.5">
          {components.map(c => <li key={c.id} className="flex items-center gap-2 text-sm text-ink-2"><span className={`w-2 h-2 rounded-full shrink-0 ${STATE[c.status]}`} aria-hidden="true" /><span className="min-w-0 truncate">{c.name}</span><span className="ml-auto text-xs text-ink-3 shrink-0">{T.states[c.status]}</span></li>)}
        </ul>
      )}
    </div>
  );
}

function Links({ b, ctx }) {
  return (
    <ul className={`grid gap-3 ${COLUMNS[b.columns]}`}>
      {b.items.map((i, n) => <li key={n}><Go to={i.to} guildId={ctx.guildId} className={TILE} tile><Tile icon={i.icon} label={i.label} description={i.description} /></Go></li>)}
    </ul>
  );
}

const Text = ({ b }) => (b.text ? <p className={`text-sm text-ink-2 whitespace-pre-wrap wrap-break-word ${b.framed ? `${CARD} p-4` : ''}`}><MessageContent text={b.text} /></p> : null);
const VIEWS = { banner: Banner, search: SearchBox, services: Services, tickets: Tickets, articles: Articles, status: Status, text: Text, links: Links };

// ctx: { guildId, color, services, articles, tickets, status, badge }. wrap: what the editor puts around a block.
export default function PortalHome({ page, ctx, wrap = (b, view) => view }) {
  // One main title: that of the first banner — none in the editor, whose page has its own
  const mainId = ctx.editing ? null : page.blocks.find(b => b.type === 'banner' && b.title)?.id;
  return (
    <div className="@container">
      {!mainId && !ctx.editing && <h1 className="sr-only">{T.title}</h1>}
      <div className="grid gap-6 @2xl:grid-cols-2" translate="no">
        {page.blocks.map(b => {
          const View = VIEWS[b.type];
          if (!View || (b.type === 'status' && !ctx.status && !ctx.editing)) return null;
          return (
            <section key={b.id} className={`min-w-0 ${b.half ? '' : '@2xl:col-span-2'}`} aria-label={b.title || undefined}>
              {wrap(b, <>
                {b.title && b.type !== 'banner' && <h2 className="text-lg font-bold text-ink-1 mb-3 wrap-break-word">{b.title}</h2>}
                <View b={b} ctx={{ ...ctx, mainId }} />
              </>)}
            </section>
          );
        })}
      </div>
    </div>
  );
}
