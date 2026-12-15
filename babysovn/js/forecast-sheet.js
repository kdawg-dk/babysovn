// Arket "Hvorfor?" for forslaget til lur og puttetid: puttetiden, planen, de fravalgte planer og hvor ofte
// forslagene har ramt de seneste 14 dage (genberegnet ud fra jeres data; intet ekstra gemmes).
import { FC_TUNING, fcMerge, forecast, typicalAwake } from './forecast.js';
import { dayParts } from './metrics.js';
import { sessSleep } from './model.js';
import { sheetOpen } from './screen-settings.js';
import { ctx } from './state.js';
import { makeCtx, periodKeys, qualify } from './stats.js';
import { dayStart, fmtDur, fmtTime, keyOf, MIN, round5, wallMin, wallMs } from './util.js';

const fcAt = t => fmtTime(round5(t));

// Hvad ville modellen have foreslået om morgenen og efter hver lur de seneste 14 dage, og ramte det?
function fcAccuracy(c) {
  const r = { bedN: 0, bedHit: 0, nxN: 0, nxHit: 0 };
  for (const k of qualify(periodKeys(14, c), c).full) {
    const p = dayParts(k, c);
    if (p.wake == null || p.bed == null) continue;
    const naps = fcMerge(p.naps.filter(n => n.end != null), FC_TUNING.mergeGap);
    [p.wake + 30 * MIN, ...naps.map(n => n.end + 10 * MIN)].forEach((ref, i) => {
      if (ref >= p.bed - 30 * MIN) return;
      const list = c.all.filter(s => s.start < ref).map(s => (s.end != null && s.end > ref ? { ...s, end: null, wakings: (s.wakings || []).filter(w => w.start < ref) } : s));
      const cc = makeCtx(list, c.settings, ref);
      cc.exDays = c.exDays;
      const f = forecast(cc);
      if (!f) return;
      r.bedN++;
      if (Math.abs(f.best.bed - p.bed) <= 30 * MIN) r.bedHit++;
      const st = f.best.steps[0];
      if (naps[i] && st) {
        r.nxN++;
        if (Math.abs(st.start - naps[i].start) <= 20 * MIN) r.nxHit++;
      }
    });
  }
  return r;
}

// Dagens bånd (00–24): det registrerede udfyldt (som på Nu), forudsigelsen skraveret fra nu til putning,
// og en tydelig markering af, hvor vi er nu.
function fcBar(c, f) {
  const k = keyOf(c.now),
    ds = dayStart(k),
    de = wallMs(k, 1440),
    W = 1000,
    H = 26,
    X = t => (Math.min(Math.max(wallMin(t, k), 0), 1440) / 1440) * W; // klokkeslæt, også ved tidsskift
  const rect = (a, b, cls, extra = '') => (b > a ? `<rect class="${cls}" x="${X(a).toFixed(1)}" y="0" width="${Math.max(2, X(b) - X(a)).toFixed(1)}" height="${H}"${extra}/>` : '');
  let g = '';
  for (const s of c.all) {
    const e = s.end ?? c.now;
    if (e <= ds || s.start >= de) continue;
    g += rect(Math.max(s.start, ds), Math.min(e, c.now), s.type === 'nap' ? 'b-nap' : 'b-night');
  }
  const p = f.best;
  if (f.cur) g += rect(c.now, p.curEnd, 'fc-plan');
  for (const st of p.steps) g += rect(st.start, st.end, 'fc-plan');
  g += rect(p.bed, de, 'fc-plan-night');
  const nowPct = ((X(c.now) / W) * 100).toFixed(2);
  return `<div class="fcbarwrap"><span class="fcnow-lbl" style="left:${nowPct}%">Nu ${fmtTime(c.now)}</span>
    <svg class="fcbar" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs>
    <pattern id="fcHatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="3" height="8" class="fc-hatch-n"/></pattern>
    <pattern id="fcHatchN" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="8" class="fc-hatch-d"/></pattern></defs>
    <rect class="b-bg" x="0" y="0" width="${W}" height="${H}"/>${g}</svg>
    <span class="fcnow" style="left:${nowPct}%"></span></div>
    <div class="axis"><span>00</span><span>06</span><span>12</span><span>18</span><span>24</span></div>
    <div class="legend"><span><i class="sw-night"></i>Nattesøvn</span><span><i class="sw-nap"></i>Lur</span><span><i class="sw-plan"></i>Forventet</span><span><i class="sw-now"></i>Nu</span></div>`;
}
// Planen med en skinne i venstre side (som et lodret søvnbånd): tyk og farvet under søvn, tynd under vågen,
// stiplet fra nu. Vågentiden står på skinnen mellem to begivenheder.
const fcEv = (time, seg, text, cls = '') => `<div class="fcrow fcev${cls}"><span class="fct">${time}</span><span class="fcseg ${seg}"></span><span>${text}</span></div>`;
function fcGap(a, b, now) {
  const fut = b > now,
    nowTag = a <= now && now < b ? ` <span class="fcnowtag">nu ${fmtTime(now)}</span>` : '';
  return `<div class="fcrow fcgap${fut ? ' fut' : ''}"><span></span><span class="fcseg"></span><span class="fcgl">vågen <b>${fmtDur(b - a)}</b>${nowTag}</span></div>`;
}
const fcN = n => `${n} ${n === 1 ? 'lur' : 'lure'}`;

// "Derfor" med tilsigtet vågentid: hvor tæt planen kommer på målet, hvad der er gjort ved vinduerne, og puttetiden.
function fcWhyGoal(f) {
  const p = f.best,
    st = f.st,
    g = f.goal,
    lo = fmtDur(st.minLast * MIN),
    hi = fmtDur(st.maxLast * MIN),
    D = m => fmtDur(Math.round(m) * MIN),
    out = [];
  const near = q => Math.abs(q.awake - g) <= 5;
  out.push(['✓', `<b>${fcN(p.N)}:</b> vågen i alt ${D(p.awake)} ${near(p) ? '(målet)' : `(målet er ${D(g)}; tættest muligt inden for rammerne)`}${p.cutMin > 0 ? `, sidste lur afkortes ${D(p.cutMin)}` : ''}`, '']);
  for (const q of f.plans.slice(1)) {
    const r =
      Math.abs(q.awake - g) > Math.abs(p.awake - g) + 5
        ? `vågen i alt ville blive ${D(q.awake)}`
        : q.wLast > st.maxLast + 2
          ? `sidste vindue ville blive ${D(q.wLast)} (over ${hi})`
          : q.wLast < st.minLast - 2
            ? `sidste vindue ville kun blive ${D(q.wLast)} (under ${lo})`
            : q.cutMin > 0
              ? 'sidste lur skulle afkortes'
              : f.typicalNaps != null && q.N !== f.typicalNaps
                ? `jeres typiske antal er ${f.typicalNaps}`
                : `putning ${fcAt(q.bed)}, længere fra tilsigtet`;
    out.push(['–', `<b>${fcN(q.N)}:</b> ${r}`, ' no']);
  }
  if (Math.abs(p.goalShift) >= 5) out.push(['⇢', `<b>Vågenvinduer:</b> ${p.goalShift > 0 ? 'forlænget' : 'forkortet'} ${D(Math.abs(p.goalShift))} i alt i forhold til jeres typiske, fordelt på de vinduer, der er tilbage`, '']);
  let bedTxt = near(p) ? `${fcAt(p.bed)}, hvor målet nås` : `${fcAt(p.bed)}; ${p.awake < g ? 'længere' : 'kortere'} vågenvinduer tillader rammerne ikke`;
  if (Math.abs(p.bed - p.wantBed) > 3 * MIN) {
    const bedMin = wallMin(p.bed, keyOf(p.bed));
    const why = bedMin >= st.bedLate - 1 ? 'ikke efter senest' : bedMin <= st.bedEarly + 1 ? 'ikke før tidligst' : p.wLast >= st.maxLast - 1 ? `så sidste vindue højst er ${hi}` : `så sidste vindue er mindst ${lo}`;
    bedTxt = `målet ville give ${fcAt(p.wantBed)}, men rykket til ${fcAt(p.bed)}, ${why}`;
  }
  out.push(['⇢', `<b>Puttetid:</b> ${bedTxt}`, '']);
  return out;
}
// "Derfor": hvorfor dette antal lure, hvorfor ikke de andre, og hvorfor puttetiden ligger hvor den gør.
function fcWhy(f, now) {
  if (f.goal) return fcWhyGoal(f).map(([m, t, c]) => `<div class="fcwhy${c}"><span>${m}</span><span>${t}</span></div>`).join('');
  const p = f.best,
    st = f.st,
    lo = fmtDur(st.minLast * MIN),
    hi = fmtDur(st.maxLast * MIN),
    out = [];
  const lastTxt = q => (q.wLast > st.maxLast + 2 ? `sidste vindue ville blive ${fmtDur(q.wLast * MIN)} (over ${hi})` : q.wLast < st.minLast - 2 ? `sidste vindue ville kun blive ${fmtDur(q.wLast * MIN)} (under ${lo})` : '');
  out.push(['✓', `<b>${fcN(p.N)}:</b> sidste vindue ${fmtDur(p.wLast * MIN)}${lastTxt(p) ? '' : ` (inden for ${lo}–${hi})`}${p.cutMin > 0 ? `, sidste lur afkortes ${fmtDur(p.cutMin * MIN)}` : ''}`, '']);
  for (const q of f.plans.slice(1)) {
    const r = lastTxt(q) || (q.cutMin > 0 ? 'sidste lur skulle afkortes' : f.typicalNaps != null && q.N !== f.typicalNaps ? `jeres typiske antal er ${f.typicalNaps}` : `putning ${fcAt(q.bed)}, længere fra tilsigtet`);
    out.push(['–', `<b>${fcN(q.N)}:</b> ${r}`, ' no']);
  }
  const mid = f.typicalBed + FC_TUNING.blend * (p.planBed - f.typicalBed);
  let bedTxt = `typisk ${fcAt(f.typicalBed)}, planen ${fcAt(p.planBed)} → midt imellem ${fcAt(mid)}`;
  if (Math.abs(p.bed - mid) > 3 * MIN) {
    const bedMin = (p.bed - dayStart(keyOf(p.bed))) / MIN;
    const why = p.wLast <= st.minLast + 1 ? `så sidste vindue er mindst ${lo}` : p.wLast >= st.maxLast - 1 ? `så sidste vindue højst er ${hi}` : bedMin <= st.bedEarly + 1 ? 'ikke før tidligst' : 'ikke efter senest';
    bedTxt += `, men rykket til ${fcAt(p.bed)}, ${why}`;
  }
  out.push(['⇢', `<b>Puttetid:</b> ${bedTxt}`, '']);
  return out.map(([m, t, c]) => `<div class="fcwhy${c}"><span>${m}</span><span>${t}</span></div>`).join('');
}
// Konklusionen i én sætning.
function fcSummary(f) {
  const p = f.best,
    bed = `<b>putning ca. ${fcAt(p.bed)}</b>`;
  if (f.cur) return `${fcN(p.N)} i dag: <b>${p.cutNow ? 'væk ham' : 'vågner'} ca. ${fcAt(p.curEnd)}</b> · ${bed}`;
  const nx = p.steps[0];
  return nx ? `${fcN(p.N)} i dag: <b>${nx.nap}. lur ca. ${fcAt(nx.start)}</b> (${fmtDur(nx.end - nx.start)}${nx.cut ? ', kort' : ''}) · ${bed}` : `Ingen flere lure i dag · ${bed}`;
}
// Samlet vågentid i dag (som "Vågentid om dagen" i Indsigt: fra op for dagen til puttetid minus lurenes søvn):
// indtil nu, forventet for hele dagen med planen, og typisk de seneste 14 hele dage.
export function fcAwake(c, f) {
  const now = c.now,
    p = f.best,
    naps = c.all.filter(s => s.type === 'nap' && s.start >= f.wake && s.start <= now),
    slept = naps.reduce((t, s) => t + sessSleep(s, now, c.settings), 0),
    curLeft = f.cur && p.curEnd != null ? Math.max(0, p.curEnd - now) : 0,
    planned = p.steps.reduce((t, s) => t + (s.end - s.start), 0);
  return {
    sofar: Math.max(0, now - f.wake - slept),
    total: Math.max(0, p.bed - f.wake - slept - curLeft - planned),
    typical: typicalAwake(c),
    goal: f.goal ? f.goal * MIN : null,
  };
}
function fcAwakeHTML(a) {
  const diff = a.typical != null ? Math.round((a.total - a.typical) / (5 * MIN)) * 5 * MIN : null;
  const cmp = diff == null ? '' : Math.abs(diff) < 5 * MIN ? 'som typisk' : `${fmtDur(Math.abs(diff))} ${diff > 0 ? 'mere' : 'mindre'} end typisk`;
  return `<div class="fcawake"><div><span class="fca-l">Vågen indtil nu</span><span class="fca-v">${fmtDur(a.sofar)}</span></div>
    <div><span class="fca-l">Vågen i dag i alt</span><span class="fca-v">${fmtDur(a.total)}</span><span class="fca-s">${a.goal ? `forventet · mål ${fmtDur(a.goal)}` : 'forventet til putning'}</span></div></div>
    ${a.typical != null ? `<p class="fca-typ">Typisk ${fmtDur(a.typical)} de seneste 14 dage · i dag ${cmp}</p>` : ''}`;
}
const fcDate = t => {
  const s = new Intl.DateTimeFormat('da-DK', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(t));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export function openForecast() {
  const c = ctx(),
    f = forecast(c);
  if (!f) return;
  const p = f.best,
    now = c.now,
    rows = [fcEv(fmtTime(f.wake), 'night top', 'Op for dagen')];
  let prev = f.wake; // slutningen af forrige søvn: vågenvinduet regnes herfra
  for (const s of f.done) {
    rows.push(fcGap(prev, s.start, now), fcEv(fmtTime(s.start), 'nap', `Lur · ${fmtDur(s.end - s.start)}`));
    prev = s.end;
  }
  if (f.cur) {
    rows.push(
      fcGap(prev, f.cur.start, now),
      fcEv(fmtTime(f.cur.start), 'nap', `Lur i gang · ${p.cutNow ? `<b class="cutw">væk ham ca. ${fcAt(p.curEnd)}</b>` : `vågner ca. ${fcAt(p.curEnd)}`} <span class="fcnowtag">nu</span>`),
    );
    prev = p.curEnd;
  }
  for (const s of p.steps) {
    rows.push(fcGap(prev, s.start, now), fcEv(fcAt(s.start), 'plan', `${s.nap}. lur · ${s.cut ? `<b class="cutw">kort: væk ham ca. ${fcAt(s.end)}</b>` : fmtDur(s.end - s.start)}`, ' fut'));
    prev = s.end;
  }
  rows.push(fcGap(prev, p.bed, now), fcEv(`<b>${fcAt(p.bed)}</b>`, 'plan-night bottom', '<b>Putning</b>'));
  const acc = fcAccuracy(c);
  const accTxt =
    acc.bedN >= 3
      ? `Ramt de seneste 14 dage: puttetid inden for ±30 min på ${acc.bedHit} af ${acc.bedN}${acc.nxN ? ` · næste lur inden for ±20 min på ${acc.nxHit} af ${acc.nxN}` : ''}.`
      : 'Hvor ofte forslagene rammer, vises, når der er nok dage at måle på.';
  sheetOpen(
    'fc',
    'Forslag til lur og puttetid',
    `<h2 class="fc-title">Forslag til lur og puttetid</h2><p class="fc-date">${fcDate(now)}</p>
    ${fcBar(c, f)}
    <p class="fc-sum">${fcSummary(f)}</p>
    ${fcAwakeHTML(fcAwake(c, f))}
    <div class="fcplan">${rows.join('')}</div>
    <h3 class="fc-h">Derfor</h3>${fcWhy(f, now)}
    <p class="fc-foot">${f.historyDays >= 3 ? `Bygger på jeres seneste ${f.historyDays} hele dage; nyere dage vejer mest.` : 'For få dage endnu; bruger vejledende værdier.'}<br>${accTxt}<br>${f.goal ? 'Målet og rammerne' : 'Rammerne'} ændres under Indstillinger → Dagsrytme.</p>`,
  );
}
