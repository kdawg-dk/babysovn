import { countedEpisodes, feedSummary, isQuietSelf, openWaking, selfCalm, sessSleep, sleepingWakings, wakeBefore, wakeEpisodes } from './model.js';
import { ui } from './state.js';
import { esc, fmtDur, fmtTime, wakeDurHtml } from './util.js';

// Fælles lister til Nu-fanen og Dage-fanen: foldbare grupper, nattekort med opvågninger og lurlinjer.
// Symboler: › = åbn og ret, ▾/▴ = fold ud/sammen.

const LS_OPEN = 'babysovn:open';

// Grupper (Nat/Lure) huskes mellem opstarter; nattekort huskes kun, mens appen er åben.
export function isOpen(key, def) {
  if (key in ui.open) return ui.open[key];
  if (key.startsWith('g:')) {
    try {
      const o = JSON.parse(localStorage.getItem(LS_OPEN) || '{}');
      if (key in o) return o[key];
    } catch {
      /* ingen lagring */
    }
  }
  return def;
}
export function toggleOpen(key, def) {
  ui.open[key] = !isOpen(key, def);
  if (key.startsWith('g:')) {
    try {
      const o = JSON.parse(localStorage.getItem(LS_OPEN) || '{}');
      o[key] = ui.open[key];
      localStorage.setItem(LS_OPEN, JSON.stringify(o));
    } catch {
      /* ingen lagring */
    }
  }
}

export function group(key, title, meta, body, def = true) {
  const open = isOpen(key, def);
  return `<div class="grp-box"><button class="grp-h" data-act="fold" data-v="${key}" data-def="${def}" aria-expanded="${open}">
    <span>${title}${meta ? ` <span class="grp-m">· ${meta}</span>` : ''}</span><span class="chev">${open ? '▴' : '▾'}</span></button>
    ${open ? `<div class="list${ui.justOpened === key ? ' opening' : ''}">${body}</div>` : ''}</div>`;
}

const edit = s => `data-act="edit" data-k="${s.dayKey}" data-id="${s.id}"`;

// Swipe mod venstre på en række viser en skraldespand. Først et tryk på den sletter (kan fortrydes).
const TRASH =
  '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';
function swipeRow(row, attrs, kind, label) {
  return `<div class="swipe ${kind}"><button class="swipe-del" data-act="swDel" ${attrs} aria-label="Slet ${label}" tabindex="-1">${TRASH}</button><div class="swipe-fg">${row}</div></div>`;
}
// Stiplet knap nederst i en liste, som "+ Tilføj opvågning".
export function addButton(act, k, label) {
  return `<button class="addw" data-act="${act}" data-k="${k}"><b>+</b> ${label}</button>`;
}
export function napRow(s, c) {
  const span = fmtTime(s.start) + '–' + (s.end != null ? fmtTime(s.end) : 'nu');
  const wb = wakeBefore(s, c.all);
  const row = `<button class="item" ${edit(s)}><span class="dot nap"></span><span class="main"><span class="t">Lur ${span}</span>
    <span class="d d-block">${fmtDur(sessSleep(s, c.now, c.settings))} søvn${wb != null ? ' · efter ' + fmtDur(wb) + ' vågen' : ''}</span></span><span class="chev" aria-hidden="true">›</span></button>`;
  return swipeRow(row, `data-k="${s.dayKey}" data-id="${s.id}"`, 'nap', 'lur');
}

export function feedLine(fs) {
  if (!fs.n) return '';
  const parts = [`${fs.n} amning${fs.n === 1 ? '' : 'er'}`];
  if (fs.typical != null) parts.push(`typisk hver ${fmtDur(fs.typical)}`);
  if (fs.longest != null && fs.gaps.length > 1) parts.push(`længste pause ${fmtDur(fs.longest)}`);
  return parts.join(' · ');
}

// Et nattekort. Hovedlinjen (›) åbner natten; linjen under folder opvågningerne ud.
export function nightCard(s, c, label) {
  const span = (label || '') + fmtTime(s.start) + '–' + (s.end != null ? fmtTime(s.end) : 'nu');
  const ws = (s.wakings || []).slice().sort((a, b) => a.start - b.start);
  const wb = wakeBefore(s, c.all);
  const fs = feedSummary(s);
  const key = 'n:' + s.id,
    open = isOpen(key, false);
  // Foldelinjen samler antal; intervallerne står øverst i den udfoldede liste.
  const eps = wakeEpisodes(ws, c.settings),
    nw = countedEpisodes(ws, c.settings).length, // samlede opvågninger (uden stille, der faldt selv til ro)
    sc = selfCalm(ws); // faldt selv til ro
  // Registreringer, der hører til samme opvågning (fx opvågning lige efter en amning), står tæt,
  // så deres bjælker går over i hinanden.
  const joined = new Set(eps.flatMap(e => e.slice(1))),
    jfirst = new Set(eps.filter(e => e.length > 1).flatMap(e => e.slice(0, -1)));
  const foldText = nw
    ? `${nw} opvågning${nw === 1 ? '' : 'er'}${sc.self ? ` · ${sc.self} selv til ro` : ''}${fs.n ? ` · ${fs.n} amning${fs.n === 1 ? '' : 'er'}` : ''}`
    : 'Ingen opvågninger';
  const gapLine = fs.gaps.length
    ? `<p class="wsum">${[fs.typical != null ? `Amning typisk hver ${fmtDur(fs.typical)}` : '', fs.gaps.length > 1 ? `længste pause ${fmtDur(fs.longest)}` : ''].filter(Boolean).join(' · ')}</p>`
    : '';
  let body = '';
  if (open) {
    const fm = new Map(fs.list.map(f => [f.start, f]));
    const cur = openWaking(s),
      asleep = sleepingWakings(ws, c.settings, c.now); // opvågninger, der tæller som søvn
    body = `<div class="wlist${ui.justOpened === key ? ' opening' : ''}">${gapLine}${ws
      .map(w => {
        const f = fm.get(w.start),
          isOpenW = cur && cur.start === w.start;
        const dur = (w.end ?? c.now) - w.start;
        const sub = f
          ? f.since != null
            ? `${fmtDur(f.since)} efter forrige`
            : `${fmtDur(f.fromBed)} efter puttetid`
          : '';
        // Opvågninger, der tæller som søvn (kortere end grænsen), er nedtonede
        const awake = !isOpenW && !asleep.has(w); // tæller som vågentid
        const row = `<button class="wrow${w.feed ? ' f' : isQuietSelf(w, c.settings) ? ' s' : ''}${joined.has(w) ? ' joined' : ''}${jfirst.has(w) ? ' jfirst' : ''}${isOpenW ? ' open' : ''}" data-act="wEdit" data-k="${s.dayKey}" data-id="${s.id}" data-ws="${w.start}">
          <span class="tm">${fmtTime(w.start)}–${w.end != null ? fmtTime(w.end) : 'nu'}</span>
          <span class="l">${isOpenW ? 'Vågen nu' : w.feed ? 'Amning' : 'Opvågning'} · ${isOpenW ? fmtDur(dur) : wakeDurHtml(dur, awake)}${w.self && !isOpenW ? ' <span class="selfc">· faldt selv til ro</span>' : ''}${sub ? `<small>${sub}</small>` : ''}</span>
          <span class="chev" aria-hidden="true">›</span></button>`;
        return swipeRow(
          row,
          `data-k="${s.dayKey}" data-id="${s.id}" data-ws="${w.start}"`,
          'wake',
          w.feed ? 'amning' : 'opvågning',
        );
      })
      .join(
        '',
      )}<button class="addw" data-act="wNew" data-k="${s.dayKey}" data-id="${s.id}"><b>+</b> Tilføj opvågning</button></div>`;
  }
  return `<div class="ncard">
    <button class="item flat" ${edit(s)}><span class="dot night"></span><span class="main"><span class="t">Nattesøvn ${esc(span)}${s.excluded ? ' <span class="extag">udeladt</span>' : ''}</span>
      <span class="d d-block">${fmtDur(sessSleep(s, c.now, c.settings))} søvn${wb != null ? ' · efter ' + fmtDur(wb) + ' vågen' : ''}</span></span><span class="chev" aria-hidden="true">›</span></button>
    <button class="foldline${fs.n ? ' feed' : ''}" data-act="fold" data-v="${key}" data-def="false" aria-expanded="${open}"><span>${foldText}</span><span class="chev">${open ? '▴' : '▾'}</span></button>
    ${body}</div>`;
}
