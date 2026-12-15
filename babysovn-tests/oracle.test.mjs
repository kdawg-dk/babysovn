// Uafhængig kontrol af beregningerne: tilfældige, realistiske data regnes igennem to gange,
// én gang af appen (js/stats.js, js/model.js) og én gang af simple referenceberegninger her,
// som tæller minut for minut og ikke genbruger noget af appens kode.  node oracle.test.mjs
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = process.env.APP || path.join(here, '..', 'babysovn');
const imp = f => import(pathToFileURL(path.join(app, 'js', f)).href);
const S = await imp('stats.js'), Mo = await imp('model.js'), U = await imp('util.js'), B = await imp('backup.js');

let pass = 0, fail = 0, firstFails = [];
const ok = (name, cond, info = '') => {
  if (cond) pass++;
  else { fail++; if (firstFails.length < 12) firstFails.push(name + '  ' + info); }
};
const M = 60e3, H = 60 * M;

// Deterministisk tilfældighed, så en fejl kan genskabes.
let seed = +(process.env.SEED || 20260929);
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const minute = t => Math.round(t / M) * M;

// Realistiske dage: nat med opvågninger (nogle med amning), 2–4 lure, alt på hele minutter.
function gen(startKey, days, now) {
  const out = [];
  let id = 0;
  const [y, mo, d] = startKey.split('-').map(Number);
  for (let i = 0; i < days; i++) {
    const day = new Date(y, mo - 1, d + i).getTime();
    const naps = rnd() < 0.15 ? 0 : ri(1, 4); // nogle dage uden lure giver meget lange vågenvinduer
    let t = day + 7 * H + ri(0, 60) * M;
    for (let n = 0; n < naps; n++) {
      t += ri(80, 200) * M;
      const len = ri(20, 150) * M;
      if (t + len > day + 19 * H) break;
      out.push({ id: 'p' + id++, type: 'nap', start: minute(t), end: minute(t + len), wakings: [] });
      t += len;
    }
    const ns = minute(day + 19 * H + ri(0, 120) * M), ne = minute(day + 30 * H + ri(0, 120) * M);
    const ws = [];
    let w = ns + ri(60, 180) * M;
    while (w < ne - 60 * M && ws.length < 6) {
      const len = ri(2, 45) * M;
      ws.push({ start: minute(w), end: minute(w + len), feed: rnd() < 0.5 });
      w += len + ri(40, 200) * M;
    }
    out.push({ id: 'n' + id++, type: 'night', start: ns, end: ne, wakings: ws });
  }
  // Sidste nat kører evt. stadig
  const last = out[out.length - 1];
  if (last.end > now) { last.end = null; last.wakings = last.wakings.filter(x => x.end < now); }
  return out.filter(s => s.start < now).map(s => ({ ...s, dayKey: U.keyOf(s.start) })).sort((a, b) => a.start - b.start);
}

// Reference: sover barnet i minuttet [t, t+1)?  Regler skrevet direkte ud fra beskrivelsen.
// Samlet vågentid i den opvågning, w hører til: registreringer med op til mergeWake min (standard 5) imellem
// er én opvågning; amning tæller ikke som vågen, når amning tæller som søvn.
function groupAwakeRef(wakings, w, now, rules) {
  const gap = (rules.mergeWake ?? 5) * M;
  const sorted = [...wakings].sort((a, b) => a.start - b.start);
  const groups = [];
  for (const x of sorted) {
    const g = groups[groups.length - 1], prev = g && g[g.length - 1];
    if (prev && gap > 0 && prev.end != null && x.start - prev.end <= gap) g.push(x);
    else groups.push([x]);
  }
  const mine = groups.find(g => g.includes(w));
  let t = 0;
  for (const x of mine) if (!(x.feed && rules.feedAsSleep !== false)) t += (x.end ?? now) - x.start;
  return t;
}
function asleepRef(all, t, now, rules) {
  for (const s of all) {
    const end = s.end ?? now;
    if (!(s.start <= t && t < end)) continue;
    for (const w of s.wakings || []) {
      const we = w.end ?? now;
      if (!(w.start <= t && t < we)) continue;
      const short = rules && rules.microWake > 0 && groupAwakeRef(s.wakings, w, now, rules) <= rules.microWake * M; // grænsen tæller med
      const feedSleep = rules && w.feed && rules.feedAsSleep !== false;
      if (!(short || feedSleep)) return null; // vågen
    }
    return s.type;
  }
  return null;
}

function checkDays(all, now, rules, label) {
  const c = S.makeCtx(all, rules, now);
  const keys = [...new Set(all.map(s => s.dayKey))];
  for (const k of keys) {
    const ds = U.dayStart(k), lim = Math.min(U.dayEnd(k), now);
    let nap = 0, night = 0;
    for (let t = ds; t < lim; t += M) {
      const a = asleepRef(all, t, now, rules);
      if (a === 'nap') nap += M;
      else if (a === 'night') night += M;
    }
    const d = S.daySummary(k, c);
    ok(`${label} ${k}: lur-søvn`, d.nap === nap, `${d.nap / M} mod ${nap / M}`);
    ok(`${label} ${k}: nattesøvn`, d.night === night, `${d.night / M} mod ${night / M}`);
    ok(`${label} ${k}: søvn + vågen = forløbet tid`, d.sleep + d.awake === lim - ds);
    const napsRef = all.filter(s => s.type === 'nap' && s.dayKey === k).length;
    ok(`${label} ${k}: antal lure`, d.napCount === napsRef);
  }
}

console.log('Søvn og vågentid minut for minut (tilfældige data)');
const RULES = [
  { microWake: 15, feedAsSleep: true, nightFrom: '19:00', nightTo: '07:00', longNap: 60 },
  { microWake: 0, feedAsSleep: false, nightFrom: '19:00', nightTo: '07:00', longNap: 60, mergeWake: 0 },
  { microWake: 25, feedAsSleep: false, nightFrom: '20:00', nightTo: '06:00', longNap: 45, mergeWake: 10 },
  { microWake: 15, feedAsSleep: true, nightFrom: '19:00', nightTo: '07:00', longNap: 60, mergeWake: 0 },
];
for (let run = 0; run < 12; run++) {
  const now = new Date(2026, 8, 10 + run, ri(0, 23), ri(0, 59)).getTime();
  const all = gen(U.addDays(U.keyOf(now), -6), 7, now);
  for (const r of RULES) checkDays(all, now, r, `kørsel ${run}, grænse ${r.microWake}`);
}
console.log('Sommertid og vintertid (døgn på 23 og 25 timer)');
for (const [y, mo, d] of [[2026, 3, 29], [2026, 10, 25]]) {
  const now = new Date(y, mo - 1, d + 2, 12).getTime();
  const all = gen(U.addDays(U.keyOf(new Date(y, mo - 1, d).getTime()), -2), 5, now);
  checkDays(all, now, RULES[0], `${d}/${mo}`);
  const len = U.dayEnd(U.keyOf(new Date(y, mo - 1, d).getTime())) - U.dayStart(U.keyOf(new Date(y, mo - 1, d).getTime()));
  ok(`${d}/${mo}: døgnet har ${mo === 3 ? 23 : 25} timer`, len === (mo === 3 ? 23 : 25) * H, len / H);
}

console.log('Opvågninger, amning og vågenvinduer mod referencer');
for (let run = 0; run < 20; run++) {
  const now = new Date(2026, 8, 15 + (run % 10), 12).getTime();
  const all = gen('2026-09-01', 14, now);
  for (const n of all.filter(s => s.type === 'night')) {
    const feeds = n.wakings.filter(w => w.feed).sort((a, b) => a.start - b.start);
    const f = Mo.feedsOf(n);
    ok('amninger tælles', f.length === feeds.length);
    feeds.forEach((w, i) => {
      ok('tid siden forrige amning (start til start)', i === 0 ? f[i].since == null : f[i].since === w.start - feeds[i - 1].start);
      if (i === 0) ok('første amning efter puttetid', f[0].fromBed === w.start - n.start);
    });
  }
  for (const s of all) {
    let prev = null;
    for (const o of all) if (o !== s && o.end != null && o.end <= s.start + M && (prev == null || o.end > prev)) prev = o.end;
    const ref = prev == null ? null : s.start - prev > 0 && s.start - prev < 12 * H ? s.start - prev : null;
    ok('vågen før søvnen', Mo.wakeBefore(s, all) === ref);
  }
}

console.log('Grænser for vågen før søvn');
{
  const base = new Date(2026, 8, 10, 7).getTime();
  const a = { id: 'a', type: 'night', start: base - 10 * H, end: base, wakings: [], dayKey: U.keyOf(base - 10 * H) };
  for (const [gap, exp] of [[11 * H + 59 * M, 11 * H + 59 * M], [12 * H, null], [9 * H + 30 * M, 9 * H + 30 * M], [0, null], [M, M]]) {
    const b = { id: 'b', type: 'nap', start: base + gap, end: base + gap + H, wakings: [], dayKey: U.keyOf(base + gap) };
    ok(`vågen før ved ${gap / M} min`, Mo.wakeBefore(b, [a, b]) === exp, Mo.wakeBefore(b, [a, b]));
  }
}

console.log('Statistik: gennemsnit og median mod referencer');
const med = a => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const mean = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
for (let run = 0; run < 10; run++) {
  const now = new Date(2026, 8, 20 + (run % 5), 15).getTime();
  const all = gen('2026-09-01', 25, now);
  const c = S.makeCtx(all, RULES[run % 3], now);
  const keys = S.periodKeys(14, c);
  const st = S.computeStats(keys, c);
  const q = S.qualify(keys, c), ev = new Set(q.events);
  const naps = all.filter(s => s.type === 'nap' && s.end != null && ev.has(s.dayKey));
  ok('typisk lurlængde = median', st.napLen === med(naps.map(s => Mo.sessSleep(s, now, c.settings))));
  const nights = all.filter(s => s.type === 'night' && s.end != null && ev.has(s.dayKey));
  ok('opvågninger pr. nat = gennemsnit', Math.abs(st.wakings - mean(nights.map(n => n.wakings.length))) < 1e-9);
  ok('amninger i alt', st.feedTotal === nights.reduce((t, n) => t + n.wakings.filter(w => w.feed).length, 0));
  const sums = q.full.map(k => S.daySummary(k, c));
  ok('søvn pr. døgn = gennemsnit af hele døgn', Math.abs(st.sleep - mean(sums.map(x => x.sleep))) < 1e-6);
  ok('antal hele døgn', st.days === q.full.length);
  ok('udeladte dage indgår ikke i døgn-gennemsnit', q.excluded.every(e => !q.full.includes(e.k)));
  const stretches = nights.map(n => { let best = 0, cur = n.start; for (const w of [...n.wakings].sort((a, b) => a.start - b.start)) { best = Math.max(best, w.start - cur); cur = w.end; } return Math.max(best, n.end - cur); });
  ok('længste søvn i træk afbrydes af alle opvågninger', st.stretch === med(stretches), `${st.stretch} mod ${med(stretches)}`);
}

console.log('Opslag af søvnperioder (hurtig søgning mod fuld gennemgang)');
{
  const now = new Date(2026, 8, 25, 12).getTime();
  const all = gen('2026-06-01', 110, now);
  // Et par meget lange søvnperioder (fx glemt at trykke "vågnede"), som opslaget også skal finde.
  for (const [d0, len] of [[10, 20], [40, 30], [75, 16]]) {
    const st = new Date(2026, 5, 1 + d0, 9).getTime();
    for (let i = all.length - 1; i >= 0; i--) if (all[i].start < st + len * H && (all[i].end ?? now) > st) all.splice(i, 1);
    all.push({ id: 'long' + d0, type: 'nap', start: st, end: st + len * H, wakings: [], dayKey: U.keyOf(st) });
  }
  all.sort((a, b) => a.start - b.start);
  const c = S.makeCtx(all, RULES[0], now);
  for (let i = 0; i < 300; i++) {
    const a = new Date(2026, 5, 1).getTime() + ri(0, 115 * 24) * H, b = a + ri(1, 48) * H;
    const ref = all.filter(s => s.start < b && (s.end ?? now) > a).map(s => s.id).join(',');
    ok('samme søvnperioder', S.overlapping(c, a, b).map(s => s.id).join(',') === ref);
  }
}

console.log('Indlæsning af tilfældigt ødelagte CSV-filer må aldrig give fejl eller ugyldige data');
{
  const now = new Date(2026, 8, 25, 12).getTime();
  const head = ['Dato', 'Type', 'Start', 'Slut', 'Hører til nat', 'Dagsnote'];
  const types = ['Lur', 'Nattesøvn', 'Opvågning', 'Amning', 'Note', 'Ukendt', ''];
  const junk = () => ['', 'x', '2026-13-45 99:99', '29.09.2026 06.55', '2026-09-2' + ri(0, 9) + ' ' + ri(0, 23) + ':' + String(ri(0, 59)).padStart(2, '0'), '"', ';;', '=SUM(A1)'][ri(0, 7)];
  let crashes = 0, invalid = 0;
  for (let i = 0; i < 400; i++) {
    const rows = [head.join(';')];
    for (let r = 0; r < ri(0, 30); r++) rows.push([junk(), types[ri(0, 6)], junk(), junk(), junk(), junk()].map(v => (rnd() < 0.5 ? '"' + v.replace(/"/g, '""') + '"' : v)).join(rnd() < 0.9 ? ';' : ','));
    try {
      const p = B.planImport(B.parseCSV(rows.join(rnd() < 0.5 ? '\n' : '\r\n')), [], now);
      if (p.error) continue;
      for (const s of p.sessions) {
        if (!(s.end == null || s.end > s.start)) invalid++;
        for (const w of s.wakings) if (w.start < s.start || w.start > (s.end ?? now) || (w.end != null && w.end < w.start)) invalid++;
      }
      const sorted = p.sessions.slice().sort((a, b) => a.start - b.start);
      for (let j = 1; j < sorted.length; j++) if (sorted[j].start < (sorted[j - 1].end ?? now)) invalid++;
    } catch (e) { crashes++; if (crashes < 3) console.log('   ', e.message); }
  }
  ok('ingen fejl ved 400 ødelagte filer', crashes === 0, crashes);
  ok('ingen ugyldige eller overlappende data', invalid === 0, invalid);
}

console.log(`\n${pass} OK, ${fail} FEJL`);
if (fail) console.log('Første fejl:\n  ' + firstFails.join('\n  '));
process.exit(fail ? 1 : 0);
