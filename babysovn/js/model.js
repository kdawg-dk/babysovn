// Søvnmodellen: hvad der tæller som søvn og vågen, samlede opvågninger, amninger og nattens forløb. Rene funktioner.
import { DUP, HOUR, MIN, addDays, dayStart, median } from './util.js';

export function ongoing(all) {
  const o = all.filter(s => s.end == null);
  return o.length ? o[o.length - 1] : null;
}
export function lastEnded(all) {
  let b = null;
  for (const s of all) if (s.end != null && (!b || s.end > b.end)) b = s;
  return b;
}
export function openWaking(s) {
  return (s.wakings || []).find(w => w.end == null) || null;
}
// Tæller en opvågning som søvn, når søvn og vågentid lægges sammen?
// rules = { microWake: minutter, feedAsSleep: true/false }. Uden rules tæller alle opvågninger som vågen.
// Opvågningen registreres og vises stadig; det er kun regnestykket, der påvirkes.
// Opvågninger med op til mergeWake minutters søvn imellem er én opvågning (fx en amning, der går over
// i en opvågning uden amning). 0 = hver registrering er sin egen opvågning.
export function wakeEpisodes(wakings, rules) {
  const gap = (rules && rules.mergeWake != null ? rules.mergeWake : 5) * MIN;
  const eps = [];
  for (const w of (wakings || []).slice().sort((a, b) => a.start - b.start)) {
    const last = eps[eps.length - 1],
      prevEnd = last ? last[last.length - 1].end : null;
    if (last && gap > 0 && prevEnd != null && w.start - prevEnd <= gap) last.push(w);
    else eps.push([w]);
  }
  return eps;
}
// "Stille" opvågning: faldt selv til ro, ikke amning, afsluttet og højst selfQuiet min (Indstillinger; 0 = fra).
// Vises lyseblå på søvnlinjen og tæller ikke med i antal opvågninger. Om den tæller som søvn eller vågen,
// afgøres som for alle andre opvågninger (korte opvågninger tæller som søvn).
export function isQuietSelf(w, rules) {
  const x = rules && rules.selfQuiet != null ? rules.selfQuiet : 5;
  return x > 0 && w.self === true && !w.feed && w.end != null && w.end - w.start <= x * MIN;
}
// De samlede opvågninger, der tæller med i antal: mindst én registrering, der ikke er en stille opvågning.
export function countedEpisodes(wakings, rules) {
  return wakeEpisodes(wakings, rules).filter(ep => !ep.every(w => isQuietSelf(w, rules)));
}
const isFeedSleep = (w, rules) => w.feed && rules.feedAsSleep !== false;
// Hvilke af nattens opvågninger tæller som søvn? Regnes for hele natten på én gang, fordi reglen for korte
// opvågninger ser på den samlede opvågning (registreringer med op til mergeWake min søvn imellem).
// Amning tæller som søvn (efter jeres regel) og indgår ikke i de vågne minutter. Grænsen tæller med:
// ved 15 min tæller præcis 15 min som søvn, alt længere som vågen.
export function sleepingWakings(wakings, rules, now) {
  const out = new Set();
  if (!rules) return out;
  const lim = (rules.microWake ?? 15) * MIN;
  for (const ep of wakeEpisodes(wakings, rules)) {
    for (const x of ep) if (isFeedSleep(x, rules)) out.add(x);
    const awake = ep.filter(x => !isFeedSleep(x, rules)).reduce((t, x) => t + ((x.end ?? now) - x.start), 0);
    if (lim > 0 && awake <= lim) for (const x of ep) out.add(x);
  }
  return out;
}
// Søvnperiodens søvn som [start, slut]-intervaller, hvor opvågninger, der tæller som vågen, er trukket fra.
export function sleepIntervals(s, now, rules) {
  const end = s.end ?? now;
  let cur = s.start;
  const out = [];
  const asleep = sleepingWakings(s.wakings || [], rules, now);
  const ws = (s.wakings || []).filter(w => !asleep.has(w)).sort((a, b) => a.start - b.start);
  for (const w of ws) {
    const a = Math.max(w.start, cur),
      b = Math.min(w.end ?? end, end);
    if (a > cur) out.push([cur, Math.min(a, end)]);
    cur = Math.max(cur, b);
  }
  if (end > cur) out.push([cur, end]);
  return out;
}
export function sessSleep(s, now = Date.now(), rules) {
  return sleepIntervals(s, now, rules).reduce((t, [a, b]) => t + (b - a), 0);
}
// "3 opvågninger (2 med amning)"
export function wakeText(ws) {
  const n = (ws || []).length,
    f = (ws || []).filter(w => w.feed).length;
  if (n === 1) return f ? '1 opvågning med amning' : '1 opvågning';
  return `${n} opvågninger${f ? ` (${f === n ? 'alle' : f} med amning)` : ''}`;
}
// Amninger i en nat, sorteret, med tid siden forrige (start til start). Første måles fra puttetid.
export function feedsOf(n) {
  const f = (n.wakings || []).filter(w => w.feed && w.start != null).sort((a, b) => a.start - b.start);
  return f.map((w, i) => ({ ...w, since: i ? w.start - f[i - 1].start : null, fromBed: i ? null : w.start - n.start }));
}
// Opsummering af nattens amninger: antal, intervaller (start til start), typisk og længste interval.
export function feedSummary(n) {
  const list = feedsOf(n);
  const gaps = list.filter(f => f.since != null).map(f => f.since);
  return {
    n: list.length,
    list,
    gaps,
    typical: gaps.length ? median(gaps) : null,
    longest: gaps.length ? Math.max(...gaps) : null,
  };
}
// Vågentid før en søvn: fra forrige søvn sluttede til denne startede.
export function wakeBefore(x, all) {
  let prev = null;
  for (const o of all)
    if (o.id !== x.id && o.end != null && o.end <= x.start + MIN && (prev == null || o.end > prev)) prev = o.end;
  if (prev == null) return null;
  const g = x.start - prev;
  return g > 0 && g < 12 * HOUR ? g : null;
}
export function mergeWakings(ws) {
  const list = (ws || [])
    .filter(w => w.start != null)
    .map(w => ({ start: w.start, end: w.end ?? null, feed: !!w.feed, ...(w.self != null ? { self: !!w.self } : {}) }))
    .sort((a, b) => a.start - b.start || (a.end ?? Infinity) - (b.end ?? Infinity));
  const out = [];
  for (const w of list) {
    const p = out[out.length - 1];
    if (p && w.start - p.start <= DUP) {
      p.feed = p.feed || w.feed;
      // Faldt selv til ro: en udtrykkelig markering vinder over udgangspunktet; amning er altid hjælp.
      if (p.self != null || w.self != null) p.self = !p.feed && (p.self === true || w.self === true);
      if (p.end == null) p.end = w.end;
      else if (w.end != null) p.end = Math.max(p.end, w.end);
    } else out.push(w);
  }
  return out;
}

// Hvilken dag en nattesøvn fører ind i ("natten til ..."). Starter natten mellem midnat og kl. 6,
// hører den til samme dag; ellers til dagen efter.
export function nightTo(x) {
  return x.start < dayStart(x.dayKey) + 6 * HOUR ? x.dayKey : addDays(x.dayKey, 1);
}

// Faldt han selv til ro? Tælles for hver registrering for sig, uafhængigt af sammenlægningen af opvågninger
// (den handler om vågentid). Fx amning (hjælp) efterfulgt af en opvågning, hvor han faldt selv til ro: én af hver.
// Kun afsluttede registreringer, hvor det er angivet, tæller (ældre opvågninger er ikke angivet).
export function selfCalm(wakings) {
  const ws = (wakings || []).filter(w => w.end != null && w.self != null);
  return { stated: ws.length, self: ws.filter(w => w.self === true).length };
}
