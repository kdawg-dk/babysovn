// Arket "Seneste ændringer" (Indstillinger): ændringer de seneste 7 dage fra alle telefoner, og gendannelse af en dag,
// som den var før en ændring, eller af det hele, som det var for 5–60 minutter siden. Reglerne ligger i history.js.
import { render } from './bus.js';
import { closeEditor } from './editor.js';
import { restorePlan } from './history.js';
import { sheetOpen } from './screen-settings.js';
import { S, rt } from './state.js';
import { restoreDays } from './days-store.js';
import { loadHistory } from './history-store.js';
import { dayLabel, esc, fmtTime, keyOf } from './util.js';
import { showMsg } from './views.js';

const SINCE = [5, 10, 20, 30, 60];
const ARM_MS = 700;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const who = e => (e.by === S.uid ? 'Denne telefon' : `Anden telefon${e.dev ? ` (${esc(e.dev)})` : ''}`);

export async function openHistorySheet() {
  rt.hist = { entries: null, confirm: null };
  drawHistory();
  const entries = await loadHistory();
  if (rt.hist && rt.sheetKind === 'hist') {
    rt.hist.entries = entries;
    drawHistory();
  }
}

function listHTML(h) {
  if (!h.entries) return '<p class="sub small">Henter …</p>';
  if (!h.entries.length) return '<p class="sub small">Ingen ændringer de seneste 7 dage.</p>';
  let last = '';
  return h.entries
    .map((e, i) => {
      const day = dayLabel(keyOf(e.t)),
        head = day !== last ? `<h3 class="grp">${esc(day)}</h3>` : '';
      last = day;
      return `${head}<div class="hrow${e.big ? ' big' : ''}"><div class="hmain"><span class="ht">${fmtTime(e.t)} · ${who(e)} · ${esc(dayLabel(e.k).toLowerCase())}</span><span class="hl">${esc(e.label)}</span></div><button class="link" data-act="histUndo" data-i="${i}">Gendan til før</button></div>`;
    })
    .join('');
}
function drawHistory() {
  const h = rt.hist;
  if (!h) return;
  if (h.confirm) {
    const c = h.confirm;
    sheetOpen(
      'hist',
      c.title,
      `<h2>${esc(c.title)}</h2><p class="confirm-text">${c.text}</p>
      ${c.list.length ? `<ul class="hlist">${c.list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      <p class="sub small mt-6 mr-2 mb-0 ml-2">Gendannelsen kommer selv på listen og kan fortrydes på samme måde.</p>
      <div class="actions"><button class="btn ghost" data-act="histBack">Tilbage</button><button class="btn primary" data-act="histGo" data-arm>Gendan</button></div>`,
    );
    rt.armedAt = Date.now() + ARM_MS;
    const b = document.querySelector('#sheet [data-arm]');
    if (b) {
      b.disabled = true;
      setTimeout(() => (b.disabled = false), ARM_MS);
    }
    return;
  }
  sheetOpen(
    'hist',
    'Seneste ændringer',
    `<h2>Seneste ændringer</h2>
    <p class="sub small m-0">Ændringer de seneste 7 dage fra alle telefoner. Gendan en dag, som den var før en ændring.</p>
    ${rt.histErr ? '<p class="err minh-0">Ændringer kan ikke gemmes eller hentes. Opdatér sikkerhedsreglerne i Firebase (se vejledningen).</p>' : ''}
    <p class="sub small mt-12 mr-0 mb-0 ml-0">Gendan alt, som det var for:</p>
    <div class="chiprow since">${SINCE.map(m => `<button class="chip" data-act="histSince" data-v="${m}">${m < 60 ? `${m} min` : '1 time'}</button>`).join('')}</div>
    <div class="hwrap">${listHTML(h)}</div>`,
  );
}

const undoneList = undone => undone.slice(-6).reverse().map(e => `${fmtTime(e.t)} · ${e.label}`).concat(undone.length > 6 ? [`… og ${undone.length - 6} mere`] : []);
// Alt, som det var for min minutter siden.
export function histSince(min) {
  const h = rt.hist;
  if (!h || !h.entries) return;
  const since = Date.now() - min * 60000,
    plan = restorePlan(h.entries, since);
  if (!plan.days.length) return showMsg(`Ingen ændringer de seneste ${min < 60 ? `${min} min` : 'time'}.`);
  h.confirm = {
    plan,
    title: `Gendan som kl. ${fmtTime(since)}?`,
    text: `${plural(plan.undone.length, 'ændring', 'ændringer')} efter kl. ${fmtTime(since)} fortrydes (${plan.days.map(d => esc(dayLabel(d.k).toLowerCase())).join(', ')}):`,
    list: undoneList(plan.undone),
    label: `Gendannet som kl. ${fmtTime(since)}`,
  };
  drawHistory();
}
// Én dag, som den var før ændringen nr. i på listen (senere ændringer af samme dag fortrydes også).
export function histUndo(i) {
  const h = rt.hist,
    e = h && h.entries && h.entries[i];
  if (!e) return;
  const plan = restorePlan(
    h.entries.filter(x => x.k === e.k),
    e.t,
  );
  const more = plan.undone.length - 1;
  h.confirm = {
    plan,
    title: `Gendan ${dayLabel(e.k).toLowerCase()}?`,
    text: `Dagen sættes tilbage, som den var kl. ${fmtTime(e.t)}, før denne ændring.${more > 0 ? ` ${plural(more, 'senere ændring', 'senere ændringer')} af samme dag fortrydes også.` : ''}`,
    list: undoneList(plan.undone),
    label: `Gendannet som kl. ${fmtTime(e.t)}`,
  };
  drawHistory();
}
export function histBack() {
  if (!rt.hist) return;
  rt.hist.confirm = null;
  drawHistory();
}
export function histGo() {
  const c = rt.hist && rt.hist.confirm;
  if (!c || Date.now() < (rt.armedAt || 0)) return;
  restoreDays(c.plan.days, c.label);
  rt.hist = null;
  closeEditor();
  showMsg('Gendannet. Kan fortrydes under Seneste ændringer.');
  render(true);
}
