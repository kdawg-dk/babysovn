// Appens start: samler handlingerne (js/acts-*.js), lytter på tryk og felter og starter synkroniseringen.
import './errors.js'; // først, så fejl under resten af opstarten også fanges
import { DAYS_ACTS } from './acts-days.js';
import { modifyDay, saveSettings } from './days-store.js';
import { ensureRange, initFirebase, watchOnline } from './sync.js';
import { EDITOR_ACTS } from './acts-editor.js';
import { INSIGHTS_ACTS } from './acts-insights.js';
import { NOW_ACTS } from './acts-now.js';
import { PLANS_ACTS } from './acts-plans.js';
import { SETTINGS_ACTS } from './acts-settings.js';
import { autoFix } from './actions.js';
import { handleImportFile } from './backup-ui.js';
import { render } from './bus.js';
import { renderEditor, renderWake, suggestSessionEnd, suggestWakeEnd, syncEd, syncWake, toggleWakeFeed, toggleWakeSelf } from './editor.js';
import { LS_THEME, S, ctx, rt, ui } from './state.js';
import { classify } from './stats.js';
import { LS_HAPTIC, addDays, haptic, todayKey } from './util.js';
import { applyTheme, hideBubble } from './views.js';

let noteTimer = null;
/* ---------- Hændelser ---------- */
// Klik: én funktion pr. handling (data-act). el = elementet, v = el.dataset.v, e = hændelsen.
// Alle handlinger (data-act) samlet i ét opslag. Hvert område har sine egne i js/acts-*.js;
// to områder må ikke bruge samme handlingsnavn (det giver en fejl med det samme).
const CLICK = mergeActs({

  tab(_el, v) {
    ui.tab = v;
    ui.dayKey = null;
    ui.leaveArm = false;
    window.scrollTo(0, 0);
    render(true);
  },
}, NOW_ACTS, EDITOR_ACTS, DAYS_ACTS, INSIGHTS_ACTS, SETTINGS_ACTS, PLANS_ACTS);
function mergeActs(...maps) {
  const all = {};
  for (const m of maps)
    for (const k of Object.keys(m)) {
      if (k in all) throw new Error(`Handlingen "${k}" findes to steder`);
      all[k] = m[k];
    }
  return all;
}

document.addEventListener('click', e => {
  if (Date.now() < (rt.noClickAll || 0)) return;
  if (!e.target.closest('#bub, .barbox.tap')) hideBubble();
  const el = e.target.closest('[data-act]');
  if (!el) return;
  if (el.id === 'bub') hideBubble();
  flushNote();
  const fn = CLICK[el.dataset.act];
  if (fn && HAPTIC_ACTS.has(el.dataset.act)) haptic();
  if (fn) fn(el, el.dataset.v, e);
});
// Handlinger, der giver et meget kort vibrationstryk (valg, faner, foldning og lignende).
const HAPTIC_ACTS = new Set([
  'tab',
  'fold',
  'pick',
  'period',
  'openDay',
  'dayNav',
  'back',
  'tileTap',
  'tileSet',
  'tilePhase',
  'planTick',
  'planNext',
  'metric',
  'exDay',
  'exNight',
  'feed',
]);
// Notefeltet over tastaturet: når feltet får markøren, rulles det op i toppen af skærmen, så snart tastaturet
// har gjort det synlige område mindre. Mens der skrives, får siden ekstra plads i bunden (klassen typing), så et felt
// nederst på siden kan komme helt op. Lukkes tastaturet (skærmen får fuld højde igen), fjernes pladsen med det
// samme, og feltet slipper markøren, så et nyt tryk i feltet starter forfra.
function revealAboveKeyboard(t) {
  document.body.classList.add('typing');
  const vv = window.visualViewport,
    base = vv ? vv.height : window.innerHeight;
  let opened = false;
  // Overskriften ("Noter til dagen") står øverst med feltet under. Øjeblikkeligt rul (ikke glidende), så resultatet
  // bliver det samme, uanset hvor meget telefonen selv har rullet for at vise feltet.
  const anchor = (t.closest('.section') || t).querySelector('h2') || t;
  const go = () => {
    const off = vv ? vv.offsetTop : 0;
    window.scrollTo({ top: Math.max(0, anchor.getBoundingClientRect().top + window.scrollY - off - 12), behavior: 'auto' });
  };
  const settle = () => {
    go();
    setTimeout(go, 150); // igen, når telefonens eget rul og tastaturets animation er færdige
    setTimeout(go, 400);
  };
  const done = () => {
    document.body.classList.remove('typing');
    if (vv) vv.removeEventListener('resize', onResize);
  };
  const onResize = () => {
    if (vv.height < base - 120) {
      if (!opened) settle(); // tastaturet er kommet frem
      opened = true;
    } else if (opened) {
      done(); // tastaturet er lukket
      t.blur();
    }
  };
  if (vv) vv.addEventListener('resize', onResize);
  setTimeout(() => !opened && settle(), 450); // hvis skærmen ikke ændrer størrelse (fx med tastaturet allerede fremme)
  t.addEventListener('blur', done, { once: true });
  go();
}
// Gælder notefeltet, uanset om man trykker i det eller kommer via "+ Note til i dag".
document.addEventListener('focusin', e => {
  if (e.target && e.target.id === 'note') revealAboveKeyboard(e.target);
});
// Ændringer i felter: felt-id → handling.
function onEditorTime(t) {
  syncEd();
  const ed = rt.ed,
    auto = ed.endAuto && !ed.endTouched;
  if (t.id === 'edEnd' && auto) ed.endTouched = true;
  if (t.id === 'edStart' && auto) {
    // Ny registrering: typen afgøres ud fra starttiden, derefter foreslås sluttiden.
    if (!ed.typeTouched) ed.s.type = classify(ed.s.start, null, ed.id, ctx());
    suggestSessionEnd();
  } else if (!ed.typeTouched) {
    ed.s.type = classify(ed.s.start, ed.s.end, ed.id, ctx());
  }
  renderEditor();
}
function onWakeTime(t) {
  syncWake();
  if (t.id === 'wkEnd' && rt.wk.endAuto && !rt.wk.endTouched) rt.wk.endTouched = true;
  if (t.id === 'wkStart') suggestWakeEnd();
  renderWake();
}
function importFrom(t, mode) {
  const file = t.files && t.files[0];
  t.value = '';
  handleImportFile(file, mode);
}
function onReportDate(t) {
  if (t.value) {
    ui[t.id] = t.value;
    ensureRange(addDays(ui.rpFrom < ui.rpTo ? ui.rpFrom : ui.rpTo, -1));
  }
  render(true);
}
const CHANGE = {
  edOngoing() {
    syncEd();
    renderEditor();
  },
  importFile: t => importFrom(t, 'family'),
  obRestore: t => importFrom(t, 'new'),
  obInvite: t => (ui.invite = t.value), // huskes, mens sikkerhedskopien vises
  wkFeedCb: () => toggleWakeFeed(),
  wkSelfCb: () => toggleWakeSelf(),
  wkOpen() {
    syncWake();
    renderWake();
  },
  rpFrom: onReportDate,
  rpTo: onReportDate,
  setHaptic(t) {
    try {
      localStorage.setItem(LS_HAPTIC, t.checked ? 'on' : 'off');
    } catch {
      /* ingen lagring */
    }
    if (t.checked) haptic();
  },
  setTheme(t) {
    try {
      localStorage.setItem(LS_THEME, t.value);
    } catch {
      /* ingen lagring */
    }
    applyTheme();
  },
};
// Indstillinger, der deles i familien: felt-id → hvordan værdien gemmes.
const SETTING_FIELDS = {
  setName: (s, t) => (s.name = t.value.trim().slice(0, 40)),
  setFrom: (s, t) => t.value && (s.nightFrom = t.value),
  setTo: (s, t) => t.value && (s.nightTo = t.value),
  setShort: (s, t) => {
    s.shortNap = +t.value;
    if (s.longNap <= s.shortNap) s.longNap = [60, 75, 90, 105, 120, 150].find(m => m > s.shortNap); // lang skal være længere end kort
  },
  setLong: (s, t) => (s.longNap = +t.value),
  setLead: (s, t) => (s.morningLead = +t.value),
  // Dagsrytme: mål og rammer for forslag til lur og puttetid
  setAwakeT: (s, t) => (s.awakeTarget = +t.value),
  setBedE: (s, t) => t.value && (s.bedEarly = t.value),
  setBedT: (s, t) => t.value && (s.bedTarget = t.value),
  setBedL: (s, t) => t.value && (s.bedLate = t.value),
  setMinWin: (s, t) => (s.minWin = +t.value),
  setMinLast: (s, t) => (s.minLast = +t.value),
  setMaxLast: (s, t) => (s.maxLast = +t.value),
  setMaxWin: (s, t) => (s.maxWin = +t.value),
  setMinNap: (s, t) => (s.minNap = +t.value),
  setBirth: (s, t) => (s.birthDate = t.value || null),
  setMicro: (s, t) => (s.microWake = +t.value),
  setMerge: (s, t) => (s.mergeWake = +t.value),
  setSelfQ: (s, t) => (s.selfQuiet = +t.value),
  setFeedSleep: (s, t) => (s.feedAsSleep = t.checked),
};
document.addEventListener('change', e => {
  if (e.target.matches && e.target.matches('.switch, select')) haptic();
  const t = e.target;
  if (CHANGE[t.id]) return CHANGE[t.id](t);
  if (SETTING_FIELDS[t.id]) {
    const s = { ...S.settings };
    SETTING_FIELDS[t.id](s, t);
    saveSettings(s);
    applyTheme();
    return;
  }
  if (t.closest && t.closest('.dt')) {
    if (rt.ed) onEditorTime(t);
    else if (rt.wk) onWakeTime(t);
  }
});
let noteDraft = null;
function flushNote() {
  if (!noteDraft) return;
  clearTimeout(noteTimer);
  const { k, v } = noteDraft;
  noteDraft = null;
  if (((S.days[k] || {}).note || '') !== v)
    modifyDay(k, d => {
      d.note = v;
    });
  const st = document.getElementById('noteState');
  if (st) st.textContent = 'Gemt.';
}
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id !== 'note') return;
  noteDraft = { k: t.dataset.k, v: t.value.slice(0, 4000) };
  const st = document.getElementById('noteState');
  if (st) st.textContent = 'Gemmer…';
  clearTimeout(noteTimer);
  noteTimer = setTimeout(flushNote, 600);
});
document.addEventListener('focusout', e => {
  if (e.target && e.target.id === 'note') flushNote();
});
window.addEventListener('pagehide', flushNote);
watchOnline(); // S ændres kun af synkroniseringen (sync.js)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushNote();
  else autoFix();
  if (!document.hidden) {
    applyTheme();
    render();
  }
});
setInterval(() => {
  autoFix();
  if (!document.hidden && S.phase === 'ready' && (ui.tab === 'now' || (ui.tab === 'days' && ui.dayKey === todayKey())))
    render();
}, 15000);
setInterval(applyTheme, 60000);
/* ---------- Start ---------- */
applyTheme();
render(true);
try {
  if (navigator.serviceWorker) {
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {}); // tjek altid for ny version
    // Når en ny version er hentet og taget i brug i baggrunden, vises det ved versionsnummeret i Indstillinger.
    // Første gang appen installeres, er der ingen tidligere version, så der vises intet.
    const hadVersion = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadVersion) return;
      ui.updateReady = true;
      render();
    });
  }
} catch {}
initFirebase();

// Bevægelser og knappens bevægelse (ånde og bølger) startes ved indlæsning af modulerne.
import './gestures.js';
import './orbmotion.js';
import './render.js';
import './back.js';
