// Accessibility checks axe-core does not make (v13), run inside a page: what still shows on a narrow
// screen, with larger or more spaced text, and in forced colours. Used by smoke.mjs.
//   sideways()  what scrolls sideways (WCAG 1.4.10): the page itself, or an area of it that is not a
//               table, code, or a row meant to scroll (tabs, a board: data-scroll-x)
//   cuts()      texts hidden by their box, unless an ellipsis says so, and texts that spill out of a button
//   spaced(on)  the spacing of WCAG 1.4.12 · doubled(on)  every text twice as large (1.4.4), boxes unchanged
//   charts()    charts without their figures, or with others
//   focus()     the focus of the keyboard, in forced colours
//   forced()    in forced colours: fields and switches without an edge, meters whose value is not seen
export const CHECKS = `window.__a11y = (() => {
  const name = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + ' « ' + (el.getAttribute('aria-label') || el.textContent || el.placeholder || '').trim().replace(/\\s+/g, ' ').slice(0, 50) + ' » .' + String(el.className?.baseVal ?? el.className).slice(0, 70);
  const shown = el => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const DATA = 'table, pre, code, textarea, [role="tablist"], [data-scroll-x], .recharts-wrapper';
  function sideways() {
    const out = [], w = innerWidth;
    if (document.documentElement.scrollWidth > w + 1) {
      const over = c => c.getBoundingClientRect().right > w + 1;
      const who = [...document.querySelectorAll('body *')].filter(c => !c.closest('svg') && !c.closest(DATA) && shown(c) && over(c) && !over(c.parentElement)).slice(0, 2);
      out.push('page : ' + (document.documentElement.scrollWidth - w) + ' px de trop' + (who.length ? ', à cause de ' + who.map(name).join(' et ') : ''));
    }
    for (const el of document.querySelectorAll('body *')) {
      if (el.scrollWidth <= el.clientWidth + 1 || !el.clientWidth || !shown(el)) continue;
      if (!['auto', 'scroll'].includes(getComputedStyle(el).overflowX)) continue;
      if (el.matches(DATA) || el.closest(DATA)) continue;
      // An area around a table, or a row of its own, scrolls alone; the whole page may not
      const wide = [...el.children].filter(c => c.getBoundingClientRect().width > el.clientWidth + 1 || c.scrollWidth > el.clientWidth + 1);
      if (wide.length && wide.every(c => c.matches(DATA) )) continue;
      const right = el.getBoundingClientRect().left + el.clientWidth, over = c => c.getBoundingClientRect().right > right + 1;
      const who = [...el.querySelectorAll('*')].filter(c => !c.closest(DATA) && !c.closest('svg') && shown(c) && over(c) && !(c.parentElement !== el && over(c.parentElement))).slice(0, 2);
      out.push(name(el) + ' : ' + (el.scrollWidth - el.clientWidth) + ' px de trop' + (who.length ? ', à cause de ' + who.map(name).join(' et ') : ''));
    }
    return out;
  }
  function cuts() {
    const found = new Map(), range = document.createRange();
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const p = n.parentElement;
      if (!n.data.trim() || !p || p.closest('svg, script, style, option, .sr-only, pre, code') || !shown(p)) continue;
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      let fixed = false;
      for (let a = p; a && a !== document.body && !fixed; a = a.parentElement) {
        const cs = getComputedStyle(a), b = a.getBoundingClientRect();
        if (cs.display === 'inline') continue;
        if (cs.textOverflow === 'ellipsis' || (cs.webkitLineClamp && cs.webkitLineClamp !== 'none')) break;
        const button = a.matches('button, a, [role="tab"], [role="button"]');
        const hx = ['hidden', 'clip'].includes(cs.overflowX), hy = ['hidden', 'clip'].includes(cs.overflowY);
        const x = Math.max(b.left - r.left, r.right - b.right), y = Math.max(b.top - r.top, r.bottom - b.bottom);
        if (hx && x > 2 && b.width > 2) { found.set(n, 'coupé de ' + Math.round(x) + ' px en largeur : ' + name(p)); break; }
        if (hy && y > 3 && b.height > 2) { found.set(n, 'coupé de ' + Math.round(y) + ' px en hauteur : ' + name(p)); break; }
        if (button && (x > 3 || y > 4)) { found.set(n, 'dépasse de son bouton de ' + Math.round(Math.max(x, y)) + ' px : ' + name(a)); break; }
        if (['auto', 'scroll'].includes(cs.overflowX) || ['auto', 'scroll'].includes(cs.overflowY)) break;
        fixed = cs.position === 'fixed';
      }
    }
    return found;
  }
  function style(id, css, on) { document.getElementById(id)?.remove(); if (on) { const s = document.createElement('style'); s.id = id; s.textContent = css; document.head.append(s); } }
  const spaced = on => style('a11y-spaced', '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important } p { margin-bottom: 2em !important }', on);
  let kept = [];
  function doubled(on) {
    if (!on) { for (const [el, v] of kept) el.setAttribute('style', v); kept = []; return; }
    const all = [...document.querySelectorAll('body, body *')].filter(e => !e.closest('svg')).map(el => { const cs = getComputedStyle(el); return [el, parseFloat(cs.fontSize), cs.lineHeight === 'normal' ? null : parseFloat(cs.lineHeight)]; });
    for (const [el, f, l] of all) { kept.push([el, el.getAttribute('style') || '']); el.style.setProperty('font-size', f * 2 + 'px', 'important'); if (l) el.style.setProperty('line-height', l * 2 + 'px', 'important'); }
  }
  // Only what the change of text adds to what was already so
  // Without transitions: with reduced motion each one lasts 0.01 ms (index.css), and a measure taken at
  // once would still read the sizes of before
  function newCuts(change) { style('a11y-still', '*, *::before, *::after { transition: none !important }', true); const before = cuts(); change(true); const after = cuts(), side = sideways(); change(false); return [...[...after].filter(([n]) => !before.has(n)).map(([, t]) => t), ...side]; }
  function forced() {
    const out = [];
    const edge = el => { const cs = getComputedStyle(el); return ['Top', 'Right', 'Bottom', 'Left'].filter(s => parseFloat(cs['border' + s + 'Width']) >= 1 && cs['border' + s + 'Style'] !== 'none').length >= 1 || (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1); };
    for (const el of document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]), select, textarea')) {
      if (shown(el) && el.getBoundingClientRect().width > 2 && !edge(el) && !(el.parentElement && edge(el.parentElement))) out.push('champ sans contour : ' + name(el));
    }
    const bg = el => getComputedStyle(el).backgroundColor;
    // A switch whose state is written (« En ligne ») only needs its edge; the others need a knob that shows
    for (const el of document.querySelectorAll('[role="switch"]')) {
      if (!shown(el) || (el.textContent.trim() && edge(el))) continue;
      const knob = el.firstElementChild;
      if (!edge(el) || !knob || bg(knob) === bg(el)) out.push('interrupteur sans contour ou sans curseur : ' + name(el));
    }
    for (const el of document.querySelectorAll('[role="progressbar"]')) {
      const fill = el.firstElementChild;
      if (shown(el) && (!edge(el) || (fill && bg(fill) === bg(el)))) out.push('jauge invisible : ' + name(el));
    }
    for (const el of document.querySelectorAll('button')) {
      if (shown(el) && el.getBoundingClientRect().width > 2 && !edge(el)) out.push('bouton sans contour : ' + name(el));
    }
    return out;
  }
  // The element the keyboard is on has an outline (a ring made of a shadow is gone in forced colours)
  function focus() {
    const el = document.activeElement, cs = el && getComputedStyle(el);
    if (!el || el === document.body || !shown(el)) return [];
    return cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1 && !/, 0\\)$|transparent/.test(cs.outlineColor) ? [] : ['focus invisible : ' + name(el)];
  }
  // Every chart has its figures next to it, and they are the ones drawn: the bars of a chart of one
  // series are as tall as its table says
  function charts() {
    const out = [];
    for (const w of document.querySelectorAll('.recharts-wrapper')) {
      if (!shown(w)) continue;
      let box = w.closest('.recharts-responsive-container') || w, data = null;
      for (let i = 0; i < 2 && !data; i++, box = box.parentElement) data = [...box.parentElement.children].find(c => c.matches('[data-chart-data]') && box.compareDocumentPosition(c) & 4) || null;
      if (!data) { out.push('graphique sans ses chiffres : ' + name(w.closest('section, .rounded-2xl') || w)); continue; }
      const rows = [...data.querySelectorAll('tbody tr')].map(tr => [...tr.querySelectorAll('td')].map(td => parseFloat(td.textContent)));
      if (data.matches('details') && !rows.length) { out.push('tableau vide : ' + name(data)); continue; }
      const series = w.querySelectorAll('.recharts-bar').length;
      if (series !== 1 || !rows.length || rows[0].length !== 1) continue;
      const tall = [...w.querySelectorAll('.recharts-bar-rectangle path')].map(p => parseFloat(p.getAttribute('height'))).filter(h => h > 0.5);
      const values = rows.map(r => r[0]).filter(v => v > 0), max = Math.max(...values), top = Math.max(...tall);
      if (tall.length !== values.length || tall.some((h, i) => Math.abs(h / top - values[i] / max) > 0.03)) out.push('chiffres différents du graphique : ' + name(data));
    }
    return out;
  }
  return { charts, focus, sideways, cuts: () => [...cuts().values()], spaced: () => newCuts(spaced), doubled: () => newCuts(doubled), forced };
})();`;
