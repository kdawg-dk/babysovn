// Gem ændringer: dage (som transaktioner, se modifyDay), gendannelse, indstillinger og planer.
import { dayPayload, fromDoc } from './day-doc.js';
import { F } from './fb.js';
import { logChange } from './history-store.js';
import { S } from './state.js';
import { clone } from './util.js';
import { showMsg } from './views.js';

function writeDay(k, oldDay, newDay, label) {
  if (!F.fs || !F.daysCol) return;
  const payload = dayPayload(k, oldDay, newDay);
  if (!payload) return;
  F.fs.setDoc(F.fs.doc(F.daysCol, k), payload, { merge: true }).catch(e =>
    showMsg('Kunne ikke gemme: ' + (e.code || 'ukendt fejl')),
  );
  logChange(k, oldDay, newDay, label);
}
// Ændrer en dag. Ændringen vises straks og gemmes online som en transaktion mod serverens aktuelle data,
// så to telefoner, der ændrer samme dag næsten samtidig, ikke overskriver hinandens ændringer (fx amning på
// den ene og "sover igen" på den anden). fn kan derfor blive kørt igen og skal udtrykke hensigten (sæt, afslut,
// fjern), ikke et skift. Uden net, eller hvis transaktionen fejler, gemmes som før og synkroniseres senere.
// Hver ændring gemmes også i ændringshistorikken med dagen, som den var før (label = egen tekst, fx ved gendannelse).
export function modifyDay(k, fn, opt = {}) {
  const old = S.days[k];
  const d = applyDay(old, k, fn);
  S.days[k] = d;
  saveDay(k, old, d, fn, opt.label);
}
function applyDay(day, k, fn) {
  const d = clone(day) || { date: k, note: '', sessions: [] };
  d.sessions = d.sessions || [];
  fn(d);
  d.sessions.sort((a, b) => a.start - b.start);
  return d;
}
function saveDay(k, old, d, fn, label) {
  if (!F.fs || !F.daysCol) return;
  if (!S.online || !F.fs.runTransaction) return writeDay(k, old, d, label);
  const ref = F.fs.doc(F.daysCol, k);
  let before = null,
    after = null,
    changed = false;
  F.fs.runTransaction(F.db, async tx => {
    const snap = await tx.get(ref);
    before = snap.exists() ? fromDoc(k, snap.data()) : null;
    after = applyDay(before, k, fn);
    const payload = dayPayload(k, before, after);
    changed = !!payload;
    if (payload) tx.set(ref, payload, { merge: true });
  })
    .then(() => changed && logChange(k, before, after, label))
    .catch(() => writeDay(k, old, d, label));
}
// Gendanner dagene fra en plan (restorePlan i history.js): hver dag sættes tilbage, som den var før ændringen.
// Gendannelsen gemmes selv i historikken og kan derfor også fortrydes.
export function restoreDays(days, label) {
  for (const { k, entry } of days) {
    const day = entry.before ? fromDoc(k, entry.before) : null;
    modifyDay(
      k,
      d => {
        d.sessions = day ? clone(day.sessions) : [];
        d.note = day ? day.note : '';
        d.excluded = day ? day.excluded : false;
      },
      { label },
    );
  }
}
// Gemmer kun de indstillinger, der faktisk er ændret, så en telefon med en gammel kopi (fx efter at have
// været offline) ikke overskriver den anden forælders nyere ændringer af andre indstillinger.
// De to grænser for lure gemmes altid sammen (se overgangen fra én grænse i familiens lytter).
export function saveSettings(s) {
  const prev = S.settings || {},
    changed = Object.keys(s).filter(k => JSON.stringify(s[k]) !== JSON.stringify(prev[k]));
  if (changed.some(k => k === 'shortNap' || k === 'longNap')) changed.push('shortNap', 'longNap');
  S.settings = s;
  if (!changed.length || !F.fs || !F.famRef) return;
  const upd = {};
  for (const k of new Set(changed)) upd['settings.' + k] = s[k];
  F.fs.updateDoc(F.famRef, upd).catch(() => showMsg('Kunne ikke gemme indstillinger.'));
}
// Gemmer en plan (putteritual eller trøsteplan) på familien, så alle telefoner ser den samme.
export function savePlan(kind, steps) {
  const v = { steps, updatedAt: Date.now() };
  S.plans = { ...S.plans, [kind]: v };
  if (F.fs && F.famRef) F.fs.updateDoc(F.famRef, { ['plans.' + kind]: v }).catch(() => showMsg('Kunne ikke gemme planen.'));
}
