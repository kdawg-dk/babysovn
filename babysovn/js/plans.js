import { openWaking } from './model.js';
import { S, ctx, rt } from './state.js';
import { savePlan } from './days-store.js';
import { HOUR, esc, hm, median, tod, todayKey } from './util.js';
import { sheet, showMsg } from './views.js';

// Putteritual og trøsteplan: trin-for-trin-lister, som deles i familien (gemt på familien i Firebase).
// Afkrydsninger gemmes kun på denne telefon og nulstilles af sig selv:
// putteritualet, når natten starter; trøsteplanen, når barnet sover igen.
export const PLANS = {
  ritual: {
    title: 'Putteritual',
    intro: 'Det, I gør hver aften før søvn. Tryk på et trin, når det er gjort.',
    empty: 'Skriv jeres putteritual ned trin for trin, så I gør det samme hver aften.',
    examples: ['Fx bad', 'Fx pyjamas og ny ble', 'Fx amning', 'Fx godnatsang', 'Fx læg ham i seng, mens han er vågen'],
  },
  comfort: {
    title: 'Trøsteplan',
    intro: 'Start med det mindste. Gå et trin videre, hvis det ikke hjælper.',
    empty: 'Skriv ned, hvordan I trøster, når han vågner – fra det mindste til det største.',
    examples: ['Fx vent 2 minutter', 'Fx hys og hånd på maven', 'Fx giv sutten', 'Fx tag ham op og vug', 'Fx amning'],
  },
};
export const planSteps = kind => ((S.plans || {})[kind] || {}).steps || [];

// ---------- Afkrydsninger på denne telefon ----------
const LS_TICKS = 'babysovn:planticks';
// Nøglen skifter, når afkrydsningerne skal starte forfra (ny nat, ny opvågning eller ændret plan).
function tickKey(kind) {
  const c = ctx(),
    on = c.all.find(s => s.type === 'night' && s.end == null),
    upd = ((S.plans || {})[kind] || {}).updatedAt || 0;
  if (kind === 'ritual') return `${on ? 'n' + on.id : 'd' + todayKey()}:${upd}`;
  const w = on && openWaking(on);
  return `${w ? 'w' + w.start : 'x'}:${upd}`;
}
function readTicks() {
  try {
    return JSON.parse(localStorage.getItem(LS_TICKS) || '{}') || {};
  } catch {
    return {};
  }
}
function getTicks(kind) {
  const t = readTicks()[kind];
  return t && t.key === tickKey(kind) ? t.done : [];
}
function setTicks(kind, done) {
  const all = readTicks();
  all[kind] = { key: tickKey(kind), done };
  try {
    localStorage.setItem(LS_TICKS, JSON.stringify(all));
  } catch {
    /* ingen lagring */
  }
}
export function toggleTick(kind, i) {
  const d = getTicks(kind);
  setTicks(kind, d.includes(i) ? d.filter(x => x !== i) : [...d, i]);
}
// Trøsteplan: det aktuelle trin hjalp ikke – markér det og gå videre til det næste.
export function nextStep(kind) {
  const d = getTicks(kind),
    cur = planSteps(kind).findIndex((_, i) => !d.includes(i));
  if (cur >= 0) setTicks(kind, [...d, cur]);
}
export const resetTicks = kind => setTicks(kind, []);

// ---------- Visning ----------
export function openPlan(kind) {
  const p = PLANS[kind],
    steps = planSteps(kind),
    done = getTicks(kind),
    cur = steps.findIndex((_, i) => !done.includes(i));
  let body;
  if (!steps.length) body = `<p class="mt-6 mr-2 mb-0 ml-2">${p.empty}</p>`;
  else {
    const list = steps
      .map((t, i) => {
        const d = done.includes(i),
          isCur = kind === 'comfort' && i === cur;
        return `<li><button class="pstep${d ? ' done' : ''}${isCur ? ' cur' : ''}" data-act="planTick" data-v="${kind}" data-i="${i}" aria-pressed="${d}"><span class="pn" aria-hidden="true">${d ? '✓' : i + 1}</span><span class="pt">${esc(t)}</span></button></li>`;
      })
      .join('');
    const next =
      kind === 'comfort'
        ? cur >= 0
          ? cur < steps.length - 1
            ? `<button class="btn primary block mt-12" data-act="planNext" data-v="${kind}">Hjalp ikke – næste trin</button>`
            : '<p class="sub small mt-12 mr-2 mb-0 ml-2">Det er sidste trin i planen.</p>'
          : '<p class="sub small mt-12 mr-2 mb-0 ml-2">Alle trin er prøvet.</p>'
        : '';
    body = `<p class="sub small mt-0 mr-2 mb-10 ml-2">${p.intro}</p><ol class="plansteps">${list}</ol>${next}${done.length ? `<button class="link small mt-10" data-act="planReset" data-v="${kind}">Start forfra</button>` : ''}`;
  }
  sheet.innerHTML = `<button class="back" data-act="edClose" aria-label="Luk"></button><div class="card" role="dialog" aria-label="${p.title}"><div class="grab"></div>
    <h2>${p.title}</h2>${body}
    <div class="actions"><button class="btn ghost" data-act="planEdit" data-v="${kind}">${steps.length ? 'Rediger' : 'Opret'}</button><button class="btn primary" data-act="edClose">Luk</button></div></div>`;
  sheet.hidden = false;
}

// ---------- Redigering ----------
export function openPlanEditor(kind, steps) {
  const p = PLANS[kind];
  rt.planEd = { kind, steps: steps ?? (planSteps(kind).length ? [...planSteps(kind)] : ['']) };
  const rows = rt.planEd.steps
    .map(
      (
        t,
        i,
        a,
      ) => `<div class="perow"><span class="pn" aria-hidden="true">${i + 1}</span><textarea class="pin" data-i="${i}" rows="1" placeholder="${esc(p.examples[i] || 'Nyt trin')}" aria-label="Trin ${i + 1}">${esc(t)}</textarea>
      <span class="pbtns"><button data-act="planUp" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Flyt trin ${i + 1} op">↑</button><button data-act="planDown" data-i="${i}" ${i < a.length - 1 ? '' : 'disabled'} aria-label="Flyt trin ${i + 1} ned">↓</button><button data-act="planDel" data-i="${i}" aria-label="Fjern trin ${i + 1}">✕</button></span></div>`,
    )
    .join('');
  sheet.innerHTML = `<button class="back" data-act="edClose" aria-label="Luk"></button><div class="card" role="dialog" aria-label="Rediger ${p.title.toLowerCase()}"><div class="grab"></div>
    <h2>Rediger ${p.title.toLowerCase()}</h2><p class="sub small mt-0 mr-2 mb-10 ml-2">Ét trin pr. linje, i den rækkefølge I følger dem. Ændringer ses straks på jeres andre telefoner.</p>
    <div class="pedit">${rows}</div>
    <button class="addw" data-act="planAdd"><b>+</b> Tilføj trin</button>
    <div class="actions"><button class="btn ghost" data-act="planCancel" data-v="${kind}">Annullér</button><button class="btn primary" data-act="planSave">Gem</button></div></div>`;
  sheet.hidden = false;
}
// Læser felterne ind i kladden, før en knap ændrer listen.
function syncPlanEd() {
  if (!rt.planEd) return;
  for (const el of sheet.querySelectorAll('.pin')) rt.planEd.steps[+el.dataset.i] = el.value;
}
export function editPlanSteps(fn) {
  if (!rt.planEd) return; // arket er allerede lukket (fx dobbelttryk)
  syncPlanEd();
  fn(rt.planEd.steps);
  if (!rt.planEd.steps.length) rt.planEd.steps.push('');
  openPlanEditor(rt.planEd.kind, rt.planEd.steps);
}
export function savePlanEd() {
  if (!rt.planEd) return; // allerede gemt (fx dobbelttryk)
  syncPlanEd();
  const { kind } = rt.planEd,
    steps = rt.planEd.steps.map(s => s.trim()).filter(Boolean);
  savePlan(kind, steps);
  rt.planEd = null;
  openPlan(kind);
  showMsg(steps.length ? `${PLANS[kind].title} er gemt.` : `${PLANS[kind].title} er tømt.`);
}

// ---------- Hvornår knapperne vises på Nu ----------
// Putteritual: fra 1 time før jeres typiske puttetid (median de seneste 14 nætter, ellers "Nattetid starter")
// og indtil natten er startet (højst 3 timer efter).
export function ritualTime(c) {
  const from = c.now - 14 * 24 * HOUR;
  const starts = c.all
    .filter(s => s.type === 'night' && s.start >= from)
    .map(s => (tod(s.start) < 12 * 60 ? tod(s.start) + 1440 : tod(s.start)));
  const bed = starts.length >= 3 ? median(starts) % 1440 : hm(S.settings.nightFrom);
  const since = (tod(c.now) - (bed - 60) + 1440) % 1440;
  return since < 60 + 180;
}
export function appUrl() {
  return location.origin + location.pathname.replace(/index\.html$/, '');
}
