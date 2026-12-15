import { findSession, rt } from './state.js';

// Tidsstempler for ændringer lavet på denne telefon (så den kan kende sine egne ændringer fra partnerens).
export const myStamps = new Set();

// Værdien, som beskeden efter et tryk viser og retter (fx "Opvågning 02:14").
export function adjValue() {
  if (!rt.lastAdj) return null;
  const s = findSession(rt.lastAdj.k, rt.lastAdj.id);
  if (!s) return null;
  if (rt.lastAdj.f === 'start') return s.start;
  if (rt.lastAdj.f === 'end') return s.end;
  // Opvågningen findes efter sin starttid, så den er den rigtige, selv om listen er blevet sorteret eller lagt sammen.
  const w = (s.wakings || []).find(x => x.start === rt.lastAdj.ws);
  if (!w) return null;
  return rt.lastAdj.f === 'wstart' ? w.start : w.end;
}

export function stamp(v) {
  if (v != null) myStamps.add(v);
}
