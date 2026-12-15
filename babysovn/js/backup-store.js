// Sikkerhedskopi: hent alle dage (også ældre end dem appen lytter på) og skriv en importplan.
import { inBatches } from './cleanup.js';
import { fromDoc, sessData } from './day-doc.js';
import { savePlan } from './days-store.js';
import { F } from './fb.js';
import { S } from './state.js';

// Alle gemte dage, også dem uden for de sidste to måneder, som appen ellers holder opdateret.
export async function loadAllDays() {
  let snap;
  try {
    snap = await F.fs.getDocsFromServer(F.daysCol);
  } catch {
    snap = await F.fs.getDocs(F.daysCol);
  }
  const days = {};
  snap.forEach(d => {
    days[d.id] = fromDoc(d.id, d.data());
  });
  return days;
}
export function flattenDays(days) {
  const out = [];
  for (const [k, d] of Object.entries(days)) for (const s of d.sessions || []) out.push({ ...s, dayKey: k });
  return out.sort((a, b) => a.start - b.start);
}
// Skriver en importplan (fra backup.js) i batches. Eksisterende data bevares; noter lægges til.
export async function importPlan(plan) {
  const existing = await loadAllDays();
  const byDay = {};
  for (const s of plan.sessions) (byDay[s.dayKey] = byDay[s.dayKey] || []).push(s);
  const exDays = new Set(plan.exDays || []);
  const keys = [...new Set([...Object.keys(byDay), ...Object.keys(plan.notes), ...exDays])];
  const writes = keys.map(k => {
    const payload = { date: k, updatedAt: Date.now() };
    const sess = {};
    for (const s of byDay[k] || []) sess[s.id] = sessData(s);
    if (Object.keys(sess).length) payload.sessions = sess;
    const n = plan.notes[k],
      old = (existing[k] || {}).note || '';
    if (n && !old) payload.note = n;
    else if (n && !old.includes(n)) payload.note = old + '\n\n' + n;
    if (exDays.has(k)) payload.excluded = true;
    return [k, payload];
  });
  await inBatches(writes, (b, [k, p]) => b.set(F.fs.doc(F.daysCol, k), p, { merge: true }));
  // Putteritual og trøsteplan fra sikkerhedskopien bruges kun, hvis familien ikke allerede har en.
  for (const kind of ['ritual', 'comfort']) {
    const steps = (plan.plans || {})[kind] || [];
    if (steps.length && !(((S.plans || {})[kind] || {}).steps || []).length) savePlan(kind, steps);
  }
  return keys.length;
}
