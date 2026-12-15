import { stamp } from './adjust.js';
import { render } from './bus.js';
import { ongoing } from './model.js';
import { readDt } from './picker.js';
import { fitWakings, sessionError, wakeError, wakeSheetFlags } from './editor-rules.js';
import { confirmHTML, editorHTML, wakeHTML } from './editor-view.js';
import { allSessions, ctx, findSession, rt } from './state.js';
import { typicalSpans } from './stats.js';
import { modifyDay } from './days-store.js';
import { MIN, clone, fmtDur, fmtTime, keyOf, round5, uid } from './util.js';
import { sheet, showMsg, showToast } from './views.js';

// Redigering i ark nederst på skærmen: en søvnperiode (lur/nat) eller en enkelt opvågning. Tilstand og handlinger
// (åbn, gem, slet, forslag); reglerne ligger i editor-rules.js og arkenes HTML i editor-view.js.

/* ---------- Søvnperiode ---------- */
export function openEditor(k, id, preset) {
  const src = id ? clone(findSession(k, id)) : preset;
  if (!src) return;
  src.wakings = src.wakings || [];
  // fromButton: tilføjet via "+ Tilføj lur" eller "+ Tilføj nat", så typen er givet af stedet, man trykkede.
  const fromButton = !id && !!src.manual;
  rt.ed = {
    k,
    id: id || null,
    s: src,
    err: '',
    typeTouched: !!src.manual,
    fromButton,
    endAuto: !id,
    endTouched: false,
  };
  if (!id) suggestSessionEnd();
  rt.wk = null;
  rt.del = null;
  renderEditor();
  sheet.hidden = false;
}
// Arket glider ud, når det lukkes. Selve arket lukkes med det samme (så tilstanden følger med); det, man ser
// glide ned, er en kopi uden id'er og handlinger, som fjernes bagefter. Er arket trukket ned med fingeren,
// glider kopien videre derfra (sheet.dataset.dragY).
function slideOut() {
  if (sheet.hidden || !sheet.querySelector('.card')) return;
  const g = sheet.cloneNode(true);
  g.removeAttribute('id');
  g.classList.remove('opening');
  g.classList.add('sheet-ghost');
  g.setAttribute('aria-hidden', 'true');
  g.inert = true;
  g.querySelectorAll('[id]').forEach(x => x.removeAttribute('id'));
  g.querySelectorAll('[data-act]').forEach(x => x.removeAttribute('data-act'));
  g.querySelector('.card').style.setProperty('--y', `${sheet.dataset.dragY || 0}px`);
  delete sheet.dataset.dragY;
  document.body.appendChild(g);
  setTimeout(() => g.remove(), 320);
}
// Arket glider op, når det åbnes (kun ved åbning, ikke når indholdet skifter, mens det er åbent).
let sheetShown = !sheet.hidden;
new MutationObserver(() => {
  const shown = !sheet.hidden;
  if (shown && !sheetShown) {
    sheet.classList.add('opening');
    setTimeout(() => sheet.classList.remove('opening'), 320);
  }
  sheetShown = shown;
}).observe(sheet, { attributes: true, attributeFilter: ['hidden'] });

export function closeEditor() {
  rt.planEd = null;
  slideOut();
  sheet.hidden = true;
  sheet.innerHTML = '';
  rt.ed = null;
  rt.wk = null;
  rt.del = null;
  rt.sheetKind = null;
}
export function renderEditor() {
  const ed = rt.ed,
    s = ed.s,
    on = ongoing(allSessions());
  sheet.innerHTML = editorHTML(ed, { canOngoing: !on || on.id === ed.id, suggest: ed.endAuto && !ed.endTouched && s.end != null ? suggestText(s.type) : '' });
}
export function syncEd() {
  const s = rt.ed.s;
  s.start = readDt('edStart') ?? s.start;
  const og = document.getElementById('edOngoing');
  s.end = og && og.checked ? null : readDt('edEnd');
}
// Opvågningerne hentes altid friske fra databasen, så registreringer fra den anden telefon bevares.
function currentWakings(k, id) {
  const cur = id ? findSession(k, id) : null;
  return cur ? (cur.wakings || []).map(w => ({ ...w })).sort((a, b) => a.start - b.start) : [];
}
function validate(s) {
  const og = document.getElementById('edOngoing');
  return sessionError(s, { ongoingChecked: !!(og && og.checked), sessions: allSessions(), now: Date.now() });
}
function showErr(err) {
  rt.ed.err = err;
  document.getElementById('edErr').textContent = err;
}
// fromConfirm: gemmes efter bekræftelsen "Gem som lur" (felterne er allerede læst, og arket viser bekræftelsen).
export function saveEditor(fromConfirm = false) {
  if (!fromConfirm) syncEd();
  const s = rt.ed.s;
  const err = validate(s);
  if (err) return showErr(err);
  const nk = keyOf(s.start),
    ok = rt.ed.k,
    id = rt.ed.id || uid(),
    wasEdit = !!rt.ed.id;
  // En nat med opvågninger, der gemmes som lur, mister opvågningerne: spørg først.
  const nWake = rt.ed.id ? currentWakings(ok, rt.ed.id).length : 0;
  if (s.type === 'nap' && nWake && !rt.ed.napOk) {
    showConfirm({
      title: 'Gem som lur?',
      text: `Natten har ${nWake === 1 ? '1 opvågning' : `${nWake} opvågninger`}. ${nWake === 1 ? 'Den slettes' : 'De slettes'}, når den gemmes som lur.`,
      keep: 'Tilbage',
      keepAct: 'edBack',
      ok: 'Gem som lur',
      okAct: 'edSaveNap',
    });
    return;
  }
  let wakings = [];
  if (s.type === 'night') {
    const fit = fitWakings(currentWakings(ok, rt.ed.id), s.start, s.end);
    if (fit.err) return showErr(fit.err);
    wakings = fit.list;
  }
  const rec = { id, type: s.type, manual: !!rt.ed.typeTouched, start: s.start, end: s.end, wakings };
  rt.undoState = { k: nk, id, before: clone(findSession(nk, id)) };
  if (wasEdit && ok !== nk) {
    rt.undoState = null;
    modifyDay(ok, d => {
      d.sessions = d.sessions.filter(x => x.id !== id);
    });
  }
  modifyDay(nk, d => {
    const i = d.sessions.findIndex(x => x.id === id);
    if (i >= 0) d.sessions[i] = rec;
    else d.sessions.push(rec);
  });
  stamp(rec.start);
  stamp(rec.end);
  closeEditor();
  rt.lastAdj = null;
  if (rt.undoState) showToast(wasEdit ? 'Ændring gemt' : 'Gemt');
  else showMsg('Gemt');
  render(true);
}
export function deleteSession() {
  const { k, id } = rt.ed;
  openDeleteConfirm(k, id);
}
// Viser en bekræftelse i arket. Knappen, der fjerner, virker først efter et øjeblik (mod dobbelttryk).
const ARM_MS = 700;
function showConfirm(o) {
  sheet.innerHTML = confirmHTML(o);
  sheet.hidden = false;
  rt.armedAt = Date.now() + ARM_MS;
  const b = sheet.querySelector('[data-arm]');
  if (b) {
    b.disabled = true;
    setTimeout(() => (b.disabled = false), ARM_MS);
  }
}
export const confirmArmed = () => Date.now() >= (rt.armedAt || 0);
// Bekræftelse før en nat eller lur slettes (fra redigeringsarket og ved swipe), med hvad der slettes.
export function openDeleteConfirm(k, id) {
  const s = findSession(k, id);
  if (!s) return;
  rt.ed = null;
  rt.wk = null;
  rt.del = { k, id };
  const ws = s.wakings || [],
    feeds = ws.filter(w => w.feed).length,
    wakes = ws.length - feeds,
    what = [wakes ? `${wakes} ${wakes === 1 ? 'opvågning' : 'opvågninger'}` : '', feeds ? `${feeds} ${feeds === 1 ? 'amning' : 'amninger'}` : ''].filter(Boolean).join(' og ');
  const to = s.end != null ? fmtTime(s.end) : 'nu';
  showConfirm({
    title: s.type === 'night' ? 'Slet nattesøvn?' : 'Slet lur?',
    text: `${s.type === 'night' ? 'Natten' : 'Luren'} fra kl. ${fmtTime(s.start)} til ${to}${what ? ` med <b>${what}</b>` : ''} slettes.`,
    keep: 'Behold',
    keepAct: 'edClose',
    ok: 'Slet',
    okAct: 'delGo',
  });
}
export function confirmDelete() {
  if (!rt.del || !confirmArmed()) return;
  const { k, id } = rt.del;
  closeEditor();
  removeSession(k, id);
}
// Sletter en søvnperiode. Bruges både fra redigeringsarket og ved swipe, og kan fortrydes.
export function removeSession(k, id) {
  const s = findSession(k, id);
  if (!s) return;
  rt.undoState = { k, id, before: clone(s) };
  modifyDay(k, d => {
    d.sessions = d.sessions.filter(x => x.id !== id);
  });
  rt.lastAdj = null;
  showToast('Registrering slettet');
  render(true);
}

/* ---------- Én opvågning ---------- */
// ws = starttidspunktet for den opvågning, der rettes (null = ny).
export function openWake(k, id, ws) {
  const night = findSession(k, id);
  if (!night) return;
  const now = Date.now(),
    lim = night.end ?? now,
    list = (night.wakings || []).slice().sort((a, b) => a.start - b.start);
  let w;
  if (ws != null) {
    w = list.find(x => x.start === ws);
    if (!w) return;
    w = { ...w };
  } else {
    const last = list[list.length - 1];
    const base = last ? (last.end ?? last.start) + 60 * MIN : night.start + 2 * 60 * MIN;
    const start = Math.max(night.start, Math.min(round5(base), lim - 15 * MIN));
    w = { start, end: Math.min(start + 15 * MIN, lim), feed: false, self: false };
  }
  rt.wk = { k, id, orig: ws, w, err: '', delArm: false, endAuto: ws == null, endTouched: false };
  if (ws == null) suggestWakeEnd();
  rt.ed = null;
  renderWake();
  sheet.hidden = false;
}
export function renderWake() {
  const wk = rt.wk,
    night = findSession(wk.k, wk.id);
  if (!night) return closeEditor();
  const suggest = wk.endAuto && !wk.endTouched && wk.w.end != null ? suggestText(wk.w.feed ? 'feed' : 'wake') : '';
  sheet.innerHTML = wakeHTML(wk, night, { ...wakeSheetFlags(night, wk.w, wk.orig), suggest });
}
export function syncWake() {
  const w = rt.wk.w;
  w.start = readDt('wkStart') ?? w.start;
  const op = document.getElementById('wkOpen');
  w.end = op && op.checked ? null : readDt('wkEnd');
}
export function toggleWakeFeed() {
  syncWake();
  rt.wk.w.feed = !rt.wk.w.feed;
  if (rt.wk.w.feed) rt.wk.w.self = false; // amning er altid hjælp
  suggestWakeEnd();
  renderWake();
}
export function saveWake() {
  syncWake();
  const { k, id, orig, w } = rt.wk;
  const night = findSession(k, id);
  if (!night) return closeEditor();
  const err = wakeError(night, w, orig);
  if (err) {
    rt.wk.err = err;
    document.getElementById('wkErr').textContent = err;
    return;
  }
  rt.undoState = { k, id, before: clone(night) };
  modifyDay(k, d => {
    const x = d.sessions.find(y => y.id === id);
    if (!x) return;
    x.wakings = (x.wakings || [])
      .filter(y => y.start !== orig)
      .concat([{ start: w.start, end: w.end, feed: !!w.feed, ...(w.self != null ? { self: !!w.self } : {}) }]);
    x.wakings.sort((a, b) => a.start - b.start);
  });
  stamp(w.start);
  stamp(w.end);
  const isNew = orig == null;
  closeEditor();
  rt.lastAdj = null;
  showToast(isNew ? 'Opvågning tilføjet' : 'Opvågning gemt');
  render(true);
}
export function deleteWake() {
  if (!rt.wk.delArm) {
    syncWake();
    rt.wk.delArm = true;
    renderWake();
    return;
  }
  const { k, id, orig } = rt.wk;
  closeEditor();
  removeWaking(k, id, orig);
}
// Sletter én opvågning eller amning (ws = dens starttid). Bruges også ved swipe, og kan fortrydes.
export function removeWaking(k, id, ws) {
  const night = findSession(k, id);
  if (!night) return;
  const w = (night.wakings || []).find(y => y.start === ws);
  rt.undoState = { k, id, before: clone(night) };
  modifyDay(k, d => {
    const x = d.sessions.find(y => y.id === id);
    if (x) x.wakings = (x.wakings || []).filter(y => y.start !== ws);
  });
  rt.lastAdj = null;
  showToast(w && w.feed ? 'Amning slettet' : 'Opvågning slettet');
  render(true);
}

/* ---------- Forslag til sluttid ---------- */
// Når starttiden ændres på en ny registrering, flyttes sluttiden med ud fra den typiske varighed,
// indtil man selv retter sluttiden. Sluttiden lægges aldrig i fremtiden.
const NAMES = { nap: 'lur', night: 'nattesøvn', wake: 'opvågning', feed: 'amning' };
function suggestText(kind) {
  const sp = typicalSpans(ctx());
  return sp.fromData[kind]
    ? `Foreslået ud fra typisk ${NAMES[kind]} (${fmtDur(sp[kind])}).`
    : `Foreslået: ${fmtDur(sp[kind])}.`;
}
function capEnd(start, span, lim) {
  const floor5 = Math.floor(lim / (5 * MIN)) * 5 * MIN;
  const end = Math.min(round5(start + span), floor5 > start ? floor5 : lim);
  return end > start ? end : null;
}
export function suggestSessionEnd() {
  const ed = rt.ed;
  if (!ed || !ed.endAuto || ed.endTouched || ed.s.end == null || ed.s.start == null) return;
  const end = capEnd(ed.s.start, typicalSpans(ctx())[ed.s.type], Date.now());
  if (end != null) ed.s.end = end;
}
export function suggestWakeEnd() {
  const wk = rt.wk;
  if (!wk || !wk.endAuto || wk.endTouched || wk.w.end == null) return;
  const night = findSession(wk.k, wk.id);
  if (!night) return;
  const end = capEnd(wk.w.start, typicalSpans(ctx())[wk.w.feed ? 'feed' : 'wake'], night.end ?? Date.now());
  if (end != null) wk.w.end = end;
}

// "Faldt selv til ro" i Ret opvågning: udelukker amning (amning er altid hjælp).
export function toggleWakeSelf() {
  syncWake();
  rt.wk.w.self = !rt.wk.w.self;
  if (rt.wk.w.self) rt.wk.w.feed = false;
  renderWake();
}
