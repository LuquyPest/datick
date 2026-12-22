// Is the person typing? The one-key shortcuts then stay quiet (text fields, and the visual editor, v12.3)
export const isTyping = (el = document.activeElement) => ['INPUT', 'TEXTAREA', 'SELECT'].includes(el?.tagName) || !!el?.isContentEditable;
