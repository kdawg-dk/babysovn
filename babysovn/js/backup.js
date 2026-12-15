import { mergeWakings } from './model.js';
import { DUP, MIN, addDays, keyOf, uid } from './util.js';

// Indlæsning af sikkerhedskopi (CSV). Rene funktioner uden browser: de kan testes direkte i Node.
// Læser appens egne CSV-filer: sikkerhedskopi og "Data til Excel", både det nuværende format
// (én række pr. opvågning) og det tidligere format (opvågninger samlet i kolonnen "Opvågningstider").

// CSV med anførselstegn. Skilletegn (; , eller tab) findes ud fra første linje.
export function parseCSV(text) {
  text = String(text || '').replace(/^\ufeff/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const count = ch => first.split(ch).length - 1;
  const sep = [';', ',', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows = [];
  let row = [],
    cell = '',
    q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some(x => x !== '')) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some(x => x !== '')) rows.push(row);
  if (!rows.length) return { header: [], rows: [] };
  const header = rows[0].map(h => h.trim());
  // Appen sætter ' foran felter, der starter med = + - @, så Excel ikke læser dem som formler.
  const clean = v => (/^'[=+\-@\t\r]/.test(v) ? v.slice(1) : v);
  return {
    header,
    rows: rows.slice(1).map(r => Object.fromEntries(header.map((h, i) => [h, clean((r[i] ?? '').trim())]))),
  };
}

// "2026-09-29 06:55", "29-09-2026 06:55", "29.09.2026 06.55", "29/09/2026 06:55:00" og ISO med T.
export function parseDT(s) {
  s = String(s || '').trim();
  if (!s) return null;
  // Med tidszone ("2026-10-25 02:36 +01:00"): præcist tidspunkt (bruges, når klokkeslættet findes to gange)
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*([+-])(\d{2}):?(\d{2})$/);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) - (m[6] === '-' ? -1 : 1) * (+m[7] * 60 + +m[8]) * 60000;
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2})[:.](\d{2})(?:[:.]\d{2})?$/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime();
  m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})[ T](\d{1,2})[:.](\d{2})(?:[:.]\d{2})?$/);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5]).getTime();
  return null;
}
function parseDate(s) {
  s = String(s || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return keyOf(new Date(+m[1], +m[2] - 1, +m[3]).getTime());
  m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/);
  if (m) return keyOf(new Date(+m[3], +m[2] - 1, +m[1]).getTime());
  return null;
}
const minute = t => Math.floor(t / MIN);

// Tidligere format: "22:40-23:00 (amning), 01:05-01:30" i forhold til nattens start.
function oldWakings(text, nightStart) {
  const out = [];
  let base = nightStart;
  for (const part of String(text || '').split(',')) {
    const m = part.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(?:(\d{1,2}):(\d{2}))?\s*(\(amning\))?$/);
    if (!m) continue;
    const at = (h, mi, after) => {
      const d = new Date(after);
      d.setHours(+h, +mi, 0, 0);
      let t = d.getTime();
      while (t < after - MIN) t += 24 * 3600000;
      return t;
    };
    const start = at(m[1], m[2], base);
    const end = m[3] != null ? at(m[3], m[4], start) : null;
    out.push({ start, end, feed: !!m[5] });
    base = end ?? start;
  }
  return out;
}

// Rækker uden tidspunkter: udeladt dag, putteritual, trøsteplan og rene noter. Giver true, hvis rækken er håndteret.
function readSpecialRow(type, r, k, plans, exDays) {
  if (type === 'udeladt dag') {
    if (k) exDays.add(k); // dagen er udeladt fra statistikken
    return true;
  }
  if (type === 'note' || type === '') return true;
  // Putteritual og trøsteplan: ét trin pr. række, teksten i Dagsnote.
  if (type === 'putteritual' || type === 'trøsteplan') {
    if (r.Dagsnote) plans[type === 'putteritual' ? 'ritual' : 'comfort'].push(r.Dagsnote);
    return true;
  }
  return false;
}
// Læser rækkerne: søvnperioder, opvågninger, dagsnoter og planer. Ugyldige rækker giver en advarsel.
function readRows(parsed, warn) {
  const plans = { ritual: [], comfort: [] }; // putteritual og trøsteplan fra sikkerhedskopien
  const exDays = new Set(); // dage, der er udeladt fra statistikken
  const sessions = [],
    wakes = [],
    notes = {},
    lineOf = new Map();
  const addNote = (k, t) => {
    if (!k || !t) return;
    if (!notes[k]) notes[k] = t;
    else if (!notes[k].split('\n\n').includes(t)) notes[k] += '\n\n' + t;
  };
  parsed.rows.forEach((r, i) => {
    const line = i + 2,
      type = (r.Type || '').toLowerCase();
    const k = parseDate(r.Dato);
    if (r.Dagsnote) addNote(k, r.Dagsnote);
    if (readSpecialRow(type, r, k, plans, exDays)) return;
    const start = parseDT(r.Start),
      end = r.Slut ? parseDT(r.Slut) : null;
    if (start == null) return warn.push(`Række ${line}: ukendt tidspunkt "${r.Start}".`);
    if (r.Slut && end == null) return warn.push(`Række ${line}: ukendt sluttidspunkt "${r.Slut}".`);
    if (type === 'lur' || type === 'nattesøvn') {
      if (end != null && end <= start) return warn.push(`Række ${line}: slut ligger før start.`);
      const s = { id: uid(), type: type === 'lur' ? 'nap' : 'night', start, end, wakings: [], manual: false };
      if ((r.Udeladt || '').toLowerCase() === 'ja') s.excluded = true;
      lineOf.set(s, line);
      if (s.type === 'night' && r['Opvågningstider']) s.wakings = oldWakings(r['Opvågningstider'], start);
      sessions.push(s);
    } else if (type === 'opvågning' || type === 'amning') {
      wakes.push({
        start,
        end,
        feed: type === 'amning',
        ...(r['Faldt selv til ro'] === 'Ja' ? { self: true } : r['Faldt selv til ro'] === 'Nej' ? { self: false } : {}),
        night: r['Hører til nat'] ? parseDT(r['Hører til nat']) : null,
        line,
      });
    } else warn.push(`Række ${line}: ukendt type "${r.Type}".`);
  });
  return { sessions, wakes, notes, plans, exDays, lineOf };
}
// Knytter hver opvågning til sin nat: først via "Hører til nat", ellers den nat, den ligger i.
function attachWakings(sessions, wakes, now, warn) {
  const nights = sessions.filter(s => s.type === 'night');
  for (const w of wakes) {
    let n = w.night != null ? nights.find(x => minute(x.start) === minute(w.night)) : null;
    if (!n) n = nights.find(x => x.start <= w.start && w.start < (x.end ?? now));
    if (!n) {
      warn.push(`Række ${w.line}: opvågning uden en nat at høre til.`);
      continue;
    }
    n.wakings.push({ start: w.start, end: w.end, feed: w.feed, ...(w.self != null ? { self: w.self } : {}) });
  }
}
// Tager søvnperioderne med, der ikke findes i forvejen, ikke overlapper og har gyldige opvågninger.
function acceptSessions(sessions, existing, now, warn, lineOf) {
  let wakeCount = 0,
    feedCount = 0;
  sessions.sort((a, b) => a.start - b.start);
  const ex = existing.slice().sort((a, b) => a.start - b.start);
  const hasOngoing = ex.some(x => x.end == null);
  const out = [];
  let dup = 0;
  for (const s of sessions) {
    if (ex.some(x => x.type === s.type && Math.abs(x.start - s.start) <= DUP)) {
      dup++;
      continue;
    }
    const e = s.end ?? now;
    const clash =
      ex.find(x => s.start < (x.end ?? now) && e > x.start) || out.find(x => s.start < (x.end ?? now) && e > x.start);
    if (clash) {
      warn.push(`Række ${lineOf.get(s)}: overlapper med en anden søvnperiode og springes over.`);
      continue;
    }
    if (s.end == null && (hasOngoing || s !== sessions[sessions.length - 1] || now - s.start > 24 * 3600000)) {
      warn.push(`Række ${lineOf.get(s)}: søvnperioden har intet sluttidspunkt og springes over.`);
      continue;
    }
    // Opvågninger: sorteres, dubletter lægges sammen, og de skal ligge inden for natten.
    const lim = s.end ?? now;
    const ws = mergeWakings(s.wakings).filter(w => w.start >= s.start && w.start <= lim);
    if (ws.length !== s.wakings.length)
      warn.push(
        `Række ${lineOf.get(s)}: ${s.wakings.length - ws.length} opvågning(er) lå uden for natten eller var dubletter.`,
      );
    s.wakings = ws.map(w => ({ ...w, end: w.end == null ? (s.end == null ? null : w.start) : Math.min(w.end, lim) }));
    wakeCount += s.wakings.length;
    feedCount += s.wakings.filter(w => w.feed).length;
    out.push(s);
  }
  return { out, dup, wakeCount, feedCount };
}
// Noter, der allerede findes (helt eller som en del af den eksisterende note), springes over.
function dropKnownNotes(notes, existingNotes) {
  for (const k of Object.keys(notes)) {
    const old = existingNotes[k] || '';
    const rest = notes[k].split('\n\n').filter(t => !old.includes(t));
    if (rest.length) notes[k] = rest.join('\n\n');
    else delete notes[k];
  }
}
/**
 * Laver en plan for indlæsning uden at ændre noget.
 * @param parsed   resultatet af parseCSV
 * @param existing eksisterende søvnperioder (med start, end, type)
 * @param now      tidspunkt i ms
 * @param existingNotes eksisterende dagsnoter { 'YYYY-MM-DD': tekst }
 */
export function planImport(parsed, existing, now, existingNotes = {}) {
  const H = parsed.header;
  const warn = [];
  const need = ['Dato', 'Type', 'Start'];
  const missing = need.filter(n => !H.includes(n));
  if (missing.length)
    return { error: `Filen ligner ikke en sikkerhedskopi fra appen (mangler kolonnen ${missing.join(', ')}).` };
  const { sessions, wakes, notes, plans, exDays, lineOf } = readRows(parsed, warn);
  attachWakings(sessions, wakes, now, warn);
  const { out, dup, wakeCount, feedCount } = acceptSessions(sessions, existing, now, warn, lineOf);
  dropKnownNotes(notes, existingNotes);
  const days = out
    .map(s => keyOf(s.start))
    .concat(Object.keys(notes))
    .sort();
  return {
    sessions: out.map(s => ({ ...s, dayKey: keyOf(s.start) })),
    notes,
    plans,
    exDays: [...exDays],
    dup,
    warnings: warn,
    counts: {
      naps: out.filter(s => s.type === 'nap').length,
      nights: out.filter(s => s.type === 'night').length,
      wakings: wakeCount,
      feeds: feedCount,
      notes: Object.keys(notes).length,
    },
    from: days[0] || null,
    to: days[days.length - 1] || null,
  };
}

// Alle datoer fra den første med data til og med i dag (til sikkerhedskopien).
export function allKeysUntil(firstKey, todayKey) {
  const out = [];
  for (let k = firstKey; k && k <= todayKey; k = addDays(k, 1)) out.push(k);
  return out;
}
