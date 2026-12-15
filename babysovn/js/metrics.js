import { countedEpisodes, feedsOf, nightTo, selfCalm, sessSleep, sleepIntervals } from './model.js';
import { daySummary, exNightDays, qualify } from './stats.js';
import { HOUR, addDays, dayStart, keyOf, median, tod } from './util.js';

// Alle mål i Indsigt ét sted: hvordan én dag eller nat regnes, og hvordan perioden lægges sammen.
// Felterne i Indsigt, pilene for udvikling og detaljearkene bruger de samme definitioner,
// så tallene altid passer sammen. Ingen skærmkode her.
const mean = a => (a.length ? a.reduce((t, x) => t + x, 0) / a.length : null);

// Dage og nætter i perioden (kun hele dage og deres nætter, som i resten af statistikken).
export function periodUnits(keys, c) {
  const q = qualify(keys, c),
    set = new Set(q.events);
  const nights = c.all.filter(s => s.type === 'night' && s.end != null && !s.excluded && set.has(s.dayKey));
  // Søvn pr. døgn: uden de dage, en udeladt nat strækker sig over
  const touched = exNightDays(c);
  return { days: q.full, nights, sleepDays: q.full.filter(k => !touched.has(k)) };
}

// En dags forløb: op for dagen (slutningen af natten til dagen), lurene og puttetid (starten af aftenens nat).
export function dayParts(k, c) {
  const ds = dayStart(k);
  const morning = c.all.find(s => s.type === 'night' && s.end != null && s.end >= ds && s.end < ds + 14 * HOUR);
  const evening = c.all.find(s => s.type === 'night' && s.start >= ds + 12 * HOUR && s.start < ds + 30 * HOUR);
  const naps = c.all.filter(s => s.type === 'nap' && s.dayKey === k && s.end != null).sort((a, b) => a.start - b.start);
  return { wake: morning ? morning.end : null, bed: evening ? evening.start : null, naps };
}
const napSleep = (naps, c) => naps.reduce((t, s) => t + sessSleep(s, c.now, c.settings), 0);
// Klokkeslæt i minutter efter midnat; aftener efter midnat tælles som 24:xx, så gennemsnittet giver mening.
const bedMin = t => (tod(t) < 720 ? tod(t) + 1440 : tod(t));

// unit: 'day' eller 'night'. agg: 'avg' (pr. dag/nat) eller 'median' (typisk). kind: 'dur', 'num' eller 'time'.
export const MEASURES = {
  sleep: {
    name: 'Søvn pr. døgn',
    short: 'Søvn pr. døgn',
    unit: 'day',
    agg: 'avg',
    kind: 'dur',
    v: (k, c) => daySummary(k, c).sleep,
  },
  night: {
    name: 'Nattesøvn pr. nat',
    short: 'Nattesøvn',
    unit: 'night',
    agg: 'avg',
    kind: 'dur',
    v: (n, c) => sessSleep(n, c.now, c.settings),
  },
  nap: {
    name: 'Lur-søvn pr. dag',
    short: 'Lur-søvn',
    unit: 'day',
    agg: 'avg',
    kind: 'dur',
    v: (k, c) => daySummary(k, c).nap,
  },
  dayAwake: {
    name: 'Vågentid om dagen',
    short: 'Vågentid om dagen',
    help: 'Fra op for dagen til puttetid, minus lurenes søvn.',
    unit: 'day',
    agg: 'avg',
    kind: 'dur',
    v: (k, c) => {
      const p = dayParts(k, c);
      // I dag, før natten er startet, regnes til nu.
      const end = p.bed ?? (k === keyOf(c.now) ? c.now : null);
      return p.wake != null && end != null ? Math.max(0, end - p.wake - napSleep(p.naps, c)) : null;
    },
  },
  stretch: {
    name: 'Længste søvnstræk',
    short: 'Længste søvnstræk',
    help: 'Den længste søvn uden opvågninger i natten (alle opvågninger afbryder).',
    unit: 'night',
    agg: 'median',
    kind: 'dur',
    v: (n, c) => Math.max(0, ...sleepIntervals(n, c.now).map(([a, b]) => b - a)),
  },
  wakings: {
    name: 'Opvågninger pr. nat',
    short: 'Opvågninger pr. nat',
    unit: 'night',
    agg: 'avg',
    kind: 'num',
    v: (n, c) => countedEpisodes(n.wakings, c.settings).length, // samlede opvågninger (uden stille, der faldt selv til ro)
  },
  nightAwake: {
    name: 'Vågentid om natten',
    short: 'Vågentid om natten',
    help: 'Opvågninger, der tæller som vågen efter jeres regler (korte opvågninger og amning tæller som søvn).',
    unit: 'night',
    agg: 'avg',
    kind: 'dur',
    v: (n, c) => Math.max(0, n.end - n.start - sessSleep(n, c.now, c.settings)),
  },
  selfPct: {
    name: 'Opvågninger klaret selv',
    short: 'Klaret selv',
    help: 'Andel af nattens opvågninger (hver registrering for sig), hvor han faldt selv til ro uden at I greb ind, fx lagt ned efter amning og faldt selv i søvn. Kun opvågninger, hvor det er angivet, tæller med.',
    unit: 'night',
    agg: 'avg',
    kind: 'pct',
    v: (n, c) => {
      const s = selfCalm(n.wakings);
      return s.stated ? (s.self / s.stated) * 100 : null;
    },
  },
  feeds: {
    name: 'Amninger pr. nat',
    short: 'Amninger pr. nat',
    unit: 'night',
    agg: 'avg',
    kind: 'num',
    v: n => (n.wakings || []).filter(w => w.feed).length,
  },
  feedGap: {
    name: 'Typisk tid mellem amninger',
    short: 'Tid mellem amninger',
    unit: 'night',
    agg: 'median',
    kind: 'dur',
    v: n =>
      median(
        feedsOf(n)
          .filter(f => f.since != null)
          .map(f => f.since),
      ),
  },
  firstFeed: {
    name: 'Første amning efter puttetid',
    short: 'Første amning',
    unit: 'night',
    agg: 'median',
    kind: 'dur',
    v: n => (feedsOf(n)[0] ? feedsOf(n)[0].fromBed : null),
  },
  napCount: {
    name: 'Lure pr. dag',
    short: 'Lure pr. dag',
    unit: 'day',
    agg: 'avg',
    kind: 'num',
    v: (k, c) => daySummary(k, c).napCount,
  },
  firstWin: {
    name: 'Vågenvindue efter op for dagen',
    short: 'Efter op for dagen',
    help: 'Fra op for dagen til dagens første lur.',
    unit: 'day',
    agg: 'median',
    kind: 'dur',
    v: (k, c) => {
      const p = dayParts(k, c);
      return p.wake != null && p.naps.length ? Math.max(0, p.naps[0].start - p.wake) : null;
    },
  },
  lastWin: {
    name: 'Vågenvindue før puttetid',
    short: 'Før puttetid',
    help: 'Fra dagens sidste lur til puttetid – det mest direkte mål for søvnpres om aftenen.',
    unit: 'day',
    agg: 'median',
    kind: 'dur',
    v: (k, c) => {
      const p = dayParts(k, c);
      return p.bed != null && p.naps.length ? Math.max(0, p.bed - p.naps[p.naps.length - 1].end) : null;
    },
  },
  bed: { name: 'Typisk puttetid', short: 'Puttetid', unit: 'night', agg: 'avg', kind: 'time', v: n => bedMin(n.start) },
  morning: {
    name: 'Typisk op for dagen',
    short: 'Op for dagen',
    unit: 'night',
    agg: 'avg',
    kind: 'time',
    v: n => tod(n.end),
  },
};

// Én række pr. dag eller nat i perioden: { k (dag), n (nat eller null), v (værdi eller null) }.
export function series(id, keys, c, units = periodUnits(keys, c)) {
  const m = MEASURES[id];
  if (m.unit === 'day') return (id === 'sleep' ? units.sleepDays : units.days).map(k => ({ k, n: null, v: m.v(k, c) }));
  return units.nights.map(n => ({ k: nightTo(n), n, v: m.v(n, c) }));
}
export function aggregate(id, rows) {
  const vals = rows.map(r => r.v).filter(v => v != null);
  return MEASURES[id].agg === 'median' ? median(vals) : mean(vals);
}
// Spænd omkring et klokkeslæt: gennemsnitlig afvigelse, afrundet til 5 minutter.
export function spread(rows) {
  const vals = rows.map(r => r.v).filter(v => v != null);
  if (vals.length < 3) return null;
  const m = mean(vals);
  return Math.round(mean(vals.map(v => Math.abs(v - m))) / 5) * 5;
}
// Udvikling: samme mål i den lige så lange periode før (vises kun med mindst 3 dage eller nætter før).
export function trend(id, keys, c) {
  if (!keys.length) return null;
  const prev = Array.from({ length: keys.length }, (_, i) => addDays(keys[0], i - keys.length));
  const now = series(id, keys, c).filter(r => r.v != null),
    before = series(id, prev, c).filter(r => r.v != null);
  if (now.length < 3 || before.length < 3) return null;
  return aggregate(id, now) - aggregate(id, before);
}

// Typisk lurplan: lurene nummereres pr. dag; for hver plads vises typisk start, slut og længde.
export function napPlan(keys, c) {
  const days = qualify(keys, c).events.filter(k => c.all.some(s => s.type === 'nap' && s.dayKey === k)),
    slots = [];
  for (const k of days)
    dayParts(k, c).naps.forEach((s, i) => {
      (slots[i] = slots[i] || []).push({ s: tod(s.start), e: tod(s.end), len: sessSleep(s, c.now, c.settings), k });
    });
  return {
    days: days.length,
    slots: slots
      .filter(x => x.length >= Math.max(2, Math.round(days.length * 0.2)))
      .map((x, i) => ({
        i: i + 1,
        n: x.length,
        s: median(x.map(y => y.s)),
        e: median(x.map(y => y.e)),
        len: median(x.map(y => y.len)),
      })),
  };
}

// Anbefalet søvn pr. døgn efter alder (American Academy of Sleep Medicine). Under 4 måneder gives ingen anbefaling.
export function sleepAdvice(birthDate, now) {
  if (!birthDate) return null;
  const b = new Date(birthDate + 'T00:00:00'),
    d = new Date(now);
  const months =
    (d.getFullYear() - b.getFullYear()) * 12 + d.getMonth() - b.getMonth() - (d.getDate() < b.getDate() ? 1 : 0);
  if (months < 4) return { months, range: null };
  if (months < 12) return { months, range: [12, 16], label: '4–12 mdr.' };
  if (months < 24) return { months, range: [11, 14], label: '1–2 år' };
  if (months < 72) return { months, range: [10, 13], label: '3–5 år' };
  return { months, range: null };
}
