// Oprydning efter "Skift familiekode": den gamle kode lukkes, og dens data slettes (prøves igen ved næste start).
import { F } from './fb.js';
import { S } from './state.js';

export const LS_CLOSE = 'babysovn:closeOld'; // den gamle kode, der endnu ikke er lukket helt
// Skriver mange dokumenter i bunker af 400 (Firestore tillader højst 500 pr. skrivning).
export async function inBatches(items, fn) {
  for (let i = 0; i < items.length; i += 400) {
    const b = F.fs.writeBatch(F.db);
    for (const it of items.slice(i, i + 400)) fn(b, it);
    await b.commit();
  }
}
// Lukker den gamle kode: sletter dage og ændringshistorik (med noter) og fjerner indstillinger og planer.
export async function closeOld(oldRef, oldDays, ids, histIds) {
  try {
    const oldHist = F.fs.collection(oldRef, 'history');
    const listIds = async col => {
      const snap = await F.fs.getDocsFromServer(col);
      const out = [];
      snap.forEach(d => out.push(d.id));
      return out;
    };
    if (!ids) ids = await listIds(oldDays);
    if (!histIds) histIds = await listIds(oldHist).catch(() => []);
    await inBatches(ids, (b, id) => b.delete(F.fs.doc(oldDays, id)));
    await inBatches(histIds, (b, id) => b.delete(F.fs.doc(oldHist, id))).catch(() => {});
    await F.fs.updateDoc(oldRef, { closed: true, members: [], devices: {}, settings: {}, plans: F.fs.deleteField() });
    try {
      localStorage.removeItem(LS_CLOSE);
    } catch {
      /* ingen lagring */
    }
  } catch {
    // Prøves igen næste gang appen åbnes.
  }
}
export function retryCloseOld() {
  let old = null;
  try {
    old = localStorage.getItem(LS_CLOSE);
  } catch {
    /* ingen lagring */
  }
  if (!old || old === S.fid || !F.fs) return;
  const ref = F.fs.doc(F.db, 'families', old);
  closeOld(ref, F.fs.collection(ref, 'days'));
}
