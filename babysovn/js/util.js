// Små hjælpefunktioner: tid og datoer, formatering af varighed og klokkeslæt, escaping af tekst.
export const MIN = 60000;
export const HOUR = 3600000;
/* ---------- Hjælpere ---------- */
export const pad = n => String(n).padStart(2, '0');
export const clone = o => (o == null ? o : JSON.parse(JSON.stringify(o)));
export const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export function keyOf(ts) {
  const d = new Date(ts);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
export function dayStart(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}
// Klokkeslæt i minutter efter midnat på dagen k (over 1440 = efter midnat) for tidspunktet t, og omvendt.
// Rettet for skift mellem sommer- og vintertid (døgn på 23 eller 25 timer), så 19:30 altid er 19:30 på uret
// og et søvnbånd passer med sin tidsakse; på alle andre dage er det præcis forløbet tid.
const tzo = t => new Date(t).getTimezoneOffset();
export function wallMin(t, k) {
  const ds = dayStart(k);
  return (t - ds) / MIN + (tzo(ds) - tzo(t));
}
export function wallMs(k, min) {
  const ds = dayStart(k),
    t = ds + min * MIN;
  return t - (tzo(ds) - tzo(t)) * MIN;
}
export function addDays(k, n) {
  const [y, m, d] = k.split('-').map(Number);
  return keyOf(new Date(y, m - 1, d + n).getTime());
}
export function dayEnd(k) {
  return dayStart(addDays(k, 1));
}
export const todayKey = () => keyOf(Date.now());
export function fmtTime(ts) {
  if (ts == null) return '–';
  const d = new Date(ts);
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
}
export function fmtMin(m) {
  m = ((Math.round(m) % 1440) + 1440) % 1440;
  return pad(Math.floor(m / 60)) + ':' + pad(m % 60);
}
// Varighed som [timer, minutter], afrundet til hele minutter (null, hvis der ingen varighed er).
function durParts(ms) {
  if (ms == null || isNaN(ms)) return null;
  const m = Math.round(ms / MIN);
  return [Math.floor(m / 60), m % 60];
}
// Varighed til tekst: "45 min", "2 t", "1 t 30 min".
export function fmtDur(ms) {
  const p = durParts(ms);
  if (!p) return '–';
  const [h, r] = p;
  return !h ? `${r} min` : r ? `${h} t ${r} min` : `${h} t`;
}
export function fmtNum(n, d = 1) {
  return n == null || isNaN(n) ? '–' : n.toFixed(d).replace('.', ',');
}
export const fLong = new Intl.DateTimeFormat('da-DK', { weekday: 'long', day: 'numeric', month: 'long' });
export const fWd = new Intl.DateTimeFormat('da-DK', { weekday: 'short' });
const fDm = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'short' });
export const fFull = new Intl.DateTimeFormat('da-DK', { day: 'numeric', month: 'long', year: 'numeric' });
export const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
export function dateLong(k) {
  return cap(fLong.format(new Date(dayStart(k))));
}
export function dayLabel(k) {
  const t = todayKey();
  if (k === t) return 'I dag';
  if (k === addDays(t, -1)) return 'I går';
  return cap(fWd.format(new Date(dayStart(k))).replace('.', ''));
}
export function dm(k) {
  return fDm.format(new Date(dayStart(k)));
}
export function toInput(ts) {
  if (ts == null) return '';
  const d = new Date(ts);
  return keyOf(ts) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
export function tod(ts) {
  const d = new Date(ts);
  return d.getHours() * 60 + d.getMinutes();
}
export function hm(s) {
  const [h, m] = (s || '0:0').split(':').map(Number);
  return h * 60 + (m || 0);
}
export const nb = t => String(t).replace(/ /g, '\u00a0');
// Vibration ved tryk (kun Android). Kan slås fra under Indstillinger → Skærm og gemmes pr. telefon.
export const LS_HAPTIC = 'babysovn:haptic';
export function hapticsOn() {
  try {
    return localStorage.getItem(LS_HAPTIC) !== 'off';
  } catch {
    return true;
  }
}
// tap: meget kort (valg, kontakter, faner); press: tryk på cirklen; strong: noget er gjort (op for dagen, slettet).
export function haptic(kind = 'tap') {
  if (!hapticsOn()) return;
  try {
    navigator.vibrate && navigator.vibrate(kind === 'strong' ? [14, 60, 22] : kind === 'press' ? 18 : 8);
  } catch {
    /* ingen vibration */
  }
}
export function buzz() {
  haptic('press');
}
const CODE_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function genCode() {
  const a = new Uint32Array(12);
  crypto.getRandomValues(a);
  return Array.from(a, x => CODE_ABC[x % CODE_ABC.length]).join('');
}
export const normCode = s =>
  String(s || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
export const fmtCode = c => (c ? c.match(/.{1,4}/g).join('-') : '');
export const ov = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));
export const median = a => {
  if (!a.length) return null;
  const b = a.slice().sort((x, y) => x - y),
    m = b.length >> 1;
  return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
};
/* ---------- Dobbeltregistrering ---------- */
export const DUP = 2 * MIN;
export const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export const round5 = ts => Math.round(ts / (5 * MIN)) * 5 * MIN;
// Ét trin på 5 minutter i retningen dir (−1 eller +1). Ligger tiden ikke på et helt 5-minutters-mærke,
// går første trin kun til mærket: 20:58 → 20:55 → 20:50. Bruges af −5/+5 i redigeringen og i beskeden.
export function step5(ts, dir) {
  const st = 5 * MIN;
  return dir > 0 ? Math.floor(ts / st) * st + st : Math.ceil(ts / st) * st - st;
}

// Ligger tidspunktet i nattetiden? settings: { nightFrom: 'HH:MM', nightTo: 'HH:MM' }
export function inNightWindow(ts, settings) {
  const m = tod(ts),
    f = hm(settings.nightFrom),
    t = hm(settings.nightTo);
  return f > t ? m >= f || m < t : m >= f && m < t;
}

// Kort varighed til smalle kolonner: "13 t 48", "12 t", "45 min".
export function fmtShort(ms) {
  const p = durParts(ms);
  if (!p) return '–';
  const [h, r] = p;
  return !h ? `${r} min` : r ? `${h} t ${r}` : `${h} t`;
}

// Hvornår natten, der fører ind i dagen k, starter efter indstillingen for puttetid (aftenen før).
export function nightStartOf(k, nightFrom) {
  return wallMs(addDays(k, -1), hm(nightFrom)); // klokkeslæt, også efter en dag med 23 eller 25 timer
}

// Varigheden af en opvågning. Tæller den som vågentid, står der "vågen" efter, fremhævet med klassen awk
// (bruges ens i nattens liste i appen og i rapporten). Amning og korte opvågninger, der tæller som søvn, står uden.
export function wakeDurHtml(ms, awake) {
  return awake ? `<span class="awk">${fmtDur(ms)} vågen</span>` : fmtDur(ms);
}
