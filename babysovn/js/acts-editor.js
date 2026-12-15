// Handlinger (data-act) for Ark til registreringer (ret/tilføj søvn og opvågninger) og hjulvælgeren. main.js samler alle områders handlinger i ét opslag.
import { morningAt } from './actions.js';
import { closeEditor, confirmArmed, confirmDelete, deleteSession, deleteWake, openDeleteConfirm, openEditor, openWake, removeWaking, renderEditor, saveEditor, saveWake, suggestSessionEnd, syncEd } from './editor.js';
import { closeSwipeRows } from './gestures.js';
import { closePicker, nudge, openPicker, pickOption } from './picker.js';
import { ctx, rt, S } from './state.js';
import { classify, typicalSpans } from './stats.js';
import { haptic, hm, keyOf, MIN, nightStartOf, round5, todayKey, wallMs } from './util.js';

export const EDITOR_ACTS = {
  // "Han sov ikke igen" i Ret opvågning
  wkUpHere() {
    const { k, id, orig } = rt.wk;
    closeEditor();
    morningAt(k, id, orig);
  },
  wEdit(el) {
    openWake(el.dataset.k, el.dataset.id, +el.dataset.ws);
  },
  wNew(el) {
    openWake(el.dataset.k, el.dataset.id, null);
  },
  wkSave() {
    saveWake();
  },
  wkDel() {
    deleteWake();
  },
  pick5(el) {
    openPicker(el.dataset.t);
  },
  pkOpt(el) {
    pickOption(el);
  },
  pkDone() {
    closePicker(true);
  },
  pkCancel() {
    closePicker(false);
  },
  edit(el) {
    openEditor(el.dataset.k, el.dataset.id);
  },
  // Tilføj lur: i dag slutter den nu, en tidligere dag ligger den kl. 13. Sluttiden foreslås ud fra en typisk lur.
  addNap(el) {
    const k = el.dataset.k,
      span = typicalSpans(ctx()).nap;
    const end = k === todayKey() ? Math.floor(Date.now() / (5 * MIN)) * 5 * MIN : wallMs(k, 13 * 60) + span; // kl. 13 på uret, også ved tidsskift
    openEditor(k, null, { type: 'nap', manual: true, start: round5(end - span), end, wakings: [] });
  },
  // Tilføj nat: natten, der fører ind i dagen k, fra jeres puttetid til morgen (aldrig i fremtiden).
  addNight(el) {
    const k = el.dataset.k,
      start = nightStartOf(k, S.settings.nightFrom),
      floorNow = Math.floor(Date.now() / (5 * MIN)) * 5 * MIN;
    const end = Math.min(wallMs(k, hm(S.settings.nightTo)), floorNow);
    openEditor(keyOf(start), null, { type: 'night', manual: true, start, end: end > start ? end : null, wakings: [] });
  },
  swDel(el) {
    haptic('strong');
    closeSwipeRows();
    if (el.dataset.ws) removeWaking(el.dataset.k, el.dataset.id, +el.dataset.ws);
    else openDeleteConfirm(el.dataset.k, el.dataset.id); // en hel nat eller lur: bekræft først
  },
  edClose() {
    closeEditor();
  },
  delGo() {
    confirmDelete();
  },
  edBack() {
    renderEditor(); // tilbage til redigeringen (felterne er bevaret)
  },
  edSaveNap() {
    if (!rt.ed || !confirmArmed()) return;
    rt.ed.napOk = true;
    saveEditor(true);
  },
  edType(_el, v) {
    syncEd();
    rt.ed.s.type = v;
    rt.ed.typeTouched = true;
    rt.ed.fromButton = false;
    suggestSessionEnd();
    renderEditor();
  },
  edAuto() {
    syncEd();
    rt.ed.typeTouched = false;
    rt.ed.s.type = classify(rt.ed.s.start, rt.ed.s.end, rt.ed.id, ctx());
    renderEditor();
  },
  edSave() {
    saveEditor();
  },
  edDel() {
    deleteSession();
  },
  nudge(el) {
    nudge(el.dataset.t, +el.dataset.d);
  },
};
