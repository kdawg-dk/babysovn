// Synkronisering med Firebase: hent og lyt på familiens data, gem ændringer (transaktioner), enheder og online/offline.
import { firebaseConfig } from '../firebase-config.js';
import { render } from './bus.js';
import { mergeWakings } from './model.js';
import { DEF, LS_FAM, S, allSessions, findSession, rt, ui } from './state.js';
import { HIST_DAYS, changeLabel, pruneEntries } from './history.js';
import { DUP, addDays, clone, genCode, keyOf, normCode, todayKey } from './util.js';
import { applyTheme, showMsg } from './views.js';

/* ---------- Konstanter & tilstand ---------- */
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
let fs = null;
let db = null;
let famRef = null;
let daysCol = null;
let histCol = null; // families/{fid}/history/{dato}: ændringer den dag (se history.js)
let unsubDays = null;
let unsubFam = null;
let dedupTimer = null;
/* ---------- Firebase ---------- */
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
    fs = fsM;
    const app = appM.initializeApp(firebaseConfig);
    try {
      db = fsM.initializeFirestore(app, {
        localCache: fsM.persistentLocalCache({ tabManager: fsM.persistentMultipleTabManager() }),
      });
    } catch {
      db = fsM.getFirestore(app);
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
function attach(fid) {
  S.fid = fid;
  famRef = fs.doc(db, 'families', fid);
  daysCol = fs.collection(famRef, 'days');
  histCol = fs.collection(famRef, 'history');
  if (unsubFam) unsubFam();
  // includeMetadataChanges: vi får også besked, når serveren har bekræftet data, selv om intet er ændret
  // (ellers kommer der aldrig et svar fra serveren, når telefonens gemte kopi allerede er opdateret).
  unsubFam = fs.onSnapshot(
    famRef,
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
  const q = from === 'all' ? daysCol : fs.query(daysCol, fs.where('date', '>=', from));
  unsubDays = fs.onSnapshot(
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
          if (S.fid && daysCol) subscribeDays(S.liveFrom);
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
  if (rejoining || !S.fid || !fs) return;
  rejoining = true;
  const fid = S.fid;
  try {
    const ref = fs.doc(db, 'families', fid);
    const snap = await fs.getDoc(ref);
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
    if (!(snap.data().members || []).includes(S.uid)) await fs.updateDoc(ref, { members: fs.arrayUnion(S.uid) });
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
  if (!fs || S.liveFrom === 'all') return;
  if (from === 'all' || from < S.liveFrom) subscribeDays(from);
}
function fromDoc(id, d) {
  const sessions = Object.entries(d.sessions || {})
    .map(([sid, s]) => ({
      id: sid,
      type: s.type === 'night' ? 'night' : 'nap',
      start: s.start,
      end: s.end ?? null,
      manual: !!s.manual,
      excluded: !!s.excluded,
      wakings: (s.wakings || []).map(w => ({ start: w.start, end: w.end ?? null, feed: !!w.feed, ...(w.self != null ? { self: !!w.self } : {}) })),
    }))
    .filter(s => typeof s.start === 'number')
    .sort((a, b) => a.start - b.start);
  return { date: id, note: d.note || '', excluded: !!d.excluded, sessions };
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
const sessData = s => ({
  type: s.type,
  manual: !!s.manual,
  excluded: !!s.excluded, // udeladt fra statistikken (nætter)
  start: s.start,
  end: s.end ?? null,
  wakings: (s.type === 'night' ? s.wakings || [] : []).map(w => ({
    start: w.start,
    end: w.end ?? null,
    feed: !!w.feed,
    ...(w.self != null ? { self: !!w.self } : {}), // faldt selv til ro (ikke angivet på ældre opvågninger)
  })),
});
// Det, der skal gemmes for en dag: kun de søvnperioder og felter, der er ændret fra oldDay til newDay (null = intet).
function dayPayload(k, oldDay, newDay) {
  const payload = { date: k, updatedAt: Date.now() };
  const sess = {};
  const olds = new Map(((oldDay && oldDay.sessions) || []).map(s => [s.id, s]));
  for (const s of newDay.sessions) {
    const o = olds.get(s.id);
    const data = sessData(s);
    if (!o || JSON.stringify(sessData(o)) !== JSON.stringify(data)) sess[s.id] = data;
    olds.delete(s.id);
  }
  for (const id of olds.keys()) sess[id] = fs.deleteField();
  if (Object.keys(sess).length) payload.sessions = sess;
  if (((oldDay && oldDay.note) || '') !== (newDay.note || '')) payload.note = newDay.note || '';
  if (!!(oldDay && oldDay.excluded) !== !!newDay.excluded) payload.excluded = !!newDay.excluded; // dagen udeladt fra statistikken
  if (!payload.sessions && payload.note === undefined && payload.excluded === undefined) return null;
  return payload;
}
function writeDay(k, oldDay, newDay, label) {
  if (!fs || !daysCol) return;
  const payload = dayPayload(k, oldDay, newDay);
  if (!payload) return;
  fs.setDoc(fs.doc(daysCol, k), payload, { merge: true }).catch(e =>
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
  if (!fs || !daysCol) return;
  if (!S.online || !fs.runTransaction) return writeDay(k, old, d, label);
  const ref = fs.doc(daysCol, k);
  let before = null,
    after = null,
    changed = false;
  fs.runTransaction(db, async tx => {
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

/* ---------- Ændringshistorik (gendan under Indstillinger → Seneste ændringer) ---------- */
// Dagen som den gemmes (samme form som i databasen), så den kan gendannes præcist.
const histDay = day => (day ? { sessions: Object.fromEntries((day.sessions || []).map(s => [s.id, sessData(s)])), note: day.note || '', excluded: !!day.excluded } : null);
const LS_HISTPRUNE = 'babysovn:histPrune';
// Gemmer én ændring. Fejler stille (fx hvis reglerne i Firebase endnu ikke tillader historikken); appen virker uændret.
function logChange(k, before, after, label) {
  if (!fs || !histCol || !dayPayload(k, before, after)) return;
  const c = changeLabel(before, after),
    entry = { t: Date.now(), k, by: S.uid || '', dev: deviceInfo().os, label: label || c.label, big: !label && c.big, before: histDay(before) };
  const ref = fs.doc(histCol, keyOf(entry.t)),
    denied = e => {
      if (e && e.code === 'permission-denied') rt.histErr = true;
    };
  const append = () => fs.setDoc(ref, { entries: fs.arrayUnion(entry) }, { merge: true }).catch(denied);
  if (!S.online || !fs.runTransaction) return append();
  fs.runTransaction(db, async tx => {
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
  const b = fs.writeBatch(db);
  for (let i = HIST_DAYS + 1; i <= HIST_DAYS + 21; i++) {
    const k = addDays(today, -i);
    if (last && k < addDays(last, -HIST_DAYS - 1)) break;
    b.delete(fs.doc(histCol, k));
  }
  b.commit().catch(() => {});
}
// Ændringerne de seneste 7 dage fra alle telefoner, nyeste først.
export async function loadHistory() {
  if (!fs || !histCol) return [];
  const keys = Array.from({ length: HIST_DAYS + 1 }, (_, i) => addDays(todayKey(), -i));
  const snaps = await Promise.all(
    keys.map(k =>
      fs.getDoc(fs.doc(histCol, k)).catch(e => {
        if (e && e.code === 'permission-denied') rt.histErr = true;
        return null;
      }),
    ),
  );
  const all = [];
  for (const sn of snaps) if (sn && sn.exists()) all.push(...(sn.data().entries || []));
  return pruneEntries(all, Date.now()).reverse();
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
  if (!changed.length || !fs || !famRef) return;
  const upd = {};
  for (const k of new Set(changed)) upd['settings.' + k] = s[k];
  fs.updateDoc(famRef, upd).catch(() => showMsg('Kunne ikke gemme indstillinger.'));
}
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
    const invRef = fs.doc(db, 'invites', invite),
      inv = await fs.getDoc(invRef);
    if (!inv.exists() || inv.data().used || inv.data().revoked) {
      ui.busy = false;
      S.err = 'Invitationskoden findes ikke eller er allerede brugt.';
      render(true);
      return null;
    }
    const code = genCode(),
      b = fs.writeBatch(db);
    b.set(fs.doc(db, 'families', code), { members: [S.uid], settings: { ...DEF, name }, createdAt: Date.now(), invite });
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
    const ref = fs.doc(db, 'families', code);
    const snap = await fs.getDoc(ref);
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
    await fs.updateDoc(ref, { members: fs.arrayUnion(S.uid) });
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

/* ---------- Enheder ---------- */
const CLOSED_MSG = 'Familiekoden er blevet skiftet. Få den nye kode fra den anden telefon.';
function deviceInfo() {
  const ua = navigator.userAgent || '';
  const os = /iPhone/.test(ua)
    ? 'iPhone'
    : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
      ? 'iPad'
      : /Android/.test(ua)
        ? 'Android'
        : /Mac/.test(ua)
          ? 'Mac'
          : /Windows/.test(ua)
            ? 'Windows'
            : 'Enhed';
  let app = false;
  try {
    app = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  } catch {
    /* ukendt */
  }
  return { os, app: app ? 'app' : 'browser' };
}
let lastTouch = 0;
// Fortæl familien, at denne enhed er aktiv (højst én gang i timen).
function touchDevice(d) {
  const me = (d.devices || {})[S.uid],
    info = deviceInfo(),
    now = Date.now();
  if (me && me.os === info.os && me.app === info.app && now - (me.lastSeen || 0) < 60 * 60000) return;
  if (now - lastTouch < 60000 || !famRef) return;
  lastTouch = now;
  fs.updateDoc(famRef, { [`devices.${S.uid}`]: { ...info, lastSeen: now } }).catch(() => {});
}
// Fjern et gammelt id. En aktiv telefon med koden forbinder sig selv igen, så det kan ikke lukke nogen ude.
export async function removeDevice(uid) {
  if (!famRef || uid === S.uid) return;
  try {
    await fs.updateDoc(famRef, { members: fs.arrayRemove(uid), [`devices.${uid}`]: fs.deleteField() });
    showMsg('Enheden er fjernet.');
  } catch {
    showMsg('Kunne ikke fjerne enheden. Prøv igen med internet.');
  }
}

/* ---------- Skift familiekode ---------- */
// Alle data kopieres til en ny kode. Derefter slettes de under den gamle kode, og den lukkes,
// så den ikke længere giver adgang. Kræver internet.
const LS_CLOSE = 'babysovn:closeOld';
async function inBatches(items, fn) {
  for (let i = 0; i < items.length; i += 400) {
    const b = fs.writeBatch(db);
    for (const it of items.slice(i, i + 400)) fn(b, it);
    await b.commit();
  }
}
export async function rotateCode() {
  if (!S.online) throw new Error('offline');
  const oldFid = S.fid,
    oldRef = famRef,
    oldDays = daysCol;
  const snap = await fs.getDocsFromServer(oldDays);
  const docs = [];
  snap.forEach(d => docs.push([d.id, d.data()]));
  const newFid = genCode(),
    newRef = fs.doc(db, 'families', newFid),
    newDays = fs.collection(newRef, 'days');
  await fs.setDoc(newRef, {
    members: [S.uid],
    settings: { ...S.settings },
    createdAt: Date.now(),
    devices: { [S.uid]: { ...deviceInfo(), lastSeen: Date.now() } },
    rotatedFrom: oldFid, // reglerne tillader et nyt kodenavn for en familie, man er medlem af
  });
  await inBatches(docs, (b, [id, data]) => b.set(fs.doc(newDays, id), data));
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
  );
  return newFid;
}
async function closeOld(oldRef, oldDays, ids) {
  try {
    if (!ids) {
      const snap = await fs.getDocsFromServer(oldDays);
      ids = [];
      snap.forEach(d => ids.push(d.id));
    }
    await inBatches(ids, (b, id) => b.delete(fs.doc(oldDays, id)));
    await fs.updateDoc(oldRef, { closed: true, members: [], devices: {}, settings: {} });
    try {
      localStorage.removeItem(LS_CLOSE);
    } catch {
      /* ingen lagring */
    }
  } catch {
    // Prøves igen næste gang appen åbnes.
  }
}
function retryCloseOld() {
  let old = null;
  try {
    old = localStorage.getItem(LS_CLOSE);
  } catch {
    /* ingen lagring */
  }
  if (!old || old === S.fid || !fs) return;
  const ref = fs.doc(db, 'families', old);
  closeOld(ref, fs.collection(ref, 'days'));
}

/* ---------- Sikkerhedskopi ---------- */
// Alle gemte dage, også dem uden for de sidste to måneder, som appen ellers holder opdateret.
export async function loadAllDays() {
  let snap;
  try {
    snap = await fs.getDocsFromServer(daysCol);
  } catch {
    snap = await fs.getDocs(daysCol);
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
  await inBatches(writes, (b, [k, p]) => b.set(fs.doc(daysCol, k), p, { merge: true }));
  // Putteritual og trøsteplan fra sikkerhedskopien bruges kun, hvis familien ikke allerede har en.
  for (const kind of ['ritual', 'comfort']) {
    const steps = (plan.plans || {})[kind] || [];
    if (steps.length && !(((S.plans || {})[kind] || {}).steps || []).length) savePlan(kind, steps);
  }
  return keys.length;
}

// Gemmer en plan (putteritual eller trøsteplan) på familien, så alle telefoner ser den samme.
export function savePlan(kind, steps) {
  const v = { steps, updatedAt: Date.now() };
  S.plans = { ...S.plans, [kind]: v };
  if (fs && famRef) fs.updateDoc(famRef, { ['plans.' + kind]: v }).catch(() => showMsg('Kunne ikke gemme planen.'));
}

// Lægger registreringer sammen, der er startet inden for 2 minutter af hinanden
// (fx når begge forældre trykker samtidig). Resultatet er det samme på begge telefoner.
function dedupe() {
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
