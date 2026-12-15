import { countedEpisodes, feedsOf, lastEnded, nightTo, sessSleep, sleepIntervals } from './model.js';
import { HOUR, MIN, addDays, avg, cap, dayEnd, dayStart, fmtDur, hm, inNightWindow, keyOf, median, ov, tod } from './util.js';

// Beregninger og statistik.
// Alle funktioner her er rene: de får data ind via et "ctx"-objekt og læser ikke appens globale tilstand.
// Det gør dem nemme at teste og genbruge (se babysovn-tests/stats.test.mjs).

/**
 * Samler de data, beregningerne har brug for.
 * @param {Array} all  alle søvnperioder sorteret efter start, hver med dayKey
 * @param {object} settings  { nightFrom, nightTo, longNap }
 * @param {number} now  tidspunkt i ms
 */
export function makeCtx(all, settings, now) {
  const byDay = new Map();
  let maxSpan = 0;
  for (const s of all) {
    if (!byDay.has(s.dayKey)) byDay.set(s.dayKey, []);
    byDay.get(s.dayKey).push(s);
    maxSpan = Math.max(maxSpan, (s.end ?? now) - s.start);
  }
  return { all, settings, now, today: keyOf(now), byDay, maxSpan };
}

const hasDay = (c, k) => c.byDay.has(k);
const nightAt = (c, ts) => inNightWindow(ts, c.settings);

// Søvnperioder der overlapper tidsrummet [from, to). Binær søgning, da all er sorteret efter start.
export function overlapping(c, from, to) {
  const a = c.all;
  let lo = 0,
    hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid].start < to) lo = mid + 1;
    else hi = mid;
  }
  const out = [];
  for (let i = lo - 1; i >= 0 && a[i].start > from - c.maxSpan - 1; i--) {
    if ((a[i].end ?? c.now) > from) out.push(a[i]);
  }
  return out.reverse();
}

export function daySummary(k, c) {
  const ds = dayStart(k),
    de = dayEnd(k),
    lim = Math.min(de, c.now);
  let night = 0,
    nap = 0;
  for (const s of overlapping(c, ds, de)) {
    for (const [a, b] of sleepIntervals(s, c.now, c.settings)) {
      const o = ov(a, b, ds, lim);
      if (s.type === 'nap') nap += o;
      else night += o;
    }
  }
  const own = c.byDay.get(k) || [];
  const naps = own.filter(s => s.type === 'nap');
  const nightS = own.find(s => s.type === 'night') || null;
  const sleep = night + nap,
    elapsed = Math.max(0, lim - ds);
  return { sleep, night, nap, awake: Math.max(0, elapsed - sleep), napCount: naps.length, naps, nightS, elapsed };
}

// Kvalitetstjek af dage til statistik.
// full: hele døgn der bruges til gennemsnit pr. døgn. events: dage hvis lure/nætter/vågenvinduer må tælle med.
// excluded: udeladte dage med forklaring. Mangelfulde dage udelades kun fra døgn-gennemsnit;
// dage der afviger kraftigt eller har en uafsluttet søvn udelades helt.
export function qualify(keys, c) {
  const cand = [],
    excluded = [],
    drop = new Set();
  const covers = t => overlapping(c, t, t + 1).some(x => x.start < t);
  for (const k of keys) {
    if (k >= c.today || !hasDay(c, k)) continue;
    if (c.exDays && c.exDays.has(k)) {
      excluded.push({ k, why: 'Udeladt af jer', full: false, manual: true });
      continue;
    }
    const ds = dayStart(k),
      de = dayEnd(k),
      why = [];
    const own = c.byDay.get(k);
    if (own.some(x => x.end == null && c.now - x.start > 16 * HOUR)) {
      why.push('en søvn er ikke afsluttet');
      drop.add(k);
    }
    const morning =
      covers(ds) ||
      overlapping(c, ds, de).some(
        x => x.type === 'night' && x.end != null && keyOf(x.end) === k && x.start < ds + 5 * HOUR,
      );
    const next = c.byDay.get(addDays(k, 1)) || [];
    const evening =
      covers(de) || own.some(x => x.type === 'night') || next.some(x => x.type === 'night' && x.start < de + 4 * HOUR);
    if (!morning) why.push('natten før mangler');
    if (!evening) why.push('nattesøvnen mangler');
    if (why.length) excluded.push({ k, why: cap(why.join(' og ')), full: drop.has(k) });
    else cand.push(k);
  }
  let full = cand;
  if (cand.length >= 5) {
    const sl = cand.map(k => [k, daySummary(k, c).sleep]);
    const med = median(sl.map(x => x[1]));
    const mad = median(sl.map(x => Math.abs(x[1] - med)));
    const thr = Math.max(3 * HOUR, 3 * 1.4826 * mad);
    const out = new Set(sl.filter(([, v]) => Math.abs(v - med) > thr).map(x => x[0]));
    for (const [k, v] of sl) {
      if (!out.has(k)) continue;
      excluded.push({ k, why: `Afviger meget: ${fmtDur(v)} søvn mod typisk ${fmtDur(med)}`, full: true });
      drop.add(k);
    }
    full = cand.filter(k => !out.has(k));
  }
  excluded.sort((a, b) => (a.k < b.k ? 1 : -1));
  return { full, events: keys.filter(k => !drop.has(k)), excluded };
}

export function periodKeys(n, c) {
  const keys = [];
  if (n === 'all') {
    const ks = [...c.byDay.keys()].sort();
    if (!ks.length) return [];
    for (let k = ks[0]; k < c.today; k = addDays(k, 1)) keys.push(k);
    return keys;
  }
  for (let i = n; i >= 1; i--) keys.push(addDays(c.today, -i));
  return keys;
}

export function rangeKeys(a, b) {
  if (!a || !b) return [];
  if (a > b) [a, b] = [b, a];
  const out = [];
  for (let k = a; k <= b && out.length < 1200; k = addDays(k, 1)) out.push(k);
  return out;
}

export function computeStats(keys, c) {
  const { all, now } = c;
  const q = qualify(keys, c),
    set = new Set(q.events);
  const sums = q.full.map(k => daySummary(k, c));
  // En udeladt nat tæller ikke med i søvn og vågentid pr. døgn for de to dage, den strækker sig over.
  const touched = exNightDays(c);
  const sSums = sums.filter((_, i) => !touched.has(q.full[i]));
  const naps = all.filter(s => s.type === 'nap' && s.end != null && set.has(s.dayKey));
  const napLens = naps.map(s => sessSleep(s, now, c.settings));
  const nights = all.filter(s => s.type === 'night' && s.end != null && !s.excluded && set.has(s.dayKey));
  const exNights = all.filter(s => s.type === 'night' && s.excluded && keys.includes(s.dayKey));
  const wakes = n => n.wakings || [];
  const wakingsPer = nights.map(n => countedEpisodes(wakes(n), c.settings).length); // samlede opvågninger (uden stille)
  const wakingLens = nights.flatMap(n =>
    wakes(n)
      .filter(w => w.end != null)
      .map(w => w.end - w.start),
  );
  const feedPer = nights.map(n => wakes(n).filter(w => w.feed).length);
  const feedLens = nights.flatMap(n =>
    wakes(n)
      .filter(w => w.feed && w.end != null)
      .map(w => w.end - w.start),
  );
  const feedGaps = nights.flatMap(n =>
    feedsOf(n)
      .filter(f => f.since != null)
      .map(f => f.since),
  );
  const firstFeeds = nights
    .map(n => feedsOf(n)[0])
    .filter(Boolean)
    .map(f => f.fromBed);
  // Længste søvn i træk: her tæller alle opvågninger som afbrydelser.
  const stretches = nights.map(n => Math.max(0, ...sleepIntervals(n, now).map(([a, b]) => b - a)));
  const nightLens = nights.map(n => sessSleep(n, now, c.settings));
  const beds = nights.map(n => {
    const m = tod(n.start);
    return m < 720 ? m + 1440 : m;
  });
  const mornings = nights.map(n => tod(n.end));
  const windows = [];
  for (let i = 0; i < all.length - 1; i++) {
    const cur = all[i],
      nxt = all[i + 1];
    if (cur.end == null || !set.has(keyOf(cur.end))) continue;
    const g = nxt.start - cur.end;
    if (g > 0 && g < 9 * HOUR) windows.push(g);
  }
  const shortMs = (c.settings.shortNap ?? 45) * MIN,
    longMs = (c.settings.longNap ?? 90) * MIN;
  const max = a => (a.length ? Math.max(...a) : null);
  return {
    days: q.full.length,
    sleep: avg(sSums.map(x => x.sleep)),
    awake: avg(sSums.map(x => x.awake)),
    exNights,
    night: avg(sums.map(x => x.night)),
    napTotal: avg(sums.map(x => x.nap)),
    napCount: avg(sums.map(x => x.napCount)),
    napLen: median(napLens),
    napN: naps.length,
    napMax: max(napLens),
    nightLen: avg(nightLens),
    nightsN: nights.length,
    wakings: avg(wakingsPer),
    wakingLen: median(wakingLens),
    feeds: avg(feedPer),
    feedTotal: feedPer.reduce((t, x) => t + x, 0),
    feedNights: nights.map((nt, i) => ({ k: nt.dayKey, n: feedPer[i] })),
    feedLen: median(feedLens),
    feedGap: median(feedGaps),
    feedGapMax: max(feedGaps),
    firstFeed: median(firstFeeds),
    anyFeed: feedPer.some(x => x > 0),
    stretch: median(stretches),
    bed: beds.length ? avg(beds) : null,
    morning: mornings.length ? avg(mornings) : null,
    window: median(windows),
    windowMax: max(windows),
    naps,
    napLens,
    shortMs,
    longMs,
    excluded: q.excluded,
    fullSet: new Set(q.full),
  };
}

// Typisk vågenvindue (median, sidste 14 dage). Skelner mellem morgen (efter natten) og resten af dagen.
export function typicalWake(c) {
  const from = addDays(c.today, -14),
    morning = [],
    day = [];
  const ok = new Set(qualify(periodKeys(14, c), c).events);
  ok.add(c.today);
  for (let i = 0; i < c.all.length - 1; i++) {
    const cur = c.all[i],
      nxt = c.all[i + 1];
    if (cur.end == null || cur.dayKey < from || !ok.has(cur.dayKey)) continue;
    const g = nxt.start - cur.end;
    if (g <= 0 || g >= 9 * HOUR) continue;
    (cur.type === 'night' ? morning : day).push(g);
  }
  const le = lastEnded(c.all);
  const pool = le && le.type === 'night' ? morning : day;
  const use = pool.length >= 3 ? pool : morning.concat(day);
  return use.length >= 3 ? median(use) : null;
}

// Typisk tid mellem natlige amninger (median, sidste 14 dage). Kræver mindst 3 intervaller.
export function typicalFeedGap(c) {
  const from = addDays(c.today, -14),
    ok = new Set(qualify(periodKeys(14, c), c).events);
  const gaps = c.all
    .filter(n => n.type === 'night' && n.end != null && n.dayKey >= from && ok.has(n.dayKey))
    .flatMap(n =>
      feedsOf(n)
        .filter(f => f.since != null)
        .map(f => f.since),
    );
  return gaps.length >= 3 ? median(gaps) : null;
}

// Valget "Lur / Nattesøvn" under cirklen gælder kun i 10 min, og kun indtil en søvn er startet (på en af
// telefonerne). Ellers kunne et gammelt valg blive brugt timer senere, fx hvis luren blev startet på den anden telefon.
export function pickedType(pick, at, c) {
  if (!pick || c.now - at > 10 * MIN || c.all.some(s => s.start >= at - MIN)) return null;
  return pick;
}
// En søvn, der sluttede for under en time siden og startede i nattetiden (en nat registreret som lur eller et
// utilsigtet "op for dagen"): starter han at sove igen nu, fortsætter den som nat i stedet for en ny nat.
export function nightToResume(c) {
  const le = lastEnded(c.all);
  if (!le || c.now - le.end > HOUR || !nightAt(c, le.start) || !nightAt(c, le.end)) return null;
  return le;
}
// Foreslået type når der trykkes "sover" nu: lur kort efter natten, ellers ud fra nattetiden.
export function autoType(c) {
  const le = lastEnded(c.all);
  if (le && le.type === 'night' && c.now - le.end < 4 * HOUR) return 'nap';
  return nightAt(c, c.now) ? 'night' : 'nap';
}

// Afgør om en søvn er lur eller nattesøvn ud fra tidspunkt, længde og hvad der skete før.
export function classify(start, end, exId, c) {
  if (start == null) return 'nap';
  if (end != null && end - start >= 5 * HOUR) return 'night';
  let prevNightEnd = 0;
  for (const x of c.all) {
    if (x.id !== exId && x.type === 'night' && x.end != null && x.end <= start + MIN)
      prevNightEnd = Math.max(prevNightEnd, x.end);
  }
  if (prevNightEnd && start - prevNightEnd < 4 * HOUR) return 'nap';
  if (nightAt(c, start)) return 'night';
  // Puttes lidt før nattetid og sover længe → nat
  const toNight = (hm(c.settings.nightFrom) - tod(start) + 1440) % 1440;
  if (toNight <= 90 && (end == null || end - start >= 3 * HOUR)) return end == null ? 'nap' : 'night';
  return 'nap';
}

// Natten kører stadig midt på dagen → nogen har glemt "Op for dagen".
export function staleNight(on, c) {
  if (!on || on.type !== 'night' || nightAt(c, c.now)) return false;
  const sinceTo = (tod(c.now) - hm(c.settings.nightTo) + 1440) % 1440;
  return c.now - on.start > 6 * HOUR && sinceTo >= 120 && sinceTo < 720;
}

// En igangværende lur, der fortsætter ind i nattetiden, bør blive til nattesøvn (medmindre valgt manuelt).
export function napShouldBeNight(on, c) {
  if (!on || on.type !== 'nap' || on.manual) return false;
  const f = hm(c.settings.nightFrom),
    st = tod(on.start),
    dur = c.now - on.start;
  const evening = (f - st + 1440) % 1440 <= 90 || (st - f + 1440) % 1440 < 360;
  return nightAt(c, c.now) && ((evening && dur >= 45 * MIN) || dur >= 5 * HOUR);
}

// Typiske varigheder fra start til slut (median, sidste 14 dage) til forslag om sluttid.
// Uden nok data bruges almindelige standardværdier.
export function typicalSpans(c) {
  const from = c.now - 14 * 24 * HOUR;
  const recent = c.all.filter(s => s.end != null && s.start >= from);
  const med = (list, def) => (list.length >= 3 ? median(list) : def);
  const naps = recent.filter(s => s.type === 'nap').map(s => s.end - s.start);
  const nights = recent.filter(s => s.type === 'night').map(s => s.end - s.start);
  const ws = recent
    .filter(s => s.type === 'night')
    .flatMap(s => s.wakings || [])
    .filter(w => w.end != null);
  return {
    nap: med(naps, 60 * MIN),
    night: med(nights, 11 * HOUR),
    wake: med(
      ws.filter(w => !w.feed).map(w => w.end - w.start),
      10 * MIN,
    ),
    feed: med(
      ws.filter(w => w.feed).map(w => w.end - w.start),
      20 * MIN,
    ),
    fromData: {
      nap: naps.length >= 3,
      night: nights.length >= 3,
      wake: ws.filter(w => !w.feed).length >= 3,
      feed: ws.filter(w => w.feed).length >= 3,
    },
  };
}

// Morgenvinduet: fra 2 timer før nattetiden slutter til 2 timer efter. Her kan natten afsluttes
// med et langt tryk på den store knap. Resten af natten gør et langt tryk ingenting.
// Det lange tryk for "op for dagen" virker fra morningLead minutter før nattetiden slutter
// og indtil 2 timer efter.
export function morningWindow(c) {
  const lead = c.settings.morningLead ?? 120;
  const since = (tod(c.now) - (hm(c.settings.nightTo) - lead) + 1440) % 1440;
  return since < lead + 120;
}

// Lurens slags ud fra dens søvn: kort (under shortNap), lang (over longNap) eller mellemlang.
export function napKind(ms, settings) {
  if (ms < (settings.shortNap ?? 45) * MIN) return 'short';
  if (ms > (settings.longNap ?? 90) * MIN) return 'long';
  return 'mid';
}

// Den aktuelle dag i Nu-fanens forstand: fra han stod op (slutningen af natten før) til natten startede
// (eller nu). Om natten er det dagen, der lige er slut. Bruges af grupperne og felterne på Nu.
export function currentDay(c) {
  const tk = keyOf(c.now);
  const nights = c.all.filter(s => s.type === 'night');
  const on = nights.find(n => n.end == null);
  const ended = nights.filter(n => n.end != null);
  // Natten før: om natten natten før dagen, der lige er slut; om dagen den seneste afsluttede nat.
  let before = on ? ended.filter(n => n.end <= on.start).pop() : ended[ended.length - 1];
  if (!on && (!before || nightTo(before) < tk)) before = null; // natten til i dag mangler
  // Uden en registreret morgen regnes dagen fra midnat (eller højst 20 timer før natten).
  const from = Math.max(before ? before.end : 0, on ? on.start - 20 * HOUR : dayStart(tk));
  const to = on ? on.start : c.now;
  // Dagens navn: dagen han stod op, ellers dagen natten startede (eller i dag).
  const key = before ? keyOf(before.end) : keyOf(on ? on.start : c.now);
  const naps = c.all.filter(s => s.type === 'nap' && s.start >= from && (!on || s.start < on.start));
  return { tk, on, before, from, to, key, naps };
}

// Dage, som en udeladt nat strækker sig over (dagen den starter og dagen den slutter).
export function exNightDays(c) {
  const out = new Set();
  for (const n of c.all)
    if (n.type === 'night' && n.excluded) {
      out.add(keyOf(n.start));
      if (n.end != null) out.add(keyOf(n.end));
    }
  return out;
}
