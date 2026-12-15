// Fejl, som ingen anden kode fanger (en fejl i en handling eller et afvist løfte). Uden dette sker der bare
// ingenting, og ingen ved hvorfor. Nu vises en kort besked (højst hvert 30. sekund), og den seneste fejl gemmes
// på telefonen, så den kan ses nederst i Indstillinger ved fejlfinding. Kun fejl fra appens egne filer tæller;
// fejl fra browserudvidelser og fra Firebase-biblioteket ignoreres.
import { showMsg } from './views.js';

export const LS_ERR = 'babysovn:lastError';
const QUIET_MS = 30000;
let lastShown = 0;

const fromApp = (file, stack) => {
  const own = location.origin + '/';
  return [file, stack].some(x => typeof x === 'string' && x.includes(own) && !x.includes('/firebasejs/'));
};
export function reportError(msg, file, stack) {
  if (!fromApp(file, stack)) return false;
  const text = String(msg || 'Ukendt fejl').slice(0, 200);
  try {
    localStorage.setItem(LS_ERR, JSON.stringify({ t: Date.now(), msg: text, where: String(stack || file || '').split('\n').slice(0, 3).join(' | ').slice(0, 400) }));
  } catch {
    /* ingen lagring: beskeden vises stadig */
  }
  if (Date.now() - lastShown > QUIET_MS) {
    lastShown = Date.now();
    showMsg('Noget gik galt. Prøv igen, eller luk og åbn appen.');
  }
  return true;
}
// Den seneste fejl de sidste 7 dage, eller null.
export function lastError() {
  try {
    const e = JSON.parse(localStorage.getItem(LS_ERR) || 'null');
    return e && Date.now() - e.t < 7 * 864e5 ? e : null;
  } catch {
    return null;
  }
}
window.addEventListener('error', e => reportError(e.message, e.filename, e.error && e.error.stack));
window.addEventListener('unhandledrejection', e => {
  const r = e.reason;
  reportError((r && r.message) || r, '', r && r.stack);
});
