// Enhedstests af beregningerne i js/stats.js. Kører direkte i Node uden browser:  node stats.test.mjs
// Beregningerne er rene funktioner, så testene giver dem data og et fast "nu".
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = process.env.APP || path.join(here, '..', 'babysovn');
const S = await import(pathToFileURL(path.join(app, 'js', 'stats.js')).href);
const U = await import(pathToFileURL(path.join(app, 'js', 'util.js')).href);
// Tæller opvågningen w som søvn? wakings = nattens opvågninger (standard: kun w selv).
const asSleep = (mod, w, rules, now, wakings = [w]) => mod.sleepingWakings(wakings, rules, now).has(w);

let pass = 0, fail = 0;
const ok = (name, cond, info = '') => { if (cond) pass++; else fail++; console.log((cond ? '  OK   ' : '  FEJL ') + name + (cond ? '' : '  ' + info)); };
const H = 3600e3, M = 60e3;
const SET = { nightFrom: '19:00', nightTo: '07:00', longNap: 60 };
const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
let n = 0;
const sess = (type, start, end, wakings = []) => ({ id: 's' + n++, type, start, end, wakings, dayKey: U.keyOf(start) });
const ctxOf = (list, now, settings = SET) => S.makeCtx(list.slice().sort((a, b) => a.start - b.start), settings, now);

// Almindelige dage: nat 19–07, lure 09:30–10:30 og 13:30–15:00
function normalDays(from, days, opts = {}) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(from); d.setDate(d.getDate() + i);
    const [y, mo, dd] = [d.getFullYear(), d.getMonth() + 1, d.getDate()];
    out.push(sess('nap', at(y, mo, dd, 9, 30), at(y, mo, dd, 10, 30)));
    out.push(sess('nap', at(y, mo, dd, 13, 30), at(y, mo, dd, 15, 0)));
    const w = opts.feeds ? [{ start: at(y, mo, dd, 23, 0), end: at(y, mo, dd, 23, 20), feed: true }, { start: at(y, mo, dd + 1, 2, 30), end: at(y, mo, dd + 1, 2, 50), feed: true }] : [];
    out.push(sess('night', at(y, mo, dd, 19, 0), at(y, mo, dd + 1, 7, 0), w));
  }
  return out;
}

console.log('Grundberegninger');
{
  const now = at(2026, 9, 20, 12);
  const c = ctxOf(normalDays(at(2026, 9, 10), 10), now);
  const d = S.daySummary('2026-09-15', c);
  // søvn 00–07 (7 t) + lure 2,5 t + nat 19–24 (5 t) = 14,5 t
  ok('søvn i døgnet klippes ved midnat', d.sleep === 14.5 * H, U.fmtDur(d.sleep));
  ok('vågentid = 24 t − søvn', d.awake === 9.5 * H, U.fmtDur(d.awake));
  ok('antal lure', d.napCount === 2);
  const st = S.computeStats(S.periodKeys(7, c), c);
  ok('nattesøvn pr. nat = 12 t', st.nightLen === 12 * H, U.fmtDur(st.nightLen));
  ok('typisk vågenvindue (median)', st.window === 3 * H, U.fmtDur(st.window));
  ok('typisk puttetid 19:00', U.fmtMin(st.bed) === '19:00', st.bed);
  ok('typisk morgen 07:00', U.fmtMin(st.morning) === '07:00', st.morning);
}

console.log('Frasortering');
{
  const now = at(2026, 9, 20, 12);
  const list = normalDays(at(2026, 9, 10), 10).filter(s => !(s.dayKey === '2026-09-14' && s.type === 'night'));
  // 17/9: kort nat (kun 2 t) → dagen efter afviger stærkt
  const idx = list.findIndex(s => s.dayKey === '2026-09-17' && s.type === 'night');
  list[idx] = sess('night', at(2026, 9, 17, 19), at(2026, 9, 17, 21));
  list.push(sess('night', at(2026, 9, 17, 23, 30), at(2026, 9, 18, 0, 30)));
  const c = ctxOf(list, now);
  const q = S.qualify(S.periodKeys(10, c), c);
  const why = Object.fromEntries(q.excluded.map(e => [e.k, e.why]));
  ok('dag uden nattesøvn udelades fra døgn-gennemsnit', /nattesøvnen mangler/i.test(why['2026-09-14'] || ''), JSON.stringify(why));
  ok('første dag mangler natten før', /natten før mangler/i.test(why['2026-09-10'] || ''));
  ok('dag med stor afvigelse udelades helt', /Afviger meget/.test(why['2026-09-18'] || ''), JSON.stringify(why));
  ok('afvigelse under 3 t tæller med', !q.excluded.some(e => e.k === '2026-09-12'));
}

console.log('Amning');
{
  const now = at(2026, 9, 20, 12);
  const c = ctxOf(normalDays(at(2026, 9, 10), 10, { feeds: true }), now);
  const st = S.computeStats(S.periodKeys(7, c), c);
  ok('amninger pr. nat', st.feeds === 2);
  ok('typisk tid mellem amninger (start til start) = 3 t 30 min', st.feedGap === 3.5 * H, U.fmtDur(st.feedGap));
  ok('første amning efter puttetid = 4 t', st.firstFeed === 4 * H, U.fmtDur(st.firstFeed));
  ok('typisk interval til ringen', S.typicalFeedGap(c) === 3.5 * H);
}

console.log('Lur eller nat');
{
  const now = at(2026, 9, 20, 12);
  const c = ctxOf(normalDays(at(2026, 9, 10), 10), now);
  ok('frokostlur → lur', S.classify(at(2026, 9, 20, 12), at(2026, 9, 20, 13), null, c) === 'nap');
  ok('lang søvn → nat', S.classify(at(2026, 9, 20, 11), at(2026, 9, 20, 17), null, c) === 'night');
  ok('20:00–06:30 → nat', S.classify(at(2026, 9, 19, 20), at(2026, 9, 20, 6, 30), 'x', ctxOf([], now)) === 'night');
  ok('morgenlur kort efter natten → lur', S.classify(at(2026, 9, 20, 7, 30), at(2026, 9, 20, 8, 15), null, c) === 'nap');
  const nap = sess('nap', at(2026, 9, 20, 18, 30), null);
  ok('lur fra 18:30 bliver nat efter 19:15', S.napShouldBeNight(nap, ctxOf([nap], at(2026, 9, 20, 19, 20))));
  ok('manuelt valgt lur bevares', !S.napShouldBeNight({ ...nap, manual: true }, ctxOf([nap], at(2026, 9, 20, 19, 20))));
  ok('eftermiddagslur ændres ikke', !S.napShouldBeNight(sess('nap', at(2026, 9, 20, 14), null), ctxOf([], at(2026, 9, 20, 15))));
}

console.log('Glemt "Op for dagen"');
{
  const night = sess('night', at(2026, 9, 19, 19), null);
  ok('natten kører kl. 10 → glemt', S.staleNight(night, ctxOf([night], at(2026, 9, 20, 10))));
  ok('kl. 07:30 → almindelig morgen', !S.staleNight(night, ctxOf([night], at(2026, 9, 20, 7, 30))));
}

console.log('Sommertid');
{
  const list = [sess('night', at(2026, 3, 27, 19), at(2026, 3, 28, 7)), sess('night', at(2026, 3, 28, 19), at(2026, 3, 29, 7)), sess('nap', at(2026, 3, 29, 10), at(2026, 3, 29, 11)), sess('night', at(2026, 3, 29, 19), at(2026, 3, 30, 7))];
  const c = ctxOf(list, at(2026, 4, 1));
  const d = S.daySummary('2026-03-29', c);
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const dayLen = U.dayEnd('2026-03-29') - U.dayStart('2026-03-29');
  ok(`søvn + vågentid = døgnets længde (${dayLen / H} t i ${tz})`, d.sleep + d.awake === dayLen);
}

console.log('Hurtig opslag');
{
  const list = normalDays(at(2024, 9, 1), 730);
  const c = ctxOf(list, at(2026, 9, 1));
  const t0 = performance.now();
  for (let i = 0; i < 200; i++) S.daySummary('2025-06-15', c);
  const ms = (performance.now() - t0) / 200;
  ok(`daySummary med 2 års data: ${ms.toFixed(3)} ms`, ms < 1);
  const brute = list.filter(s => s.start < U.dayEnd('2025-06-15') && s.end > U.dayStart('2025-06-15')).length;
  ok('opslag finder de samme søvnperioder som fuld gennemgang', S.overlapping(c, U.dayStart('2025-06-15'), U.dayEnd('2025-06-15')).length === brute);
}


console.log('Korte opvågninger og amning');
{
  const M5 = U => U;
  const night = sess('night', at(2026, 9, 19, 19), at(2026, 9, 20, 7), [
    { start: at(2026, 9, 19, 22), end: at(2026, 9, 19, 22, 10) },
    { start: at(2026, 9, 20, 1), end: at(2026, 9, 20, 1, 25), feed: true },
    { start: at(2026, 9, 20, 4), end: at(2026, 9, 20, 4, 40) },
  ]);
  const Mo = await import(pathToFileURL(path.join(app, 'js', 'model.js')).href);
  ok('standard: kun den lange opvågning trækkes fra', Mo.sessSleep(night, at(2026, 9, 21), SET) === 12 * H - 40 * M);
  ok('uden regler: alle trækkes fra', Mo.sessSleep(night, at(2026, 9, 21)) === 12 * H - 75 * M);
  ok('amning som vågen, grænse 15', Mo.sessSleep(night, at(2026, 9, 21), { ...SET, feedAsSleep: false }) === 12 * H - 65 * M);
  ok('grænse 0 og amning som vågen = uden regler', Mo.sessSleep(night, at(2026, 9, 21), { ...SET, microWake: 0, feedAsSleep: false }) === 12 * H - 75 * M);
  const c = ctxOf([night], at(2026, 9, 21));
  const st = S.computeStats(['2026-09-19'], c);
  ok('længste søvn i træk afbrydes stadig af alle opvågninger', st.stretch === 3 * H, U.fmtDur(st.stretch));
  ok('antal opvågninger uændret', st.wakings === 3);
  M5(0);
}

console.log('Grænsen for korte opvågninger tæller med');
{
  const Mo = await import(pathToFileURL(path.join(app, 'js', 'model.js')).href);
  const at0 = at(2026, 9, 20, 1);
  const w = len => ({ start: at0, end: at0 + len });
  ok('præcis 15 min tæller som søvn', asSleep(Mo, w(15 * M), SET, at0 + H) === true);
  ok('15 min og 1 sekund tæller som vågen', asSleep(Mo, w(15 * M + 1000), SET, at0 + H) === false);
  ok('præcis 25 min med grænse 25 tæller som søvn', asSleep(Mo, w(25 * M), { ...SET, microWake: 25 }, at0 + H) === true);
  ok('grænse 0: også 1 min tæller som vågen', asSleep(Mo, w(M), { ...SET, microWake: 0, feedAsSleep: false }, at0 + H) === false);
  ok('igangværende opvågning: søvn indtil 15 min, derefter vågen', asSleep(Mo, { start: at0, end: null }, SET, at0 + 15 * M) && !asSleep(Mo, { start: at0, end: null }, SET, at0 + 16 * M));
}

console.log('Tre slags lure og morgenvindue');
{
  const Sx = await import(pathToFileURL(path.join(app, 'js', 'stats.js')).href);
  const set3 = { ...SET, shortNap: 45, longNap: 90 };
  ok('44 min er kort', Sx.napKind(44 * M, set3) === 'short');
  ok('præcis 45 min er mellemlang', Sx.napKind(45 * M, set3) === 'mid');
  ok('præcis 1 t 30 min er mellemlang', Sx.napKind(90 * M, set3) === 'mid');
  ok('1 t 31 min er lang', Sx.napKind(91 * M, set3) === 'long');
  const naps = [30, 50, 70, 95, 120].map((m, i) => sess('nap', at(2026, 9, 10 + i, 10), at(2026, 9, 10 + i, 10, m)));
  const c = ctxOf(naps, at(2026, 9, 20), set3);
  const st = Sx.computeStats(Sx.periodKeys(14, c), c);
  const mw = (lead, h, mi) => Sx.morningWindow({ now: at(2026, 9, 20, h, mi), settings: { ...set3, morningLead: lead } });
  ok('standard (2 t): fra kl. 05:00', !mw(120, 4, 55) && mw(120, 5, 0));
  ok('1 t: fra kl. 06:00, ikke kl. 05:30', !mw(60, 5, 30) && mw(60, 6, 0));
  ok('15 min: fra kl. 06:45', !mw(15, 6, 40) && mw(15, 6, 45));
  ok('4 t: fra kl. 03:00', !mw(240, 2, 55) && mw(240, 3, 0));
  ok('slutter 2 t efter nattetid', mw(60, 8, 55) && !mw(60, 9, 5));
}

console.log('Indsigts mål giver samme tal som statistikken');
{
  const Mx = await import(pathToFileURL(path.join(app, 'js', 'metrics.js')).href);
  const Sx = await import(pathToFileURL(path.join(app, 'js', 'stats.js')).href);
  const list = [];
  for (let i = 0; i < 12; i++) {
    const d0 = at(2026, 9, 3 + i);
    list.push(sess('night', d0 + 19.5 * H + i * 7 * M, d0 + 30.7 * H - i * 3 * M, i % 3 ? [{ start: d0 + 23 * H, end: d0 + 23 * H + 25 * M, feed: i % 2 === 0 }, { start: d0 + 26 * H, end: d0 + 26 * H + 8 * M }] : []));
    list.push(sess('nap', d0 + 9 * H + i * M, d0 + 10.3 * H), sess('nap', d0 + 13.2 * H, d0 + 14 * H + i * 2 * M));
  }
  const c = ctxOf(list, at(2026, 9, 16, 12)), keys = Sx.periodKeys(14, c), st = Sx.computeStats(keys, c);
  const near = (a, b) => (a == null && b == null) || Math.abs(a - b) < 1e-6;
  for (const [id, f] of [['sleep', 'sleep'], ['night', 'nightLen'], ['nap', 'napTotal'], ['stretch', 'stretch'], ['wakings', 'wakings'], ['feeds', 'feeds'], ['firstFeed', 'firstFeed'], ['napCount', 'napCount'], ['bed', 'bed'], ['morning', 'morning']])
    ok(`${id} = computeStats.${f}`, near(Mx.aggregate(id, Mx.series(id, keys, c)), st[f]), [Mx.aggregate(id, Mx.series(id, keys, c)), st[f]].join(' / '));
}

console.log('Opvågninger tæt på hinanden er én opvågning');
{
  const Md = await import(pathToFileURL(path.join(app, 'js', 'model.js')).href);
  const t0 = at(2026, 9, 20, 1), R = (m = 5) => ({ ...SET, microWake: 15, feedAsSleep: true, mergeWake: m });
  const a = { start: t0, end: t0 + 8 * M }, b = { start: t0 + 10 * M, end: t0 + 19 * M };
  ok('8 + 9 min med 2 min imellem (samles ved 5 min): 17 min er vågen', !asSleep(Md, a, R(), t0 + H, [a, b]) && !asSleep(Md, b, R(), t0 + H, [a, b]));
  ok('samme uden sammenlægning (0): hver for sig under 15 min er søvn', asSleep(Md, a, R(0), t0 + H, [a, b]) && asSleep(Md, b, R(0), t0 + H, [a, b]));
  ok('2 min imellem samles ikke ved 1 min', Md.wakeEpisodes([a, b], R(1)).length === 2 && Md.wakeEpisodes([a, b], R(2)).length === 1);
  const f = { start: t0, end: t0 + 10 * M, feed: true }, w = { start: t0 + 10 * M, end: t0 + 49 * M };
  ok('amning efterfulgt af opvågning er én opvågning', Md.wakeEpisodes([f, w], R()).length === 1);
  ok('amningen tæller stadig som søvn, resten som vågen', asSleep(Md, f, R(), t0 + H, [f, w]) && !asSleep(Md, w, R(), t0 + H, [f, w]));
  const f2 = { start: t0, end: t0 + 20 * M, feed: true }, w2 = { start: t0 + 21 * M, end: t0 + 31 * M };
  ok('amning 20 min + opvågning 10 min: kun de 10 vågne min tæller i 15-min-reglen', asSleep(Md, w2, R(), t0 + H, [f2, w2]));
}

// ---------- Forslag til lur og puttetid (model K)
{
  const F = await import(pathToFileURL(path.join(app, 'js', 'forecast.js')).href);
  console.log('Forslag til lur og puttetid (model K)');
  const key = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const D = new Date(2026, 9, 24).getTime(), at = (d, h, m = 0) => D + d * 86400e3 + h * 3600e3 + m * 60e3, hhmm = t => new Date(t).toTimeString().slice(0, 5);
  const set = { nightFrom: '19:00', nightTo: '07:00', microWake: 15, mergeWake: 5, feedAsSleep: true, shortNap: 45, longNap: 90 };
  // 14 dage: skiftevis 3 og 2 lure, op 06:45, putning 19:30
  const hist = (n = 14, extra = () => []) => {
    const out = [];
    for (let i = 1; i <= n; i++) {
      const d = -i;
      out.push({ id: 'h' + i, type: 'night', start: at(d - 1, 19, 30), end: at(d, 6, 45), wakings: [] }, ...extra(d, i));
      if (i % 2) out.push({ id: 'a' + i, type: 'nap', start: at(d, 9), end: at(d, 10, 15) }, { id: 'b' + i, type: 'nap', start: at(d, 12, 30), end: at(d, 13, 30) }, { id: 'c' + i, type: 'nap', start: at(d, 16), end: at(d, 16, 30) });
      else out.push({ id: 'a' + i, type: 'nap', start: at(d, 9, 15), end: at(d, 10, 45) }, { id: 'b' + i, type: 'nap', start: at(d, 14), end: at(d, 15, 15) });
    }
    return out;
  };
  const run = (list, now, extra = {}) => F.forecast(S.makeCtx(list.map(x => ({ wakings: [], ...x, dayKey: key(x.start) })).sort((a, b) => a.start - b.start), { ...set, ...extra }, now));
  const today = (wakeH, wakeM, naps = []) => [{ id: 'n0', type: 'night', start: at(-1, 19, 30), end: at(0, wakeH, wakeM), wakings: [] }, ...naps];
  const f1 = run([...hist(), ...today(6, 45, [{ id: 'x', type: 'nap', start: at(0, 9), end: at(0, 10, 15) }])], at(0, 10, 25));
  ok('efter 1. lur: puttetid inden for tidligst–senest (19:00–20:45)', f1 && f1.best.bed >= at(0, 19) && f1.best.bed <= at(0, 20, 45), f1 && hhmm(f1.best.bed));
  ok('sidste vindue inden for 3–4¼ t', f1 && f1.best.wLast >= 180 - 1 && f1.best.wLast <= 255 + 1, f1 && f1.best.wLast);
  ok('alle vinduer mindst 2 t', f1 && f1.best.w.every(x => x >= 120 - 1), f1 && f1.best.w.join('/'));
  ok('historikken bruges (21 dage, her 14)', f1 && f1.historyDays === 14, f1 && f1.historyDays);
  const late = run([...hist(), ...today(7, 45, [{ id: 'x', type: 'nap', start: at(0, 10), end: at(0, 11, 15) }])], at(0, 11, 25));
  ok('sen opvågning (07:45): puttetid senere end ved 06:45', late && late.best.bed >= f1.best.bed, late && hhmm(late.best.bed) + ' / ' + hhmm(f1.best.bed));
  // Lurstykker med under 30 min imellem regnes som én lur
  const frag = run([...hist(), ...today(6, 45, [{ id: 'x', type: 'nap', start: at(0, 9), end: at(0, 9, 40) }, { id: 'y', type: 'nap', start: at(0, 9, 50), end: at(0, 10, 15) }])], at(0, 10, 25));
  ok('to lurstykker med 10 min imellem: regnet som én lur (næste er 2. lur)', frag && frag.done.length === 1 && (!frag.best.steps[0] || frag.best.steps[0].nap === 2), frag && frag.done.length);
  // Forældede rytmer: 3-lure-dage, der ikke er set de seneste 10 dage, bruges ikke
  const two = []; for (let i = 1; i <= 21; i++) { const d = -i; two.push({ id: 'h' + i, type: 'night', start: at(d - 1, 19, 30), end: at(d, 6, 45) }); if (i > 12) two.push({ id: 'a' + i, type: 'nap', start: at(d, 9), end: at(d, 9, 45) }, { id: 'b' + i, type: 'nap', start: at(d, 12, 30), end: at(d, 13) }, { id: 'c' + i, type: 'nap', start: at(d, 16), end: at(d, 16, 30) }); else two.push({ id: 'a' + i, type: 'nap', start: at(d, 9, 15), end: at(d, 10, 45) }, { id: 'b' + i, type: 'nap', start: at(d, 14), end: at(d, 15, 30) }); }
  const ft = run([...two, ...today(6, 45)], at(0, 7, 15));
  ok('3-lure-dage over 10 dage gamle bruges ikke: forslaget er 2 lure', ft && ft.best.N === 2 && ft.typicalNaps === 2, ft && ft.best.N);
  // Afkortning: sen lur, der ellers giver puttetid efter senest
  const cut = run([...hist(), ...today(6, 45, [{ id: 'x', type: 'nap', start: at(0, 9), end: at(0, 10, 15) }, { id: 'z', type: 'nap', start: at(0, 16, 30), end: null }])], at(0, 16, 40), { bedLate: '20:30' });
  ok('sen 2. lur i gang (16:30): puttetid ikke efter senest (20:30), og luren afkortes (væk ham)', cut && cut.best.bed <= at(0, 20, 30) && cut.best.cutNow && cut.best.wLast >= 180 - 1, cut && `${hhmm(cut.best.bed)} væk ${hhmm(cut.best.curEnd)} vindue ${cut.best.wLast}`);
  ok('natten i gang: intet forslag', run([...hist(), { id: 'n0', type: 'night', start: at(-1, 19, 30), end: at(0, 6, 45) }, { id: 'n1', type: 'night', start: at(0, 19, 30), end: null }], at(0, 21)) === null);
  ok('før op for dagen: intet forslag', run([...hist(), { id: 'n0', type: 'night', start: at(-1, 19, 30), end: null }], at(0, 5)) === null);
  ok('uden historik: vejledende værdier, stadig inden for rammerne', (() => { const g = run(today(6, 45), at(0, 7, 15)); return g && g.historyDays === 0 && g.best.bed >= at(0, 19) && g.best.bed <= at(0, 20, 45); })());

  // ---- Tilsigtet vågentid
  console.log('Forslag med tilsigtet vågentid');
  const Mo = await import(pathToFileURL(path.join(app, 'js', 'model.js')).href);
  const sp = F.fcSpread([100, 200, 300], [0, 0, 0], [1e9, 1e9, 1e9], 60);
  ok('fordeling: +60 min på 100/200/300 giver +10/+20/+30', sp.map(Math.round).join('/') === '110/220/330', sp.join('/'));
  const sp2 = F.fcSpread([100, 200, 300], [0, 0, 0], [105, 1e9, 1e9], 60);
  ok('fordeling: et vindue ved loftet → resten fordeles på de andre', Math.round(sp2[0]) === 105 && Math.round(sp2.reduce((a, x) => a + x, 0)) === 660, sp2.join('/'));
  const sp3 = F.fcSpread([150, 200], [120, 180], [240, 255], -200);
  ok('fordeling: kan ikke komme under rammerne', Math.round(sp3[0]) === 120 && Math.round(sp3[1]) === 180, sp3.join('/'));
  const L1 = [...hist(), ...today(6, 45, [{ id: 'x', type: 'nap', start: at(0, 9, 15), end: at(0, 10, 45) }])], T1 = at(0, 10, 55);
  const awakeOf = (f, list, now) => { const c = S.makeCtx(list.map(x => ({ wakings: [], ...x, dayKey: key(x.start) })).sort((a, b) => a.start - b.start), set, now); const p = f.best;
    const slept = c.all.filter(s => s.type === 'nap' && s.start >= f.wake && s.start <= now).reduce((t, s) => t + Mo.sessSleep(s, now, c.settings), 0);
    return (p.bed - f.wake - slept - (f.cur ? p.curEnd - now : 0) - p.steps.reduce((t, s) => t + s.end - s.start, 0)) / 6e4; };
  const g0 = run(L1, T1), gOff = run(L1, T1, { awakeTarget: 0 });
  ok('målet "Fra" (0): præcis som uden indstilling', JSON.stringify(g0.best) === JSON.stringify(gOff.best) && gOff.goal === null);
  const a0 = awakeOf(g0, L1, T1);
  const gUp = run(L1, T1, { awakeTarget: Math.round(a0) + 45 }), gDn = run(L1, T1, { awakeTarget: Math.round(a0) - 30 });
  ok('mål 45 min over planen: vågen i alt rammer målet (±5 min)', Math.abs(gUp.best.awake - (Math.round(a0) + 45)) <= 5, `${gUp.best.awake} / ${Math.round(a0) + 45}`);
  ok('vågentiden i planen = uafhængigt regnet (putning − op − lursøvn)', Math.abs(awakeOf(gUp, L1, T1) - gUp.best.awake) <= 1, `${awakeOf(gUp, L1, T1)} / ${gUp.best.awake}`);
  ok('mål over: puttetid senere, men ikke efter senest', gUp.best.bed > g0.best.bed && gUp.best.bed <= at(0, 20, 45), `${hhmm(gUp.best.bed)} / ${hhmm(g0.best.bed)}`);
  ok('mål over: næste lur senere (forskellen fordeles også på vinduet før luren)', gUp.best.N === g0.best.N ? gUp.best.steps[0].start > g0.best.steps[0].start : true, `${hhmm(gUp.best.steps[0]?.start)} / ${hhmm(g0.best.steps[0]?.start)}`);
  ok('mål over: vinduer inden for rammerne (2–4 t, sidste 3–4¼ t)', gUp.best.w.every(x => x >= 119 && x <= 241) && gUp.best.wLast >= 179 && gUp.best.wLast <= 256, gUp.best.w.join('/') + '+' + gUp.best.wLast);
  ok('mål under: puttetid tidligere og vågen i alt tættere på målet', gDn.best.bed < g0.best.bed && Math.abs(gDn.best.awake - (Math.round(a0) - 30)) < Math.abs(a0 - (Math.round(a0) - 30)), `${hhmm(gDn.best.bed)} vågen ${gDn.best.awake}`);
  const gHi = run(L1, T1, { awakeTarget: 13 * 60 });
  ok('urealistisk højt mål (13 t): puttetid højst senest, vinduer højst ved loftet', gHi.best.bed <= at(0, 20, 45) && gHi.best.w.every(x => x <= 241) && gHi.best.wLast <= 256 && gHi.best.awake < 13 * 60, `${hhmm(gHi.best.bed)} vågen ${gHi.best.awake}`);
  const gLo = run(L1, T1, { awakeTarget: 8 * 60 });
  ok('urealistisk lavt mål (8 t): puttetid ikke før tidligst', gLo.best.bed >= at(0, 19), hhmm(gLo.best.bed));
  // Lur i gang med mål: "væk ham", hvis puttetiden ellers kommer efter senest
  const Lc = [...hist(), ...today(6, 45, [{ id: 'x', type: 'nap', start: at(0, 9), end: at(0, 10, 15) }, { id: 'z', type: 'nap', start: at(0, 16, 30), end: null }])];
  const gc = run(Lc, at(0, 16, 40), { bedLate: '20:30', awakeTarget: 11 * 60 });
  ok('lur i gang 16:30 med højt mål: puttetid ikke efter senest, og vågentiden regnes rigtigt', gc.best.bed <= at(0, 20, 30) && Math.abs(awakeOf(gc, Lc, at(0, 16, 40)) - gc.best.awake) <= 1, `${hhmm(gc.best.bed)} ${gc.best.awake} / ${awakeOf(gc, Lc, at(0, 16, 40))}`);
  // Afkortning af sidste lur, når målet ellers giver puttetid efter senest
  const Lk = [...hist(), ...today(6, 45, [{ id: 'x', type: 'nap', start: at(0, 9, 15), end: at(0, 10, 45) }])];
  const gk = run(Lk, at(0, 10, 55), { awakeTarget: 11 * 60 + 30, bedLate: '20:00' });
  ok('højt mål og senest 20:00: puttetid højst 20:00', gk.best.bed <= at(0, 20), hhmm(gk.best.bed));
}

// ---------- Faldt selv til ro: hver registrering for sig (uafhængigt af sammenlægningen)
{
  const Mo2 = await import(pathToFileURL(path.join(app, 'js', 'model.js')).href);
  console.log('Faldt selv til ro');
  const t0 = 1_800_000_000_000, mm = 60e3, w = (a, b, o = {}) => ({ start: t0 + a * mm, end: t0 + b * mm, ...o });
  const sc = ws => Mo2.selfCalm(ws);
  ok('selv, så selv (2 min imellem): 2 af 2 klaret selv', JSON.stringify(sc([w(0, 3, { self: true }), w(5, 9, { self: true })])) === '{"stated":2,"self":2}');
  ok('selv, så hjælp (2 min imellem): 1 af 2', JSON.stringify(sc([w(0, 3, { self: true }), w(5, 20, { self: false })])) === '{"stated":2,"self":1}');
  ok('amning (hjælp), så lagt ned og faldt selv til ro: 1 af 2', JSON.stringify(sc([w(0, 10, { feed: true, self: false }), w(10, 49, { self: true })])) === '{"stated":2,"self":1}');
  ok('amning alene: 0 af 1 (hjælp)', JSON.stringify(sc([w(0, 10, { feed: true, self: false })])) === '{"stated":1,"self":0}');
  ok('ældre opvågninger uden angivelse tæller ikke med', JSON.stringify(sc([w(0, 3), w(60, 70, { self: true })])) === '{"stated":1,"self":1}');
}

// ---------- Forslag på en dag med skift fra sommer- til vintertid (25. okt. 2026 har 25 timer)
{
  const F3 = await import(pathToFileURL(path.join(app, 'js', 'forecast.js')).href);
  console.log('Forslag på en dag med tidsskift');
  const key = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const wall = (y, mo, d, h, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime(), all = [];
  for (let i = 1; i <= 14; i++) {
    const d = 25 - i;
    all.push({ id: 'n' + i, type: 'night', start: wall(2026, 10, d - 1, 19, 30), end: wall(2026, 10, d, 6, 45), wakings: [] }, { id: 'a' + i, type: 'nap', start: wall(2026, 10, d, 9, 15), end: wall(2026, 10, d, 10, 30) }, { id: 'b' + i, type: 'nap', start: wall(2026, 10, d, 14), end: wall(2026, 10, d, 15, 15) });
  }
  all.push({ id: 'n0', type: 'night', start: wall(2026, 10, 24, 19, 30), end: wall(2026, 10, 25, 6, 45), wakings: [] }, { id: 'x', type: 'nap', start: wall(2026, 10, 25, 9, 15), end: wall(2026, 10, 25, 10, 30) });
  const list = all.map(x => ({ wakings: [], ...x, dayKey: key(x.start) })).sort((a, b) => a.start - b.start);
  const set = { nightFrom: '19:00', nightTo: '07:00', microWake: 15, mergeWake: 5, feedAsSleep: true, shortNap: 45, longNap: 90 };
  const f = F3.forecast(S.makeCtx(list, set, wall(2026, 10, 25, 10, 40)));
  const clock = t => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); }, hhmm = t => new Date(t).toTimeString().slice(0, 5);
  ok('25. okt. (25 timer): puttetid mellem kl. 19:00 og 20:45 på uret', f && clock(f.best.bed) >= 19 * 60 && clock(f.best.bed) <= 20 * 60 + 45, f && hhmm(f.best.bed));
  ok('25. okt.: typisk puttetid står som kl. 19:30 (som de andre dage)', f && hhmm(f.typicalBed) === '19:30', f && hhmm(f.typicalBed));
  const fg = F3.forecast(S.makeCtx(list, { ...set, awakeTarget: 10 * 60 + 30 }, wall(2026, 10, 25, 10, 40)));
  ok('25. okt. med mål 10 t 30 min: puttetid mellem 19:00 og 20:45 på uret, og målet ramt', fg && clock(fg.best.bed) >= 19 * 60 && clock(fg.best.bed) <= 20 * 60 + 45 && Math.abs(fg.best.awake - 630) <= 5, fg && `${hhmm(fg.best.bed)} ${fg.best.awake}`);
  ok('25. okt.: næste lur ca. kl. 14:00 (som de andre dage)', f && f.best.steps[0] && Math.abs(clock(f.best.steps[0].start) - 14 * 60) <= 15, f && f.best.steps[0] && hhmm(f.best.steps[0].start));
}

// ---------- Opvågninger, der faldt selv til ro og var korte, tæller ikke som opvågning
{
  const Mo = await import(pathToFileURL(path.join(app, 'js', 'model.js')).href);
  console.log('Stille opvågninger (faldt selv til ro)');
  const M2 = 6e4, t0 = 1e12, W = (a, b, x = {}) => ({ start: t0 + a * M2, end: b == null ? null : t0 + b * M2, ...x });
  const r = { mergeWake: 5, selfQuiet: 5 };
  ok('selv til ro og 4 min: stille', Mo.isQuietSelf(W(0, 4, { self: true }), r));
  ok('selv til ro og 6 min (over 5): ikke stille', !Mo.isQuietSelf(W(0, 6, { self: true }), r));
  ok('ikke markeret selv til ro: ikke stille', !Mo.isQuietSelf(W(0, 3, { self: false }), r) && !Mo.isQuietSelf(W(0, 3), r));
  ok('amning er aldrig stille', !Mo.isQuietSelf(W(0, 3, { self: true, feed: true }), r));
  ok('opvågning i gang er ikke stille', !Mo.isQuietSelf(W(0, null, { self: true }), r));
  ok('"Fra" (0) slår reglen fra', !Mo.isQuietSelf(W(0, 3, { self: true }), { ...r, selfQuiet: 0 }));
  const ws = [W(0, 4, { self: true }), W(60, 70), W(120, 130, { feed: true }), W(131, 134, { self: true }), W(200, 203, { self: true })];
  ok('to stille alene tæller ikke; samlet opvågning med amning tæller stadig', Mo.countedEpisodes(ws, r).length === 2 && Mo.wakeEpisodes(ws, r).length === 4, Mo.countedEpisodes(ws, r).length);
  ok('med "Fra" tæller alle samlede opvågninger', Mo.countedEpisodes(ws, { ...r, selfQuiet: 0 }).length === 4);
}

// ---------- Klokkeslæt på dage med tidsskift (wallMin/wallMs i util.js)
{
  const U = await import(pathToFileURL(path.join(app, 'js', 'util.js')).href);
  console.log('Klokkeslæt ved tidsskift');
  for (const [k, y, mo, d, label] of [['2026-10-25', 2026, 10, 25, '25. okt. (25 timer)'], ['2026-03-29', 2026, 3, 29, '29. mar. (23 timer)'], ['2026-10-24', 2026, 10, 24, 'almindelig dag']]) {
    const at = (h, mi) => new Date(y, mo - 1, d, h, mi).getTime();
    ok(`${label}: 19:30 → 1170 minutter`, U.wallMin(at(19, 30), k) === 1170, U.wallMin(at(19, 30), k));
    ok(`${label}: 1170 minutter → kl. 19:30`, new Date(U.wallMs(k, 1170)).toTimeString().slice(0, 5) === '19:30');
    ok(`${label}: kl. 07:00 næste morgen → 1860 minutter`, U.wallMin(new Date(y, mo - 1, d + 1, 7, 0).getTime(), k) === 1860);
    ok(`${label}: 1440 minutter → næste midnat`, U.wallMs(k, 1440) === new Date(y, mo - 1, d + 1).getTime());
  }
}

// ---------- Redigeringsarkenes regler (rene funktioner i editor-rules.js)
{
  const R = await import(pathToFileURL(path.join(app, 'js', 'editor-rules.js')).href);
  console.log('Regler for redigering');
  const M3 = 6e4, now = 2e12, night = { start: now - 600 * M3, end: null, wakings: [{ start: now - 300 * M3, end: now - 290 * M3 }, { start: now - 100 * M3, end: now - 95 * M3 }] };
  ok('søvn: uden start giver fejl', R.sessionError({ start: null }, { ongoingChecked: false, sessions: [], now }) !== '');
  ok('søvn: i fremtiden giver fejl', /fremtiden/.test(R.sessionError({ start: now + 10 * M3, end: null }, { ongoingChecked: true, sessions: [], now })));
  ok('søvn: overlap med en anden lur nævnes', /Overlapper med lur/.test(R.sessionError({ id: 'a', start: now - 60 * M3, end: now - 30 * M3 }, { ongoingChecked: false, sessions: [{ id: 'b', type: 'nap', start: now - 50 * M3, end: now - 20 * M3, dayKey: '2033-05-18' }], now })));
  ok('søvn: gyldig giver ingen fejl', R.sessionError({ id: 'a', start: now - 60 * M3, end: now - 30 * M3 }, { ongoingChecked: false, sessions: [], now }) === '');
  ok('opvågning: før puttetid giver fejl', /efter puttetid/.test(R.wakeError(night, { start: night.start - M3, end: night.start + M3 }, null, now)));
  ok('opvågning: overlap med en anden opvågning', /Overlapper med opvågningen/.test(R.wakeError(night, { start: now - 295 * M3, end: now - 280 * M3 }, null, now)));
  ok('opvågning: den rettede overlapper ikke sig selv', R.wakeError(night, { start: now - 300 * M3, end: now - 288 * M3 }, now - 300 * M3, now) === '');
  const fl = R.wakeSheetFlags(night, night.wakings[1], night.wakings[1].start);
  ok('ark: nattens sidste opvågning tilbyder "Han sov ikke igen" og "Stadig vågen"', fl.canUpHere && fl.canOpen);
  ok('ark: en tidligere opvågning tilbyder ingen af dem', !R.wakeSheetFlags(night, night.wakings[0], night.wakings[0].start).canUpHere && !R.wakeSheetFlags(night, night.wakings[0], night.wakings[0].start).canOpen);
  ok('natten flyttes: opvågning før ny start giver fejl', !!R.fitWakings(night.wakings, now - 200 * M3, null).err);
}

// ---------- Ændringshistorik (history.js)
{
  const Hh = await import(pathToFileURL(path.join(app, 'js', 'history.js')).href);
  console.log('Ændringshistorik');
  const M4 = 6e4, t0 = new Date(2026, 9, 12, 19, 40).getTime();
  const night = { id: 'n', type: 'night', start: t0, end: t0 + 660 * M4, wakings: [{ start: t0 + 100 * M4, end: t0 + 110 * M4 }, { start: t0 + 200 * M4, end: t0 + 215 * M4, feed: true }, { start: t0 + 300 * M4, end: t0 + 305 * M4 }] };
  const day = sess => ({ note: '', excluded: false, sessions: sess });
  const del = Hh.changeLabel(day([night]), day([]));
  ok('sletning af en nat: tekst med tider og indhold, markeret som stor', /^Nattesøvn slettet \(19:40–06:40, 2 opvågninger og 1 amning\)$/.test(del.label) && del.big, del.label);
  ok('ny lur: "Lur tilføjet"', /^Lur tilføjet 13:00–14:00$/.test(Hh.changeLabel(day([]), day([{ id: 'p', type: 'nap', start: new Date(2026, 9, 12, 13).getTime(), end: new Date(2026, 9, 12, 14).getTime() }])).label));
  const fewer = Hh.changeLabel(day([night]), day([{ ...night, wakings: night.wakings.slice(0, 1) }]));
  ok('to opvågninger fjernet: "−2 opvågninger", stor', /−2 opvågninger/.test(fewer.label) && fewer.big, fewer.label);
  ok('nat afsluttet: "afsluttet"', /afsluttet 06:40/.test(Hh.changeLabel(day([{ ...night, end: null }]), day([night])).label));
  ok('ingen forskel: "Ændring", ikke stor', Hh.changeLabel(day([night]), day([night])).label === 'Ændring');
  const E = (t, k) => ({ t, k, before: { tag: `${k}@${t}` } });
  const es = [E(100, 'a'), E(200, 'b'), E(300, 'a'), E(400, 'c')];
  const pl = Hh.restorePlan(es, 150);
  ok('gendan fra et tidspunkt: tidligste ændring pr. dag derefter', pl.days.length === 3 && pl.days.find(d => d.k === 'a').entry.t === 300 && pl.days.find(d => d.k === 'b').entry.t === 200 && pl.undone.length === 3);
  ok('intet efter tidspunktet: ingen gendannelse', Hh.restorePlan(es, 500).days.length === 0);
  const now = Date.now(), many = Array.from({ length: 250 }, (_, i) => ({ t: now - i * 1000, k: 'x' }));
  const pr = Hh.pruneEntries([...many, { t: now - 8 * 864e5, k: 'gammel' }], now);
  ok('oprydning: højst 200, ingen ældre end 7 dage, ældste først', pr.length === 200 && !pr.some(e => e.k === 'gammel') && pr[0].t < pr[199].t);
}

console.log(`\n${pass} OK, ${fail} FEJL`);
process.exit(fail ? 1 : 0);
