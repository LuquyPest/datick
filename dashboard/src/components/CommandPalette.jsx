import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, LayoutDashboard, Ticket, Users, ShieldBan,
  FileText, Settings, ScrollText, Shield, ClipboardList,
  Kanban, Tag, BarChart2, ArrowRight, UserCog, Server, SquareCheckBig, FileClock,
} from 'lucide-react';
import api from '../api';
import { useAuth } from '../App';
import { visiblePages, searchPages } from '../settings/registry';
import useDialog from '../hooks/useDialog';
import { searchable, SEARCH_TYPES } from '../utils/searchTypes';

const ALL_COMMANDS = [
  { id: 'dashboard',   label: 'Accueil',     words: 'dashboard', icon: LayoutDashboard, to: '/', roles: ['support','fondateur'] },
  { id: 'tickets',     label: 'Tickets',     icon: Ticket,          to: '/tickets',     roles: ['support','fondateur'] },
  { id: 'kanban',      label: 'Kanban',      icon: Kanban,          to: '/kanban',      roles: ['support','fondateur'] },
  { id: 'taches',      label: 'Tâches',      words: 'todo à faire', icon: SquareCheckBig, to: '/taches',     roles: ['support','fondateur'] },
  { id: 'contrats',    label: 'Contrats',    words: 'forfait renouveler', icon: FileClock,  to: '/contrats',   roles: ['support','fondateur'] },
  { id: 'staff',       label: 'Mon activité', words: 'mes stats statistiques objectif', icon: BarChart2, to: '/activite', roles: ['support','fondateur'] },
  { id: 'equipe',      label: 'Équipe',      icon: Users,           to: '/equipe',      roles: ['fondateur'] },
  { id: 'grades',      label: 'Grades',      icon: Shield,          to: '/grades',      roles: ['fondateur'] },
  { id: 'roles',       label: 'Accès par tag', icon: UserCog,         to: '/roles',       roles: ['fondateur'] },
  { id: 'tags',        label: 'Tags',        icon: Tag,             to: '/tags',        roles: ['fondateur'] },
  { id: 'audit',       label: 'Audit',       icon: ClipboardList,   to: '/audit',       roles: ['fondateur'] },
  { id: 'blacklist',   label: 'Blacklist',   icon: ShieldBan,       to: '/blacklist',   roles: ['fondateur'] },
  { id: 'transcripts', label: 'Transcripts', icon: FileText,        to: '/transcripts', roles: ['fondateur'] },
  { id: 'patchnotes',  label: 'Patchnotes',  icon: ScrollText,      to: '/patchnotes',  roles: ['fondateur'] },
  { id: 'instance',    label: 'Instance',    icon: Server,          to: '/instance',    roles: [], owner: true },
  { id: 'settings',    label: 'Réglages',    icon: Settings,        to: '/reglages',    roles: ['nouveau', 'support', 'fondateur'] },
];

export default function CommandPalette({ open, onClose }) {
  const navigate   = useNavigate();
  const { user }   = useAuth();
  const [query, setQuery]     = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef   = useRef(null);
  const listRef    = useRef(null);
  const boxRef     = useDialog(onClose, { open });
  // v12: global search (tickets, articles, organisations, inventory)
  const [found, setFound] = useState([]);
  const staff = user?.role === 'support' || user?.role === 'fondateur';
  useEffect(() => {
    const q = query.trim();
    if (!open || !staff || !searchable(q)) { setFound([]); return undefined; }
    let live = true;
    const t = setTimeout(() => {
      // v21.1: the engine of the search page, without the messages (they are one line further, in the page)
      api.get('/search/results', { params: { q, types: 'tickets,contacts,articles,organizations,assets,objects' } }).then(({ data }) => {
        if (!live) return;
        setFound((Array.isArray(data?.groups) ? data.groups : []).filter(g => g.type !== 'messages').flatMap(g => g.items.map(x => {
          const T = SEARCH_TYPES[g.type];
          return g.type === 'tickets' ? { id: `tickets-${x.id}`, label: `#${x.id}`, detail: x.subject || x.owner, icon: T.icon, to: T.to(x) }
            : { id: `${g.type}-${x.id}`, label: T.title(x), named: true, detail: T.detail?.(x), kind: T.kind, icon: T.icon, to: g.type === 'organizations' ? `/tickets?organization=${x.id}` : T.to(x) };
        })));
      }).catch(() => { if (live) setFound([]); });
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [query, open, staff]);

  const commands = ALL_COMMANDS.filter(c => {
    if (c.owner) { if (!user?.isOwner) return false; }
    else if (!c.roles.includes(user?.role) && user?.role !== 'fondateur') return false;
    if (!query.trim()) return true;
    return `${c.label} ${c.words || ''}`.toLowerCase().includes(query.trim().toLowerCase());
  }).concat(query.trim() // v10: every page of Réglages can be reached from here
    ? searchPages(visiblePages(user), query).map(p => ({ id: `reglages-${p.id}`, label: `Réglages › ${p.label}`, icon: Settings, to: p.href || `/reglages/${p.id}` }))
    : []).concat(query.trim() ? found : [])
    .concat(staff && searchable(query.trim()) ? [{ id: 'partout', label: 'Chercher partout, messages compris', icon: Search, to: `/search?q=${encodeURIComponent(query.trim())}` }] : []);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelected(0);
      const t = setTimeout(() => inputRef.current?.focus(), 30);
      return () => clearTimeout(t);
    }
  }, [open]);

  useEffect(() => { setSelected(0); }, [query]);

  const execute = useCallback((cmd) => {
    navigate(cmd.to);
    onClose();
  }, [navigate, onClose]);

  useEffect(() => {
    if (!open) return;
    function handler(e) {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelected(s => Math.min(s + 1, commands.length - 1));
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelected(s => Math.max(s - 1, 0));
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (commands[selected]) execute(commands[selected]);
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, commands, selected, execute, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-100 flex items-start justify-center pt-[15vh] px-4
                 bg-black/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        ref={boxRef} aria-label="Palette de commandes"
        className="w-full max-w-lg bg-surface-card border border-overlay/12 rounded-2xl
                   shadow-[0_32px_80px_rgba(0,0,0,0.8)] overflow-hidden animate-scale-in"
        onClick={e => e.stopPropagation()}
      >
        {/* Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-overlay/6">
          <Search size={15} className="text-ink-4 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Rechercher une page, un ticket, un article…" aria-label="Rechercher une page, un ticket, un article…"
            role="combobox" aria-expanded="true" aria-controls="palette-liste" aria-activedescendant={commands[selected] ? `palette-${selected}` : undefined}
            className="flex-1 bg-transparent text-ink-1 placeholder-ink-4 text-sm focus:outline-hidden"
          />
          <kbd className="flex items-center px-1.5 py-0.5 rounded-md bg-surface text-ink-4
                          text-[10px] font-mono border border-overlay/8">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div ref={listRef} id="palette-liste" role={commands.length ? 'listbox' : undefined} aria-label="Résultats" className="max-h-72 overflow-y-auto py-1.5">
          {commands.length === 0 ? (
            <p role="status" className="text-sm text-ink-4 text-center py-8">Aucun résultat</p>
          ) : commands.map((cmd, i) => {
            const Icon = cmd.icon;
            const active = i === selected;
            return (
              <button
                key={cmd.id} id={`palette-${i}`} role="option" aria-selected={active} tabIndex={-1}
                onClick={() => execute(cmd)}
                onMouseEnter={() => setSelected(i)}
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors
                            ${active ? 'bg-primary/10 text-ink-1' : 'text-ink-2 hover:bg-overlay/3'}`}
              >
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0
                                 transition-colors ${active ? 'bg-primary/20' : 'bg-surface'}`}>
                  <Icon size={14} className={active ? 'text-primary-light' : 'text-ink-4'} />
                </div>
                <span className="text-sm font-medium flex-1 min-w-0 truncate">
                  {cmd.named ? <span translate="no">{cmd.label}</span> : cmd.label}
                  {cmd.detail && <span className="ml-2 text-xs font-normal text-ink-4" translate="no">{cmd.detail}</span>}
                </span>
                {cmd.kind && <span className="text-[10px] text-ink-4 shrink-0">{cmd.kind}</span>}
                {active && <ArrowRight size={13} className="text-ink-4" />}
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center gap-4 px-4 py-2.5 border-t border-overlay/4
                        text-[10px] text-ink-4">
          <span>↑↓ naviguer</span>
          <span>↵ ouvrir</span>
          <span>ESC fermer</span>
        </div>
      </div>
    </div>
  );
}
