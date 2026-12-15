// Ændringshistorikken i databasen (families/{fid}/history/{dato}): gem hver ændring, ryd op efter 7 dage og indlæs.
// Teksterne og gendan-planen ligger i history.js (rene funktioner).
import { dayPayload, sessData } from './day-doc.js';
import { deviceInfo } from './devices.js';
import { F } from './fb.js';
import { changeLabel, HIST_DAYS, pruneEntries } from './history.js';
import { rt, S } from './state.js';
import { addDays, keyOf, todayKey } from './util.js';

// Dagen som den gemmes (samme form som i databasen), så den kan gendannes præcist.
const histDay = day => (day ? { sessions: Object.fromEntries((day.sessions || []).map(s => [s.id, sessData(s)])), note: day.note || '', excluded: !!day.excluded } : null);
const LS_HISTPRUNE = 'babysovn:histPrune';
// Gemmer én ændring. Fejler stille (fx hvis reglerne i Firebase endnu ikke tillader historikken); appen virker uændret.
export function logChange(k, before, after, label) {
  if (!F.fs || !F.histCol || !dayPayload(k, before, after)) return;
  const c = changeLabel(before, after),
    entry = { t: Date.now(), k, by: S.uid || '', dev: deviceInfo().os, label: label || c.label, big: !label && c.big, before: histDay(before) };
  const ref = F.fs.doc(F.histCol, keyOf(entry.t)),
    denied = e => {
      if (e && e.code === 'permission-denied') rt.histErr = true;
    };
  const append = () => F.fs.setDoc(ref, { entries: F.fs.arrayUnion(entry) }, { merge: true }).catch(denied);
  if (!S.online || !F.fs.runTransaction) return append();
  F.fs.runTransaction(F.db, async tx => {
    const snap = await tx.get(ref);
    tx.set(ref, { entries: pruneEntries([...((snap.exists() && snap.data().entries) || []), entry], entry.t) });
  })
    .then(() => {
      rt.histErr = false;
      pruneHistory();
    })
    .catch(e => (e && e.code === 'permission-denied' ? denied(e) : append()));
}
// Sletter dage i historikken, der er ældre end 7 dage (én gang om dagen pr. telefon).
function pruneHistory() {
  const today = todayKey();
  let last = null;
  try {
    last = localStorage.getItem(LS_HISTPRUNE);
    if (last === today) return;
    localStorage.setItem(LS_HISTPRUNE, today);
  } catch {
    return;
  }
  const b = F.fs.writeBatch(F.db);
  for (let i = HIST_DAYS + 1; i <= HIST_DAYS + 21; i++) {
    const k = addDays(today, -i);
    if (last && k < addDays(last, -HIST_DAYS - 1)) break;
    b.delete(F.fs.doc(F.histCol, k));
  }
  b.commit().catch(() => {});
}
// Ændringerne de seneste 7 dage fra alle telefoner, nyeste først.
export async function loadHistory() {
  if (!F.fs || !F.histCol) return [];
  const keys = Array.from({ length: HIST_DAYS + 1 }, (_, i) => addDays(todayKey(), -i));
  const snaps = await Promise.all(
    keys.map(k =>
      F.fs.getDoc(F.fs.doc(F.histCol, k)).catch(e => {
        if (e && e.code === 'permission-denied') rt.histErr = true;
        return null;
      }),
    ),
  );
  const all = [];
  for (const sn of snaps) if (sn && sn.exists()) all.push(...(sn.data().entries || []));
  return pruneEntries(all, Date.now()).reverse();
}
