// Familien: opret (med invitation), deltag med kode og skift familiekode.
import { render } from './bus.js';
import { closeOld, inBatches, LS_CLOSE } from './cleanup.js';
import { deviceInfo } from './devices.js';
import { F } from './fb.js';
import { DEF, LS_FAM, S, ui } from './state.js';
import { attach } from './sync.js';
import { genCode, normCode } from './util.js';
import { showMsg } from './views.js';

// Opretter en ny familie. Returnerer koden, eller null ved fejl. restore = gendannes fra sikkerhedskopi bagefter.
// Invitationskoden som den skrives ("inv-7k3p q9tx" → "INV-7K3P-Q9TX").
export const normInvite = v => {
  const x = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^INV/, '');
  return x ? `INV-${x.slice(0, 4)}-${x.slice(4, 8)}` : '';
};
export async function createFamily(restore = false) {
  const name = ((document.getElementById('obName') || {}).value || '').trim().slice(0, 40);
  const invite = normInvite((document.getElementById('obInvite') || {}).value || ui.invite);
  S.err = '';
  if (!invite) {
    S.err = 'Skriv invitationskoden. Du får den af den, der har givet dig adgang til appen.';
    render(true);
    return null;
  }
  ui.busy = true;
  render(true);
  try {
    // Invitationen skal findes og være ubrugt; den bruges i samme skrivning, som opretter familien.
    const invRef = F.fs.doc(F.db, 'invites', invite),
      inv = await F.fs.getDoc(invRef);
    if (!inv.exists() || inv.data().used || inv.data().revoked) {
      ui.busy = false;
      S.err = 'Invitationskoden findes ikke eller er allerede brugt.';
      render(true);
      return null;
    }
    const code = genCode(),
      b = F.fs.writeBatch(F.db);
    b.set(F.fs.doc(F.db, 'families', code), { members: [S.uid], settings: { ...DEF, name }, createdAt: Date.now(), invite });
    b.update(invRef, { used: true, usedAt: Date.now(), usedBy: S.uid, family: code });
    await b.commit();
    ui.invite = '';
    try {
      localStorage.setItem(LS_FAM, code);
    } catch {}
    ui.busy = false;
    ui.tab = restore ? 'now' : 'settings';
    attach(code);
    if (!restore) showMsg('Familie oprettet. Del koden med din partner.');
    return code;
  } catch {
    ui.busy = false;
    S.err = S.online
      ? 'Kunne ikke oprette familien. Tjek at Firestore-reglerne er indsat (se vejledningen).'
      : 'Du skal have internet for at oprette familien.';
    render(true);
    return null;
  }
}
export async function joinFamily() {
  const code = normCode(document.getElementById('obCode').value);
  if (code.length !== 12) {
    S.err = 'Koden skal have 12 tegn, fx ABCD-EFGH-JKLM.';
    render(true);
    return;
  }
  ui.busy = true;
  S.err = '';
  render(true);
  try {
    const ref = F.fs.doc(F.db, 'families', code);
    const snap = await F.fs.getDoc(ref);
    if (!snap.exists()) {
      ui.busy = false;
      S.err = 'Koden findes ikke. Tjek at den er skrevet rigtigt.';
      render(true);
      return;
    }
    if (snap.data().closed) {
      ui.busy = false;
      S.err = 'Denne kode er ikke længere i brug. Få den nye kode fra den anden telefon.';
      render(true);
      return;
    }
    await F.fs.updateDoc(ref, { members: F.fs.arrayUnion(S.uid) });
    try {
      localStorage.setItem(LS_FAM, code);
    } catch {}
    ui.busy = false;
    history.replaceState(null, '', location.pathname);
    attach(code);
    showMsg('Du er nu forbundet. Alt synkroniseres.');
  } catch {
    ui.busy = false;
    S.err = S.online ? 'Kunne ikke deltage. Tjek koden og prøv igen.' : 'Du skal have internet for at deltage.';
    render(true);
  }
}
// Skift familiekode: alle data (dage, planer og historik) kopieres til en ny kode. Derefter slettes de under den
// gamle kode, og den lukkes, så den ikke længere giver adgang (cleanup.js). Kræver internet.
export async function rotateCode() {
  if (!S.online) throw new Error('offline');
  const oldFid = S.fid,
    oldRef = F.famRef,
    oldDays = F.daysCol;
  const oldHist = F.histCol;
  const [snap, hsnap] = await Promise.all([F.fs.getDocsFromServer(oldDays), F.fs.getDocsFromServer(oldHist).catch(() => null)]);
  const docs = [],
    hist = [];
  snap.forEach(d => docs.push([d.id, d.data()]));
  if (hsnap) hsnap.forEach(d => hist.push([d.id, d.data()]));
  const newFid = genCode(),
    newRef = F.fs.doc(F.db, 'families', newFid),
    newDays = F.fs.collection(newRef, 'days'),
    newHist = F.fs.collection(newRef, 'history');
  await F.fs.setDoc(newRef, {
    members: [S.uid],
    settings: { ...S.settings },
    plans: { ...(S.plans || {}) }, // putteritual og trøsteplan følger med
    createdAt: Date.now(),
    devices: { [S.uid]: { ...deviceInfo(), lastSeen: Date.now() } },
    rotatedFrom: oldFid, // reglerne tillader et nyt kodenavn for en familie, man er medlem af
  });
  await inBatches(docs, (b, [id, data]) => b.set(F.fs.doc(newDays, id), data));
  // Ændringshistorikken følger også med (så "Seneste ændringer" virker videre); fejler den, mistes kun historikken.
  await inBatches(hist, (b, [id, data]) => b.set(F.fs.doc(newHist, id), data)).catch(() => {});
  // Skift over til den nye kode, før den gamle lukkes.
  try {
    localStorage.setItem(LS_FAM, newFid);
    localStorage.setItem(LS_CLOSE, oldFid);
  } catch {
    /* ingen lagring */
  }
  attach(newFid);
  await closeOld(
    oldRef,
    oldDays,
    docs.map(d => d[0]),
    hsnap ? hist.map(d => d[0]) : null,
  );
  return newFid;
}
