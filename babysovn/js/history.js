// Ændringshistorik: tekst for en ændring, oprydning og plan for gendannelse. Rene funktioner uden skærm og
// uden fælles tilstand (kan testes direkte i Node). Selve gemningen ligger i sync.js, arket i history-sheet.js.
import { fmtTime } from './util.js';

export const HIST_DAYS = 7; // ændringer gemmes i 7 dage
export const HIST_MAX = 200; // højst så mange ændringer pr. dag (de ældste ryger først)
const HIST_MS = HIST_DAYS * 864e5;

const typeName = s => (s.type === 'night' ? 'Nattesøvn' : 'Lur');
const span = s => `${fmtTime(s.start)}–${s.end != null ? fmtTime(s.end) : 'nu'}`;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function wakeText(s) {
  const ws = s.wakings || [],
    feeds = ws.filter(w => w.feed).length,
    wakes = ws.length - feeds,
    parts = [];
  if (wakes) parts.push(plural(wakes, 'opvågning', 'opvågninger'));
  if (feeds) parts.push(plural(feeds, 'amning', 'amninger'));
  return parts.join(' og ');
}
const sig = s => JSON.stringify([s.type, s.start, s.end ?? null, !!s.excluded, (s.wakings || []).map(w => [w.start, w.end ?? null, !!w.feed, w.self ?? null])]);

// Hvad en ændring af en dag gjorde, som kort tekst. before/after: dagen før og efter (null = fandtes ikke).
// big = noget blev fjernet (en søvnperiode, flere opvågninger, eller en nat blev til lur med opvågninger).
export function changeLabel(before, after) {
  const bs = new Map(((before && before.sessions) || []).map(s => [s.id, s])),
    as = new Map(((after && after.sessions) || []).map(s => [s.id, s])),
    parts = [];
  let big = false;
  for (const [id, s] of bs) {
    if (as.has(id)) continue;
    const w = wakeText(s);
    parts.push(`${typeName(s)} slettet (${span(s)}${w ? `, ${w}` : ''})`);
    big = true;
  }
  for (const [id, s] of as) {
    const o = bs.get(id);
    if (!o) {
      parts.push(`${typeName(s)} ${s.end == null ? 'startet' : 'tilføjet'} ${fmtTime(s.start)}${s.end != null ? `–${fmtTime(s.end)}` : ''}`);
      continue;
    }
    if (sig(o) === sig(s)) continue;
    const bits = [];
    if (o.type !== s.type) {
      bits.push(`ændret til ${s.type === 'night' ? 'nattesøvn' : 'lur'}`);
      if ((o.wakings || []).length && !(s.wakings || []).length) big = true;
    }
    if (o.start !== s.start) bits.push(`start ${fmtTime(o.start)} → ${fmtTime(s.start)}`);
    if ((o.end ?? null) !== (s.end ?? null))
      bits.push(o.end == null ? `afsluttet ${fmtTime(s.end)}` : s.end == null ? 'i gang igen' : `slut ${fmtTime(o.end)} → ${fmtTime(s.end)}`);
    const dw = (s.wakings || []).length - (o.wakings || []).length;
    if (dw > 0) bits.push(dw === 1 ? '+1 opvågning' : `+${dw} opvågninger`);
    if (dw < 0) {
      bits.push(dw === -1 ? '−1 opvågning' : `${'−'}${-dw} opvågninger`);
      if (dw <= -2) big = true;
    }
    if (!dw && sig({ ...o, wakings: [] }) === sig({ ...s, wakings: [] })) bits.push('opvågning rettet');
    if (!!o.excluded !== !!s.excluded) bits.push(s.excluded ? 'udeladt fra statistikken' : 'tæller med igen');
    parts.push(`${typeName(o)} ${fmtTime(o.start)}: ${bits.join(', ') || 'rettet'}`);
  }
  if (((before && before.note) || '') !== ((after && after.note) || '')) parts.push('Note ændret');
  if (!!(before && before.excluded) !== !!(after && after.excluded)) parts.push(after && after.excluded ? 'Dagen udeladt fra statistikken' : 'Dagen tæller med igen');
  return { label: parts.join(' · ') || 'Ændring', big };
}

// Ændringer fra de seneste 7 dage, ældste først, højst HIST_MAX.
export function pruneEntries(entries, now) {
  return (entries || [])
    .filter(e => e && typeof e.t === 'number' && e.t >= now - HIST_MS)
    .sort((a, b) => a.t - b.t)
    .slice(-HIST_MAX);
}

// Gendan som det var på tidspunktet since: for hver dag, der er ændret siden, den tidligste ændring derefter
// (dens "før" er dagen, som den var kl. since). Returnerer en liste { k, entry } og de ændringer, der fortrydes.
export function restorePlan(entries, since) {
  const later = (entries || []).filter(e => e.t >= since).sort((a, b) => a.t - b.t),
    first = new Map();
  for (const e of later) if (!first.has(e.k)) first.set(e.k, e);
  return { days: [...first].map(([k, entry]) => ({ k, entry })), undone: later };
}
