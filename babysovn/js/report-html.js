// Rapporten som selvstændig HTML-fil (fx til søvnvejleder), opbygget til A4: side 1 udvikling uge for uge, en
// typisk dag nu og hvornår på natten han vågner; side 2 (liggende) alle dage i overblik; side 3 det gør vi,
// sådan er tallene regnet og dag for dag; derefter nætterne i detaljer. Tallene regnes som i appen.
import { FC_TUNING, fcMerge } from './forecast.js';
import { feedLine } from './lists.js';
import { dayParts } from './metrics.js';
import { countedEpisodes, feedSummary, isQuietSelf, selfCalm, sessSleep, sleepingWakings, sleepIntervals, wakeEpisodes } from './model.js';
import { planSteps } from './plans.js';
import { reportOpts } from './report-opts.js';
import { S, ctx } from './state.js';
import { computeStats, qualify } from './stats.js';
import { addDays, dayStart, esc, fFull, fmtDur, fmtTime, HOUR, median, MIN, wallMin, wallMs } from './util.js';
import { sleepRuleText } from './views.js';

const RD_WD = ['Søn', 'Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør'];
const rdShort = k => {
  const d = new Date(dayStart(k));
  return `${RD_WD[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
};
const rdP2 = n => String(n).padStart(2, '0');
// Kort varighed til tabeller: "10t44" / "35m".
const rdS = ms => {
  const m = Math.round(ms / MIN),
    h = Math.floor(m / 60);
  return h ? `${h}t${rdP2(m % 60)}` : `${m}m`;
};
const rdTod = t => new Date(t).getHours() * 60 + new Date(t).getMinutes();
const rdLate = m => (m < 720 ? m + 1440 : m); // puttetid efter midnat tæller som 24:xx
const rdClock = m => {
  const r = Math.round(m) % 1440;
  return `${rdP2(Math.floor(r / 60))}:${rdP2(r % 60)}`;
};
const rdMed = xs => {
  const v = xs.filter(x => x != null && !isNaN(x));
  return v.length ? median(v) : null;
};

// Én dag: op for dagen, lure (lurstykker med under 30 min vågen imellem = én lur), vinduer og natten, der starter.
function rdDay(k, c) {
  const p = dayParts(k, c),
    ds = dayStart(k);
  const night = c.all.find(s => s.type === 'night' && s.start >= ds + 12 * HOUR && s.start < ds + 30 * HOUR) || null;
  const naps = fcMerge(p.naps, FC_TUNING.mergeGap);
  const win = [];
  if (p.wake != null) {
    let t = p.wake;
    for (const n of naps) {
      win.push(n.start - t);
      t = n.end;
    }
    if (p.bed != null) win.push(p.bed - t);
  }
  const r = { k, wake: p.wake, bed: p.bed, naps, win, napMs: naps.reduce((a, n) => a + n.end - n.start, 0), night, n: null };
  if (night) {
    const end = night.end ?? c.now,
      ws = (night.wakings || []).slice().sort((a, b) => a.start - b.start),
      sleep = sessSleep(night, c.now, c.settings);
    r.n = {
      sleep,
      awake: end - night.start - sleep,
      eps: wakeEpisodes(ws, c.settings),
      counted: countedEpisodes(ws, c.settings), // til antal (uden stille, der faldt selv til ro)
      asleep: sleepingWakings(ws, c.settings, c.now),
      feeds: ws.filter(w => w.feed).length,
      longest: Math.max(0, ...sleepIntervals(night, c.now).map(([a, b]) => b - a)),
      sc: selfCalm(ws),
      ws,
    };
  }
  return r;
}

/* ---------- Søvnbånd: kl. 05 til kl. 09 næste morgen. Hak under båndet for hver time, større ved tidsangivelserne
   (hver 2. time). Kort opvågning = pink hak fra toppen, amning = gult hak fra bunden, vågen = rødt felt fra toppen. */
const RD_SPAN = 28;
const RD_TICKS = Array.from({ length: RD_SPAN - 1 }, (_, i) => i + 1)
  .map(h => `<line class="${h % 2 ? 'k1' : 'k2'}" x1="${((h / RD_SPAN) * 1000).toFixed(1)}" x2="${((h / RD_SPAN) * 1000).toFixed(1)}" y1="15" y2="${h % 2 ? 18 : 21}"/>`)
  .join('');
const RD_AXIS = `<div class="axis"><span></span><div class="ax">${Array.from({ length: RD_SPAN / 2 + 1 }, (_, i) => `<span style="left:${((i * 2) / RD_SPAN) * 100}%">${rdP2((5 + i * 2) % 24)}</span>`).join('')}</div></div>`;
function rdBar(k, c, o, label) {
  const t0 = wallMs(k, 5 * 60),
    t1 = wallMs(k, (5 + RD_SPAN) * 60);
  const X = t => ((Math.min(Math.max(wallMin(t, k), 5 * 60), (5 + RD_SPAN) * 60) - 5 * 60) / (RD_SPAN * 60)) * 1000; // klokkeslæt
  const rect = (a, b, cls, y = 0, h = 14) => (b > t0 && a < t1 ? `<rect class="${cls}" x="${X(a).toFixed(1)}" y="${y}" width="${Math.max(2, X(b) - X(a)).toFixed(1)}" height="${h}"/>` : '');
  const notch = (t, cls, y) => (t >= t0 && t < t1 ? `<rect class="${cls}" x="${X(t).toFixed(1)}" y="${y}" width="3" height="6"/>` : '');
  let g = '';
  for (const s of c.all) {
    const e = s.end ?? c.now;
    if (e <= t0 || s.start >= t1) continue;
    if (s.type === 'nap' && !o.naps) continue;
    g += rect(s.start, e, s.type === 'nap' ? 'p' : 'n');
    if (s.type !== 'night') continue;
    const asleep = sleepingWakings(s.wakings || [], c.settings, c.now);
    for (const w of s.wakings || []) {
      if (w.feed) g += o.feeds ? notch(w.start, 'f', 8) : '';
      else if (!o.wakings) continue;
      else if (isQuietSelf(w, c.settings)) g += notch(w.start, 's', 0);
      else if (asleep.has(w)) g += notch(w.start, 't', 0);
      else g += rect(w.start, w.end ?? c.now, 'w', 0, 6);
    }
  }
  return `<div class="ovr"><span class="ovl">${label || ''}</span><svg viewBox="0 0 1000 22" preserveAspectRatio="none"><rect class="bg" width="1000" height="14"/>${g}${RD_TICKS}</svg></div>`;
}
// Farveforklaringen tegnes som små SVG'er i samme form som båndene (SVG kommer altid med på papir).
const rdSw = inner => `<svg class="sw" viewBox="0 0 22 14" width="22" height="14" aria-hidden="true"><rect width="22" height="14" rx="2" fill="#EEF2EF"/>${inner}</svg>`;
function rdLegend(o) {
  const night = '<rect width="22" height="14" rx="2" fill="#1F4D3A"/>';
  return `<div class="leg"><span>${rdSw(night)}Nattesøvn</span>${o.naps ? `<span>${rdSw('<rect width="22" height="14" rx="2" fill="#86AE95"/>')}Lur</span>` : ''}${
    o.wakings ? `<span>${rdSw(night + '<rect x="4" width="14" height="6" fill="#E0574A"/>')}Vågen (fra toppen)</span><span>${rdSw(night + '<rect x="9.5" width="3" height="6" fill="#FF6FB5"/>')}Kort opvågning (pink hak fra toppen)</span><span>${rdSw(night + '<rect x="9.5" width="3" height="6" fill="#7CCBFF"/>')}Faldt selv til ro (lyseblå hak, tæller ikke som opvågning)</span>` : ''
  }${o.feeds ? `<span>${rdSw(night + '<rect x="9.5" y="8" width="3" height="6" fill="#FFB81C"/>')}Amning (gult hak fra bunden)</span>` : ''}<span>${rdSw('<line x1="7" x2="7" y1="4" y2="8" stroke="#A9B8AE" stroke-width="1.2"/><line x1="15" x2="15" y1="4" y2="12" stroke="#6E8277" stroke-width="2"/>')}Hak: hver time, større ved tidsangivelserne</span></div>`;
}

// Udvikling uge for uge (mandag–søndag) og hele perioden: typisk (median) pr. nat og dag.
function rdWeeks(days, o) {
  const weeks = new Map();
  for (const d of days) {
    const wd = (new Date(dayStart(d.k)).getDay() + 6) % 7;
    const w = addDays(d.k, -wd);
    if (!weeks.has(w)) weeks.set(w, []);
    weeks.get(w).push(d);
  }
  const cols = [
    ['Natte-<br>søvn', d => d.n && d.n.sleep, rdS, true],
    ['Længste<br>stræk', d => d.n && d.n.longest, rdS, o.wakings],
    ['Opvåg-<br>ninger', d => d.n && d.n.counted.length, v => String(Math.round(v)), o.wakings],
    ['Vågen<br>i nat', d => d.n && d.n.awake, v => `${Math.round(v / MIN)} min`, o.wakings],
    ['Amnin-<br>ger', d => d.n && d.n.feeds, v => String(Math.round(v)), o.feeds],
    ['Lure', d => d.naps.length, v => String(Math.round(v)), o.naps],
    ['Lur-<br>søvn', d => d.napMs, rdS, o.naps],
    ['Op', d => d.wake != null && rdTod(d.wake), rdClock, true],
    ['Puttet', d => d.bed != null && rdLate(rdTod(d.bed)), rdClock, true],
  ].filter(x => x[3]);
  const row = (lbl, ds, cls = '') => `<tr class="${cls}"><td>${lbl}</td><td>${ds.length}</td>${cols.map(([, f, fm]) => {
    const v = rdMed(ds.map(f).filter(x => x !== false));
    return `<td>${v == null ? '–' : fm(v)}</td>`;
  }).join('')}</tr>`;
  const lbl = w => `${rdShort(w).split(' ')[1]}–${rdShort(addDays(w, 6)).split(' ')[1]}`;
  return `<table class="wtab"><tr><th>Uge</th><th>Dage</th>${cols.map(x => `<th>${x[0]}</th>`).join('')}</tr>${[...weeks].map(([w, ds]) => row(lbl(w), ds)).join('')}${row('Hele perioden', days, 'tot')}</table>`;
}

// En typisk dag nu: de seneste 14 hele dage, delt efter antal lure.
function rdTypical(days) {
  const last = days.filter(d => d.wake != null && d.bed != null).slice(-14),
    counts = [...new Set(last.map(d => d.naps.length))].sort((a, b) => a - b);
  return counts
    .map(n => {
      const ds = last.filter(d => d.naps.length === n);
      if (!n || ds.length < 2) return ''; // en enkeltstående dag er ikke en typisk dag
      const items = [`<li>Op ca. ${rdClock(rdMed(ds.map(d => rdTod(d.wake))))}</li>`];
      for (let i = 0; i < n; i++) items.push(`<li>${i + 1}. lur ca. ${rdClock(rdMed(ds.map(d => rdTod(d.naps[i].start))))} · ${fmtDur(rdMed(ds.map(d => d.naps[i].end - d.naps[i].start)))}</li>`);
      items.push(`<li>Puttetid ca. ${rdClock(rdMed(ds.map(d => rdLate(rdTod(d.bed)))))}</li>`);
      const wins = Array.from({ length: n + 1 }, (_, i) => fmtDur(rdMed(ds.map(d => d.win[i]))));
      return `<div class="plan"><h3>${n}-lure-dage <span class="tag">${ds.length} af ${last.length} dage</span></h3><ol>${items.join('')}</ol><p class="small">Vågenvinduer: ${wins.join(' / ')}</p></div>`;
    })
    .join('');
}

// Hvornår på natten vågner han: samlede opvågninger efter starttime (nattetid), heraf dem med vågentid.
function rdHours(days, c) {
  const from = Math.floor(rdTod(dayStart(days[0].k) + rdHm(c.settings.nightFrom)) / 60),
    to = Math.floor(rdTod(dayStart(days[0].k) + rdHm(c.settings.nightTo)) / 60);
  const hours = [];
  for (let h = from; h !== to; h = (h + 1) % 24) hours.push(h);
  const cnt = new Map(hours.map(h => [h, 0])),
    aw = new Map(hours.map(h => [h, 0]));
  for (const d of days)
    for (const ep of d.n ? d.n.counted : []) {
      const h = new Date(ep[0].start).getHours();
      if (!cnt.has(h)) continue;
      cnt.set(h, cnt.get(h) + 1);
      if (ep.some(w => !w.feed && !d.n.asleep.has(w))) aw.set(h, aw.get(h) + 1);
    }
  const mx = Math.max(1, ...cnt.values()),
    W = 1000 / hours.length;
  const bars = hours
    .map((h, i) => {
      const x = i * W + 8,
        w = W - 16,
        hh = (cnt.get(h) / mx) * 110,
        a = (aw.get(h) / mx) * 110;
      return `<rect class="hc" x="${x.toFixed(0)}" y="${(120 - hh).toFixed(0)}" width="${w.toFixed(0)}" height="${hh.toFixed(0)}"/><rect class="ha" x="${x.toFixed(0)}" y="${(120 - a).toFixed(0)}" width="${w.toFixed(0)}" height="${a.toFixed(0)}"/><text x="${(x + w / 2).toFixed(0)}" y="${(114 - hh).toFixed(0)}" class="hv">${cnt.get(h)}</text><text x="${(x + w / 2).toFixed(0)}" y="138" class="hl">${rdP2(h)}</text>`;
    })
    .join('');
  return `<svg viewBox="0 -26 1000 170" class="hist">${bars}</svg><div class="leg"><span>${rdSw('<rect width="22" height="14" rx="2" fill="#F2B5AC"/>')}Opvågninger (samlede), der starter i timen</span><span>${rdSw('<rect width="22" height="14" rx="2" fill="#E0574A"/>')}heraf med vågentid</span></div>`;
}
const rdHm = t => {
  const [h, m] = String(t || '00:00').split(':').map(Number);
  return (h * 60 + m) * MIN;
};

// Én dag i dag-tabellen (og en ekstra linje, hvis dagen eller natten er udeladt). Noter står kun i nætterne i detaljer.
function rdTableRow(d, o, exDays) {
  const n = d.n,
    ex = exDays.get(d.k);
  const cells = [
    rdShort(d.k),
    d.wake != null ? fmtTime(d.wake) : '–',
    o.naps && `<td class="l">${d.naps.map(x => `${fmtTime(x.start)}·${rdS(x.end - x.start)}${x.parts > 1 ? ' (delt)' : ''}`).join(' ') || '–'}</td>`,
    d.bed != null ? fmtTime(d.bed) : '–',
    n ? rdS(n.sleep) : '–',
    o.wakings && (n ? `${n.counted.length} (${Math.round(n.awake / MIN)}m)` : '–'),
    o.feeds && (n ? String(n.feeds) : '–'),
    o.wakings && (n ? rdS(n.longest) : '–'),
    o.wakings && (n && n.sc.stated ? `${n.sc.self}/${n.sc.stated}` : '–'),
    d.night && d.night.end != null ? fmtTime(d.night.end) : '–',
  ].filter(x => x !== false && x !== null && x !== undefined);
  const exNight = d.night && d.night.excluded;
  const extra = [ex ? `<span class="ex">${ex === 'dagen er udeladt af jer' ? 'Dagen er udeladt fra tallene' : `Tæller ikke med: ${esc(ex)}`}</span>` : '', exNight ? '<span class="ex">Natten er udeladt fra tallene</span>' : ''].filter(Boolean).join(' · ');
  return `<tr>${cells.map(x => (String(x).startsWith('<td') ? x : `<td>${x}</td>`)).join('')}</tr>${extra ? `<tr class="nt"><td></td><td colspan="${cells.length - 1}">${extra}</td></tr>` : ''}`;
}

// Dag for dag: én linje pr. dag (og en ekstra linje, hvis noget er udeladt).
function rdTable(days, o, exDays) {
  const head = ['Dag', 'Op', o.naps && '<span class="l">Lure</span>', 'Puttet', 'Natte-<br>søvn', o.wakings && 'Opvåg-<br>ninger', o.feeds && 'Amn.', o.wakings && 'Længste', o.wakings && 'Selv', 'Op næste']
    .filter(Boolean)
    .map((h, i) => `<th${i === 2 && o.naps ? ' class="l"' : ''}>${h}</th>`)
    .join('');
  const rows = days
    .map(d => rdTableRow(d, o, exDays))
    .join('');
  return `<table class="dtab"><tr>${head}</tr>${rows}</table>`;
}

// Én nat i detaljer: overskrift, bånd, opvågninger og amninger (samlede står tæt) og op for dagen til sidst.
function rdNight(d, c, o) {
  const n = d.n,
    rows = [`<div class="ev up"><span>${fmtTime(d.night.start)}</span><span><b>Putning til natten</b></span><span></span></div>`];
  const fs = feedSummary(d.night),
    fm = new Map(fs.list.map(f => [f.start, f]));
  for (const ep of n.eps)
    ep.forEach((w, j) => {
      if (w.feed ? !o.feeds : !o.wakings) return;
      const f = fm.get(w.start),
        note = w.feed && f ? (f.since != null ? `${fmtDur(f.since)} efter forrige amning` : `${fmtDur(f.fromBed)} efter puttetid`) : '';
      const awake = !w.feed && !n.asleep.has(w);
      const du = w.end != null ? `${fmtDur(w.end - w.start)}${awake ? ' vågen' : ''}` : 'i gang';
      rows.push(`<div class="ev ${w.feed ? 'f' : isQuietSelf(w, c.settings) ? 's' : awake ? 'w' : 't'}${j ? ' j' : ''}"><span>${fmtTime(w.start)}–${w.end != null ? fmtTime(w.end) : 'nu'}</span><span>${w.feed ? 'Amning' : 'Opvågning'}${w.self ? ' · selv til ro' : ''}${note ? ` <small>· ${note}</small>` : ''}</span><span class="${awake ? 'awk' : ''}">${du}</span></div>`);
    });
  if (d.night.end != null) rows.push(`<div class="ev up"><span>${fmtTime(d.night.end)}</span><span><b>Op for dagen</b></span><span></span></div>`);
  const sum = [o.feeds && fs.n ? feedLine(fs) : '', o.wakings && n.sc.stated ? `${n.sc.self} af ${n.sc.stated} opvågninger faldt selv til ro` : ''].filter(Boolean);
  const note = o.notes ? (S.days[d.k] || {}).note : '';
  const head = [`op ${d.wake != null ? fmtTime(d.wake) : '–'}`, o.naps ? `${d.naps.length} ${d.naps.length === 1 ? 'lur' : 'lure'}` : '', `puttet ${fmtTime(d.night.start)}`, `${fmtDur(n.sleep)} nattesøvn`].filter(Boolean).join(' · ');
  return `<section class="day"><h3>${rdShort(d.k)} · ${head}${d.night.excluded ? ' <span class="ex">· natten er udeladt fra tallene</span>' : ''}</h3>${note ? `<p class="dn">${esc(note)}</p>` : ''}${RD_AXIS}${rdBar(d.k, c, o, '')}<div class="det">${rows.join('')}</div>${sum.map(t => `<p class="small">${t}</p>`).join('')}</section>`;
}

const rdNightKey = n => {
  const d = new Date(n.start);
  if (d.getHours() < 12) d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${rdP2(d.getMonth() + 1)}-${rdP2(d.getDate())}`;
};
// Alder ud fra fødselsdatoen (hele måneder).
function rdAge(birth, now) {
  if (!birth) return '';
  const b = new Date(birth + 'T00:00:00'),
    t = new Date(now);
  const m = (t.getFullYear() - b.getFullYear()) * 12 + t.getMonth() - b.getMonth() - (t.getDate() < b.getDate() ? 1 : 0);
  return m >= 0 ? `${m} ${m === 1 ? 'måned' : 'måneder'}` : '';
}

const RD_CSS = `*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}body{margin:0;background:#E9EEEA;font-family:-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;color:#16241D;font-size:13px;line-height:1.45}
.page{background:#fff;width:210mm;min-height:297mm;padding:14mm 13mm;margin:12px auto;border-radius:3px;box-shadow:0 1px 3px rgba(0,0,0,.12)}.page.land{width:297mm;min-height:210mm}
h1{font-family:Georgia,serif;font-size:24px;margin:0}h2{font-size:15px;margin:20px 0 6px;border-bottom:1px solid #D5DED8;padding-bottom:4px}h2.first{margin-top:0}h3{font-size:13.5px;margin:0 0 6px}
.meta{color:#5F7067;margin:2px 0 0}.small{font-size:12px;color:#5F7067;margin:6px 0}.ex{color:#8a5a12;font-weight:600}.awk{color:#984a3f}
table{width:100%;border-collapse:collapse}td,th{padding:3px 5px;border-bottom:1px solid #EEF2EF;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}th{color:#5F7067;font-weight:600;font-size:10px;line-height:1.15;vertical-align:bottom}
td:first-child,th:first-child,td.l,th.l{text-align:left}td.l{white-space:normal}.wtab{font-size:11px}.wtab tr.tot td{font-weight:600;border-top:2px solid #D5DED8}.dtab{font-size:11px}.dtab tr.nt td{font-size:10.5px;color:#5F7067;text-align:left;white-space:normal;padding-top:0}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:16px}.plan ol{margin:4px 0 0 18px;padding:0}.tag{display:inline-block;font-size:10.5px;background:#EEF2EF;border-radius:999px;padding:0 7px;margin-left:6px;color:#5F7067;font-weight:400}
.hist{width:100%;height:auto;display:block;margin-top:6px}.hc{fill:#F2B5AC}.ha{fill:#E0574A}.hv{font-size:20px;fill:#16241D;text-anchor:middle}.hl{font-size:20px;fill:#5F7067;text-anchor:middle}
.leg{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px;color:#5F7067;margin-top:6px}.leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}.leg span{display:inline-flex;align-items:center;gap:5px}.leg .sw{flex:none}
.ovr{display:grid;grid-template-columns:62px 1fr;gap:8px;align-items:center;margin:2px 0}.ovl{font-size:11px;color:#5F7067;white-space:nowrap}.ovr svg{width:100%;height:22px;display:block}
.page.land .ovr svg{height:16px}.page.land .ovr{margin:1px 0}.page.land .axis{margin-top:5px}
.axis{display:grid;grid-template-columns:62px 1fr;gap:8px;margin-top:10px}.ax{position:relative;height:13px}.ax span{position:absolute;transform:translateX(-50%);font-size:10px;color:#5F7067}
.bg{fill:#EEF2EF}.n{fill:#1F4D3A}.p{fill:#86AE95}.w{fill:#E0574A}.t{fill:#FF6FB5}.s{fill:#7CCBFF}.f{fill:#FFB81C}.k1{stroke:#A9B8AE;stroke-width:1.2}.k2{stroke:#6E8277;stroke-width:2}
.day{border-top:1px solid #D5DED8;padding:10px 0 8px;break-inside:avoid;page-break-inside:avoid}.day .ovr,.day .axis{grid-template-columns:0 1fr;gap:0}.dn{margin:0 0 4px;background:#EEF3EF;padding:4px 8px;border-radius:6px;font-size:12px;white-space:pre-wrap}
.det{margin-top:6px}.ev{display:grid;grid-template-columns:92px 330px 100px;justify-content:start;gap:10px;padding:2px 0 2px 10px;border-left:4px solid #E0574A;margin-top:4px;font-size:12px;font-variant-numeric:tabular-nums}
.ev span:last-child{text-align:right}.ev small{color:#5F7067;font-size:10.5px}.ev.t{border-color:#FF6FB5}.ev.s{border-color:#7CCBFF}.ev.f{border-color:#FFB81C}.ev.j{margin-top:0}.ev.up{border-color:#1F4D3A}
@page{size:A4 portrait;margin:0}@page land{size:A4 landscape;margin:0}
@media print{body{background:#fff}.page{margin:0;box-shadow:none;border-radius:0;break-after:page;zoom:1!important}.page.land{page:land}section.day,.dtab tr,.plan{break-inside:avoid;page-break-inside:avoid}}`;
// På skærmen skaleres A4-siderne ned til skærmens bredde (ved udskrift bruges den rigtige størrelse).
const RD_FIT = `<script>function fitPages(){document.querySelectorAll('.page').forEach(function(p){p.style.zoom='';var z=Math.min(1,(window.innerWidth-16)/p.offsetWidth);if(z<1)p.style.zoom=z})}addEventListener('load',fitPages);addEventListener('resize',fitPages)</script>`;

// Rapportens data samlet én gang: dagene, det udeladte, perioden og tallene, som siderne bygger på.
function rdModel(keys, o) {
  const c = ctx(),
    st = computeStats(keys, c);
  // Dagen i dag kommer kun med, når der er registreret noget (ellers bliver det en tom række).
  const all = keys.map(k => rdDay(k, c)).filter(d => d.k < c.today || d.night || d.naps.length),
    full = new Set(qualify(keys, c).full),
    stat = all.filter(d => full.has(d.k) && !(d.night && d.night.excluded));
  const exDays = new Map((st.excluded || []).map(e => [e.k, e.manual ? 'dagen er udeladt af jer' : String(e.why).toLowerCase()]));
  const exMine = [...(st.excluded || []).filter(e => e.manual).map(e => `${rdShort(e.k)} (dagen)`), ...(st.exNights || []).map(n => `natten til ${rdShort(addDays(rdNightKey(n), 1))}`)];
  const exAuto = (st.excluded || []).filter(e => !e.manual).map(e => `${rdShort(e.k)} (${esc(String(e.why).toLowerCase())})`);
  const sc = all.reduce((a, d) => (d.n ? { self: a.self + d.n.sc.self, stated: a.stated + d.n.sc.stated } : a), { self: 0, stated: 0 });
  return {
    c, o, keys, all, stat, exDays, exMine, exAuto, sc,
    name: S.settings.name || 'Baby',
    from: (all[0] || { k: keys[0] }).k,
    to: (all[all.length - 1] || { k: keys[keys.length - 1] }).k,
    age: rdAge(S.settings.birthDate, c.now),
    nights: all.filter(d => d.n),
  };
}

// Side 1: udvikling uge for uge, en typisk dag nu og hvornår på natten han vågner.
function rdPage1(R) {
  const { c, o, all, stat, sc, nights } = R;
  return `<div class="page"><h1>Søvnrapport for ${esc(R.name)}</h1><p class="meta">${R.age ? `${R.age} · ` : ''}${esc(fFull.format(new Date(dayStart(R.from))))} – ${esc(fFull.format(new Date(dayStart(R.to))))} (${all.length} dage) · lavet ${esc(fFull.format(new Date(c.now)))}</p>
${o.key && stat.length ? `<h2>Udvikling uge for uge</h2>${rdWeeks(stat, o)}<p class="small">Typisk (median) pr. nat og dag i hver uge.${o.wakings && sc.stated ? ` Opvågninger, der faldt selv til ro: ${sc.self} af ${sc.stated} (kun hvor det er registreret).` : ''}</p>` : ''}
${o.key && o.naps && stat.length ? `<h2>En typisk dag nu (seneste 2 uger)</h2><div class="cols">${rdTypical(stat)}</div>` : ''}
${o.key && o.wakings && nights.length ? `<h2>Hvornår på natten vågner han?</h2>${rdHours(stat.filter(d => d.n).length ? stat.filter(d => d.n) : nights, c)}<p class="small">Alle nætter i perioden; samlede opvågninger efter jeres regel. Tallet over søjlen er antallet.</p>` : ''}</div>`;
}

// Side 2 (liggende): alle dage i overblik, én uge ad gangen med tidsaksen over hver uge.
function rdPage2(R) {
  const { c, o, all, exDays } = R;
  if (!o.band) return '';
  const weeks = [];
  for (const d of all) {
    if (!weeks.length || (new Date(dayStart(d.k)).getDay() === 1 && weeks[weeks.length - 1].length)) weeks.push([]);
    weeks[weeks.length - 1].push(d);
  }
  return `<div class="page land"><h2 class="first">Alle dage i overblik</h2><p class="small">Fra kl. 05 til kl. 09 næste morgen. Hak under hvert bånd for hver time, større ved tidsangivelserne. Tidsaksen står over hver uge.</p>${weeks.map(w => RD_AXIS + w.map(d => rdBar(d.k, c, o, rdShort(d.k) + (exDays.has(d.k) ? ' *' : ''))).join('')).join('')}${rdLegend(o)}${exDays.size ? '<p class="small">* udeladt fra tallene.</p>' : ''}</div>`;
}

// Side 3: det gør vi (planerne), sådan er tallene regnet og dag for dag.
function rdPage3(R) {
  const { c, o, all, exDays, exMine, exAuto } = R;
  const plans = [
    ['Putteritual', planSteps('ritual')],
    ['Trøsteplan om natten', planSteps('comfort')],
  ];
  const rules = [
    '"Typisk" er medianen, så enkelte afvigende dage ikke trækker skævt.',
    `Opvågninger med op til ${c.settings.mergeWake ?? 5} min søvn imellem tælles som én opvågning.`,
    sleepRuleText(c.settings),
    (c.settings.selfQuiet ?? 5) > 0 ? `Opvågninger, der faldt selv til ro og varede højst ${c.settings.selfQuiet ?? 5} min, vises lyseblå og tæller ikke som opvågning.` : '',
    `Lurstykker med under ${FC_TUNING.mergeGap} min vågen imellem tælles som én lur ("delt").`,
    '"Op for dagen" er, når natten sluttede.',
    exMine.length ? `<span class="ex">Udeladt fra tallene af jer: ${exMine.join(', ')}.</span> De står stadig dag for dag, men tæller ikke med.` : '',
    exAuto.length ? `Ufuldstændige dage tæller ikke med: ${exAuto.join(', ')}.` : '',
    !exMine.length && !exAuto.length ? 'Ingen dage er udeladt fra tallene.' : '',
  ];
  return `<div class="page"><h2 class="first">Det gør vi</h2><div class="cols">${plans.map(([t, steps]) => `<div><h3>${t}</h3>${steps.length ? `<ol>${steps.map(s => `<li>${esc(s.text || s)}</li>`).join('')}</ol>` : '<p class="small">Ikke skrevet ned i appen.</p>'}</div>`).join('')}</div>
<h2>Sådan er tallene regnet</h2><p class="small">${rules.filter(Boolean).join(' ')}</p>
<h2>Dag for dag</h2><p class="small">Én linje pr. dag. ${o.naps ? 'Lure: starttid·længde. ' : ''}${o.wakings ? 'Opvågninger: antal (minutter vågen). Selv: faldt selv til ro / angivet. ' : ''}Op næste: op for dagen næste morgen.</p>${rdTable(all, o, exDays)}</div>`;
}

// Side 4 og frem: nætterne i detaljer.
function rdPage4(R) {
  const { c, o, nights } = R;
  return o.night && nights.length ? `<div class="page"><h2 class="first">Nætterne i detaljer</h2><p class="small">Første linje er putningen, sidste linje er op for dagen. Registreringer, der hører til samme opvågning, står samlet.${o.notes ? ' Dagens noter står over natten.' : ''}</p>${nights.map(d => rdNight(d, c, o)).join('')}</div>` : '';
}

export function reportHTML(keys, o = reportOpts()) {
  const R = rdModel(keys, o);
  const body = keys.length ? rdPage1(R) + rdPage2(R) + rdPage3(R) + rdPage4(R) : '<div class="page"><p>Ingen registreringer i perioden.</p></div>';
  return `<!doctype html><html lang="da"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Søvnrapport ${esc(R.name)}</title><style>${RD_CSS}</style>${RD_FIT}</head><body>${body}</body></html>`;
}
