// Handlinger, der ændrer registreringer: start/stop søvn, opvågninger, amning, op for dagen, −5 min og fortryd.
import { adjValue, myStamps, stamp } from './adjust.js';
import { render } from './bus.js';
import { closeEditor } from './editor.js';
import { ongoing, openWaking } from './model.js';
import { S, allSessions, babyName, ctx, findSession, rt, ui } from './state.js';
import { autoType, napShouldBeNight, nightToResume, pickedType, staleNight } from './stats.js';
import { modifyDay } from './days-store.js';
import { DUP, HOUR, MIN, buzz, clone, esc, fmtTime, hm, keyOf, step5, uid } from './util.js';
import { hideToast, sheet, showMsg, showToast } from './views.js';

let lastOwnTap = 0;
/* ---------- Hurtige handlinger ---------- */
function withUndo(k, id, fn) {
  rt.undoState = { k, id, before: clone(findSession(k, id)) };
  fn();
}
function lastChange(all) {
  let t = 0,
    label = '';
  const now = Date.now();
  for (const x of all) {
    const c = [
      [x.start, x.type === 'nap' ? 'Lur startet' : 'Nattesøvn startet'],
      [x.end, x.type === 'nap' ? 'Vågnede' : 'Op for dagen'],
    ];
    for (const w of x.wakings || []) c.push([w.start, 'Opvågning'], [w.end, 'Sover igen']);
    for (const [v, l] of c)
      if (v != null && v > t && v <= now + MIN) {
        t = v;
        label = l;
      }
  }
  return { t, label };
}
// Returnerer true hvis trykket skal gennemføres nu.
function guardTap(nextLabel, run) {
  const now = Date.now();
  if (now - lastOwnTap < 3000) {
    showMsg('Allerede registreret. Brug "Fortryd", hvis det var en fejl.');
    return false;
  }
  const lc = lastChange(allSessions());
  if (lc.t && now - lc.t < DUP && !myStamps.has(lc.t)) {
    openConfirm(lc, nextLabel, run);
    return false;
  }
  return true;
}
function openConfirm(lc, nextLabel, run) {
  sheet.innerHTML = `<button class="back" data-act="cfNo" aria-label="Luk"></button>
  <div class="card" role="dialog" aria-label="Bekræft"><div class="grab"></div>
    <h2>Der er lige blevet registreret</h2>
    <p class="m-0">Der blev registreret <b>${esc(lc.label.toLowerCase())}</b> kl. ${fmtTime(lc.t)} for ${Math.max(1, Math.round((Date.now() - lc.t) / MIN))} min siden. Vil du stadig registrere <b>${esc(nextLabel.toLowerCase())}</b> nu?</p>
    <div class="actions"><button class="btn ghost" data-act="cfNo">Nej, det er det samme</button><button class="btn primary" data-act="cfYes">Ja, registrér</button></div></div>`;
  sheet.hidden = false;
  rt.confirmRun = run;
}
export function suggestNightEnd(on) {
  const w = openWaking(on);
  return w ? w.start : null;
}
export function nightToToday(on) {
  const to = hm(S.settings.nightTo);
  const d = new Date();
  d.setHours(Math.floor(to / 60), to % 60, 0, 0);
  return d.getTime() > on.start && d.getTime() < Date.now() ? d.getTime() : null;
}
export function endNightAt(t) {
  const on = ongoing(allSessions());
  if (!on) return;
  buzz();
  stamp(t);
  lastOwnTap = Date.now();
  ui.flashAt = Date.now();
  withUndo(on.dayKey, on.id, () =>
    modifyDay(on.dayKey, d => {
      const s = d.sessions.find(x => x.id === on.id);
      s.end = Math.max(t, s.start + MIN);
      s.wakings = (s.wakings || [])
        .filter(w => w.start < s.end)
        .map(w => ({ ...w, end: w.end == null || w.end > s.end ? s.end : w.end }));
      if (s.wakings.length && s.wakings[s.wakings.length - 1].end === s.end) s.wakings.pop();
    }),
  );
  rt.lastAdj = { k: on.dayKey, id: on.id, f: 'end', label: 'Op for dagen' };
  closeEditor();
  showToast();
  render(true);
}
function openEndSheet(on) {
  const sg = suggestNightEnd(on),
    now = Date.now();
  sheet.innerHTML = `<button class="back" data-act="edClose" aria-label="Luk"></button>
  <div class="card" role="dialog" aria-label="Afslut natten"><div class="grab"></div>
    <h2>Natten er ikke afsluttet</h2>
    <p class="m-0">Nattesøvnen fra kl. ${fmtTime(on.start)} kører stadig. Hvornår stod ${esc(babyName())} op?</p>
    <div class="list mt-16">
      ${sg ? `<button class="btn primary block" data-act="endAt" data-t="${sg}">Kl. ${fmtTime(sg)}, da ${esc(babyName())} vågnede</button>` : ''}
      <button class="btn ${sg ? 'ghost' : 'primary'} block" data-act="endPick">Vælg tidspunkt</button>
      ${sg ? '' : `<button class="btn ghost block" data-act="endAt" data-t="${now}">Lige nu, kl. ${fmtTime(now)}</button>`}
      <button class="link" data-act="orbWake">Det var kun en opvågning</button>
    </div></div>`;
  sheet.hidden = false;
}
// Lur der fortsætter ind i nattetiden → nattesøvn (medmindre typen er valgt manuelt).
export function autoFix() {
  if (S.phase !== 'ready') return false;
  const c = ctx(),
    on = ongoing(c.all);
  if (!napShouldBeNight(on, c)) return false;
  modifyDay(on.dayKey, d => {
    const x = d.sessions.find(y => y.id === on.id);
    if (x) x.type = 'night';
  });
  return true;
}
// Hvad et tryk på den store knap vil gøre lige nu (bruges i bekræftelsen ved et hurtigt dobbelttryk).
function tapLabel(on) {
  if (!on) {
    const c = ctx();
    return (pickedType(ui.pickType, ui.pickAt, c) || autoType(c)) === 'nap' ? 'Lur startet' : 'Nattesøvn startet';
  }
  if (on.type === 'nap') return 'Vågnede';
  return openWaking(on) ? 'Sover igen' : 'Opvågning';
}
// Ingen søvn i gang: start en lur eller en nat (valgt med knapperne, ellers ud fra klokken).
function startSleep(now) {
  const c = ctx(),
    auto = autoType(c),
    pick = pickedType(ui.pickType, ui.pickAt, c),
    type = pick || auto;
  ui.pickType = null;
  // Sov han for lidt siden i nattetiden (en nat registreret som lur, eller et utilsigtet "op for dagen"),
  // fortsætter den søvn som nat, og pausen bliver en opvågning, i stedet for at natten deles i to.
  const prev = type === 'night' ? nightToResume(c) : null;
  if (prev) return resumeNight(prev, now);
  const k = keyOf(now),
    id = uid();
  const manual = !!pick && pick !== auto;
  withUndo(k, id, () =>
    modifyDay(k, d => {
      // Har den anden telefon lige startet en søvn samme dag, startes der ikke én til.
      if (!d.sessions.some(x => x.end == null && x.id !== id)) d.sessions.push({ id, type, manual, start: now, end: null, wakings: [] });
    }),
  );
  rt.lastAdj = { k, id, f: 'start', label: type === 'nap' ? 'Lur startet' : 'Nattesøvn startet' };
}
// Fortsæt søvnen prev som nat: den er ikke slut alligevel, og tiden imellem bliver en opvågning.
function resumeNight(prev, now) {
  changeNight(prev, s => {
    if (s.end == null) return;
    const ws = s.end;
    s.type = 'night';
    s.manual = false;
    s.end = null;
    if (!s.wakings.some(w => w.start === ws)) s.wakings.push({ start: ws, end: Math.max(ws, now), feed: false, self: false });
  });
  rt.lastAdj = { k: prev.dayKey, id: prev.id, f: 'wend', ws: prev.end, label: 'Natten fortsætter · sover igen' };
}
// En lur i gang: han er vågnet. En "lur" på 5 timer eller mere bliver til en nat (medmindre den er valgt som lur).
function endNap(on, now) {
  withUndo(on.dayKey, on.id, () =>
    modifyDay(on.dayKey, d => {
      const s = d.sessions.find(x => x.id === on.id);
      s.end = Math.max(now, s.start + MIN);
      if (!s.manual && s.end - s.start >= 5 * HOUR) s.type = 'night';
    }),
  );
  rt.lastAdj = { k: on.dayKey, id: on.id, f: 'end', label: 'Vågnede' };
}
// Ændrer natten on (med fortryd). fn(s) får nattens data. Ændringen kan blive kørt igen mod serverens
// aktuelle data (se modifyDay), så fn skal udtrykke hensigten, fx "afslut opvågningen fra kl. 05:47".
function changeNight(on, fn) {
  withUndo(on.dayKey, on.id, () =>
    modifyDay(on.dayKey, d => {
      const s = d.sessions.find(x => x.id === on.id);
      if (!s) return;
      s.wakings = s.wakings || [];
      fn(s);
    }),
  );
}
// En nat i gang: afslut den opvågning, man ser er i gang ("sover igen"), eller start en ny.
// Hvad trykket betyder, afgøres ud fra det, man ser på telefonen.
function toggleWaking(on, now) {
  const open = openWaking(on);
  if (open) {
    const ws = open.start;
    changeNight(on, s => {
      const w = s.wakings.find(x => x.start === ws);
      if (w && w.end == null) w.end = now;
    });
    rt.lastAdj = { k: on.dayKey, id: on.id, f: 'wend', ws, label: 'Sover igen' };
  } else {
    // Er en opvågning allerede startet på den anden telefon, startes der ikke én til.
    changeNight(on, s => {
      if (!s.wakings.some(x => x.end == null)) s.wakings.push({ start: now, end: null, self: false });
    });
    rt.lastAdj = { k: on.dayKey, id: on.id, f: 'wstart', ws: now, label: 'Opvågning' };
  }
}
export function orbTap(confirmed, forceWake) {
  autoFix();
  // En nat, der har varet urimeligt længe, afsluttes via et ark i stedet for med en opvågning.
  const on1 = ongoing(allSessions());
  if (!forceWake && staleNight(on1, ctx())) {
    openEndSheet(on1);
    return;
  }
  if (!confirmed && !guardTap(tapLabel(ongoing(allSessions())), () => orbTap(true, forceWake))) return;
  const now = Date.now(),
    on = ongoing(allSessions());
  buzz();
  stamp(now);
  lastOwnTap = now;
  ui.flashAt = now;
  if (!on) startSleep(now);
  else if (on.type === 'nap') endNap(on, now);
  else toggleWaking(on, now);
  showToast();
  render(true);
}
export function toggleFeed() {
  const on = ongoing(allSessions());
  if (!on || on.type !== 'night') return;
  const open = openWaking(on);
  if (!open) return;
  // Sæt amning på præcis den opvågning, man ser (ikke et skift, så to telefoner ikke ophæver hinanden)
  const ws = open.start,
    feed = !open.feed;
  buzz();
  ui.flashAt = 0;
  modifyDay(on.dayKey, d => {
    const s = d.sessions.find(x => x.id === on.id);
    const w = s && (s.wakings || []).find(x => x.start === ws);
    if (w) {
      w.feed = feed;
      if (feed) w.self = false; // amning er altid hjælp
    }
  });
  render(true);
}
export function endNight(confirmed) {
  if (!confirmed && !guardTap('Op for dagen', () => endNight(true))) return;
  const now = Date.now(),
    all = allSessions(),
    on = ongoing(all);
  if (!on) return;
  buzz();
  stamp(now);
  lastOwnTap = now;
  ui.flashAt = now;
  // Natten slutter, hvor den opvågning, man ser er i gang, startede (den er morgenen), ellers nu.
  const open = openWaking(on),
    ws = open ? open.start : null;
  changeNight(on, s => {
    const i = s.wakings.findIndex(x => x.start === ws && x.end == null);
    if (i >= 0) {
      s.end = s.wakings[i].start;
      s.wakings.splice(i, 1);
    } else s.end = now;
    if (s.end <= s.start) s.end = s.start + MIN;
  });
  rt.lastAdj = { k: on.dayKey, id: on.id, f: 'end', label: 'Op for dagen' };
  showToast();
  render(true);
}
// "−5 min" i beskeden: samme trin som i redigeringen (første tryk til nærmeste hele 5 minutter).
// Den nye tid beregnes ud fra det, man ser; ændringen sætter så netop den tid på netop den registrering
// (og kan derfor køres igen som transaktion uden at ændre sin hensigt).
function minusTarget(adj, s, all) {
  const ws = s.wakings || [];
  if (adj.f === 'start') {
    let prev = 0;
    for (const o of all) if (o.id !== s.id && o.end != null && o.end <= s.start) prev = Math.max(prev, o.end);
    const v = Math.max(prev, step5(s.start, -1));
    return ws.length && v > ws[0].start ? ws[0].start : v;
  }
  if (adj.f === 'end') {
    let lo = s.start + MIN;
    for (const w of ws) lo = Math.max(lo, w.end ?? w.start);
    return Math.max(lo, step5(s.end, -1));
  }
  const w = ws.find(x => x.start === adj.ws);
  if (!w) return null;
  if (adj.f === 'wstart') {
    const before = ws.filter(x => x.start < w.start).reduce((t, x) => Math.max(t, x.end ?? x.start), s.start);
    return Math.max(before, step5(w.start, -1));
  }
  return w.end == null ? null : Math.max(w.start, step5(w.end, -1));
}
export function adjustMinus() {
  if (!rt.lastAdj) return;
  const adj = { ...rt.lastAdj },
    s0 = findSession(adj.k, adj.id);
  if (!s0) return;
  const v = minusTarget(adj, s0, allSessions());
  if (v == null) return;
  modifyDay(adj.k, d => {
    const s = d.sessions.find(x => x.id === adj.id);
    if (!s) return;
    if (adj.f === 'start') s.start = v;
    else if (adj.f === 'end') s.end = v;
    else {
      const w = (s.wakings || []).find(x => x.start === adj.ws);
      if (w && adj.f === 'wstart') w.start = v;
      else if (w && w.end != null) w.end = v;
    }
  });
  if (adj.f === 'wstart') rt.lastAdj = { ...rt.lastAdj, ws: v }; // næste "−5 min" finder opvågningen på den nye tid
  // Er starten rykket til før midnat, hører registreringen nu til dagen før: flyt den dertil.
  if (rt.lastAdj && rt.lastAdj.f === 'start') {
    const { k, id } = rt.lastAdj,
      s = findSession(k, id);
    if (s && keyOf(s.start) !== k) {
      const nk = keyOf(s.start),
        moved = clone(s);
      delete moved.dayKey;
      modifyDay(k, d => {
        d.sessions = d.sessions.filter(x => x.id !== id);
      });
      modifyDay(nk, d => d.sessions.push(moved));
      rt.lastAdj = { ...rt.lastAdj, k: nk };
      if (rt.undoState && rt.undoState.id === id) rt.undoState = null; // fortryd kan ikke følge flytningen sikkert
    }
  }
  stamp(adjValue());
  showToast();
  render(true);
}
export function undo() {
  if (!rt.undoState) return;
  const { k, id, before } = rt.undoState;
  modifyDay(k, d => {
    d.sessions = d.sessions.filter(x => x.id !== id);
    if (before) d.sessions.push(clone(before));
  });
  rt.undoState = null;
  rt.lastAdj = null;
  hideToast();
  render(true);
}

// "Faldt selv til ro" på den opvågning, man ser er i gang (sæt en bestemt værdi, ikke et skift).
// Udgangspunktet er, at han fik hjælp; amning og "faldt selv til ro" udelukker hinanden.
export function toggleSelfCalm() {
  const on = ongoing(allSessions());
  if (!on || on.type !== 'night') return;
  const open = openWaking(on);
  if (!open) return;
  const ws = open.start,
    self = !open.self;
  buzz();
  ui.flashAt = 0;
  modifyDay(on.dayKey, d => {
    const s = d.sessions.find(x => x.id === on.id);
    const w = s && (s.wakings || []).find(x => x.start === ws);
    if (w) {
      w.self = self;
      if (self) w.feed = false;
    }
  });
  render(true);
}

// "Han sov ikke igen": natten slutter, hvor opvågningen (start ws) startede, og opvågningen fjernes (med fortryd).
export function morningAt(k, id, ws) {
  withUndo(k, id, () =>
    modifyDay(k, d => {
      const s = d.sessions.find(x => x.id === id);
      if (!s) return;
      s.wakings = s.wakings || [];
      const i = s.wakings.findIndex(x => x.start === ws);
      if (i < 0) return;
      s.end = Math.max(s.start + MIN, ws);
      s.wakings = s.wakings.filter(x => x.start < s.end);
    }),
  );
  rt.lastAdj = { k, id, f: 'end', label: 'Op for dagen' };
  showToast();
  render(true);
}
