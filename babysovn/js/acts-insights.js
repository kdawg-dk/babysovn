// Handlinger (data-act) for Indsigt og rapporten. main.js samler alle områders handlinger i ét opslag.
import { DAYS_ACTS } from './acts-days.js';
import { render } from './bus.js';
import { closeEditor } from './editor.js';
import { printReport, reportCSV, reportHTML, saveFile, shareFile, toggleReportOpt } from './report.js';
import { insightKeys, openMetric, openReportSheet } from './screen-insights.js';
import { ctx, rt, ui } from './state.js';
import { periodKeys } from './stats.js';
import { ensureRange } from './sync.js';
import { addDays, todayKey } from './util.js';

function reportFile(kind, send) {
  const k = insightKeys();
  if (!k.length) return;
  const name = `${kind === 'html' ? 'sovnrapport' : 'sovndata'}-${k[0]}_til_${k[k.length - 1]}.${kind}`;
  send(name, kind === 'html' ? reportHTML(k) : reportCSV(k), kind === 'html' ? 'text/html' : 'text/csv');
}

export const INSIGHTS_ACTS = {
  rpOpt(_el, v) {
    toggleReportOpt(v);
    if (rt.sheetKind === 'report') openReportSheet();
    else render(true);
  },
  reportSheet() {
    openReportSheet();
  },
  // Detaljearket for et mål (fra Indsigt, eller fra "Tal lige nu" med de seneste 14 dage)
  metric(el, v) {
    openMetric(v, el.dataset.src === 'now' ? periodKeys(14, ctx()) : insightKeys());
  },
  metricDay(el) {
    closeEditor();
    DAYS_ACTS.openDay(el);
  },
  period(_el, v) {
    ui.period = v === 'all' || v === 'custom' ? v : +v;
    if (v === 'custom') {
      if (!ui.rpTo) {
        ui.rpTo = todayKey();
        ui.rpFrom = addDays(ui.rpTo, -13);
      }
      ensureRange(addDays(ui.rpFrom, -1));
    } else ensureRange(v === 'all' ? 'all' : addDays(todayKey(), -+v - 2));
    render(true);
  },
  // Rapport og CSV: "Gem" henter filen til telefonen, "Del…" åbner delingsmenuen.
  dlHtml: () => reportFile('html', saveFile),
  shHtml: () => reportFile('html', shareFile),
  dlCsv: () => reportFile('csv', saveFile),
  shCsv: () => reportFile('csv', shareFile),
  print() {
    printReport();
  },
};
