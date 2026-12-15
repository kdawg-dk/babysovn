// Fælles visninger: søvnbåndet, forklaringen, ark, beskeder og knapper, der bruges af flere faner.
import { adjValue } from './adjust.js';
import { isQuietSelf, sessSleep, sleepingWakings, sleepIntervals } from './model.js';
import { LS_THEME, S, ctx, findSession, inNight, rt } from './state.js';
import { overlapping } from './stats.js';
import { cap, dayEnd, dayStart, esc, fmtDur, fmtTime, MIN, wallMin } from './util.js';

let toastTimer = null;
/* ---------- Tema ---------- */
export function themePref() {
  try {
    return localStorage.getItem(LS_THEME) || 'nightauto';
  } catch {
    return 'nightauto';
  }
}
export function applyTheme() {
  const p = themePref(),
    r = document.documentElement;
  if (p === 'light' || p === 'dark') r.dataset.theme = p;
  else if (p === 'system') delete r.dataset.theme;
  else r.dataset.theme = inNight(Date.now()) ? 'dark' : 'light';
  const dark = r.dataset.theme === 'dark' || (!r.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = dark ? '#132119' : '#F1F4F1';
}
export function showToast(text) {
  const t = document.getElementById('toast');
  const v = adjValue();
  document.getElementById('toastMsg').textContent = text || (rt.lastAdj ? rt.lastAdj.label + ' ' + fmtTime(v) : '');
  const hasAdj = !text && rt.lastAdj && v != null;
  const wk =
    rt.lastAdj && rt.lastAdj.f === 'wend'
      ? ((findSession(rt.lastAdj.k, rt.lastAdj.id) || {}).wakings || []).find(w => w.start === rt.lastAdj.ws)
      : null;
  // Efter et tryk har beskeden altid "−5 min" og "Ret". Amning sættes under "Ret" (eller med knappen under cirklen).
  document.getElementById('tMinus').hidden = !hasAdj;
  document.getElementById('tEdit').hidden = !hasAdj;
  if (wk && wk.feed && !text) document.getElementById('toastMsg').textContent += ' · amning';
  t.querySelector('[data-act="tUndo"]').hidden = !rt.undoState;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 9000);
}
export function hideToast() {
  document.getElementById('toast').hidden = true;
}
export function showMsg(msg) {
  rt.undoState = null;
  const t = document.getElementById('toast');
  document.getElementById('toastMsg').textContent = msg;
  document.getElementById('tMinus').hidden = true;
  document.getElementById('tEdit').hidden = true;
  t.querySelector('[data-act="tUndo"]').hidden = true;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 5000);
}
/* ---------- Grafik ---------- */
export function barSVG(k, c, h) {
  const now = c.now;
  h = h || 28;
  const ds = dayStart(k),
    de = dayEnd(k),
    W = 1440;
  const X = t => ((wallMin(t, k) / 1440) * W).toFixed(1); // klokkeslæt, også på dage med 23 eller 25 timer
  let r = `<svg class="bar" viewBox="0 0 ${W} ${h}" preserveAspectRatio="none" aria-hidden="true"><rect class="b-bg" x="0" y="0" width="${W}" height="${h}"/>`;
  for (const g of [360, 720, 1080]) r += `<rect class="b-grid" x="${g - 1.5}" y="0" width="3" height="${h}"/>`;
  for (const s of overlapping(c, ds, de)) {
    const e = s.end ?? now;
    const cls = s.type === 'nap' ? 'b-nap' : 'b-night';
    for (const [a0, b0] of sleepIntervals(s, now, c.settings)) {
      const a = Math.max(a0, ds),
        b = Math.min(b0, de);
      if (b > a)
        r += `<rect class="${cls}" x="${X(a)}" y="0" width="${Math.max(2, ((wallMin(b, k) - wallMin(a, k)) / 1440) * W).toFixed(1)}" height="${h}"/>`;
    }
    const asleep = sleepingWakings(s.wakings || [], c.settings, now);
    for (const w of s.wakings || []) {
      const a = Math.max(w.start, ds),
        b = Math.min(w.end ?? Math.min(now, e), de);
      if (!(b >= a && a < de && b > ds)) continue;
      // Opvågninger der tæller som søvn: en tynd streg inde i søvnen i stedet for et hul.
      if (asleep.has(w))
        r += `<rect class="${w.feed ? 'b-tick-f' : isQuietSelf(w, c.settings) ? 'b-tick-s' : 'b-tick'}" x="${(+X(a) - 1.5).toFixed(1)}" y="0" width="3" height="${h}"/>`;
      else
        r += `<rect class="b-wk" x="${X(a)}" y="${(h * 0.3).toFixed(1)}" width="${Math.max(6, ((wallMin(b, k) - wallMin(a, k)) / 1440) * W).toFixed(1)}" height="${(h * 0.4).toFixed(1)}"/>`;
    }
  }
  if (now > ds && now < de)
    r += `<rect class="b-future" x="${X(now)}" y="0" width="${(((1440 - wallMin(now, k)) / 1440) * W).toFixed(1)}" height="${h}"/><rect class="b-now" x="${(+X(now) - 2).toFixed(1)}" y="0" width="4" height="${h}"/>`;
  return r + '</svg>';
}
export const AXIS =
  '<div class="axis"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>';
// Forklaring til søvnbåndet: de seks slags ting, båndet tegner, med samme former (blok, smal bjælke, streg).
export const LEGEND =
  '<div class="legend"><span><i class="sw-night"></i>Nattesøvn</span><span><i class="sw-nap"></i>Lur</span>' +
  '<span><i class="sw-wkbar"></i>Vågen</span><span><i class="sw-tick"></i>Kort opvågning</span><span><i class="sw-self"></i>Selv til ro</span><span><i class="sw-feed"></i>Amning</span></div>';
export function syncPill() {
  if (!S.online) return '<span class="syncpill off"><i></i>Offline – gemmes og synkroniseres senere</span>';
  if (S.pendingSync || S.fromCache) return '<span class="syncpill wait"><i></i>Synkroniserer…</span>';
  return '<span class="syncpill"><i></i>Synkroniseret</span>';
}
// De samme tre tal på Nu-fanen og på den enkelte dag.
// Forklaring af, hvordan korte opvågninger og amning tæller.
export function sleepRuleText(set = S.settings) {
  const m = +(set.microWake ?? 15),
    f = set.feedAsSleep !== false;
  if (!m && !f) return 'Alle opvågninger om natten tæller som vågentid.';
  const parts = [];
  if (m) parts.push(`korte opvågninger på op til ${m} min`);
  if (f) parts.push('amning om natten');
  return cap(parts.join(' og ')) + ' tæller som søvn.';
}
export const sheet = document.getElementById('sheet');
// Tilgængelighed for alle ark: arket er en modal dialog (aria-modal), fokus flyttes til arkets overskrift, når det
// åbnes (så en skærmlæser starter dér), og tilbage til knappen, der åbnede det, når det lukkes. Et felt, som arket
// selv giver fokus (fx noten), får lov at beholde det.
let sheetOpener = null;
function sheetA11y() {
  const card = sheet.querySelector('[role="dialog"]');
  if (card) {
    card.setAttribute('aria-modal', 'true');
    // Et ark uden knapper eller felter (fx "Hvorfor?") skal stadig kunne rulles med tastaturet
    if (!card.querySelector('button, a[href], input, select, textarea, [tabindex="0"]')) card.setAttribute('tabindex', '0');
  }
  setTimeout(() => {
    if (sheet.hidden || sheet.contains(document.activeElement)) return;
    const h = sheet.querySelector('[role="dialog"] h2, [role="dialog"] h1');
    if (!h) return;
    h.setAttribute('tabindex', '-1');
    h.focus({ preventScroll: true });
  }, 0);
}
new MutationObserver(muts => {
  const toggled = muts.some(m => m.type === 'attributes');
  if (toggled && sheet.hidden) {
    const o = sheetOpener;
    sheetOpener = null;
    if (o && o.isConnected && !sheet.contains(o)) o.focus({ preventScroll: true });
    return;
  }
  if (sheet.hidden) return;
  if (toggled && !sheet.contains(document.activeElement)) sheetOpener = document.activeElement;
  sheetA11y();
}).observe(sheet, { attributes: true, attributeFilter: ['hidden'], childList: true });

/* ---------- Boble ved tryk på tidslinjen ---------- */
// Finder det, der ligger på tidspunktet t på dagen k: opvågning, søvn eller vågentid.
// Hvad der skete på tidspunktet t på dagen k: en opvågning, en søvnperiode eller vågentid.
// Opvågninger findes med lidt spillerum, fordi korte opvågninger kun er en tynd streg på tidslinjen.
function wakingNear(list, t, now) {
  const snap = 10 * MIN;
  let best = null;
  for (const s of list)
    for (const w of s.wakings || []) {
      const e = w.end ?? now,
        d = t < w.start ? w.start - t : t > e ? t - e : 0;
      if (d <= snap && (!best || d < best.d)) best = { d, s, w };
    }
  if (!best) return null;
  const { s, w } = best;
  return {
    label: `${w.feed ? 'Amning' : 'Opvågning'} ${fmtTime(w.start)}–${w.end != null ? fmtTime(w.end) : 'nu'}`,
    dur: fmtDur((w.end ?? now) - w.start),
    act: { act: 'wEdit', k: s.dayKey, id: s.id, ws: w.start },
  };
}
function sessionAt(list, t, c) {
  const s = list.find(x => x.start <= t && t < (x.end ?? c.now));
  if (!s) return null;
  return {
    label: `${s.type === 'nap' ? 'Lur' : 'Nattesøvn'} ${fmtTime(s.start)}–${s.end != null ? fmtTime(s.end) : 'nu'}`,
    dur: fmtDur(sessSleep(s, c.now, c.settings)) + (s.type === 'night' ? ' søvn' : ''),
    act: { act: 'edit', k: s.dayKey, id: s.id },
  };
}
function awakeAround(t, c) {
  let prev = null,
    next = null;
  for (const x of c.all) {
    if (x.end != null && x.end <= t && (!prev || x.end > prev.end)) prev = x;
    if (x.start > t && (!next || x.start < next.start)) next = x;
  }
  if (!prev && !next) return { label: 'Ingen registrering', dur: '', act: null };
  const b = next ? next.start : c.now;
  if (!prev) return { label: `Vågen indtil ${fmtTime(b)}`, dur: '', act: null };
  return { label: `Vågen ${fmtTime(prev.end)}–${next ? fmtTime(b) : 'nu'}`, dur: fmtDur(b - prev.end), act: null };
}
function describeAt(k, t, c) {
  if (t > c.now) return null;
  const list = overlapping(c, dayStart(k), dayEnd(k));
  return wakingNear(list, t, c.now) || sessionAt(list, t, c) || awakeAround(t, c);
}
let bubTimer = null;
export function hideBubble() {
  clearTimeout(bubTimer);
  const b = document.getElementById('bub'),
    p = document.getElementById('bubPtr');
  if (b) b.hidden = true;
  if (p) p.hidden = true;
  document.querySelectorAll('.barcur').forEach(x => x.remove());
}
// Viser boblen over bjælken (aldrig ind over den), ved tidspunktet under fingeren.
export function showBubble(box, clientX, linger) {
  const k = box.dataset.bar,
    r = box.getBoundingClientRect();
  if (!r.width) return;
  const x = Math.max(r.left, Math.min(r.right, clientX));
  const t = dayStart(k) + ((x - r.left) / r.width) * (dayEnd(k) - dayStart(k));
  const info = describeAt(k, t, ctx());
  const b = document.getElementById('bub'),
    p = document.getElementById('bubPtr');
  let cur = box.querySelector('.barcur');
  if (!cur) {
    cur = document.createElement('span');
    cur.className = 'barcur';
    box.appendChild(cur);
  }
  cur.style.left = `${x - r.left - 1}px`;
  if (!info) {
    b.hidden = true;
    p.hidden = true;
    return;
  }
  b.innerHTML = `${esc(info.label)}${info.dur ? ` · ${esc(info.dur)}` : ''}${info.act ? '<small>›</small>' : ''}`;
  for (const f of ['act', 'k', 'id', 'ws']) delete b.dataset[f];
  if (info.act) for (const [f, v] of Object.entries(info.act)) b.dataset[f] = String(v);
  b.hidden = false;
  p.hidden = false;
  const bw = b.offsetWidth,
    bh = b.offsetHeight;
  const left = Math.max(8, Math.min(window.innerWidth - bw - 8, x - bw / 2));
  b.style.left = `${left}px`;
  b.style.top = `${r.top - bh - 12}px`;
  p.style.left = `${x - 7}px`;
  p.style.top = `${r.top - 12}px`;
  clearTimeout(bubTimer);
  if (linger) bubTimer = setTimeout(hideBubble, 3500);
}
