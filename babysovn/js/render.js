import { syncBack } from './back.js';
import { setRenderer } from './bus.js';
import { renderDay, renderDays } from './screen-days.js';
import { renderInsights } from './screen-insights.js';
import { renderNow } from './screen-now.js';
import { renderSettings } from './screen-settings.js';
import { renderGate } from './screen-start.js';
import { S, ui } from './state.js';

// Tegner den aktuelle skærm. Resten af appen beder om en ny tegning via render() i bus.js,
// så ingen moduler behøver at kende skærmene (det undgår kredsløb mellem modulerne).
let pendingRender = false,
  lastScreen = null;
const view = document.getElementById('view');
function paint(force) {
  if (ui.holding) {
    pendingRender = true;
    return;
  }
  const a = document.activeElement;
  if (!force && a && view.contains(a) && a.matches('input,textarea,select')) {
    pendingRender = true;
    return;
  }
  pendingRender = false;
  if (S.phase !== 'ready') {
    document.body.classList.add('onboarding');
    view.innerHTML = renderGate();
    return;
  }
  document.body.classList.remove('onboarding');
  document.querySelectorAll('.tabs button').forEach(b => {
    if (b.dataset.v === ui.tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  const fn = {
    now: renderNow,
    days: ui.dayKey ? renderDay : renderDays,
    insights: renderInsights,
    settings: renderSettings,
  }[ui.tab];
  view.innerHTML = fn();
  // Ny skærm (fane eller dag): indholdet glider roligt frem
  const scr = ui.tab + (ui.tab === 'days' ? ':' + (ui.dayKey || '') : '');
  if (lastScreen != null && scr !== lastScreen) {
    view.classList.remove('enter');
    void view.offsetWidth;
    view.classList.add('enter');
  }
  lastScreen = scr;
  syncBack();
  if (ui.tab === 'now') fitOrbText();
}
// Teksten i den store knap skal holde sig inden for den runde inderkant. Er der meget tekst
// (fx vågen om natten med amning) på en smal skærm, gøres skriften lidt mindre, til den passer.
function fitOrbText() {
  const o = view.querySelector('.orb');
  if (!o || orbOverflow(o) <= 0) return; // passer allerede: ingen ændring
  for (let k = 1; k <= 6; k++) {
    o.style.setProperty('--ofs', (1 - k * 0.04).toFixed(2));
    if (orbOverflow(o) <= 0) return;
  }
}
// Hvor langt (i px) tekstlinjerne i knappen når ud over den runde inderkant (ringen + 4 px luft).
function orbOverflow(o) {
  const r = o.getBoundingClientRect();
  if (!r.width) return 0;
  const cx = r.left + r.width / 2,
    cy = r.top + r.height / 2,
    R = r.width / 2 - 9 - 4;
  let worst = 0;
  for (const sp of o.querySelectorAll(':scope > span')) {
    const rg = document.createRange();
    rg.selectNodeContents(sp);
    for (const b of rg.getClientRects())
      for (const [x, y] of [
        [b.left, b.top],
        [b.right, b.top],
        [b.left, b.bottom],
        [b.right, b.bottom],
      ])
        worst = Math.max(worst, Math.hypot(x - cx, y - cy) - R);
  }
  return worst;
}
document.addEventListener('focusout', () =>
  setTimeout(() => {
    if (pendingRender) paint();
  }, 50),
);

setRenderer(paint);
