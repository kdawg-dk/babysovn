// Regler for redigeringsarkene: rene funktioner uden skærm og uden fælles tilstand (kan testes direkte i Node).
import { MIN, dayLabel, fmtTime } from './util.js';

// Tilpas opvågningerne til nattens nye start og slut. Returnerer fejltekst eller listen.
export function fitWakings(ws, start, end) {
  const out = [];
  for (const w of ws) {
    if (w.start < start)
      return {
        err: `Opvågningen kl. ${fmtTime(w.start)} ligger før det nye starttidspunkt. Ret eller slet den først.`,
      };
    if (end == null) {
      out.push(w);
      continue;
    }
    if (w.start >= end) {
      if (w.end == null) continue; // den åbne opvågning var morgenen: natten slutter her
      return {
        err: `Opvågningen kl. ${fmtTime(w.start)} ligger efter det nye sluttidspunkt. Ret eller slet den først.`,
      };
    }
    out.push({ ...w, end: w.end == null || w.end > end ? end : w.end });
  }
  return { list: out };
}

// Fejl ved en søvnperiode (lur/nat), eller '' når den kan gemmes. ongoingChecked = "Sover stadig" er sat;
// sessions = alle registreringer (til overlap); now = tidspunktet nu.
export function sessionError(s, { ongoingChecked, sessions, now }) {
  if (s.start == null) return 'Angiv hvornår der blev sovet.';
  if (s.start > now + MIN) return 'Starttidspunktet ligger i fremtiden.';
  if (s.end == null && !ongoingChecked) return 'Angiv hvornår der blev vågnet, eller vælg "Sover stadig".';
  if (s.end != null && s.end <= s.start) return 'Vågnetidspunktet skal ligge efter søvnstart.';
  if (s.end != null && s.end > now + MIN) return 'Vågnetidspunktet ligger i fremtiden.';
  const end = s.end ?? now;
  for (const o of sessions) {
    if (o.id === s.id) continue;
    const oe = o.end ?? now;
    if (s.start < oe && end > o.start)
      return `Overlapper med ${o.type === 'nap' ? 'lur' : 'nattesøvn'} ${fmtTime(o.start)}–${o.end != null ? fmtTime(o.end) : 'nu'} (${dayLabel(o.dayKey).toLowerCase()}).`;
  }
  return '';
}
// Fejl ved en opvågning i natten (orig = den rettede opvågnings oprindelige start), eller ''.
export function wakeError(night, w, orig, now = Date.now()) {
  const lim = night.end ?? now;
  if (w.start == null) return 'Angiv hvornår der blev vågnet.';
  if (w.start < night.start) return `Opvågningen skal ligge efter puttetid kl. ${fmtTime(night.start)}.`;
  if (w.start > lim)
    return night.end != null
      ? `Opvågningen skal ligge før natten sluttede kl. ${fmtTime(night.end)}.`
      : 'Tidspunktet ligger i fremtiden.';
  if (w.end != null && w.end < w.start) return '"Sov igen" skal ligge efter "Vågnede".';
  if (w.end != null && w.end > lim + MIN)
    return night.end != null
      ? `"Sov igen" skal ligge før natten sluttede kl. ${fmtTime(night.end)}.`
      : '"Sov igen" ligger i fremtiden.';
  for (const o of night.wakings || []) {
    if (o.start === orig) continue;
    const oe = o.end ?? now,
      we = w.end ?? now;
    if (w.start < oe && we > o.start)
      return `Overlapper med opvågningen ${fmtTime(o.start)}–${o.end != null ? fmtTime(o.end) : 'nu'}.`;
  }
  return '';
}

// Hvad arket for en opvågning skal tilbyde: "Stadig vågen" (kun den seneste opvågning i en nat, der stadig
// kører) og "Han sov ikke igen" (kun nattens sidste opvågning).
export function wakeSheetFlags(night, w, orig) {
  const others = (night.wakings || []).filter(x => x.start !== orig);
  return {
    canOpen: night.end == null && !others.some(x => x.start > w.start || x.end == null),
    canUpHere: orig != null && !others.some(x => x.start > orig),
  };
}
