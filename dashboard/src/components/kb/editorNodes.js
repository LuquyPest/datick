import { Extension, Node } from '@tiptap/react';
import { addColumnAfter, addRowAfter, deleteColumn, deleteRow, deleteTable, goToNextCell, isInTable, tableEditing } from '@tiptap/pm/tables';
import { translateText } from '../../i18n';

// The blocks an article has and a reply has not (v15.5): image of the space, alert, table. Their text
// form is in utils/markdownDoc.js; a pasted page only keeps what these rules read.
const OWN_IMAGE = /^\/api\/kb\/\d{17,20}\/images\/[0-9a-f]{32}$/;
export const ALERT_NAMES = { NOTE: 'À savoir', TIP: 'Astuce', WARNING: 'Attention', CAUTION: 'Important' };

const Image = Node.create({
  name: 'image', group: 'block', atom: true, draggable: true,
  addAttributes: () => ({ src: { default: null }, alt: { default: '' } }),
  parseHTML: () => [{ tag: 'img[src]', getAttrs: el => (OWN_IMAGE.test(el.getAttribute('src')) ? { src: el.getAttribute('src'), alt: el.getAttribute('alt') || '' } : false) }],
  renderHTML: ({ node }) => ['img', { src: node.attrs.src, alt: node.attrs.alt }],
});
const Alert = Node.create({
  name: 'alert', group: 'block', content: '(paragraph | bulletList | orderedList)+', defining: true,
  addAttributes: () => ({ kind: { default: 'NOTE', rendered: false } }),
  parseHTML: () => [{ tag: 'div[data-alert]', getAttrs: el => (ALERT_NAMES[el.getAttribute('data-alert')] ? { kind: el.getAttribute('data-alert') } : false) }],
  renderHTML: ({ node }) => ['div', { 'data-alert': node.attrs.kind, 'data-name': translateText(ALERT_NAMES[node.attrs.kind]) }, 0],
  // Enter on an empty last line leaves the block
  addKeyboardShortcuts() {
    return { Enter: () => { const { $from, empty } = this.editor.state.selection; return empty && $from.parent.content.size === 0 && $from.depth > 1 && $from.node(-1).type === this.type && $from.index(-1) === $from.node(-1).childCount - 1 && $from.node(-1).childCount > 1 ? this.editor.commands.lift('alert') : false; } };
  },
});
const span = { colspan: { default: 1, rendered: false, parseHTML: () => 1 }, rowspan: { default: 1, rendered: false, parseHTML: () => 1 }, colwidth: { default: null, rendered: false, parseHTML: () => null } };
const cell = (name, tag) => Node.create({ name, content: 'paragraph', isolating: true, addAttributes: () => span, parseHTML: () => [{ tag }], renderHTML: () => [tag, 0] });
const TableRow = Node.create({ name: 'tableRow', content: '(tableCell | tableHeader)+', parseHTML: () => [{ tag: 'tr' }], renderHTML: () => ['tr', 0] });
const Table = Node.create({
  name: 'table', group: 'block', content: 'tableRow+', isolating: true,
  parseHTML: () => [{ tag: 'table' }], renderHTML: () => ['table', ['tbody', 0]],
  addKeyboardShortcuts() {
    const run = cmd => cmd(this.editor.state, this.editor.view.dispatch);
    const inside = () => isInTable(this.editor.state);
    // Tab: the next cell, and a new line after the last one. Escape then Tab leaves, as everywhere in the editor
    return {
      Tab: () => inside() && (run(goToNextCell(1)) || (run(addRowAfter) && run(goToNextCell(1)))),
      'Shift-Tab': () => inside() && run(goToNextCell(-1)),
      Enter: () => inside(),
    };
  },
  addProseMirrorPlugins: () => [tableEditing()],
});
const ROLE = { table: 'table', tableRow: 'row', tableCell: 'cell', tableHeader: 'header_cell' };
const Roles = Extension.create({ name: 'tableRoles', extendNodeSchema: e => (ROLE[e.name] ? { tableRole: ROLE[e.name] } : {}) });

export const ARTICLE_NODES = [Image, Alert, Roles, Table, TableRow, cell('tableCell', 'td'), cell('tableHeader', 'th')];
export const TABLE_ACTIONS = [['Ajouter une ligne', addRowAfter], ['Ajouter une colonne', addColumnAfter], ['Retirer la ligne', deleteRow], ['Retirer la colonne', deleteColumn], ['Supprimer le tableau', deleteTable]];
