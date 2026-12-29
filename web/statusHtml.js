// The public status page in HTML (v7; apart since v23.3: the team reads it before it is online), from
// utils/statusPage.js publicView. It reads without JavaScript, in the languages of Datick.
const { escapeHtml } = require('../utils/emailFormat');
const { whenIn } = require('../utils/statusNotices');
// Readable on the page and under white text (4.5:1, WCAG 1.4.3); the dark theme has its own, for the text alone
const COLORS = { operational: '#15803d', degraded: '#a16207', partial_outage: '#c2410c', major_outage: '#dc2626', maintenance: '#2563eb' };
const DARK = { operational: '#4ade80', degraded: '#facc15', partial_outage: '#fb923c', major_outage: '#f87171', maintenance: '#60a5fa' };
const stateVars = c => Object.entries(c).map(([k, v]) => `--${k}:${v}`).join(';');
const e = escapeHtml;

const TEXTS = require('../utils/locales/statusPage');
const LANGS = Object.keys(TEXTS);
const NAMES = { fr: 'Français', en: 'English', es: 'Español', de: 'Deutsch', it: 'Italiano', pt: 'Português' };
const say = lang => (key, v) => String(TEXTS[lang][key]).replace(/\{(?:n|pct)\}/, () => String(v ?? ''));
const fmtIn = lang => d => new Date(d).toLocaleString(TEXTS[lang].locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Paris' });

// v12 (ROADMAP 3.2): the state, the services touched and the published updates (texts of utils/i18n.js)
const trIn = lang => key => require('../utils/i18n').withLang(lang, () => require('../utils/i18n').t(key));
function incidentExtra(i, lang) {
  const tr = trIn(lang), fmt = fmtIn(lang);
  const state = i.state ? `<p class="small"><strong>${e(tr(`incident.state.${i.state}`))}</strong></p>` : '';
  const comps = i.components?.length ? `<p class="small muted">${e(tr('incident.status.components'))} : ${i.components.map(e).join(', ')}</p>` : '';
  const ups = i.updates?.length ? `<p class="small" style="margin-bottom:4px"><strong>${e(tr('incident.status.updates'))}</strong></p><ul class="ups">${i.updates.map(u => `<li><span class="small muted">${e(fmt(u.at))}${u.state ? ` · ${e(tr(`incident.state.${u.state}`))}` : ''}</span><br>${e(u.message).replace(/\n/g, '<br>')}</li>`).join('')}</ul>` : '';
  return state + comps + ups;
}

const style = banner => `<style>
:root{--bg:#f8fafc;--card:#fff;--ink:#0f172a;--muted:#64748b;--line:#e2e8f0;${stateVars(COLORS)}}
@media (prefers-color-scheme:dark){:root{--bg:#0b1020;--card:#121a2e;--ink:#e2e8f0;--muted:#94a3b8;--line:#1e293b;${stateVars(DARK)}}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:32px 16px}h1{font-size:24px;margin:0 0 16px}h2{font-size:17px;margin:28px 0 10px}h3,h4{font-size:15px;margin:0}h3.grp{margin:18px 0 6px;font-size:14px;color:var(--muted)}fieldset{border:0;padding:0;margin:0;width:100%}legend{padding:0;margin-bottom:4px}.picks{display:flex;flex-wrap:wrap;gap:2px 16px}.picks label{display:inline-flex;align-items:center;gap:8px;min-height:28px}h1,h2,h3,h4,p,label{overflow-wrap:anywhere}
.banner{padding:16px;border-radius:12px;color:#fff;font-weight:600;background:${banner}}
.comp,.inc,.sub{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin:10px 0}
.row{display:flex;justify-content:space-between;align-items:center;gap:8px}.muted{color:var(--muted)}.small{font-size:12px;font-weight:400}.open{color:var(--major_outage)}
.ups{margin:0;padding-left:18px}.ups li{margin:6px 0}
.bars{display:flex;gap:2px;margin:10px 0 4px}.bars span{flex:1;height:28px;border-radius:2px;background:#16a34a}.bars .warn{background:#ca8a04}.bars .bad{background:#dc2626}
form{display:flex;gap:8px;flex-wrap:wrap}input:not([type=checkbox]){flex:1;min-width:200px;padding:9px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink)}
button{padding:9px 14px;border:0;border-radius:8px;background:#4f46e5;color:#fff;font-weight:600;cursor:pointer}.langs{display:flex;gap:6px 12px;flex-wrap:wrap}.langs a{color:inherit}.notice{padding:10px 12px;border-radius:8px;background:#4f46e51a;margin:12px 0}
@media (forced-colors:active){button{border:1px solid ButtonBorder}.bars span{forced-color-adjust:none}.banner{border:1px solid}}
</style>`;
// The services someone follows; with one only, there is nothing to choose
const picks = (list, own, T) => (list.length > 1 ? `<fieldset><legend class="small"><strong>${e(T('follow'))}</strong></legend><div class="picks">${list.map(c => `<label><input type="checkbox" name="c" value="${c.id}"${own.includes(c.id) ? ' checked' : ''}> ${e(c.name)}</label>`).join('')}</div><p class="small muted" style="margin:2px 0 6px">${e(T('followHint'))}</p></fieldset>` : '');

// Reached by the link of an e-mail: what this subscriber follows
function choicePage(space, components, own, token, lang, saved) {
  const T = say(lang);
  return `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>${e(T('chooseTitle'))} — ${e(space.title)}</title>
${style(COLORS.maintenance)}</head>
<body><main>
<h1>${e(space.title)}</h1>
${saved ? `<p class="notice" role="status">${e(T('chosen'))}</p>` : ''}
<section class="sub"><h2 style="margin-top:0">${e(T('chooseTitle'))}</h2>
<p class="muted">${e(T('chooseText'))}</p>
<form method="post" action="/statut/${e(space.id)}/choix"><input type="hidden" name="t" value="${e(token)}"><input type="hidden" name="lang" value="${lang}">
${picks(components, own, T)}
<button type="submit">${e(T('chooseSave'))}</button></form></section>
<p><a href="/statut/${e(space.id)}?lang=${lang}" style="color:inherit">${e(T('backToPage'))}</a></p>
</main></body></html>`;
}

function page(space, view, lang, notice = '') {
  const T = say(lang), fmt = fmtIn(lang);
  const title = view.title || space.name;
  // Under the name of its group, in the order of the list; those without a group come first
  const groups = [];
  for (const c of view.components) { const g = groups.find(x => c.group && x.name === c.group); if (g) g.list.push(c); else groups.push({ name: c.group || '', list: [c] }); }
  groups.sort((a, b) => !!a.name - !!b.name);
  const comp = (c, H) => `
    <section class="comp">
      <div class="row"><${H}>${e(c.name)}</${H}><span class="state" style="color:var(--${c.status})">${e(T(`s_${c.status}`))}</span></div>
      ${c.description ? `<p class="muted">${e(c.description)}</p>` : ''}
      <div class="bars" role="img" aria-label="${e(T('bars', c.availability.pct))}">${c.availability.days.map(d => `<span title="${e(d.day)} : ${d.pct} %" class="${d.down ? (d.pct < 95 ? 'bad' : 'warn') : 'ok'}"></span>`).join('')}</div>
      <div class="row muted small"><span>${e(T('ago'))}</span><span>${e(T('uptime', c.availability.pct))}</span><span>${e(T('today'))}</span></div>
    </section>`;
  const comps = groups.map(g => (g.name ? `<h3 class="grp">${e(g.name)}</h3>${g.list.map(c => comp(c, 'h4')).join('')}` : comp(g.list[0], 'h3'))).join('');
  const inc = view.incidents.map(i => `
    <article class="inc">
      <h3>${e(i.title)} <span class="small ${i.resolvedAt ? 'muted' : 'open'}">${e(i.resolvedAt ? T('resolvedOn', fmt(i.resolvedAt)) : T('ongoing'))}</span></h3>
      <p class="small muted">${e(T('since', fmt(i.createdAt)))}</p>
      <p>${e(i.message).replace(/\n/g, '<br>')}</p>
      ${incidentExtra(i, lang)}
      ${i.resolvedAt && i.resolvedMessage ? `<p><strong>${e(T('resolution'))}</strong> ${e(i.resolvedMessage).replace(/\n/g, '<br>')}</p>` : ''}
    </article>`).join('');
  // v23.3: planned maintenances, their dates with the time zone
  const plan = m => `
    <article class="inc">
      <h4>${e(m.title)}${m.status === 'done' || m.status === 'cancelled' ? ` <span class="small muted">${e(m.status === 'done' ? T('endedOn', fmt(m.endsAt)) : T('cancelled'))}</span>` : ''}</h4>
      <p class="small"><strong>${e(whenIn(lang, m.startsAt))} → ${e(whenIn(lang, m.endsAt))}</strong></p>
      ${m.components.length ? `<p class="small muted">${e(T('touched', m.components.join(', ')))}</p>` : ''}
      ${m.message ? `<p>${e(m.message).replace(/\n/g, '<br>')}</p>` : ''}
      ${m.endMessage ? `<p>${e(m.endMessage).replace(/\n/g, '<br>')}</p>` : ''}
    </article>`;
  const plans = [['running', ['running']], ['upcoming', ['planned']], ['past', ['done', 'cancelled']]]
    .map(([k, states]) => [k, (view.maintenances || []).filter(m => states.includes(m.status)).slice(0, k === 'past' ? 10 : 50)]).filter(([, l]) => l.length)
    .map(([k, l]) => `<h3 class="grp">${e(T(k))}</h3>${l.map(plan).join('')}`).join('');
  return `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(title)} — ${e(T('pageTitle'))}</title><meta name="description" content="${e(T(`o_${view.status}`))}">
${style(COLORS[view.status])}</head>
<body><main>
<h1>${e(title)}</h1>
${notice ? `<p class="notice" role="status">${e(notice)}</p>` : ''}
<div class="banner" role="status">${e(T(`o_${view.status}`))}</div>
${comps ? `<h2>${e(T('services'))}</h2>${comps}` : ''}
${plans ? `<h2>${e(T('maintenances'))}</h2>${plans}` : ''}
<h2>${e(T('incidents'))}</h2>
${inc || `<p class="muted">${e(T('none'))}</p>`}
<section class="sub"><h2 style="margin-top:0">${e(T('subTitle'))}</h2>
<form method="post" action="/statut/${e(space.id)}/abonnement"><label for="email" class="muted small" style="width:100%">${e(T('subLabel'))}</label><input type="hidden" name="lang" value="${lang}">
<input id="email" name="email" type="email" required maxlength="254" autocomplete="email">${picks(view.components, [], T)}<button type="submit">${e(T('subButton'))}</button></form></section>
<p class="muted small">${e(T('updated', fmt(new Date())))}</p>
<nav class="small muted langs" aria-label="${e(T('language'))}">${LANGS.map(l => (l === lang ? `<strong aria-current="true" lang="${l}">${NAMES[l]}</strong>` : `<a href="/statut/${e(space.id)}?lang=${l}" hreflang="${l}" lang="${l}">${NAMES[l]}</a>`)).join(' ')}</nav>
</main></body></html>`;
}

module.exports = { TEXTS, LANGS, page, choicePage };
