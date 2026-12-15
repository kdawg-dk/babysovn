// Forslag til næste lur og puttetid (model K, testet mod jeres egne data 28. sep.–23. okt.).
//
// 1. Historik: de seneste 21 hele dage (udeladte og ufuldstændige dage tæller ikke). Nyere dage vejer mest
//    (halveringstid 3 dage). Lurstykker med under 30 min vågen imellem regnes som én lur (kun i beregningen).
//    Et antal lure, der ikke er set de seneste 10 dage, bruges ikke (fx når 3-lure-dagene er ophørt).
// 2. Planer: for hvert muligt antal lure lægges de næste lure efter jeres typiske vinduer og lurlængder for
//    samme antal lure og position. Efter en kort lur bliver næste vindue lidt kortere (aldrig under korteste).
//    Sidste vindue holdes inden for "mindst"–"højst"; ville puttetiden komme efter "senest", afkortes sidste lur.
// 3. Valg: den plan, hvor puttetiden lander tættest på "tilsigtet" (flyttet halvt for tidlig/sen opvågning),
//    med sidste vindue inden for rammerne og en fordel til jeres typiske antal lure.
// 4. Puttetid = midt imellem jeres typiske puttetid og den valgte plans puttetid (inden for rammerne).
//
// Med "Tilsigtet vågentid" (Indstillinger → Dagsrytme) sigtes i stedet efter den samlede vågentid i dag
// (fra op for dagen til putning minus lurenes søvn, som "Vågentid om dagen" i Indsigt):
// 2'. Forskellen mellem målet og planen med jeres typiske vinduer fordeles på de vågenvinduer, der er tilbage
//     (også sidste vindue før natten), i forhold til deres længde og inden for rammerne. Puttetiden er der,
//     hvor målet nås; ville den komme efter "senest", afkortes sidste lur (eller luren i gang).
// 3'. Valg: den plan, der kommer tættest på målet, med en fordel til jeres typiske antal lure og derefter
//     til en puttetid tæt på "tilsigtet".
// 4'. Ingen blanding med jeres typiske puttetid (den ville trække væk fra målet).
import { dayParts, MEASURES } from './metrics.js';
import { sessSleep } from './model.js';
import { periodKeys, qualify } from './stats.js';
import { dayStart, hm, keyOf, median, MIN, wallMin, wallMs } from './util.js';

// Vejledende vinduer og lurlængder (minutter), når der er under 3 dages historik.
const FC_GUIDE = {
  win: { 3: [120, 150, 150, 195], 2: [165, 210, 240], 1: [270, 330], 0: [600] },
  naps: { 3: [75, 75, 45], 2: [90, 80], 1: [120] },
};
const FC_MAX_NAPS = 3;
// Modellens faste værdier (valgt ud fra testen mod jeres data).
export const FC_TUNING = { days: 21, half: 3, staleDays: 10, mergeGap: 30, keepNaps: 30, cutCost: 5, wakeAdj: 0.5, blend: 0.5, shortAdj: 0.5, bedPull: 0.1 };

// Standardværdier for Dagsrytme (Indstillinger).
export const RHYTHM_DEF = { bedEarly: '19:00', bedTarget: '19:30', bedLate: '20:45', minWin: 120, maxWin: 240, minLast: 180, maxLast: 255, minNap: 30, awakeTarget: 0 };
function rhythm(settings) {
  const s = { ...RHYTHM_DEF, ...settings };
  const bedEarly = hm(s.bedEarly),
    bedLate = Math.max(bedEarly, hm(s.bedLate)),
    minLast = s.minLast;
  return {
    bedEarly,
    bedTarget: Math.min(bedLate, Math.max(bedEarly, hm(s.bedTarget))),
    bedLate,
    minWin: s.minWin,
    maxWin: Math.max(s.minWin, s.maxWin),
    minLast,
    maxLast: Math.max(minLast, s.maxLast),
    minNap: s.minNap,
    awakeTarget: +s.awakeTarget > 0 ? +s.awakeTarget : 0, // minutter; 0 = fra
  };
}
// Typisk samlet vågentid om dagen (median af de seneste 14 hele dage) i ms, eller null under 3 dage.
export function typicalAwake(c) {
  const v = qualify(periodKeys(14, c), c)
    .full.map(k => MEASURES.dayAwake.v(k, c))
    .filter(x => x != null && x > 0);
  return v.length >= 3 ? median(v) : null;
}

// Vægtet median (vægt = hvor meget dagen tæller).
function fcWmed(vals, wts) {
  const p = vals.map((v, i) => [v, wts[i]]).filter(x => x[0] != null && !isNaN(x[0])).sort((a, b) => a[0] - b[0]);
  if (!p.length) return null;
  const tot = p.reduce((s, x) => s + x[1], 0);
  let acc = 0;
  for (const [v, w] of p) if ((acc += w) >= tot / 2) return v;
  return p[p.length - 1][0];
}
// Lurstykker med under gap min vågen imellem lægges sammen til én lur (parts = antal stykker).
export function fcMerge(naps, gap) {
  const out = [];
  for (const n of [...naps].sort((a, b) => a.start - b.start)) {
    const p = out[out.length - 1];
    if (p && p.end != null && n.start - p.end < gap * MIN) {
      p.end = n.end;
      p.parts++;
    } else out.push({ start: n.start, end: n.end, parts: 1 });
  }
  return out;
}

// Jeres egne vinduer, lurlængder og puttetid fra historikken.
function fcHistory(c, tun) {
  const t0 = dayStart(keyOf(c.now)),
    days = [];
  for (const k of qualify(periodKeys(tun.days, c), c).full) {
    const p = dayParts(k, c);
    if (p.wake == null || p.bed == null) continue;
    const naps = fcMerge(p.naps.filter(n => n.end != null), tun.mergeGap),
      ds = dayStart(k),
      win = [];
    let t = p.wake;
    for (const n of naps) {
      win.push((n.start - t) / MIN);
      t = n.end;
    }
    win.push((p.bed - t) / MIN);
    days.push({ age: Math.round((t0 - ds) / 864e5), n: naps.length, wake: wallMin(p.wake, k), bed: wallMin(p.bed, k), win, lens: naps.map(n => (n.end - n.start) / MIN) });
  }
  // Antal lure, der ikke er set de seneste staleDays dage, bruges ikke
  const seen = new Set(days.filter(d => d.age <= tun.staleDays).map(d => d.n));
  let H = days.filter(d => seen.has(d.n));
  if (H.length < 3) H = days;
  const wt = H.map(d => Math.pow(0.5, d.age / tun.half));
  const enough = H.length >= 3;
  const same = n => {
    const i = H.map((d, j) => (d.n === n ? j : -1)).filter(j => j >= 0);
    return i.length >= 2 ? { d: i.map(j => H[j]), w: i.map(j => wt[j]) } : { d: H, w: wt };
  };
  const guideWin = (n, j) => (FC_GUIDE.win[n] || FC_GUIDE.win[2])[j] ?? 180;
  const guideLen = (n, j) => (FC_GUIDE.naps[n] || FC_GUIDE.naps[2])[j] ?? 45;
  return {
    days: H.length,
    win: (n, j) => (enough ? fcWmed(same(n).d.map(d => (j < d.n ? d.win[j] : null)), same(n).w) : null) ?? guideWin(n, j),
    lastWin: n => (enough ? fcWmed(same(n).d.map(d => d.win[d.win.length - 1]), same(n).w) : null) ?? guideWin(n, n),
    len: (n, j) => (enough ? fcWmed(same(n).d.map(d => d.lens[j] ?? null), same(n).w) : null) ?? guideLen(n, j),
    bedT: enough ? fcWmed(H.map(d => d.bed), wt) : null,
    wakeT: enough ? fcWmed(H.map(d => d.wake), wt) : null,
    nTyp: enough ? Math.round(fcWmed(H.map(d => d.n), wt)) : null,
  };
}

// Dagens udgangspunkt: op for dagen og lure indtil nu (null = intet forslag, fx før op for dagen eller om natten).
function fcToday(c, tun) {
  const k = keyOf(c.now),
    p = dayParts(k, c);
  if (p.wake == null || p.wake > c.now) return null;
  const on = c.all.find(s => s.end == null);
  if (on && on.type === 'night') return null;
  const naps = c.all.filter(s => s.type === 'nap' && s.start >= p.wake && s.start <= c.now);
  const done = fcMerge(naps.filter(s => s.end != null), tun.mergeGap);
  let cur = naps.find(s => s.end == null) || null;
  if (cur) cur = { start: cur.start };
  // En lur, der starter under 30 min efter forrige, er en fortsættelse af den
  if (cur && done.length && cur.start - done[done.length - 1].end < tun.mergeGap * MIN) cur = { start: done.pop().start };
  // Lurenes søvn indtil nu (minutter), som i "Vågentid om dagen": korte opvågninger i en lur tæller som søvn
  const slept = naps.reduce((t, s) => t + sessSleep(s, c.now, c.settings), 0) / MIN;
  return { k, wake: p.wake, done, cur, slept };
}
// Fordel diff (minutter) på vinduerne i forhold til deres længde, inden for [lo, hi] for hvert vindue.
export function fcSpread(w, lo, hi, diff) {
  const out = w.map((x, i) => Math.min(hi[i], Math.max(lo[i], x)));
  let rest = diff;
  for (let it = 0; it < 6 && Math.abs(rest) > 0.01; it++) {
    const free = out.map((x, i) => (rest > 0 ? x < hi[i] - 0.01 : x > lo[i] + 0.01));
    const base = out.reduce((t, x, i) => t + (free[i] ? x : 0), 0);
    if (base <= 0) break;
    let used = 0;
    out.forEach((x, i) => {
      if (!free[i]) return;
      const v = Math.min(hi[i], Math.max(lo[i], x + (rest * x) / base));
      used += v - x;
      out[i] = v;
    });
    rest -= used;
  }
  return out;
}

// Én plan med N lure i alt (tider i minutter efter midnat).
function fcPlan(N, d, st, h, c, tun) {
  const now = wallMin(c.now, d.k),
    k = d.done.length + (d.cur ? 1 : 0),
    last = d.done[d.done.length - 1],
    wake = wallMin(d.wake, d.k);
  let curEnd = null,
    cutMin = 0,
    t0;
  if (d.cur) {
    const cs = wallMin(d.cur.start, d.k);
    curEnd = Math.max(now + 5, cs + h.len(N, k - 1));
    t0 = curEnd;
  } else t0 = wallMin(last ? last.end : d.wake, d.k);
  // Jeres typiske vinduer (lo/hi = rammerne for hvert vindue)
  const w = [],
    lo = [],
    hi = [],
    lens = [];
  for (let j = k; j < N; j++) {
    let win = h.win(N, j);
    if (j === k && !d.cur && last) {
      // Efter en kort lur: næste vindue lidt kortere
      const ll = (last.end - last.start) / MIN,
        typ = h.len(N, k - 1);
      if (ll < typ - 15) win -= tun.shortAdj * Math.min(40, typ - ll);
    }
    let l = st.minWin;
    if (j === k && !d.cur) l = Math.max(l, now - t0 + 5); // vinduet er allerede i gang
    lo.push(l);
    hi.push(Math.max(l, st.maxWin));
    w.push(Math.min(hi[hi.length - 1], Math.max(l, win)));
    lens.push(h.len(N, j));
  }
  // Med tilsigtet vågentid: fordel forskellen til målet på de resterende vinduer (også sidste før natten)
  const goal = st.awakeTarget;
  const curLeft = curEnd != null ? curEnd - now : 0;
  const awakeBefore = t0 - wake - d.slept - curLeft; // vågen fra op for dagen til t0
  let wL = null,
    typW = null;
  if (goal) {
    const lastLo = N === k && !d.cur ? Math.max(st.minLast, now - t0 + 5) : st.minLast;
    const base = [...w, Math.min(st.maxLast, Math.max(lastLo, h.lastWin(N)))];
    typW = base.reduce((a, x) => a + x, 0);
    const all = fcSpread(base, [...lo, lastLo], [...hi, Math.max(lastLo, st.maxLast)], goal - awakeBefore - base.reduce((a, x) => a + x, 0));
    wL = all.pop();
    all.forEach((x, i) => (w[i] = x));
  }
  const steps = [];
  let t = t0;
  w.forEach((win, i) => {
    t += win;
    steps.push({ nap: k + i + 1, start: t, len: lens[i], cut: false });
    t += lens[i];
  });
  // Ville puttetiden komme efter "senest", afkortes sidste lur (eller luren i gang)
  const over = goal ? t + wL - st.bedLate : t + st.minLast - st.bedLate;
  if (over > 0) {
    if (steps.length) {
      const s = steps[steps.length - 1],
        cut = Math.min(over, s.len - st.minNap);
      if (cut > 0) {
        s.len -= cut;
        s.cut = true;
        t -= cut;
        cutMin = cut;
      }
    } else if (d.cur && N === k) {
      const cut = Math.min(over, curEnd - Math.max(now + 5, wallMin(d.cur.start, d.k) + st.minNap));
      if (cut > 0) {
        curEnd -= cut;
        t -= cut;
        cutMin = cut;
      }
    }
  }
  return {
    N,
    lastEnd: t,
    w,
    wGoal: wL,
    awakeBefore,
    typW,
    cutMin,
    cutNow: d.cur != null && N === k && cutMin > 0,
    curEnd: curEnd == null ? null : wallMs(d.k, curEnd),
    steps: steps.map(s => ({ nap: s.nap, start: wallMs(d.k, s.start), end: wallMs(d.k, s.start + s.len), cut: s.cut })),
  };
}

const fcClamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Forslaget for i dag eller null (fx før op for dagen eller om natten). tuning bruges kun til test.
export function forecast(c, tuning = {}) {
  const tun = { ...FC_TUNING, ...tuning },
    d = fcToday(c, tun);
  if (!d) return null;
  const st = rhythm(c.settings),
    h = fcHistory(c, tun);
  const k = d.done.length + (d.cur ? 1 : 0);
  const wakeMin = wallMin(d.wake, d.k);
  const target = st.bedTarget + (h.wakeT != null ? tun.wakeAdj * (wakeMin - h.wakeT) : 0);
  const typical = fcClamp(h.bedT ?? st.bedTarget, st.bedEarly, st.bedLate);
  const plans = [];
  for (let N = k; N <= Math.max(FC_MAX_NAPS, k); N++) {
    const p = fcPlan(N, d, st, h, c, tun);
    if (st.awakeTarget) {
      // Puttetid der, hvor målet nås, inden for "tidligst–senest" og sidste vindue "mindst–højst"
      const lo = Math.max(st.bedEarly, p.lastEnd + st.minLast),
        hi = Math.min(st.bedLate, p.lastEnd + st.maxLast),
        want = p.lastEnd + p.wGoal,
        bed = lo <= hi ? fcClamp(want, lo, hi) : Math.min(st.bedLate, lo);
      const sumW = p.w.reduce((a, x) => a + x, 0);
      p.awake = p.awakeBefore + sumW + (bed - p.lastEnd); // minutter
      p.goalShift = sumW + p.wGoal - p.typW; // hvor meget vinduerne er ændret for at nå målet
      p.wantBed = wallMs(d.k, want);
      p.score =
        Math.abs(p.awake - st.awakeTarget) +
        20 * Math.max(0, st.minLast - (bed - p.lastEnd)) +
        20 * Math.max(0, bed - p.lastEnd - st.maxLast) +
        (h.nTyp != null ? tun.keepNaps * Math.abs(N - h.nTyp) : 0) +
        (p.cutMin > 0 ? tun.cutCost : 0) +
        tun.bedPull * Math.abs(bed - st.bedTarget);
      p.planBed = wallMs(d.k, want);
      p.bed = wallMs(d.k, bed);
      p.wLast = bed - p.lastEnd;
      plans.push(p);
      continue;
    }
    const lw = fcClamp(target - p.lastEnd, st.minLast, st.maxLast);
    const planBed = fcClamp(p.lastEnd + lw, st.bedEarly, st.bedLate);
    const real = planBed - p.lastEnd;
    p.score =
      Math.abs(planBed - target) +
      20 * Math.max(0, st.minLast - real) +
      20 * Math.max(0, real - st.maxLast) +
      (h.nTyp != null ? tun.keepNaps * Math.abs(N - h.nTyp) : 0) +
      (p.cutMin > 0 ? tun.cutCost : 0);
    // Puttetid: midt imellem jeres typiske og planens, inden for "tidligst–senest" og sidste vindue "mindst–højst"
    const lo = Math.max(st.bedEarly, p.lastEnd + st.minLast),
      hi = Math.min(st.bedLate, p.lastEnd + st.maxLast);
    const bed = lo <= hi ? fcClamp(typical + tun.blend * (planBed - typical), lo, hi) : Math.min(st.bedLate, lo);
    p.planBed = wallMs(d.k, planBed);
    p.bed = wallMs(d.k, bed);
    p.wLast = bed - p.lastEnd;
    plans.push(p);
  }
  plans.sort((a, b) => a.score - b.score);
  return { best: plans[0], plans, st, goal: st.awakeTarget || null, typicalBed: wallMs(d.k, typical), historyDays: h.days, typicalNaps: h.nTyp, wake: d.wake, cur: d.cur, done: d.done };
}
