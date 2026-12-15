// Fælles tilstand: S (familiens data fra Firebase – ændres kun af sync.js), rt (skærmens tilstand), ui og standardindstillinger.
import { makeCtx } from './stats.js';
import { inNightWindow } from './util.js';

export const LS_FAM = 'babysovn:family';
export const LS_THEME = 'babysovn:theme';
// shortNap/longNap: lure under shortNap min er korte, over longNap min lange, resten mellemlange.
// morningLead: så mange minutter før nattetiden slutter, virker det lange tryk for "op for dagen".
export const DEF = {
  birthDate: null, // barnets fødselsdato (YYYY-MM-DD) til anbefalet søvn efter alder
  name: '',
  nightFrom: '19:00',
  nightTo: '07:00',
  shortNap: 45,
  longNap: 90,
  morningLead: 120,
  microWake: 15,
  mergeWake: 5, // opvågninger med op til så mange minutters søvn imellem er én opvågning
  selfQuiet: 5, // faldt selv til ro og højst så mange min: lyseblå og tæller ikke som opvågning (0 = fra)
  feedAsSleep: true,
};
export const S = {
  plans: {}, // putteritual og trøsteplan, delt i familien
  days: {},
  settings: { ...DEF },
  phase: 'loading',
  err: '',
  uid: null,
  fid: null,
  pendingSync: false,
  online: navigator.onLine,
  liveFrom: null,
};
export const ui = {
  justOpened: null, // gruppen, der lige er foldet ud (til en kort overgang)
  tab: 'now',
  dayKey: null,
  period: 14,
  daysShown: 30,
  rpFrom: null,
  rpTo: null,
  pickType: null,
  pickAt: 0, // hvornår typen blev valgt (valget gælder kun kort, se pickedType)
  leaveArm: false,
  busy: false,
  updateReady: false, // en ny version er hentet og venter på genindlæsning
  open: {},
};
export function inNight(ts) {
  return inNightWindow(ts, S.settings);
}
export function babyName() {
  return (S.settings.name || '').trim() || 'baby';
}
// Kort navn til knappen: fornavnet, fx "Maximilian" af "Maximilian-Alexander".
export function shortName() {
  return babyName().split(/[\s-]+/)[0] || 'baby';
}
/* ---------- Data ---------- */
// Alle søvnperioder sorteret efter start. Genberegnes kun, når en dag er ændret.
let memo = { days: null, parts: new Map(), list: [] };
function memoValid() {
  if (memo.days !== S.days) return false;
  const keys = Object.keys(S.days);
  if (keys.length !== memo.parts.size) return false;
  return keys.every(k => memo.parts.get(k) === S.days[k]);
}
export function allSessions() {
  if (!memoValid()) {
    const out = [];
    for (const [k, d] of Object.entries(S.days)) for (const s of d.sessions || []) out.push({ ...s, dayKey: k });
    out.sort((a, b) => a.start - b.start);
    memo = { days: S.days, parts: new Map(Object.entries(S.days)), list: out };
  }
  return memo.list;
}
// Data til beregningerne i stats.js.
export function ctx() {
  const c = makeCtx(allSessions(), S.settings, Date.now());
  // Dage, I selv har udeladt fra statistikken (nætter er markeret på selve natten)
  c.exDays = new Set(Object.keys(S.days).filter(k => S.days[k].excluded));
  return c;
}
export function hasData(k) {
  return !!(S.days[k] && (S.days[k].sessions || []).length);
}
export function findSession(k, id) {
  return ((S.days[k] || {}).sessions || []).find(s => s.id === id) || null;
}
// Delt, foranderlig tilstand mellem moduler (importerede variabler kan ikke tildeles direkte).
// Flygtig tilstand, der ikke gemmes (forsvinder ved genindlæsning).
export const rt = {
  // Den seneste registrering, som beskeden efter et tryk handler om (−5 min, Ret, Fortryd)
  lastAdj: null, // { k, id, f, ws, label }: dag, søvnperiode og hvilket felt der blev sat
  undoState: null, // { k, id, before }: søvnperioden, som den var før ændringen
  // Kladder i det åbne ark (der er højst ét ark åbent ad gangen)
  sheetKind: null, // hvilket ark der er åbent (til ark, der tegnes om, mens de er åbne)
  ed: null, // redigering af en søvnperiode (editor.js)
  wk: null, // redigering af en opvågning (editor.js)
  planEd: null, // { kind, steps }: redigering af putteritual eller trøsteplan (plans.js)
  tile: null, // { i, phase }: valg af tal til et felt på Nu (tiles.js)
  metric: null, // { id, keys }: detaljearket for et mål i Indsigt
  confirmRun: null, // handlingen, der venter på "Ja, registrér" (actions.js)
  // Klik, der skal ignoreres lige efter en bevægelse (gestures.js)
  noClickUntil: 0, // tryk på cirklen efter et langt tryk
  noClickAll: 0, // alle tryk efter en swipe eller et langt tryk på et felt
};
