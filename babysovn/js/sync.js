// Forbindelsen til Firebase: opstart og login, familiens dokument og dagene (lyttere), genforbindelse og "forlad".
// Resten af datalaget ligger i day-doc.js, days-store.js, history-store.js, devices.js, family.js, cleanup.js,
// backup-store.js og dedupe.js. De deler forbindelsen gennem fb.js.
import { firebaseConfig } from '../firebase-config.js';
import { render } from './bus.js';
import { retryCloseOld } from './cleanup.js';
import { fromDoc } from './day-doc.js';
import { dedupe } from './dedupe.js';
import { touchDevice } from './devices.js';
import { F } from './fb.js';
import { DEF, LS_FAM, S } from './state.js';
import { addDays, todayKey } from './util.js';
import { applyTheme } from './views.js';

const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
let unsubDays = null;
let unsubFam = null;
let dedupTimer = null;
function configured() {
  return firebaseConfig && firebaseConfig.apiKey && !/INDSÆT/.test(firebaseConfig.apiKey);
}
export async function initFirebase() {
  if (!configured()) {
    S.phase = 'setup';
    render(true);
    return;
  }
  try {
    const [appM, authM, fsM] = await Promise.all([
      import(FB + 'firebase-app.js'),
      import(FB + 'firebase-auth.js'),
      import(FB + 'firebase-firestore.js'),
    ]);
    F.fs = fsM;
    const app = appM.initializeApp(firebaseConfig);
    try {
      F.db = fsM.initializeFirestore(app, {
        localCache: fsM.persistentLocalCache({ tabManager: fsM.persistentMultipleTabManager() }),
      });
    } catch {
      F.db = fsM.getFirestore(app);
    }
    const auth = authM.getAuth(app);
    authM.onAuthStateChanged(auth, user => {
      if (!user) {
        authM.signInAnonymously(auth).catch(() => {
          S.phase = 'error';
          S.err = S.online
            ? 'Kunne ikke logge ind. Tjek at "Anonymous" login er slået til i Firebase (se vejledningen).'
            : 'Første gang skal telefonen have internet for at starte appen.';
          render(true);
        });
        return;
      }
      if (S.uid === user.uid) return;
      S.uid = user.uid;
      afterLogin();
    });
  } catch {
    S.phase = 'error';
    S.err = S.online
      ? 'Kunne ikke indlæse Firebase. Tjek indstillingerne i firebase-config.js.'
      : 'Første gang skal telefonen have internet for at starte appen.';
    render(true);
  }
}
function afterLogin() {
  let fid = null;
  try {
    fid = localStorage.getItem(LS_FAM);
  } catch {}
  if (fid) {
    attach(fid);
    retryCloseOld();
  } else {
    S.phase = 'onboard';
    render(true);
  }
}
export function attach(fid) {
  S.fid = fid;
  F.famRef = F.fs.doc(F.db, 'families', fid);
  F.daysCol = F.fs.collection(F.famRef, 'days');
  F.histCol = F.fs.collection(F.famRef, 'history');
  if (unsubFam) unsubFam();
  // includeMetadataChanges: vi får også besked, når serveren har bekræftet data, selv om intet er ændret
  // (ellers kommer der aldrig et svar fra serveren, når telefonens gemte kopi allerede er opdateret).
  unsubFam = F.fs.onSnapshot(
    F.famRef,
    { includeMetadataChanges: true },
    snap => {
      if (!snap.exists()) {
        if (!snap.metadata.fromCache) leave('Familien findes ikke længere. Opret en ny eller deltag med en kode.');
        return;
      }
      const d = snap.data();
      if (!snap.metadata.fromCache && !(d.members || []).includes(S.uid)) {
        rejoin();
        return;
      }
      if (d.closed) {
        leave(CLOSED_MSG);
        return;
      }
      // Familiens data læses altid, også fra telefonens gemte kopi. Kun "sidst aktiv" opdateres først,
      // når serveren har bekræftet data, så telefonen ikke skriver ud fra en gammel kopi.
      S.memberIds = d.members || [];
      S.devices = d.devices || {};
      S.plans = d.plans || {};
      if (!snap.metadata.fromCache) touchDevice(d);
      const stored = { ...(d.settings || {}) };
      // Tidligere var der kun én grænse for lange lure. Med tre kategorier bruges de nye standardværdier.
      if (stored.shortNap == null) delete stored.longNap;
      S.settings = { ...DEF, ...stored };
      applyTheme();
      render();
    },
    err => {
      if (err && err.code === 'permission-denied') rejoin();
      else retryAttach();
    },
  );
  subscribeDays(addDays(todayKey(), -62));
  S.phase = 'ready';
  document.body.classList.remove('onboarding');
  render(true);
}
function subscribeDays(from) {
  if (unsubDays) unsubDays();
  S.liveFrom = from;
  const q = from === 'all' ? F.daysCol : F.fs.query(F.daysCol, F.fs.where('date', '>=', from));
  unsubDays = F.fs.onSnapshot(
    q,
    { includeMetadataChanges: true },
    snap => {
      const days = {};
      snap.forEach(doc => {
        days[doc.id] = fromDoc(doc.id, doc.data());
      });
      S.days = days;
      S.pendingSync = snap.metadata.hasPendingWrites;
      S.fromCache = snap.metadata.fromCache;
      if (!snap.metadata.hasPendingWrites && !snap.metadata.fromCache) {
        clearTimeout(dedupTimer);
        dedupTimer = setTimeout(dedupe, 400);
      }
      render();
    },
    err => {
      if (err && err.code === 'permission-denied') rejoin();
      else
        setTimeout(() => {
          if (S.fid && F.daysCol) subscribeDays(S.liveFrom);
        }, 10000);
    },
  );
}
let rejoining = false;
let retryTimer = null;
function retryAttach() {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    if (S.fid) attach(S.fid);
  }, 10000);
}
async function rejoin() {
  if (rejoining || !S.fid || !F.fs) return;
  rejoining = true;
  const fid = S.fid;
  try {
    const ref = F.fs.doc(F.db, 'families', fid);
    const snap = await F.fs.getDoc(ref);
    if (!snap.exists()) {
      rejoining = false;
      leave('Familien findes ikke længere. Opret en ny eller deltag med en kode.', true);
      return;
    }
    if (snap.data().closed) {
      rejoining = false;
      leave(CLOSED_MSG);
      return;
    }
    if (!(snap.data().members || []).includes(S.uid)) await F.fs.updateDoc(ref, { members: F.fs.arrayUnion(S.uid) });
    rejoining = false;
    attach(fid);
  } catch (e) {
    rejoining = false;
    if (e && e.code === 'permission-denied')
      leave('Telefonen kunne ikke forbinde til familien. Tjek koden og tryk Deltag.', true);
    else setTimeout(rejoin, 10000);
  }
}
export function ensureRange(from) {
  if (!F.fs || S.liveFrom === 'all') return;
  if (from === 'all' || from < S.liveFrom) subscribeDays(from);
}
export function leave(msg, keepCode) {
  if (unsubDays) unsubDays();
  if (unsubFam) unsubFam();
  unsubDays = unsubFam = null;
  S.lastCode = keepCode ? S.fid : null;
  if (!keepCode) {
    try {
      localStorage.removeItem(LS_FAM);
    } catch {}
  }
  S.fid = null;
  S.days = {};
  S.phase = 'onboard';
  S.err = msg || '';
  render(true);
}
export const CLOSED_MSG = 'Familiekoden er blevet skiftet. Få den nye kode fra den anden telefon.';
// Forbindelsen til nettet: S.online følger browserens online/offline, og skærmen tegnes igen.
export function watchOnline() {
  window.addEventListener('online', () => {
    S.online = true;
    render();
  });
  window.addEventListener('offline', () => {
    S.online = false;
    render();
  });
}
