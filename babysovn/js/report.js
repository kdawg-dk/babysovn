// Rapport-filer: valg af indhold, CSV, gem/del og udskrift. Selve rapporten (HTML) bygges i report-html.js.
import { feedSummary, sessSleep, sleepingWakings, wakeBefore } from './model.js';
import { reportHTML } from './report-html.js';
import { DEF_OPTS, LS_REPORT, reportOpts } from './report-opts.js';
import { insightKeys } from './screen-insights.js';
import { ctx, S } from './state.js';
import { keyOf, MIN, toInput } from './util.js';
import { showMsg } from './views.js';
/* ---------- Rapport-filer ---------- */
// Hvad rapporten skal indeholde. Huskes på telefonen. Uden nattesøvn kan opvågninger og amning ikke vises.
export function toggleReportOpt(k) {
  let o = {};
  try {
    o = JSON.parse(localStorage.getItem(LS_REPORT) || '{}');
  } catch {
    /* ingen lagring */
  }
  const cur = { ...DEF_OPTS, ...o };
  cur[k] = !cur[k];
  try {
    localStorage.setItem(LS_REPORT, JSON.stringify(cur));
  } catch {
    /* ingen lagring */
  }
}

// Rapporten selv bygges i report-html.js.
export { reportHTML };

// CSV-rækkerne for én dag: lure og nætter (med opvågninger), dagens note og en evt. udeladt dag.
function csvDayRows(k, o, c, daysOf) {
  const rows = [];
  for (const x of c.byDay.get(k) || []) if (x.type === 'nap' ? o.naps : o.night) rows.push(...csvRowsFor(x, o, c));
  // Dagens note står i dagens første række, eller i en række for sig, hvis dagen ikke har andre rækker.
  const note = o.notes ? (daysOf[k] || {}).note || '' : '';
  if (note) rows.length ? (rows[0].note = note) : rows.push({ date: k, type: 'Note', note });
  if (o.notes && (daysOf[k] || {}).excluded) rows.push({ date: k, type: 'Udeladt dag', excluded: 'Ja' });
  return rows;
}
// CSV: én række pr. lur/nat og én række pr. opvågning eller amning, så man kan filtrere og tælle i Excel.
// src = { c, days } bruges til sikkerhedskopien, som bygger på alle gemte dage i stedet for de indlæste.
// CSV-kolonner: [overskrift, vises når, værdi]. Rækkefølgen er fast, så filer kan sammenlignes over tid.
const csvMin = ms => (ms == null ? '' : Math.round(ms / MIN));
// Klokkeslæt i CSV ("2026-10-12 19:30"). Et klokkeslæt, der findes to gange (natten, hvor uret stilles tilbage,
// kl. 02–03), får tidszonen med ("2026-10-25 02:36 +01:00"), så sikkerhedskopien gendannes præcist.
const csvTwice = ts => toInput(ts - 60 * MIN) === toInput(ts) || toInput(ts + 60 * MIN) === toInput(ts);
const csvZone = ts => {
  const o = -new Date(ts).getTimezoneOffset();
  return `${o < 0 ? '-' : '+'}${String(Math.floor(Math.abs(o) / 60)).padStart(2, '0')}:${String(Math.abs(o) % 60).padStart(2, '0')}`;
};
const csvTime = ts => (ts == null ? '' : toInput(ts).replace('T', ' ') + (csvTwice(ts) ? ` ${csvZone(ts)}` : ''));
const always = () => true,
  withWakes = o => o.wakings || o.feeds;
const CSV_COLS = [
  ['Dato', always, f => f.date],
  ['Type', always, f => f.type],
  ['Start', always, f => csvTime(f.start)],
  ['Slut', always, f => csvTime(f.end)],
  ['Varighed (min)', always, f => csvMin(f.dur)],
  ['Søvn (min)', always, f => csvMin(f.sleep)],
  ['Vågen før (min)', o => o.wake, f => csvMin(f.before)],
  ['Opvågninger', o => o.wakings, f => f.nw ?? ''],
  ['Amninger', o => o.feeds, f => f.nf ?? ''],
  ['Tid siden forrige amning (min)', o => o.feeds, f => csvMin(f.since)],
  ['Tid siden puttetid (min)', withWakes, f => csvMin(f.fromBed)],
  ['Hører til nat', withWakes, f => f.night || ''],
  ['Tæller som søvn', withWakes, f => (f.asSleep == null ? '' : f.asSleep ? 'Ja' : 'Nej')],
  ['Faldt selv til ro', withWakes, f => (f.self == null ? '' : f.self ? 'Ja' : 'Nej')],
  ['Dagsnote', o => o.notes, f => f.note || ''],
  ['Udeladt', o => o.notes, f => f.excluded || ''],
];
// Felter, der starter med = + - @, får ' foran, så Excel ikke læser dem som formler.
const csvCell = v => {
  let t = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
  return '"' + t.replace(/"/g, '""') + '"';
};
// Rækker for én søvnperiode: selve perioden og for nætter én række pr. opvågning eller amning.
function csvRowsFor(x, o, c) {
  const now = c.now,
    ws = (x.wakings || []).slice().sort((a, b) => a.start - b.start),
    fs = feedSummary(x),
    fm = new Map(fs.list.map(f => [f.start, f]));
  const rows = [
    {
      date: x.dayKey,
      type: x.type === 'nap' ? 'Lur' : 'Nattesøvn',
      start: x.start,
      end: x.end,
      dur: (x.end ?? now) - x.start,
      sleep: sessSleep(x, now, c.settings),
      before: wakeBefore(x, c.all),
      nw: x.type === 'night' ? ws.length : '',
      nf: x.type === 'night' ? fs.n : '',
      excluded: x.excluded ? 'Ja' : '',
    },
  ];
  const asleep = sleepingWakings(x.wakings || [], c.settings, now); // opvågninger, der tæller som søvn
  if (x.type === 'night')
    for (const w of ws) {
      if (w.feed ? !o.feeds : !o.wakings) continue;
      const f = fm.get(w.start);
      rows.push({
        date: keyOf(w.start),
        type: w.feed ? 'Amning' : 'Opvågning',
        start: w.start,
        end: w.end,
        dur: w.end != null ? w.end - w.start : null,
        since: f ? f.since : null,
        fromBed: w.start - x.start,
        night: csvTime(x.start),
        asSleep: asleep.has(w),
        self: w.self,
      });
    }
  return rows;
}
// CSV: én række pr. lur/nat og én pr. opvågning eller amning. src = { c, days } bruges til sikkerhedskopien,
// som bygger på alle gemte dage i stedet for de indlæste.
export function reportCSV(keys, o = reportOpts(), src = null) {
  const c = src ? src.c : ctx(),
    daysOf = src ? src.days : S.days;
  const cols = CSV_COLS.filter(([, show]) => show(o));
  const lines = [cols.map(([h]) => csvCell(h)).join(';')];
  for (const k of keys) {
    const rows = csvDayRows(k, o, c, daysOf);
    for (const f of rows) lines.push(cols.map(([, , get]) => csvCell(get(f))).join(';'));
  }
  // Sikkerhedskopien har også putteritual og trøsteplan med: én række pr. trin, teksten i Dagsnote.
  if (src && src.plans && o.notes)
    for (const [kind, type] of [
      ['ritual', 'Putteritual'],
      ['comfort', 'Trøsteplan'],
    ])
      for (const step of (src.plans[kind] || {}).steps || [])
        lines.push(cols.map(([h]) => csvCell(h === 'Type' ? type : h === 'Dagsnote' ? step : '')).join(';'));
  return '\ufeff' + lines.join('\r\n');
}
// Gemmer en fil på telefonen som en almindelig hentning (på Android i mappen Overførsler).
export function saveFile(filename, text, type) {
  const file = new File([text], filename, { type });
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
// Deler en fil via telefonens delingsmenu. Kan telefonen ikke dele filer, hentes filen i stedet.
export async function shareFile(filename, text, type) {
  const file = new File([text], filename, { type });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return;
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return;
  }
  saveFile(filename, text, type);
}
export function printReport() {
  const keys = insightKeys();
  if (!keys.length) return;
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  f.onload = () => {
    try {
      f.contentWindow.focus();
      f.contentWindow.print();
    } catch {
      showMsg('Print virker ikke her. Brug "Del eller gem rapport".');
    }
    setTimeout(() => f.remove(), 60000);
  };
  f.srcdoc = reportHTML(keys);
}

export const FULL_OPTS = {
  key: true,
  band: true,
  naps: true,
  wake: true,
  night: true,
  wakings: true,
  feeds: true,
  notes: true,
};
