import { endNight } from './actions.js';
import { render } from './bus.js';
import { ctx, rt, ui } from './state.js';
import { ensureRange } from './sync.js';
import { openTilePicker } from './tiles.js';
import { addDays, buzz, haptic, todayKey } from './util.js';
import { hideBubble, showBubble, showMsg } from './views.js';

// Bevægelser: langt tryk på cirklen, tryk og træk på tidslinjen, træk ark ned og swipe mellem dage.
/* ---------- Langt tryk på den store knap: op for dagen ---------- */
// Tre zoner: tryk under 0,8 s registrerer som normalt (et søvnigt tryk med en baby på armen er ofte over ½ s).
// Slip mellem 0,8 og 1,5 s gør ingenting. Hold 1,5 s afslutter natten. Virker kun om morgenen (se morningWindow i stats.js).
// Et tryk på op til 1 sekund er et almindeligt tryk (også et langsomt, søvnigt tryk); hold i 1,8 sekund for op for dagen.
const PRESS_SHOW = 1000,
  PRESS_DONE = 1800;
let press = null;
function pressShow() {
  if (!press) return;
  const o = press.o,
    el = document.createElement('span'),
    d = o.clientWidth;
  el.className = 'press';
  el.innerHTML = '<b>Op for dagen…</b><small>Slip for at fortryde</small>';
  // Ringen tegnes i cirklens egne pixel, så den ligger præcis oven på den 9 px brede ring.
  const ns = 'http://www.w3.org/2000/svg',
    svg = document.createElementNS(ns, 'svg'),
    c = document.createElementNS(ns, 'circle');
  svg.setAttribute('class', 'pressring');
  svg.setAttribute('viewBox', `0 0 ${d} ${d}`);
  svg.setAttribute('aria-hidden', 'true');
  c.setAttribute('cx', d / 2);
  c.setAttribute('cy', d / 2);
  c.setAttribute('r', d / 2 - 4.5);
  c.setAttribute('pathLength', '100');
  svg.appendChild(c);
  o.append(el, svg);
  o.classList.add('pressing');
  buzz();
}
function pressEnd() {
  const p = press;
  if (!p) return;
  clearTimeout(p.t1);
  clearTimeout(p.t2);
  press = null;
  ui.holding = false;
  p.o.classList.remove('pressing');
  for (const el of p.o.querySelectorAll('.press, .pressring')) el.remove();
}
function pressDone() {
  if (!press) return;
  haptic('strong');
  rt.noClickUntil = Date.now() + 1500;
  pressEnd();
  endNight(false);
}
function pressRelease(cancelled) {
  if (!press) return;
  const held = Date.now() - press.t0;
  pressEnd();
  // Et kort tryk må IKKE tegne skærmen om her. Selve trykket (click) kommer lige efter, og iPhone leverer det
  // kun til den cirkel, fingeren ramte; tegnes den om nu, går trykket tabt uden besked. Trykket tegner selv
  // skærmen om bagefter. En afbrudt berøring (fx scroll) opdaterer skærmen lidt efter, når intet tryk kommer.
  if (cancelled) {
    setTimeout(() => render(), 400);
    return;
  }
  if (held >= PRESS_SHOW) {
    // Et halvt langt tryk gør ingenting, så det aldrig bliver til den forkerte registrering.
    rt.noClickUntil = Date.now() + 700;
    showMsg('Intet registreret. Et kort tryk registrerer en opvågning. Hold i knap 2 sekunder for op for dagen.');
    const h = document.querySelector('.holdhint');
    if (h) {
      h.classList.remove('flash');
      void h.offsetWidth;
      h.classList.add('flash');
    }
    render();
  }
}
document.addEventListener('pointerdown', e => {
  const o = e.target.closest && e.target.closest('.orb[data-long="1"]');
  if (!o || press) return;
  ui.holding = true;
  press = { o, t0: Date.now(), t1: setTimeout(pressShow, PRESS_SHOW), t2: setTimeout(pressDone, PRESS_DONE) };
});
document.addEventListener('pointerup', () => pressRelease(false), true);
document.addEventListener('pointercancel', () => pressRelease(true), true);
document.addEventListener(
  'pointerleave',
  e => {
    if (press && e.target === press.o) pressRelease(false);
  },
  true,
);
document.addEventListener('contextmenu', e => {
  if (e.target.closest && e.target.closest('.orb, .barbox.tap')) e.preventDefault();
});

/* ---------- Tidslinjen: tryk eller træk for at se, hvad der skete ---------- */
let barDrag = null;
document.addEventListener('pointerdown', e => {
  const box = e.target.closest && e.target.closest('.barbox.tap');
  if (!box) return;
  barDrag = box;
  try {
    box.setPointerCapture(e.pointerId);
  } catch {
    /* ikke understøttet */
  }
  showBubble(box, e.clientX, false);
});
document.addEventListener('pointermove', e => {
  if (barDrag) showBubble(barDrag, e.clientX, false);
});
function barRelease(e) {
  if (!barDrag) return;
  showBubble(barDrag, e.clientX || 0, true);
  barDrag = null;
}
document.addEventListener('pointerup', barRelease);
document.addEventListener('pointercancel', barRelease);
window.addEventListener('scroll', () => hideBubble(), { passive: true });

/* ---------- Swipe og træk ---------- */
// Træk et ark ned for at lukke det. Med en finger: fra håndtaget (hele den øverste strimmel) eller fra et
// hvilket som helst sted i arket, når det er rullet helt op (ellers ruller arket som normalt). Et langt træk
// eller et hurtigt svirp nedad lukker. Felter, hjulvælgeren og rækker, der kan swipes, er undtaget.
// Med mus: fra håndtaget eller arkets øverste kant.
let drag = null;
const DRAG_SKIP = 'input, select, textarea, .wheel, .swipe, .chiprow, .seg';
const sheetCard = t => t && t.closest && t.closest('.sheet:not([hidden]) > .card');
function dragMove(dy) {
  drag.dy = Math.max(0, dy);
  drag.card.style.transform = `translateY(${drag.dy}px)`;
}
function dragEnd() {
  if (!drag) return;
  const { card, dy, t0 } = drag,
    fast = dy > 35 && dy / Math.max(1, Date.now() - t0) > 0.3; // hurtigt svirp nedad (mindst 35 px, 0,3 px/ms)
  drag = null;
  card.classList.remove('dragging');
  card.style.transform = '';
  if (dy > 90 || fast) {
    const back = card.parentElement.querySelector('.back');
    card.parentElement.dataset.dragY = Math.round(dy); // arket glider videre ned derfra, hvor fingeren slap
    if (back && back.dataset.act) back.click();
  }
}
document.addEventListener(
  'touchstart',
  e => {
    const card = sheetCard(e.target);
    if (!card || e.touches.length !== 1 || e.target.closest(DRAG_SKIP)) return;
    const onGrab = !!e.target.closest('.grab');
    drag = { card, y0: e.touches[0].clientY, dy: 0, t0: Date.now(), onGrab, live: false };
  },
  { passive: true },
);
document.addEventListener(
  'touchmove',
  e => {
    if (!drag || !drag.card) return;
    const dy = e.touches[0].clientY - drag.y0;
    if (!drag.live) {
      // Træk kun arket, når det går nedad og arket er rullet helt op (eller fingeren startede på håndtaget)
      if (dy <= 4 || (!drag.onGrab && drag.card.scrollTop > 0)) {
        if (dy < -4 || drag.card.scrollTop > 0) drag = null;
        return;
      }
      drag.live = true; // trækket måles fra der, hvor fingeren startede
      drag.card.classList.add('dragging');
    }
    e.preventDefault(); // arket følger fingeren i stedet for at rulle
    dragMove(e.touches[0].clientY - drag.y0);
  },
  { passive: false },
);
document.addEventListener('touchend', () => drag && (drag.live ? dragEnd() : (drag = null)));
document.addEventListener('touchcancel', () => drag && (drag.live ? dragEnd() : (drag = null)));
document.addEventListener('pointerdown', e => {
  if (e.pointerType === 'touch') return;
  const card = sheetCard(e.target);
  if (!card || e.target.closest(DRAG_SKIP)) return;
  if (!e.target.closest('.grab') && e.clientY - card.getBoundingClientRect().top > 44) return;
  drag = { card, y0: e.clientY, dy: 0, t0: Date.now(), live: true };
  card.classList.add('dragging');
});
document.addEventListener('pointermove', e => {
  if (drag && drag.live && e.pointerType !== 'touch') dragMove(e.clientY - drag.y0);
});
document.addEventListener('pointerup', e => e.pointerType !== 'touch' && dragEnd());
document.addEventListener('pointercancel', e => e.pointerType !== 'touch' && dragEnd());

// Swipe mellem dage i dagsvisningen. Ikke på tidslinjen (den har sit eget træk) eller i felter.
let swipe = null;
document.addEventListener('pointerdown', e => {
  if (ui.tab !== 'days' || !ui.dayKey || !document.getElementById('sheet').hidden) return;
  if (e.target.closest && e.target.closest('.barbox.tap, .swipe, input, textarea, select, .tabs')) return;
  swipe = { x: e.clientX, y: e.clientY, t: Date.now() };
});
document.addEventListener('pointerup', e => {
  if (!swipe) return;
  const dx = e.clientX - swipe.x,
    dy = e.clientY - swipe.y,
    fast = Date.now() - swipe.t < 800;
  swipe = null;
  if (!fast || Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) / 2) return;
  const n = addDays(ui.dayKey, dx < 0 ? 1 : -1);
  if (n > todayKey()) return;
  rt.noClickAll = Date.now() + 400; // det tryk, der afslutter en swipe, er ikke et tryk
  ui.dayKey = n;
  ensureRange(n);
  window.scrollTo(0, 0);
  render(true);
});

/* ---------- Swipe på en række: vis skraldespanden ---------- */
// Swipe mod venstre på en lur, opvågning eller amning skubber rækken til side, så en rød
// skraldespand kommer frem. Først et tryk på skraldespanden sletter (og kan fortrydes).
// Et tryk andre steder eller en swipe tilbage lukker rækken igen. Kun én række er åben ad gangen.
const OPEN_X = -76,
  AUTO_CLOSE = 6000;
let row = null,
  openRow = null,
  closeTimer = null;
export function closeSwipeRows() {
  clearTimeout(closeTimer);
  if (openRow) openRow.classList.remove('open');
  openRow = null;
  ui.holding = false; // skærmen må opdatere igen
}
function openSwipeRow(el) {
  if (openRow && openRow !== el) openRow.classList.remove('open');
  el.classList.add('open');
  openRow = el;
  ui.holding = true; // skærmen opdateres ikke, mens rækken er åben, så den ikke lukker af sig selv
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => {
    closeSwipeRows();
    render();
  }, AUTO_CLOSE);
}
document.addEventListener('pointerdown', e => {
  const fg = e.target.closest && e.target.closest('.swipe .swipe-fg');
  if (!fg) return;
  row = { el: fg.parentElement, fg, x0: e.clientX, y0: e.clientY, dx: 0, active: false };
});
document.addEventListener('pointermove', e => {
  if (!row) return;
  const dx = e.clientX - row.x0,
    dy = e.clientY - row.y0;
  if (!row.active) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
      row = null; // lodret rulning
      return;
    }
    if (Math.abs(dx) < 10) return;
    row.active = true;
    row.el.classList.add('dragging');
    if (openRow && openRow !== row.el) closeSwipeRows();
  }
  const base = row.el.classList.contains('open') ? OPEN_X : 0;
  row.dx = Math.max(OPEN_X - 20, Math.min(0, base + dx));
  row.fg.style.transform = `translateX(${row.dx}px)`;
});
function rowRelease() {
  if (!row) return;
  const r = row;
  row = null;
  if (!r.active) return;
  r.el.classList.remove('dragging');
  r.fg.style.transform = '';
  rt.noClickAll = Date.now() + 400; // afslutningen af en swipe er ikke et tryk
  if (r.dx < OPEN_X / 2) openSwipeRow(r.el);
  else if (openRow === r.el) {
    closeSwipeRows();
    render();
  }
}
document.addEventListener('pointerup', rowRelease);
document.addEventListener('pointercancel', rowRelease);
// Et tryk uden for skraldespanden lukker en åben række (og tæller ikke som tryk på rækken).
document.addEventListener(
  'click',
  e => {
    // Et klik lige efter en swipe (fx med mus) er afslutningen af swipet og må ikke lukke rækken igen.
    if (Date.now() < (rt.noClickAll || 0)) {
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    if (!openRow || (e.target.closest && e.target.closest('.swipe.open .swipe-del'))) return;
    const inside = openRow.contains(e.target);
    closeSwipeRows();
    render();
    if (inside) {
      e.stopPropagation();
      e.preventDefault();
    }
  },
  true,
);

/* ---------- Langt tryk på et felt under tidslinjen: vælg tal ---------- */
// Holdes et felt i ca. ½ sekund, åbnes valget. Kun det klik, der kommer, når fingeren slippes,
// ignoreres, så man straks kan vælge et tal i arket.
let tileHold = null;
document.addEventListener('pointerdown', e => {
  const b = e.target.closest && e.target.closest('.tilebtn');
  if (!b) return;
  const hold = { x0: e.clientX, y0: e.clientY, fired: false };
  hold.t = setTimeout(() => {
    hold.fired = true;
    const night = ctx().all.some(s => s.type === 'night' && s.end == null);
    openTilePicker(+b.dataset.i, night ? 'n' : 'd');
  }, 550);
  tileHold = hold;
});
document.addEventListener('pointermove', e => {
  if (tileHold && !tileHold.fired && Math.hypot(e.clientX - tileHold.x0, e.clientY - tileHold.y0) > 10) {
    clearTimeout(tileHold.t);
    tileHold = null;
  }
});
function tileRelease() {
  if (!tileHold) return;
  clearTimeout(tileHold.t);
  if (tileHold.fired) rt.noClickAll = Date.now() + 350; // slip efter et langt tryk er ikke et tryk
  tileHold = null;
}
document.addEventListener('pointerup', tileRelease);
document.addEventListener('pointercancel', tileRelease);
