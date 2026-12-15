// Sikkerhedskopi i appen: gem/del CSV, vælg fil, forhåndsvisning og indlæsning (beregningerne ligger i backup.js).
import { allKeysUntil, parseCSV, planImport } from './backup.js';
import { render } from './bus.js';
import { closeEditor } from './editor.js';
import { FULL_OPTS, reportCSV, saveFile, shareFile } from './report.js';
import { markBackup, openBackupSheet, openImportSheet } from './screen-settings.js';
import { S, rt } from './state.js';
import { makeCtx } from './stats.js';
import { flattenDays, importPlan, loadAllDays } from './backup-store.js';
import { createFamily } from './family.js';
import { todayKey } from './util.js';
import { showMsg } from './views.js';

// Den indlæsning, der vises i forhåndsvisningen og venter på "Indlæs".
let pendingImport = null;

// Sikkerhedskopi: hent alle data som CSV og indlæs en fil (i denne familie eller en ny).
/* ---------- Sikkerhedskopi: hent og indlæs ---------- */
function readText(file) {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(String(fr.result));
    fr.onerror = () => rej(fr.error);
    fr.readAsText(file, 'utf-8');
  });
}
export async function handleImportFile(file, mode) {
  if (!file) return;
  let text;
  try {
    text = await readText(file);
  } catch {
    showMsg('Filen kunne ikke læses.');
    return;
  }
  let existing = [];
  const existingNotes = {};
  if (mode === 'family') {
    try {
      const days = await loadAllDays();
      existing = flattenDays(days);
      for (const [k, d] of Object.entries(days)) if (d.note) existingNotes[k] = d.note;
    } catch {
      showMsg('Kunne ikke hente jeres data til sammenligning. Prøv igen med internet.');
      return;
    }
  }
  const plan = planImport(parseCSV(text), existing, Date.now(), existingNotes);
  pendingImport = { plan, mode, name: file.name };
  openImportSheet(plan, mode, file.name);
}
export async function runImport() {
  const imp = pendingImport;
  if (!imp) return;
  openImportSheet(imp.plan, imp.mode, imp.name, true);
  try {
    if (imp.mode === 'new' && !(await createFamily(true))) {
      closeEditor();
      return;
    }
    await importPlan(imp.plan);
    pendingImport = null;
    closeEditor();
    const n = imp.plan.counts;
    showMsg(`Indlæst: ${n.nights} nætter, ${n.naps} lure, ${n.wakings} opvågninger og ${n.notes} noter.`);
    render(true);
  } catch {
    openImportSheet(imp.plan, imp.mode, imp.name);
    showMsg('Indlæsningen mislykkedes. Prøv igen med internet.');
  }
}
export async function exportBackup(share = false) {
  try {
    const days = await loadAllDays();
    const keys = Object.keys(days)
      .filter(k => (days[k].sessions || []).length || days[k].note)
      .sort();
    if (!keys.length) {
      showMsg('Der er ingen data at gemme endnu.');
      return;
    }
    const tk = todayKey();
    const c = makeCtx(flattenDays(days), S.settings, Date.now());
    const csv = reportCSV(allKeysUntil(keys[0], tk), FULL_OPTS, { c, days, plans: S.plans });
    const name = `babysovn-sikkerhedskopi-${tk}.csv`;
    if (share) await shareFile(name, csv, 'text/csv');
    else saveFile(name, csv, 'text/csv');
    markBackup();
    if (rt.sheetKind === 'backup') openBackupSheet();
    render(true);
  } catch {
    showMsg('Sikkerhedskopien kunne ikke hentes. Prøv igen med internet.');
  }
}
