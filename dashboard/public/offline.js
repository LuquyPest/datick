// The page « no connection » (offline.html): in the language of the dashboard, with the tickets kept on
// this device when the person asked for it (src/utils/offlineTickets.js). Read only, plain text.
(() => {
  const TEXTS = {
    fr: { title: 'Pas de connexion', help: 'Le dashboard a besoin du réseau pour afficher les tickets. Vérifie ta connexion, puis réessaie.', retry: 'Réessayer', kept: 'Tickets gardés sur cet appareil', note: 'Lecture seule : ces textes datent de ta dernière visite.', keptAt: 'Gardé le', internal: 'Note interne', closed: 'Fermé', open: 'Ouvert', back: 'Tous les tickets gardés', none: 'Sans sujet', by: 'Demandeur' },
    en: { title: 'No connection', help: 'The dashboard needs the network to show the tickets. Check your connection, then try again.', retry: 'Try again', kept: 'Tickets kept on this device', note: 'Read only: these texts date from your last visit.', keptAt: 'Kept on', internal: 'Internal note', closed: 'Closed', open: 'Open', back: 'All the kept tickets', none: 'No subject', by: 'Requester' },
    es: { title: 'Sin conexión', help: 'El panel necesita la red para mostrar los tickets. Comprueba tu conexión y vuelve a intentarlo.', retry: 'Reintentar', kept: 'Tickets guardados en este dispositivo', note: 'Solo lectura: estos textos son de tu última visita.', keptAt: 'Guardado el', internal: 'Nota interna', closed: 'Cerrado', open: 'Abierto', back: 'Todos los tickets guardados', none: 'Sin asunto', by: 'Solicitante' },
    de: { title: 'Keine Verbindung', help: 'Das Dashboard braucht das Netzwerk, um die Tickets anzuzeigen. Prüfe deine Verbindung und versuche es erneut.', retry: 'Erneut versuchen', kept: 'Auf diesem Gerät gespeicherte Tickets', note: 'Nur lesen: Diese Texte stammen von deinem letzten Besuch.', keptAt: 'Gespeichert am', internal: 'Interne Notiz', closed: 'Geschlossen', open: 'Offen', back: 'Alle gespeicherten Tickets', none: 'Ohne Betreff', by: 'Anfragende Person' },
    it: { title: 'Nessuna connessione', help: 'La dashboard ha bisogno della rete per mostrare i ticket. Controlla la connessione e riprova.', retry: 'Riprova', kept: 'Ticket conservati su questo dispositivo', note: 'Sola lettura: questi testi risalgono alla tua ultima visita.', keptAt: 'Conservato il', internal: 'Nota interna', closed: 'Chiuso', open: 'Aperto', back: 'Tutti i ticket conservati', none: 'Senza oggetto', by: 'Richiedente' },
    pt: { title: 'Sem ligação', help: 'O painel precisa da rede para mostrar os tickets. Verifica a tua ligação e tenta de novo.', retry: 'Tentar de novo', kept: 'Tickets guardados neste dispositivo', note: 'Só leitura: estes textos são da tua última visita.', keptAt: 'Guardado em', internal: 'Nota interna', closed: 'Fechado', open: 'Aberto', back: 'Todos os tickets guardados', none: 'Sem assunto', by: 'Requerente' },
  };
  const MAX_DAYS = 7;
  let lang = '';
  try { lang = localStorage.getItem('uiLang') || ''; } catch { /* storage unavailable */ }
  if (!TEXTS[lang]) lang = String(navigator.language || '').slice(0, 2).toLowerCase();
  if (!TEXTS[lang]) lang = 'en';
  const T = TEXTS[lang];

  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
  const when = d => { try { return new Date(d).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' }); } catch { return ''; } };

  document.documentElement.lang = lang;
  document.title = T.title;
  document.getElementById('title').textContent = T.title;
  document.getElementById('help').textContent = T.help;
  const retry = document.getElementById('retry');
  retry.textContent = T.retry;
  // The address asked for, unless this page was opened by its own
  const here = location.pathname;
  if (here !== '/offline.html') retry.href = here + location.search;

  // The public pages (member space, open form, help…) belong to someone else than the staff
  const STAFF = !/^\/(espace|formulaire|suivi|aide|login|invite|invitation|installation|validation|signature|solution|enquete|secret|confidentialite|reset-password|demo)(\/|$)/.test(here);
  if (!STAFF || !window.indexedDB) return;
  const box = document.getElementById('kept');

  function list(items) {
    box.replaceChildren(el('h2', T.kept), el('p', T.note));
    const ul = el('ul');
    for (const t of items) {
      const li = el('li'), b = el('button');
      b.type = 'button';
      b.append(el('strong', `#${t.id} · ${t.subject || T.none}`), el('span', [t.requester, t.space, t.closed ? T.closed : T.open].filter(Boolean).join(' · ')));
      b.addEventListener('click', () => show(t, items));
      li.append(b);
      ul.append(li);
    }
    box.append(ul);
  }

  function show(t, items) {
    const back = el('button', `← ${T.back}`, 'back'), h = el('h2', `#${t.id} · ${t.subject || T.none}`);
    back.type = 'button';
    back.addEventListener('click', () => { list(items); box.querySelector('button').focus(); });
    h.tabIndex = -1;
    box.replaceChildren(back, h, el('p', `${T.by} : ${t.requester} · ${t.closed ? T.closed : T.open} · ${T.keptAt} ${when(t.keptAt)}`));
    for (const m of t.messages) {
      const a = el('article', '', m.internal ? 'internal' : m.system ? 'system' : '');
      a.append(el('header', [m.who, when(m.at), m.internal ? T.internal : ''].filter(Boolean).join(' · ')), el('div', m.text));
      box.append(a);
    }
    h.focus();
  }

  const asked = indexedDB.open('datick-offline', 1);
  asked.onupgradeneeded = () => asked.result.createObjectStore('tickets', { keyPath: 'key' });
  asked.onsuccess = () => {
    const db = asked.result, all = db.transaction('tickets').objectStore('tickets').getAll();
    all.onsuccess = () => {
      db.close();
      const items = all.result.filter(t => Date.now() - t.keptAt < MAX_DAYS * 86400e3).sort((a, b) => b.keptAt - a.keptAt);
      if (!items.length) return;
      box.hidden = false;
      document.body.classList.add('has-kept');
      const wanted = /^\/tickets\/(\d+)$/.exec(here), hit = wanted && items.find(t => t.id === Number(wanted[1]));
      if (hit) show(hit, items); else list(items);
    };
  };
})();
