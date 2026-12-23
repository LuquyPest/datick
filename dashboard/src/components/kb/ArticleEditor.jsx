import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useEditorState } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import { Code, Heading1, Heading2, Heading3, ImagePlus, List, ListOrdered, Loader2, Minus, Plus, Quote, Table } from 'lucide-react';
import FormatBar, { formatKeys } from '../FormatBar';
import { Popover } from '../FilterChips';
import { INPUT } from '../ObjectPicker';
import VisualEditor from '../VisualEditor';
import { markdownToDoc } from '../../utils/markdownDoc';
import { translateText } from '../../i18n';
import ArticleContent, { ALERT_LOOK } from './ArticleContent';
import { ALERT_NAMES, ARTICLE_NODES, TABLE_ACTIONS } from './editorNodes';

// Writing an article (v15.5): the editor of the replies with more blocks. « / » on a line, or the
// button « Insérer », opens the list of blocks; the same text can be typed as Markdown, or previewed.
//   upload(file) → the Markdown of the image, or null (refused, told by the page)
const toDoc = md => markdownToDoc(md, { article: true });
const KIT = { horizontalRule: {} };
const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const COLUMN = translateText('Colonne');
const TABLE_MD = `| ${COLUMN} 1 | ${COLUMN} 2 |\n| --- | --- |\n|  |  |\n|  |  |`;
// [id, name, icon, other words that find it, Markdown, or « image »]
const BLOCKS = [
  ['h1', 'Titre', Heading1, 'h1', '# '], ['h2', 'Sous-titre', Heading2, 'h2', '## '], ['h3', 'Petit titre', Heading3, 'h3', '### '],
  ['ul', 'Liste à puces', List, 'points', '- '], ['ol', 'Liste numérotée', ListOrdered, 'étapes', '1. '],
  ['image', 'Image', ImagePlus, 'photo capture', null], ['table', 'Tableau', Table, 'colonnes lignes', TABLE_MD],
  ...[['NOTE', 'Bloc « À savoir »'], ['TIP', 'Bloc « Astuce »'], ['WARNING', 'Bloc « Attention »'], ['CAUTION', 'Bloc « Important »']].map(([k, name]) => [k, name, ALERT_LOOK[k][1], 'alerte encadré', `> [!${k}]\n> `]),
  ['quote', 'Citation', Quote, '', '> '], ['code', 'Bloc de code', Code, 'commande', '```\n\n```'], ['rule', 'Séparateur', Minus, 'trait ligne', '---\n'],
];
// The start of a word finds a block (« /ta »: Tableau, not « numérotée ») ; the ones whose name starts so come first
const names = b => [b[1], translateText(b[1])].map(plain);
const finds = (b, q) => ` ${[...names(b), plain(b[3])].join(' ')}`.split(/[^\p{L}\p{N}]+/u).some(w => w.startsWith(plain(q)));
const found = q => BLOCKS.filter(b => finds(b, q)).sort((a, b) => names(b).some(n => n.startsWith(plain(q))) - names(a).some(n => n.startsWith(plain(q))));
const TAB = on => `px-3 py-1.5 rounded-lg text-xs ${on ? 'bg-primary/15 text-primary-light font-medium' : 'text-ink-3 hover:text-ink-1'}`;

// The block put where the cursor is; « from » and « to »: the « /word » typed, taken away
function putBlock(editor, id, md, from, to) {
  const c = editor.chain().focus();
  if (from !== undefined) c.deleteRange({ from, to });
  if (id[0] === 'h' && id.length === 2) return c.setHeading({ level: Number(id[1]) }).run();
  if (id === 'ul') return c.toggleBulletList().run();
  if (id === 'ol') return c.toggleOrderedList().run();
  if (id === 'quote') return c.toggleBlockquote().run();
  if (id === 'code') return c.toggleCodeBlock().run();
  if (id === 'rule') return c.setHorizontalRule().run();
  const { content } = toDoc(md);
  // At the top of the page: in place of an empty line, or after the block of the cursor. An empty line
  // follows, to go on writing. The cursor goes in the block (its first line, or the first cell)
  return c.command(({ tr, dispatch }) => {
    const { $from } = tr.selection, line = $from.depth === 1 && $from.parent.isTextblock && !$from.parent.content.size;
    const at = line ? $from.before(1) : $from.depth ? $from.after(1) : tr.selection.to;
    const nodes = [...content, { type: 'paragraph' }].map(n => editor.schema.nodeFromJSON(n));
    if (dispatch) {
      tr.replaceWith(at, line ? $from.after(1) : at, nodes);
      const put = TextSelection.near(tr.doc.resolve(id === 'image' ? at + nodes[0].nodeSize : at + 1));
      // « Colonne 1 » is selected: typing replaces it
      tr.setSelection(id === 'table' ? TextSelection.create(tr.doc, put.from, put.from + put.$from.parent.content.size) : put).scrollIntoView();
    }
    return true;
  }).run();
}

function SlashMenu({ slash, items, at, onPick, onHover }) {
  const list = useRef(null);
  useEffect(() => { list.current?.children[at]?.scrollIntoView({ block: 'nearest' }); }, [at]);
  const up = slash.bottom + 300 > window.innerHeight && slash.top > 300;
  return (
    <div className="fixed z-50 w-64 rounded-xl border border-overlay/10 bg-surface-elevated shadow-card p-1.5" onMouseDown={e => e.preventDefault()}
      style={{ left: Math.max(8, Math.min(slash.left, window.innerWidth - 264)), ...(up ? { bottom: window.innerHeight - slash.top + 6 } : { top: slash.bottom + 6 }) }}>
      <ul ref={list} role="listbox" aria-label="Insérer un bloc" className="max-h-72 overflow-y-auto">
        {items.map((b, i) => { const Icon = b[2]; return (
          <li key={b[0]} role="option" aria-selected={i === at} onMouseEnter={() => onHover(i)} onClick={() => onPick(b)}
            className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer ${i === at ? 'bg-primary/15 text-ink-1' : 'text-ink-2'}`}><Icon size={14} aria-hidden="true" />{b[1]}</li>
        ); })}
      </ul>
    </div>
  );
}

// What can be done where the cursor is: a table, an alert, an image
function ContextBar({ editor }) {
  const now = useEditorState({ editor, selector: ({ editor: ed }) => ({ table: ed.isActive('table'), alert: ed.isActive('alert') ? ed.getAttributes('alert').kind : null, image: ed.isActive('image') ? ed.getAttributes('image').alt || '' : null }) });
  if (!now || (!now.table && !now.alert && now.image === null)) return null;
  const button = 'px-2 py-1 rounded-md border border-overlay/10 text-ink-2 hover:text-ink-1 aria-pressed:border-primary/50 aria-pressed:text-primary-light';
  return (
    <div role="toolbar" aria-label="Réglages du bloc" className="flex flex-wrap items-center gap-1.5 text-xs mb-2">
      {now.table && TABLE_ACTIONS.map(([name, run]) => <button key={name} type="button" onMouseDown={e => e.preventDefault()} onClick={() => { run(editor.state, editor.view.dispatch); editor.commands.focus(); }} className={button}>{name}</button>)}
      {now.alert && Object.entries(ALERT_NAMES).map(([k, name]) => <button key={k} type="button" aria-pressed={now.alert === k} onMouseDown={e => e.preventDefault()} onClick={() => editor.chain().focus().updateAttributes('alert', { kind: k }).run()} className={button}>{name}</button>)}
      {now.image !== null && <label className="flex flex-1 items-center gap-2 text-ink-3"><span className="shrink-0">Description de l'image</span><input value={now.image} maxLength={200} onChange={e => editor.commands.updateAttributes('image', { alt: e.target.value.replace(/[[\]\n]/g, ' ') })} className={INPUT} /></label>}
    </div>
  );
}

export default function ArticleEditor({ value, onChange, onSave, upload, max = 5000 }) {
  const [mode, setMode] = useState(() => { try { return localStorage.getItem('kbEditor') === 'markdown' ? 'markdown' : 'visuel'; } catch { return 'visuel'; } });
  const [editor, setEditor] = useState(null);
  const [slash, setSlash] = useState(null); // { from, to, q, left, top, bottom }
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const area = useRef(null), file = useRef(null), place = useRef(null), closed = useRef(null);
  const choose = m => { setMode(m); setSlash(null); if (m !== 'apercu') try { localStorage.setItem('kbEditor', m); } catch { /* storage unavailable */ } };

  // « /word » just before the cursor, at the start of a line or after a space
  useEffect(() => {
    if (!editor || mode !== 'visuel') return undefined;
    const look = () => {
      const { selection } = editor.state, { $from, empty } = selection;
      const m = empty && editor.isFocused && $from.parent.type.name === 'paragraph' && !editor.isActive('code') && /(?:^|\s)\/([\p{L}\p{N}]{0,20})$/u.exec($from.parent.textBetween(0, $from.parentOffset, null, '\ufffc'));
      if (!m) { closed.current = null; setSlash(null); return; }
      const from = $from.pos - m[1].length - 1;
      if (closed.current === from) return;
      const { left, top, bottom } = editor.view.coordsAtPos(from);
      setSlash({ from, to: $from.pos, q: m[1], left, top, bottom });
    };
    const leave = () => setSlash(null);
    editor.on('transaction', look); editor.on('blur', leave); window.addEventListener('scroll', leave, true);
    return () => { editor.off('transaction', look); editor.off('blur', leave); window.removeEventListener('scroll', leave, true); };
  }, [editor, mode]);
  const items = useMemo(() => (slash ? found(slash.q) : []), [slash]);
  useEffect(() => { setAt(0); }, [slash?.q, slash?.from]);
  const open = mode === 'visuel' && slash && items.length > 0;

  const insert = (b, range) => {
    setSlash(null);
    if (b[0] === 'image') { place.current = range || null; file.current.click(); return; }
    if (mode === 'visuel' && editor) { putBlock(editor, b[0], b[4], range?.from, range?.to); return; }
    insertText(b[4]);
  };
  const insertText = md => {
    const el = area.current, pos = el ? el.selectionStart : value.length;
    const before = value.slice(0, pos), head = before && !before.endsWith('\n') ? `${before}\n` : before;
    onChange(`${head}${md}${value.slice(pos)}`.slice(0, max));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(head.length + md.length, head.length + md.length); });
  };
  const send = async f => {
    if (!f) return;
    setBusy(true);
    try {
      const md = await upload(f);
      if (!md) return;
      if (mode === 'visuel' && editor && !editor.isDestroyed) putBlock(editor, 'image', md, place.current?.from, place.current?.to);
      else insertText(`${md}\n`);
    } finally { place.current = null; setBusy(false); }
  };
  const keys = e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); onSave(); return true; }
    if (!open) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setAt(i => (i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length); return true; }
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); insert(items[at] || items[0], slash); return true; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closed.current = slash.from; setSlash(null); return true; }
    return false;
  };
  const paste = e => { const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith('image/')); if (f && !e.clipboardData.getData('text/plain')) { e.preventDefault(); send(f); } };

  const inserter = (
    <Popover label="Insérer un bloc" className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-xs text-ink-2 hover:text-ink-1 hover:bg-overlay/6" button={<><Plus size={13} aria-hidden="true" />Insérer</>}>
      {close => <div className="max-h-72 overflow-y-auto">{BLOCKS.map(b => { const Icon = b[2]; return <button key={b[0]} type="button" onClick={() => { close(); insert(b); }} className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-ink-2 hover:bg-overlay/6 hover:text-ink-1"><Icon size={14} aria-hidden="true" />{b[1]}</button>; })}</div>}
    </Popover>
  );
  const BOX = 'bg-surface-card border border-overlay/8 rounded-xl px-4 py-3 text-sm text-ink-1 leading-relaxed min-h-[55vh]';
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Façon d'écrire" className="flex gap-1">
          {[['visuel', 'Visuel'], ['markdown', 'Markdown'], ['apercu', 'Aperçu']].map(([k, name]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => choose(k)} className={TAB(mode === k)}>{name}</button>)}
        </div>
        {busy && <span role="status" className="inline-flex items-center gap-1.5 text-xs text-ink-3"><Loader2 size={12} className="animate-spin" />Envoi de l'image…</span>}
        <span className={`ml-auto text-xs tabular-nums ${value.length > max * 0.95 ? 'text-amber-300' : 'text-ink-3'}`}>{`${value.length} / ${max} caractères`}</span>
      </div>
      <input ref={file} type="file" accept="image/png,image/jpeg,image/gif,image/webp" tabIndex={-1} aria-label="Image à ajouter" className="hidden" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; send(f); }} />
      {mode === 'visuel' && (
        <>
          {editor && <ContextBar editor={editor} />}
          <VisualEditor value={value} onChange={onChange} onSend={onSave} onKey={keys} onPasteFile={paste} onEditor={setEditor} max={max} label="Texte de l'article"
            placeholder="Écris l'article, ou tape / pour insérer un bloc" extensions={ARTICLE_NODES} kit={KIT} toDoc={toDoc} extra={inserter} className={`article-editor ${BOX}`} />
          {open && <SlashMenu slash={slash} items={items} at={at} onHover={setAt} onPick={b => insert(b, slash)} />}
          <p role="status" className="sr-only">{open ? `${translateText(items[at]?.[1] || '')}, ${at + 1} / ${items.length}` : ''}</p>
        </>
      )}
      {mode === 'markdown' && (
        <div>
          <FormatBar textareaRef={area} value={value} setValue={onChange} extra={inserter} />
          <textarea ref={area} value={value} onChange={e => onChange(e.target.value)} onKeyDown={e => { if (!keys(e)) { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onSave(); else formatKeys(e, value, onChange); } }} onPaste={paste} maxLength={max} aria-label="Texte de l'article"
            className={`${BOX} w-full resize-y font-mono text-xs! focus:outline-hidden focus:border-primary`} />
        </div>
      )}
      {mode === 'apercu' && <div className={BOX}>{value.trim() ? <ArticleContent text={value} /> : <p className="text-ink-3">Rien à montrer pour l'instant.</p>}</div>}
    </div>
  );
}
