import { countedEpisodes, selfCalm, sessSleep, sleepIntervals } from './model.js';
import { ctx, rt } from './state.js';
import { currentDay, daySummary, overlapping, periodKeys, qualify } from './stats.js';
import { HOUR, MIN, dayStart, esc, fmtDur, median, todayKey } from './util.js';
import { sheet } from './views.js';

// Tallene under tidslinjen på Nu. Hvert felt har ét tal om dagen og ét om natten
// ("nat" = en nat er i gang). Er de ens, er feltet fast; er de forskellige, skifter det selv (◐).
// Valgene huskes på denne telefon.
const LS_TILES = 'babysovn:tiles';
const DEFAULT_TILES = [
  { d: 'sleep', n: 'sleep' },
  { d: 'awake', n: 'awake' },
  { d: 'vsTyp', n: 'stretch' },
];

function tileConfig() {
  try {
    const t = JSON.parse(localStorage.getItem(LS_TILES) || 'null');
    if (Array.isArray(t) && t.length === 3 && t.every(x => METRICS[x.d] && METRICS[x.n])) return t;
  } catch {
    /* ingen lagring */
  }
  return DEFAULT_TILES.map(x => ({ ...x }));
}
function saveTiles(t) {
  try {
    localStorage.setItem(LS_TILES, JSON.stringify(t));
  } catch {
    /* ingen lagring */
  }
}
export function resetTiles() {
  try {
    localStorage.removeItem(LS_TILES);
  } catch {
    /* ingen lagring */
  }
}

// ---------- Beregninger ----------
// Søvn mellem a og b efter jeres regler for korte opvågninger og amning.
function sleepBetween(c, a, b) {
  let t = 0;
  for (const s of overlapping(c, a, b))
    for (const [x, y] of sleepIntervals(s, c.now, c.settings)) t += Math.max(0, Math.min(y, b) - Math.max(x, a));
  return t;
}
// Natten tallene handler om: den igangværende nat, ellers den seneste.
function theNight(c) {
  const ns = c.all.filter(s => s.type === 'night');
  return ns.find(n => n.end == null) || ns[ns.length - 1] || null;
}
// Søvn i dag indtil nu sammenlignet med den typiske søvn på samme klokkeslæt (median, seneste 14 hele døgn).
function vsTypical(c) {
  const tk = todayKey(),
    t = c.now - dayStart(tk);
  const days = qualify(periodKeys(14, c), c).full;
  if (days.length < 3) return null;
  const typ = median(days.map(k => sleepBetween(c, dayStart(k), dayStart(k) + t)));
  return sleepBetween(c, dayStart(tk), c.now) - typ;
}
const signed = ms => (Math.abs(ms) < 5 * MIN ? 'Som typisk' : (ms > 0 ? '+' : '−') + fmtDur(Math.abs(ms)));

// Alle tal, der kan vælges. name = fuldt navn (i arkene), label = kort navn under tallet på Nu,
// value(c) = selve tallet. Labels er korte, så de kan stå på én linje i et smalt felt.
// "i nat" bruges også om dagen om den seneste nat, som man siger det ("hvordan sov han i nat?").
const METRICS = {
  sleep: {
    group: 'day',
    sheet: 'Søvn',
    hint: 'siden midnat',
    name: 'Søvn i dag (00–nu)',
    label: 'Søvn',
    value: c => fmtDur(daySummary(todayKey(), c).sleep),
  },
  awake: {
    group: 'day',
    sheet: 'Vågen',
    hint: 'siden midnat',
    name: 'Vågen siden midnat (00–nu)',
    label: 'Vågen',
    value: c => fmtDur(daySummary(todayKey(), c).awake),
  },
  // Dagens vågenvinduer lagt sammen: fra han stod op til natten startede (eller nu), minus lurenes søvn.
  dayAwake: {
    group: 'day',
    sheet: 'Vågentid om dagen',
    hint: 'fra op for dagen til puttetid',
    name: 'Vågentid om dagen (fra op for dagen til puttetid)',
    label: 'Vågen i dag',
    value: c => {
      const d = currentDay(c),
        sleep = d.naps.reduce((t, s) => t + sessSleep(s, c.now, c.settings), 0);
      return fmtDur(Math.max(0, d.to - d.from - sleep));
    },
  },
  naps: {
    group: 'day',
    sheet: 'Lure',
    hint: '',
    name: 'Antal lure i dag',
    label: 'Lure',
    value: c => String(daySummary(todayKey(), c).napCount),
  },
  napSleep: {
    group: 'day',
    sheet: 'Lur-søvn',
    hint: '',
    name: 'Lur-søvn i dag',
    label: 'Lur-søvn',
    value: c => fmtDur(daySummary(todayKey(), c).nap),
  },
  longNap: {
    group: 'day',
    sheet: 'Længste lur',
    hint: '',
    name: 'Længste lur i dag',
    label: 'Længste lur',
    value: c => {
      const ns = daySummary(todayKey(), c).naps;
      return ns.length ? fmtDur(Math.max(...ns.map(s => sessSleep(s, c.now, c.settings)))) : '–';
    },
  },
  nightSleep: {
    group: 'night',
    sheet: 'Søvn',
    hint: '',
    name: 'Søvn i nat',
    label: 'Søvn i nat',
    value: c => (theNight(c) ? fmtDur(sessSleep(theNight(c), c.now, c.settings)) : '–'),
  },
  nightAwake: {
    group: 'night',
    sheet: 'Vågentid',
    hint: 'opvågninger, der tæller som vågen',
    name: 'Vågentid om natten',
    label: 'Vågen i nat',
    value: c => {
      const n = theNight(c);
      return n ? fmtDur((n.end ?? c.now) - n.start - sessSleep(n, c.now, c.settings)) : '–';
    },
  },
  // Alle opvågninger afbryder et stræk, som i statistikken.
  stretch: {
    group: 'night',
    sheet: 'Længste søvnstræk',
    hint: 'uden opvågninger',
    name: 'Længste søvnstræk i nat',
    label: 'Længste stræk',
    value: c => (theNight(c) ? fmtDur(Math.max(0, ...sleepIntervals(theNight(c), c.now).map(([a, b]) => b - a))) : '–'),
  },
  wakes: {
    group: 'night',
    sheet: 'Opvågninger',
    hint: 'samlede opvågninger tæller som én',
    name: 'Opvågninger i nat',
    label: 'Opvågninger',
    value: c => (theNight(c) ? String(countedEpisodes(theNight(c).wakings, c.settings).length) : '–'),
  },
  selfNight: {
    group: 'night',
    sheet: 'Klaret selv',
    hint: 'opvågninger, hvor han faldt selv til ro',
    name: 'Klaret selv i nat',
    label: 'Klaret selv',
    value: c => {
      const s = theNight(c) && selfCalm(theNight(c).wakings);
      return s && s.stated ? `${s.self} af ${s.stated}` : '–';
    },
  },
  feeds: {
    group: 'night',
    sheet: 'Amninger',
    hint: '',
    name: 'Amninger i nat',
    label: 'Amninger',
    value: c => (theNight(c) ? String((theNight(c).wakings || []).filter(w => w.feed).length) : '–'),
  },
  sleep24: {
    group: 'all',
    sheet: 'Søvn de seneste 24 t',
    hint: '',
    name: 'Søvn de seneste 24 t',
    label: 'Søvn 24 t',
    value: c => fmtDur(sleepBetween(c, c.now - 24 * HOUR, c.now)),
  },
  vsTyp: {
    group: 'day',
    sheet: 'Søvn ift. typisk',
    hint: 'på samme klokkeslæt de seneste 14 dage',
    name: 'Søvn i dag ift. typisk',
    label: 'Ift. typisk',
    value: c => {
      const d = vsTypical(c);
      return d == null ? '–' : signed(d);
    },
  },
};

const isNight = c => c.all.some(s => s.type === 'night' && s.end == null);

// ---------- Felterne på Nu ----------
export function tilesNow(c) {
  const conf = tileConfig(),
    night = isNight(c);
  return `<div class="stats three tilesnow mt-12">${conf
    .map((t, i) => {
      const m = METRICS[night ? t.n : t.d],
        auto = t.d !== t.n;
      return `<button class="stat tilebtn" data-act="tileTap" data-i="${i}" aria-label="${esc(m.name)}: ${esc(m.value(c))}${auto ? ', skifter mellem dag og nat' : ''}. Hold for at skifte tal.">${auto ? '<i class="auto" aria-hidden="true">◐</i>' : ''}<span class="v">${m.value(c)}</span><span class="l">${m.label}</span></button>`;
    })
    .join('')}</div>`;
}

// ---------- Ark: alle tal lige nu ----------
// Tal på Nu med et modstykke i Indsigt: et tryk viser de seneste 14 dage i samme detaljeark.
const INSIGHT = {
  selfNight: 'selfPct',
  sleep: 'sleep',
  napSleep: 'nap',
  dayAwake: 'dayAwake',
  nightSleep: 'night',
  nightAwake: 'nightAwake',
  stretch: 'stretch',
  wakes: 'wakings',
  feeds: 'feeds',
  naps: 'napCount',
};
export function openTileStats() {
  const c = ctx();
  // Grupperet i I dag, I nat og Døgnet: korte navne med en lille forklaring under.
  const rows = [
    ['day', 'I dag'],
    ['night', 'I nat'],
    ['all', 'Døgnet'],
  ]
    .map(([g, title]) => {
      const list = Object.entries(METRICS).filter(([, m]) => m.group === g);
      return `<p class="tsec">${title}</p>${list
        .map(([k, m]) => {
          const name = `<span>${m.sheet}${m.hint ? `<small>${m.hint}</small>` : ''}</span><b>${m.value(c)}</b>`;
          return INSIGHT[k]
            ? `<button class="trow" data-act="metric" data-v="${INSIGHT[k]}" data-src="now">${name}<span class="chev" aria-hidden="true">›</span></button>`
            : `<div class="trow">${name}<span class="chev"></span></div>`;
        })
        .join('')}`;
    })
    .join('');
  sheet.innerHTML = `<button class="back" data-act="edClose" aria-label="Luk"></button><div class="card" role="dialog" aria-label="Tal lige nu"><div class="grab"></div>
    <h2>Tal lige nu</h2><div class="tlist">${rows}</div>
    <p class="sub small mt-10 mr-2 mb-6 ml-2">Tryk › for de seneste 14 dage. Hold fingeren på et felt på Nu for at skifte det, eller vælg her:</p>
    <div class="row eqrow">${[0, 1, 2].map(i => `<button class="btn ghost" data-act="tileEdit" data-i="${i}">Felt ${i + 1}</button>`).join('')}</div>
    <div class="actions"><button class="btn primary" data-act="edClose">Luk</button></div></div>`;
  sheet.hidden = false;
}

// ---------- Ark: vælg tal til et felt ----------
export function openTilePicker(i, phase) {
  const c = ctx(),
    conf = tileConfig(),
    t = conf[i],
    cur = phase === 'n' ? t.n : t.d;
  rt.tile = { i, phase };
  const list = Object.entries(METRICS)
    .map(
      ([k, m]) =>
        `<button class="pickrow${k === cur ? ' on' : ''}" data-act="tileSet" data-m="${k}" aria-pressed="${k === cur}"><span>${m.name}</span><span class="pv">${m.value(c)}</span><span class="ck" aria-hidden="true">${k === cur ? '✓' : ''}</span></button>`,
    )
    .join('');
  const same = t.d === t.n;
  sheet.innerHTML = `<button class="back" data-act="edClose" aria-label="Luk"></button><div class="card" role="dialog" aria-label="Felt ${i + 1}"><div class="grab"></div>
    <h2>Felt ${i + 1}</h2>
    <p class="sub small mt-0 mr-2 mb-10 ml-2">${same ? 'Viser det samme hele døgnet.' : 'Skifter selv mellem dag og nat (◐).'} "Nat" er, når en nat er i gang.</p>
    <div class="seg full" role="group" aria-label="Hvornår"><button data-act="tilePhase" data-v="d" aria-pressed="${phase !== 'n'}">Om dagen</button><button data-act="tilePhase" data-v="n" aria-pressed="${phase === 'n'}">Om natten</button></div>
    <div class="picklist">${list}</div>
    ${same ? '' : `<button class="link small mt-8" data-act="tileSame">Brug ${phase === 'n' ? 'natteværdien' : 'dagsværdien'} hele døgnet</button>`}
    <div class="actions"><button class="btn ghost" data-act="tileReset">Nulstil alle felter</button><button class="btn primary" data-act="edClose">Færdig</button></div></div>`;
  sheet.hidden = false;
}
export function setTileMetric(key) {
  const { i, phase } = rt.tile,
    conf = tileConfig();
  if (!METRICS[key]) return;
  conf[i][phase === 'n' ? 'n' : 'd'] = key;
  saveTiles(conf);
}
export function makeTileSame() {
  const { i, phase } = rt.tile,
    conf = tileConfig();
  if (phase === 'n') conf[i].d = conf[i].n;
  else conf[i].n = conf[i].d;
  saveTiles(conf);
}
