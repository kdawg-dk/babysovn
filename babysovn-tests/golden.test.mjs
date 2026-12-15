// Referencetest (golden) for de rene beregninger på rigtige data (28. sep.–23. okt.), låst fast i tid.
// Bruges ved refaktorering: resultaterne skal være identiske før og efter. --save gemmer en ny reference.
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)), app = process.env.APP || path.join(here, '..', 'babysovn');
const imp = m => import(pathToFileURL(path.join(app, 'js', m)).href);
const S = await imp('stats.js'), F = await imp('forecast.js');
const MIN = 6e4, key = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const raw = JSON.parse(fs.readFileSync(path.join(here, 'golden', 'data.json'))).map(s => ({ ...s, dayKey: key(s.start) })).sort((a, b) => a.start - b.start);
const set = { name: 'Vincent', nightFrom: '19:00', nightTo: '07:00', microWake: 15, mergeWake: 5, feedAsSleep: true, shortNap: 45, longNap: 90, morningLead: 120 };
const NOW = new Date(2026, 9, 24, 9, 0).getTime();
const out = { forecast: [], stats: {}, days: {} };
const ctxAt = ref => S.makeCtx(raw.filter(s => s.start < ref).map(s => (s.end && s.end > ref ? { ...s, end: null, wakings: (s.wakings || []).filter(w => w.start < ref) } : s)), set, ref);
const days = [...new Set(raw.map(s => s.dayKey))].sort();
for (const day of days) {
  const naps = raw.filter(s => s.type === 'nap' && s.dayKey === day && s.end), m = raw.find(s => s.type === 'night' && s.end && key(s.end) === day && new Date(s.end).getHours() < 12);
  const refs = [...(m ? [m.end + 30 * MIN] : []), ...naps.map(n => n.end + 10 * MIN), ...naps.map(n => n.start + 20 * MIN)];
  for (const ref of refs) {
    const f = F.forecast(ctxAt(ref));
    out.forecast.push(f ? { ref, N: f.best.N, bed: f.best.bed, planBed: f.best.planBed, wLast: Math.round(f.best.wLast), cutNow: f.best.cutNow, curEnd: f.best.curEnd, steps: f.best.steps, typ: f.typicalBed, hist: f.historyDays, plans: f.plans.map(p => [p.N, p.bed, Math.round(p.score)]) } : { ref, none: true });
  }
}
const c = S.makeCtx(raw, set, NOW);
for (const n of [7, 14, 30]) {
  const keys = S.periodKeys(n, c), st = S.computeStats(keys, c);
  out.stats[n] = JSON.parse(JSON.stringify(st, (k, v) => (v instanceof Set ? [...v] : v instanceof Map ? [...v] : v)));
  out.stats[n + '_qualify'] = S.qualify(keys, c);
}
for (const d of days) out.days[d] = S.daySummary(d, c);
const file = path.join(here, 'golden', 'pure.json'), now = JSON.stringify(out, null, 1);
if (process.argv.includes('--save') || !fs.existsSync(file)) { fs.writeFileSync(file, now); console.log(`Reference gemt: ${out.forecast.length} forslag, ${Object.keys(out.days).length} dage, statistik for 7/14/30 dage`); }
const ref = fs.readFileSync(file, 'utf8');
if (ref === now) console.log(`Referencetest (beregninger): identisk · ${out.forecast.length} forslag, ${Object.keys(out.days).length} dage\n1 OK, 0 FEJL`);
else {
  const a = ref.split('\n'), b = now.split('\n'), i = a.findIndex((l, j) => l !== b[j]);
  console.log(`  FEJL referencetest (beregninger) afviger fra linje ${i + 1}:\n   før: ${a.slice(i, i + 3).join(' ')}\n   nu:  ${b.slice(i, i + 3).join(' ')}\n0 OK, 1 FEJL`);
  process.exitCode = 1;
}
