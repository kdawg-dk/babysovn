import { render } from './bus.js';
import { closeEditor } from './editor.js';
import { ui } from './state.js';
import { sheet } from './views.js';

// Telefonens tilbage-knap går ét niveau tilbage i appen i stedet for at lukke den:
// tidsvælger → ark → en dag under Dage → fanen Nu. På Nu uden noget åbent lukker tilbage appen som normalt.
// Teknik: så længe appen ikke står på Nu uden noget åbent, ligger der én ekstra post i browserens historik.
// Tilbage fjerner posten (popstate); appen går et niveau tilbage og lægger en ny, hvis der stadig er mere at gå tilbage fra.
let guard = false,
  skipPop = false;
const pickerEl = () => document.getElementById('picker');
const pickerOpen = () => !!pickerEl() && !pickerEl().hidden;
const atRoot = () => ui.tab === 'now' && sheet.hidden && !pickerOpen();
export function syncBack() {
  if (!atRoot() && !guard) {
    history.pushState({ babysovn: 1 }, '');
    guard = true;
  } else if (atRoot() && guard) {
    // Tilbage til Nu via appen selv: fjern den ekstra post, så næste tilbage lukker appen som normalt.
    guard = false;
    skipPop = true;
    history.back();
  }
}
function stepBack() {
  if (pickerOpen()) {
    const cancel = pickerEl().querySelector('[data-act="pkCancel"]');
    if (cancel) cancel.click();
  } else if (!sheet.hidden) closeEditor();
  else if (ui.tab === 'days' && ui.dayKey) ui.dayKey = null;
  else if (ui.tab !== 'now') {
    ui.tab = 'now';
    ui.dayKey = null;
    window.scrollTo(0, 0);
  }
  render(true);
}
addEventListener('popstate', () => {
  if (skipPop) {
    skipPop = false;
    return;
  }
  guard = false;
  stepBack();
  syncBack();
});
// Ark og tidsvælger åbnes mange steder fra: hold øje med, om de vises eller skjules.
new MutationObserver(syncBack).observe(sheet, { attributes: true, attributeFilter: ['hidden'] });
new MutationObserver(() => {
  const p = pickerEl();
  if (p && !p.dataset.backWatch) {
    p.dataset.backWatch = '1';
    new MutationObserver(syncBack).observe(p, { attributes: true, attributeFilter: ['hidden'] });
  }
}).observe(document.body, { childList: true });
