import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Bold, Code, Italic, Link2, List, ListOrdered, Quote, Strikethrough, Underline } from 'lucide-react';
import { docToMarkdown, markdownToDoc } from '../utils/markdownDoc';
import { askText } from '../utils/ask';

// Visual editing of replies and notes (v12.3): bold is shown bold, a list is a list. The text kept and
// sent is still Markdown (utils/markdownDoc.js), so drafts, templates, the AI help and the « Markdown »
// mode all work on the same text. handle: { focus() }, like the text area.
// v15.2: onCaret(line up to the cursor, or null), onKey(event) → true when it was handled, aria: attributes
// of the text box (components/InsertMenu.jsx); handle.replaceBefore(n, markdown) replaces what is before the cursor.
const SAFE_LINK = /^(https?:\/\/|mailto:)\S+$/i;
const TOOLS = [
  ['bold', Bold, 'Gras (Ctrl+B)', c => c.toggleBold()], ['italic', Italic, 'Italique (Ctrl+I)', c => c.toggleItalic()],
  ['underline', Underline, 'Souligné (Ctrl+U)', c => c.toggleUnderline()], ['strike', Strikethrough, 'Barré', c => c.toggleStrike()],
  ['code', Code, 'Code (Ctrl+E)', c => c.toggleCode()], ['link', Link2, 'Lien (Ctrl+K)', null],
  ['bulletList', List, 'Liste à puces', c => c.toggleBulletList()], ['orderedList', ListOrdered, 'Liste numérotée', c => c.toggleOrderedList()],
  ['blockquote', Quote, 'Citation', c => c.toggleBlockquote()],
];

export default function VisualEditor({ value, onChange, onSend, onPasteFile, handle, placeholder, label, max = 2000, readOnly = false, className = '', extra = null, onCaret = null, onKey = null, aria = null,
  // v15.5, the articles (components/kb/ArticleEditor.jsx): more blocks, their reading, the editor itself
  extensions = [], kit = {}, toDoc = markdownToDoc, onEditor }) {
  const emitted = useRef(value);
  const pending = useRef([]); // texts given to the page that have not come back as `value` yet
  const cb = useRef({});
  cb.current = { onChange, onSend, onPasteFile, onCaret, onKey };
  const tellCaret = ed => {
    if (!cb.current.onCaret) return;
    const { empty, $from } = ed.state.selection;
    cb.current.onCaret(empty && ed.isFocused && !$from.parent.type.spec.code ? $from.parent.textBetween(0, $from.parentOffset, '\n', '\n').split('\n').pop() : null);
  };
  const askLink = async ed => {
    const url = await askText('Adresse du lien :', ed.getAttributes('link').href || 'https://');
    if (url === null) return true;
    const u = url.trim();
    if (!u || u === 'https://') return ed.chain().focus().extendMarkRange('link').unsetLink().run();
    if (!SAFE_LINK.test(u)) return true;
    return ed.state.selection.empty && !ed.isActive('link')
      ? ed.chain().focus().insertContent({ type: 'text', text: u, marks: [{ type: 'link', attrs: { href: u } }] }).run()
      : ed.chain().focus().extendMarkRange('link').setLink({ href: u }).run();
  };
  const linkRef = useRef(null);
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [1, 2, 3] }, horizontalRule: false, link: { openOnClick: false, autolink: false, protocols: ['mailto'], isAllowedUri: u => SAFE_LINK.test(u) }, ...kit }), ...extensions],
    content: toDoc(value),
    editorProps: {
      // Here and not through setOptions: useEditor puts these options back at each render
      attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, class: `visual-editor ${className}`, ...aria },
      handleKeyDown: (view, e) => {
        if (cb.current.onKey?.(e)) return true;
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { cb.current.onSend?.(); return true; }
        if (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); linkRef.current?.(); return true; }
        return false;
      },
      handlePaste: (view, e) => {
        if (!e.clipboardData?.files?.length || e.clipboardData.getData('text/plain')) return false;
        cb.current.onPasteFile?.(e);
        return true;
      },
    },
    onSelectionUpdate: ({ editor: ed }) => tellCaret(ed),
    onBlur: () => cb.current.onCaret?.(null),
    onUpdate: ({ editor: ed }) => {
      const md = docToMarkdown(ed.getJSON());
      // Longer than a message can be: the last change is taken back, like the limit of a text area
      if (md.length > max && md.length > emitted.current.length) { ed.commands.undo(); return; }
      emitted.current = md;
      pending.current.push(md);
      cb.current.onChange(md);
      tellCaret(ed);
    },
  });
  linkRef.current = () => editor && askLink(editor);
  useEffect(() => { editor?.setEditable(!readOnly, false); }, [editor, readOnly]);
  // Changed from outside (template, mention, AI, draft of another device, message sent)
  useEffect(() => {
    if (!editor) return;
    // Our own text coming back, maybe after more was typed: nothing to put in the editor
    const own = pending.current.lastIndexOf(value);
    if (own >= 0) { pending.current.splice(0, own + 1); return; }
    if (value === emitted.current) return;
    pending.current = [];
    emitted.current = value;
    editor.commands.setContent(toDoc(value), { emitUpdate: false });
    if (editor.isFocused) editor.commands.focus('end');
  }, [editor, value]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (editor) onEditor?.(editor); }, [editor]); // eslint-disable-line react-hooks/exhaustive-deps
  const replaceBefore = (n, md) => {
    const { from } = editor.state.selection, content = toDoc(md).content;
    // One line stays in its paragraph; several take their own
    const single = content.length === 1 && content[0].type === 'paragraph';
    editor.chain().focus().deleteRange({ from: from - n, to: from }).insertContent(single ? content[0].content || [] : content).run();
  };
  useImperativeHandle(handle, () => ({ focus: () => editor?.commands.focus('end'), replaceBefore, visual: true }), [editor]); // eslint-disable-line react-hooks/exhaustive-deps
  const active = useEditorState({ editor, selector: ({ editor: ed }) => (ed ? Object.fromEntries(TOOLS.map(([k]) => [k, ed.isActive(k)])) : {}) }) || {};

  return (
    <div>
      <div role="toolbar" aria-label="Mise en forme" className="flex flex-wrap items-center gap-0.5 mb-1">
        {TOOLS.map(([k, Icon, title, run]) => (
          <button key={k} type="button" disabled={readOnly} aria-pressed={!!active[k]} aria-label={title} title={title} onMouseDown={e => e.preventDefault()}
            onClick={() => (run ? run(editor.chain().focus()).run() : askLink(editor))}
            className={`p-1.5 rounded-md hover:text-ink-1 hover:bg-overlay/6 disabled:opacity-40 ${active[k] ? 'text-primary-light bg-primary/10' : 'text-ink-3'}`}><Icon size={13} aria-hidden="true" /></button>
        ))}
        {extra}
      </div>
      <div className="relative">
        {!value && <span aria-hidden="true" className="absolute z-1 left-4 top-3 text-sm text-ink-4 pointer-events-none">{placeholder}</span>}
        <EditorContent editor={editor} translate="no" />
      </div>
    </div>
  );
}
