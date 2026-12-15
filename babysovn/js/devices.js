// Familiens enheder: hvilken slags telefon dette er, "sidst aktiv", og fjern en gammel enhed fra listen.
import { F } from './fb.js';
import { S } from './state.js';
import { showMsg } from './views.js';

export function deviceInfo() {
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
export function touchDevice(d) {
  const me = (d.devices || {})[S.uid],
    info = deviceInfo(),
    now = Date.now();
  if (me && me.os === info.os && me.app === info.app && now - (me.lastSeen || 0) < 60 * 60000) return;
  if (now - lastTouch < 60000 || !F.famRef) return;
  lastTouch = now;
  F.fs.updateDoc(F.famRef, { [`devices.${S.uid}`]: { ...info, lastSeen: now } }).catch(() => {});
}
// Fjern et gammelt id fra listen. En telefon med koden forbinder sig selv igen (rejoin), så det lukker ingen ude;
// det gør kun "Skift familiekode". Teksterne i appen og adminpanelet siger det samme.
export async function removeDevice(uid) {
  if (!F.famRef || uid === S.uid) return;
  try {
    await F.fs.updateDoc(F.famRef, { members: F.fs.arrayRemove(uid), [`devices.${uid}`]: F.fs.deleteField() });
    showMsg('Enheden er fjernet fra listen.');
  } catch {
    showMsg('Kunne ikke fjerne enheden. Prøv igen med internet.');
  }
}
