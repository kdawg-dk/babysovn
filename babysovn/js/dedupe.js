// Dobbeltregistreringer (fx når begge forældre trykker samtidig) lægges sammen. Køres efter hver bekræftelse fra serveren.
import { render } from './bus.js';
import { modifyDay } from './days-store.js';
import { mergeWakings } from './model.js';
import { allSessions, findSession, rt, S } from './state.js';
import { DUP } from './util.js';
import { showMsg } from './views.js';

// Lægger registreringer sammen, der er startet inden for 2 minutter af hinanden
// (fx når begge forældre trykker samtidig). Resultatet er det samme på begge telefoner.
export function dedupe() {
  if (S.phase !== 'ready') return;
  let merged = 0;
  const all = allSessions();
  const groups = [];
  for (const x of all) {
    const g = groups[groups.length - 1];
    if (g && x.start - g[0].start <= DUP) g.push(x);
    else groups.push([x]);
  }
  for (const g of groups) {
    if (g.length < 2) continue;
    g.sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1));
    const keep = g[0];
    const ends = g.map(x => x.end).filter(e => e != null);
    const rec = {
      id: keep.id,
      type: keep.type,
      manual: !!keep.manual,
      excluded: g.some(x => x.excluded), // udeladt fra tallene, hvis en af dubletterne var
      start: keep.start,
      end: ends.length ? Math.max(...ends) : null,
      wakings: keep.type === 'night' ? mergeWakings(g.flatMap(x => x.wakings || [])) : [],
    };
    if (rec.end != null)
      rec.wakings = rec.wakings
        .filter(w => w.start < rec.end)
        .map(w => ({ start: w.start, end: w.end == null ? null : Math.min(w.end, rec.end), feed: !!w.feed, ...(w.self != null ? { self: !!w.self } : {}) }));
    for (const x of g.slice(1))
      modifyDay(x.dayKey, d => {
        d.sessions = d.sessions.filter(y => y.id !== x.id);
      });
    modifyDay(keep.dayKey, d => {
      const i = d.sessions.findIndex(y => y.id === keep.id);
      if (i >= 0) d.sessions[i] = rec;
    });
    merged++;
  }
  for (const x of allSessions()) {
    const m = mergeWakings(x.wakings);
    if (m.length !== (x.wakings || []).length) {
      modifyDay(x.dayKey, d => {
        const y = d.sessions.find(z => z.id === x.id);
        if (y) y.wakings = m;
      });
      merged++;
    }
  }
  if (merged) {
    if (rt.lastAdj && !findSession(rt.lastAdj.k, rt.lastAdj.id)) rt.lastAdj = null;
    rt.undoState = null;
    showMsg('Dobbeltregistrering fundet og lagt sammen automatisk.');
    render();
  }
}
