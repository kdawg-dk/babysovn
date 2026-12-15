// Handlinger (data-act) for Nu: cirklen, felterne, beskeden efter et tryk og forslaget. main.js samler alle områders handlinger i ét opslag.
import { adjustMinus, endNight, endNightAt, nightToToday, orbTap, suggestNightEnd, toggleFeed, toggleSelfCalm, undo } from './actions.js';
import { render } from './bus.js';
import { closeEditor, openEditor, openWake, renderEditor, syncEd } from './editor.js';
import { openForecast } from './forecast-sheet.js';
import { ongoing } from './model.js';
import { allSessions, ctx, findSession, rt, ui } from './state.js';
import { makeTileSame, openTilePicker, openTileStats, resetTiles, setTileMetric } from './tiles.js';
import { MIN, round5 } from './util.js';
import { hideToast, showMsg } from './views.js';

export const NOW_ACTS = {
  orb() {
    if (Date.now() < (rt.noClickUntil || 0)) return;
    orbTap(false);
  },
  orbWake() {
    closeEditor();
    orbTap(false, true);
  },
  endAt(el) {
    endNightAt(+el.dataset.t);
  },
  endPick() {
    const on = ongoing(allSessions());
    closeEditor();
    if (on) {
      openEditor(on.dayKey, on.id);
      const c = document.getElementById('edOngoing');
      if (c) {
        c.checked = false;
        syncEd();
        if (rt.ed.s.end == null || rt.ed.s.end > Date.now() - MIN)
          rt.ed.s.end = suggestNightEnd(on) || nightToToday(on) || round5(Date.now());
        renderEditor();
      }
    }
  },
  endNight() {
    endNight(false);
  },
  feed() {
    toggleFeed();
  },
  selfCalm() {
    toggleSelfCalm();
  },
  // Op for dagen fra knappen under en opvågning om morgenen (samme som det lange tryk)
  upNow() {
    endNight(false);
  },
  cfYes() {
    const r = rt.confirmRun;
    rt.confirmRun = null;
    closeEditor();
    if (r) r();
  },
  cfNo() {
    rt.confirmRun = null;
    closeEditor();
    showMsg('Intet registreret.');
  },
  forecast() {
    openForecast();
  },
  pick(_el, v) {
    ui.pickType = v;
    ui.pickAt = Date.now();
    render(true);
  },
  tMinus() {
    adjustMinus();
  },
  tUndo() {
    undo();
  },

  tEdit() {
    if (rt.lastAdj) {
      hideToast();
      const L = rt.lastAdj,
        x = findSession(L.k, L.id),
        w = x && L.f.startsWith('w') ? (x.wakings || []).find(y => y.start === L.ws) : null;
      if (w) openWake(L.k, L.id, w.start);
      else openEditor(L.k, L.id);
    }
  },
  // Felterne under tidslinjen: tryk viser alle tal, langt tryk vælger tal til feltet
  tileTap() {
    openTileStats();
  },
  tileEdit(el) {
    openTilePicker(+el.dataset.i, ctx().all.some(s => s.type === 'night' && s.end == null) ? 'n' : 'd');
  },
  tilePhase(_el, v) {
    openTilePicker(rt.tile.i, v);
  },
  tileSet(el) {
    setTileMetric(el.dataset.m);
    openTilePicker(rt.tile.i, rt.tile.phase);
    render();
  },
  tileSame() {
    makeTileSame();
    openTilePicker(rt.tile.i, rt.tile.phase);
    render();
  },
  tileReset() {
    resetTiles();
    openTilePicker(rt.tile.i, rt.tile.phase);
    render();
  },
};
