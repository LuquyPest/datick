/* global document, window, fetch, FormData, URL, sessionStorage */
/* eslint-disable no-var */
// What runs in the visitor's browser for the web widget (web/routes/widget.js). Two functions sent as they
// are written here, so for old browsers too: `host` on the site (GET /widget.js), `frame` in the page of the
// widget, an iframe of Datick's own address.
//
// The key of a chat session stays in the frame: kept in the storage of Datick's address, which the site cannot
// read, sent in a header, never in an address. The two sides only tell each other { datick: 'widget', chat,
// unread, open }: whether a chat goes on, how many answers wait, whether the window is open.

function host() {
  var s = document.currentScript; if (!s) return;
  var t = s.getAttribute('data-datick-widget'); if (!t) return;
  var base = new URL(s.src).origin, lang = s.getAttribute('data-lang') || '';
  var given = { label: s.getAttribute('data-label') || '', color: s.getAttribute('data-color') || '', side: s.getAttribute('data-side') || '' };
  if (!/^#[0-9a-f]{3,8}$/i.test(given.color)) given.color = '';
  if (given.side !== 'left' && given.side !== 'right') given.side = '';
  var src = base + '/widget/' + encodeURIComponent(t) + (lang ? '?lang=' + encodeURIComponent(lang) : '');
  function frame(css, title) { var f = document.createElement('iframe'); f.src = src; f.title = title; f.style.cssText = css; return f; }
  if (s.getAttribute('data-mode') === 'inline') {
    var inside = frame('width:100%;height:' + (parseInt(s.getAttribute('data-height'), 10) || 560) + 'px;border:0;border-radius:12px', given.label || 'Support');
    inside.setAttribute('loading', 'lazy');
    s.parentNode.insertBefore(inside, s.nextSibling); return;
  }
  // From page to page, in this tab: « a chat goes on, its window is open or closed ». Nothing else
  var KEY = 'datick-widget';
  function kept() { try { return sessionStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function keep(v) { try { if (v) sessionStorage.setItem(KEY, v); else sessionStorage.removeItem(KEY); } catch (e) { /* storage refused by the browser */ } }
  function build(look) {
    var label = given.label || look.label || 'Support', side = given.side || look.side || 'right', color = given.color || look.color || '#5865f2';
    var ink = given.color ? '#fff' : look.ink || '#fff', b = document.createElement('button'), f = null, loaded = false, open = false, chat = false;
    side = side === 'left' ? 'left' : 'right';
    b.type = 'button'; b.textContent = label; b.setAttribute('aria-expanded', 'false');
    b.style.cssText = 'position:fixed;bottom:20px;' + side + ':20px;z-index:2147483646;max-width:calc(100vw - 40px);padding:12px 18px;border:0;border-radius:999px;background:' + color + ';color:' + ink + ';font:600 14px system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.25);cursor:pointer';
    function tell() { if (loaded && f.contentWindow) f.contentWindow.postMessage({ datick: 'site', open: open }, base); }
    function show(on) {
      open = on;
      if (!f) {
        f = frame('position:fixed;bottom:76px;' + side + ':20px;width:min(380px,calc(100vw - 40px));height:min(580px,calc(100vh - 100px));border:0;border-radius:16px;box-shadow:0 8px 40px rgba(0,0,0,.3);z-index:2147483647;background:#fff', label);
        f.onload = function () { loaded = true; tell(); }; document.body.appendChild(f);
      }
      f.style.display = on ? 'block' : 'none'; b.setAttribute('aria-expanded', String(on)); tell();
      if (chat) keep(on ? 'open' : 'closed');
    }
    b.onclick = function () { show(!open); };
    window.addEventListener('message', function (e) {
      if (!f || e.source !== f.contentWindow || e.origin !== base || !e.data || e.data.datick !== 'widget') return;
      var n = Number(e.data.unread) || 0;
      if (chat !== !!e.data.chat) { chat = !!e.data.chat; keep(chat ? (open ? 'open' : 'closed') : ''); }
      b.textContent = n && !open ? label + ' (' + n + ')' : label;
    });
    document.body.appendChild(b);
    var was = kept(); if (was) { chat = true; show(was === 'open'); }
  }
  function ready(look) { if (document.body) build(look); else document.addEventListener('DOMContentLoaded', function () { build(look); }); }
  if (given.label && given.color && given.side) { ready({}); return; }
  // The look chosen in Datick; too slow or refused by the site: the button comes with what the code says
  var done = false; function once(look) { if (done) return; done = true; ready(look || {}); }
  setTimeout(once, 1500);
  fetch(base + '/api/widget/' + encodeURIComponent(t) + '/look', { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : {}; }).then(once).catch(function () { once({}); });
}

// C: { api, lang, key, keepMs, files: { max }, T: texts, kb }
function frame(C) {
  var $ = function (id) { return document.getElementById(id); }, T = C.T;
  var f = $('f'), r = $('r'), b = $('b'), m = $('m'), bot = $('bot'), tabs = $('tabs'), fi = $('fi');
  var H = { 'X-Requested-With': 'XMLHttpRequest', 'X-Member-Lang': C.lang };
  function json(x) { return x.json().then(function (j) { return { ok: x.ok, status: x.status, j: j || {} }; }); }
  function say(el, kind, text) { el.className = text ? 'msg ' + kind : ''; el.textContent = text || ''; }

  // ── Articles that look like the message ──
  (function () {
    var k = $('k'), kl = $('kl'), tm = null, last = '';
    m.addEventListener('input', function () {
      clearTimeout(tm); tm = setTimeout(function () {
        var q = m.value.trim(); if (q.length < 8 || q === last) return; last = q;
        fetch(C.api + '/suggest?q=' + encodeURIComponent(q)).then(function (x) { return x.json(); }).then(function (list) {
          kl.textContent = '';
          (Array.isArray(list) ? list : []).forEach(function (a) { var li = document.createElement('li'), l = document.createElement('a'); l.href = a.url; l.target = '_blank'; l.rel = 'noopener'; l.textContent = a.question; li.appendChild(l); kl.appendChild(li); });
          k.hidden = !kl.children.length;
        }).catch(function () {});
      }, 600);
    });
  })();

  // ── The form or the chat, for the first message ──
  var mode = 'form', chatOk = false, away = null, inBot = false, sid = null;
  var tc = $('tc'), tf = $('tf'), ci = $('ci'), aw = $('aw'), sh = $('sh'), fiL = fi ? document.querySelector('label[for=fi]') : null;
  function draw() {
    var on = !sid && !inBot && !resuming;
    f.hidden = !on; tabs.hidden = !(on && chatOk);
    tc.setAttribute('aria-pressed', mode === 'chat'); tf.setAttribute('aria-pressed', mode !== 'chat');
    ci.hidden = !(on && mode === 'chat'); sh.hidden = !(mode === 'chat' && storage);
    if (fi) { fi.hidden = mode === 'chat'; fiL.hidden = mode === 'chat'; }
    aw.hidden = !(on && away); if (away) aw.textContent = away;
  }
  function setMode(x) { mode = x; draw(); }
  tc.addEventListener('click', function () { setMode('chat'); }); tf.addEventListener('click', function () { setMode('form'); });

  // ── The key of the session: kept by the browser, for this site only, or not at all ──
  function box(kind) { try { var x = window[kind], k = 'datick-test'; x.setItem(k, '1'); x.removeItem(k); return x; } catch (e) { return null; } }
  var local = box('localStorage'), tab = box('sessionStorage'), storage = !!(local && tab), resuming = false;
  function readKey() {
    var v = null;
    [tab, local].forEach(function (x) { if (v || !x) return; try { v = JSON.parse(x.getItem(C.key) || 'null'); } catch (e) { v = null; } });
    if (v && v.until > Date.now() && typeof v.s === 'string') return v.s;
    if (v) forget(); return null;
  }
  // One place or the other: a shared computer keeps it in the tab only
  var place = null;
  function writeKey() { if (place && sid) try { place.setItem(C.key, JSON.stringify({ s: sid, until: Date.now() + C.keepMs })); } catch (e) { /* full or refused */ } }
  function forget() { [tab, local].forEach(function (x) { if (x) try { x.removeItem(C.key); } catch (e) { /* refused */ } }); }

  // ── The conversation ──
  var cv = $('cv'), log = $('log'), ct = $('ct'), cr = $('cr'), cw = $('cw'), cy = $('cy'), cf = $('cf'), ce = $('ce'), ask = $('ask'), again = $('ca'), rs = $('rs');
  var last = 0, seen = 0, failed = 0, staff = [], timer = null, stopped = false, asking = false, typedAt = 0, activeAt = Date.now(), startedAt = 0, answered = false, siteOpen = null;
  // On the screen for real: the tab in front, and the window open on the site
  function visible() { return document.visibilityState === 'visible' && siteOpen !== false && window.innerHeight > 0 && !cv.hidden; }
  function tellSite() {
    if (window.parent === window) return;
    var n = 0; staff.forEach(function (id) { if (id > seen) n++; });
    window.parent.postMessage({ datick: 'widget', chat: !!sid && !stopped, unread: n }, '*');
  }
  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || !e.data || e.data.datick !== 'site') return;
    siteOpen = !!e.data.open; if (siteOpen) { look(); if (sid && !stopped) soon(0); }
  });
  function look() { if (visible() && last > seen) { seen = last; tellSite(); } }
  document.addEventListener('visibilitychange', function () { look(); if (sid && !stopped && visible()) soon(0); });
  function add(list) {
    (list || []).forEach(function (x) {
      if (x.id <= last) return; last = x.id;
      var d = document.createElement('div'); d.className = 'b ' + (x.from === 'visitor' ? 'v' : 's');
      var w = document.createElement('span'); w.className = 'who'; w.textContent = x.from === 'visitor' ? T.you : (x.author || 'Support');
      d.appendChild(w); d.appendChild(document.createTextNode(x.text)); log.appendChild(d);
      if (x.from !== 'visitor') { staff.push(x.id); answered = true; cw.hidden = true; }
      log.scrollTop = log.scrollHeight;
    });
    look(); tellSite();
  }
  function stop(text) {
    stopped = true; clearTimeout(timer); forget(); $('cb').hidden = true; ce.hidden = true; ask.hidden = true; cy.hidden = true; cw.hidden = true;
    say(cr, 'ok', text); again.hidden = false; tellSite();
  }
  function soon(ms) { clearTimeout(timer); timer = setTimeout(poll, ms); }
  // Asked more often while something happens, less when nobody looks
  function pace() { return !visible() ? 15000 : Date.now() - activeAt < 120000 ? 3000 : 6000; }
  function poll() {
    if (stopped || asking || !sid) return; asking = true;
    look();
    var writing = ct.value.trim() && Date.now() - typedAt < 5000 ? '&typing=1' : '';
    fetch(C.api + '/chat/live?after=' + last + '&read=' + seen + writing, { headers: head() }).then(function (x) {
      if (stopped) return null; // ended here meanwhile: what the visitor reads stays
      if (x.status === 404) { opened(); stop(T.ended); return null; }
      return x.ok ? x.json() : Promise.reject(new Error('retry'));
    }).then(function (j) {
      asking = false; if (!j || stopped) return;
      opened(); failed = 0; var n = (j.messages || []).length; if (n) activeAt = Date.now();
      add(j.messages); cy.hidden = !j.typing; writeKey();
      if (!answered && Date.now() - startedAt > 120000) cw.textContent = T.waitLong;
      if (j.open === false) { stop(T.closed); return; }
      soon(n >= 100 ? 0 : pace());
    }).catch(function () {
      asking = false; if (stopped) return; failed++;
      // Still trying, less and less often; the visitor may also write something else
      $('rn').hidden = !resuming; soon(Math.min(60000, 6000 * failed));
    });
  }
  function head(more) { var h = { 'X-Chat-Session': sid }; for (var k in H) h[k] = H[k]; if (more) h['Content-Type'] = more; return h; }
  function opened() { if (!resuming) return; resuming = false; rs.hidden = true; cv.hidden = false; draw(); }
  function start(token, shared) {
    sid = token; place = storage ? (shared ? tab : local) : null; writeKey(); startedAt = Date.now(); cv.hidden = false; $('cn').hidden = storage; draw(); tellSite();
  }
  f.addEventListener('submit', function (ev) {
    ev.preventDefault(); say(r, '', ''); var fd = new FormData(f);
    if (mode === 'chat') {
      var body = {}; fd.forEach(function (v, k) { if (typeof v === 'string') body[k] = v; }); b.disabled = true;
      fetch(C.api + '/chat', { method: 'POST', headers: { 'X-Requested-With': H['X-Requested-With'], 'X-Member-Lang': C.lang, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(json).then(function (x) {
        b.disabled = false;
        // Nobody left to answer: the same message, already written, goes by the form
        if (x.j.off) { chatOk = false; away = x.j.away || x.j.error; setMode('form'); aw.focus(); return; }
        if (!x.ok) { say(r, 'err', x.j.error || 'Erreur'); return; }
        start(x.j.session, !!body.shared); add(x.j.messages); soon(3000); ct.focus();
      }).catch(function () { b.disabled = false; say(r, 'err', T.error); });
      return;
    }
    if (fi && fi.files.length > C.files.max) { say(r, 'err', T.tooMany); return; }
    b.disabled = true;
    fetch(C.api + '/tickets', { method: 'POST', headers: H, body: fd }).then(json).then(function (x) {
      if (x.ok) { f.textContent = ''; tabs.hidden = true; aw.hidden = true; var p = document.createElement('p'); p.className = 'msg ok'; p.setAttribute('role', 'status'); p.tabIndex = -1; p.textContent = T.sent; f.appendChild(p); p.focus(); return; }
      say(r, 'err', x.j.error || 'Erreur'); b.disabled = false;
    }).catch(function () { say(r, 'err', T.error); b.disabled = false; });
  });
  var sending = false;
  function send() {
    var text = ct.value.trim(); if (!text || !sid || stopped || sending) return; sending = true; ct.value = '';
    fetch(C.api + '/chat/live', { method: 'POST', headers: head('application/json'), body: JSON.stringify({ text: text, after: last }) }).then(json).then(function (x) {
      sending = false; activeAt = Date.now(); if (stopped) return;
      if (x.status === 404) { ct.value = text; stop(T.ended); return; }
      if (!x.ok) { say(cr, 'err', x.j.error || 'Erreur'); if (!ct.value) ct.value = text; return; }
      say(cr, '', ''); add(x.j.messages); soon(3000);
    }).catch(function () { sending = false; if (stopped) return; if (!ct.value) ct.value = text; say(cr, 'err', T.error); });
  }
  $('cs').addEventListener('click', send);
  ct.addEventListener('input', function () { typedAt = Date.now(); });
  ct.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  if (cf) cf.addEventListener('change', function () {
    if (!cf.files.length || !sid || stopped) return;
    if (cf.files.length > C.files.max) { say(cr, 'err', T.tooMany); cf.value = ''; return; }
    var fd = new FormData(); for (var i = 0; i < cf.files.length; i++) fd.append('files', cf.files[i]);
    cf.disabled = true; say(cr, 'info', T.sending);
    fetch(C.api + '/chat/live/files?after=' + last, { method: 'POST', headers: head(), body: fd }).then(json).then(function (x) {
      cf.disabled = false; cf.value = ''; activeAt = Date.now(); if (stopped) return;
      if (!x.ok) { say(cr, 'err', x.j.error || 'Erreur'); return; }
      var no = (x.j.files || []).filter(function (y) { return !y.kept; }).map(function (y) { return y.name; });
      say(cr, no.length ? 'err' : '', no.length ? T.refused.replace('{names}', no.join(', ')) : ''); add(x.j.messages); soon(3000);
    }).catch(function () { cf.disabled = false; cf.value = ''; if (!stopped) say(cr, 'err', T.error); });
  });
  ce.addEventListener('click', function () { ask.hidden = false; ce.hidden = true; $('cy1').focus(); });
  $('cy0').addEventListener('click', function () { ask.hidden = true; ce.hidden = false; ce.focus(); });
  $('cy1').addEventListener('click', function () {
    if (!sid) return; look();
    fetch(C.api + '/chat/live/end?read=' + seen, { method: 'POST', headers: head(), keepalive: true }).catch(function () {});
    stop(T.closed); again.focus();
  });
  again.addEventListener('click', function () { window.location.reload(); });
  $('rn').addEventListener('click', function () { forget(); window.location.reload(); });

  // ── The question tree ──
  (function () {
    var bt = $('bt'), tree; if (!bt) return; try { tree = JSON.parse(bt.textContent); } catch (e) { return; }
    var bl = $('bl'), bb = $('bb'), path = [];
    inBot = true;
    function bubble(t, c) { var d = document.createElement('div'); d.className = 'b ' + c; d.textContent = t; bl.appendChild(d); bl.scrollTop = bl.scrollHeight; }
    function leave(kind) { inBot = false; bot.hidden = true; $('bp').value = path.join(' › '); setMode(chatOk && kind !== 'form' ? 'chat' : 'form'); m.focus(); }
    function show(id) {
      var n = null; tree.nodes.forEach(function (x) { if (x.id === id) n = x; }); if (!n) { leave('human'); return; }
      bubble(n.text, 's'); bb.textContent = '';
      n.buttons.forEach(function (x) {
        var el;
        if (x.kind === 'article') { el = document.createElement('a'); el.href = x.url; el.target = '_blank'; el.rel = 'noopener'; el.textContent = x.label; el.addEventListener('click', function () { path.push(x.label); }); }
        else { el = document.createElement('button'); el.type = 'button'; el.textContent = x.label; el.addEventListener('click', function () { path.push(x.label); bubble(x.label, 'v'); if (x.kind === 'step') show(x.next); else leave(x.kind); }); }
        bb.appendChild(el);
      });
    }
    $('bh').addEventListener('click', function () { leave('human'); }); show(tree.start);
  })();

  // ── A chat left on another page, else what is offered now ──
  var before = readKey();
  if (before) {
    sid = before; resuming = true; place = tab && tab.getItem(C.key) ? tab : local;
    if (bot) bot.hidden = true; rs.hidden = false; draw(); tellSite(); poll();
  } else {
    draw(); tellSite();
    fetch(C.api + '/chat').then(function (x) { return x.json(); }).then(function (j) {
      if (sid || !j) return;
      chatOk = !!j.available; away = j.away || null;
      if (chatOk && !m.value) mode = 'chat';
      draw();
    }).catch(function () {});
  }
}

const once = fn => `(${fn.toString()})`;
module.exports = { HOST: `${once(host)}();`, frameScript: C => `${once(frame)}(${JSON.stringify(C).replace(/</g, '\\u003c')});` };
