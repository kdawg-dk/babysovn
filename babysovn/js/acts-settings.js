// Handlinger (data-act) for Indstillinger: familie, enheder, app-adresse og sikkerhedskopi. main.js samler alle områders handlinger i ét opslag.
import { exportBackup, runImport } from './backup-ui.js';
import { render } from './bus.js';
import { histBack, histGo, histSince, histUndo, openHistorySheet } from './history-sheet.js';
import { appUrl } from './plans.js';
import { openBackupSheet, openDevSheet, openFamSheet, openRotateSheet, openUrlSheet } from './screen-settings.js';
import { rt, S, ui } from './state.js';
import { removeDevice } from './devices.js';
import { createFamily, joinFamily, rotateCode } from './family.js';
import { leave } from './sync.js';
import { fmtCode } from './util.js';
import { showMsg } from './views.js';

export const SETTINGS_ACTS = {
  histSheet() {
    openHistorySheet();
  },
  histSince(_el, v) {
    histSince(+v);
  },
  histUndo(el) {
    histUndo(+el.dataset.i);
  },
  histBack() {
    histBack();
  },
  histGo() {
    histGo();
  },
  devRemove(_el, v) {
    if (ui.devArm !== v) ui.devArm = v;
    else {
      ui.devArm = null;
      removeDevice(v);
    }
    render(true);
    if (rt.sheetKind === 'dev') openDevSheet();
  },
  rotateAsk() {
    openRotateSheet();
  },
  rotateGo() {
    openRotateSheet('busy');
    rotateCode().then(
      code => openRotateSheet(code),
      () => {
        openRotateSheet();
        const msg = document.getElementById('rotErr');
        if (msg)
          msg.textContent = S.online
            ? 'Koden kunne ikke skiftes. Prøv igen.'
            : 'Du skal have internet for at skifte kode.';
      },
    );
  },
  backupDl() {
    exportBackup(false);
  },
  backupShare() {
    exportBackup(true);
  },
  impGo() {
    runImport();
  },
  famSheet() {
    openFamSheet();
  },
  devSheet() {
    openDevSheet();
  },
  backupSheet() {
    openBackupSheet();
  },
  create() {
    createFamily();
  },
  join() {
    joinFamily();
  },
  reload() {
    location.reload();
  },
  // App-adresse
  urlSheet: () => openUrlSheet(),
  shareUrl() {
    if (navigator.share) navigator.share({ title: 'Babysøvn', url: appUrl() }).catch(() => {});
    else navigator.clipboard && navigator.clipboard.writeText(appUrl()).then(() => showMsg('Adressen er kopieret.'));
  },
  copyUrl() {
    navigator.clipboard &&
      navigator.clipboard.writeText(appUrl()).then(
        () => showMsg('Adressen er kopieret.'),
        () => showMsg(appUrl()),
      );
  },
  shareCode() {
    const link = location.origin + location.pathname + '?kode=' + S.fid;
    const text = `Deltag i vores babysøvn-app. Åbn linket, føj appen til hjemmeskærmen og indtast koden ${fmtCode(S.fid)}.\n${link}`;
    if (navigator.share) navigator.share({ title: 'Babysøvn', text }).catch(() => {});
    else {
      navigator.clipboard && navigator.clipboard.writeText(text).then(() => showMsg('Kopieret.'));
    }
  },
  copyCode() {
    navigator.clipboard &&
      navigator.clipboard.writeText(fmtCode(S.fid)).then(
        () => showMsg('Koden er kopieret.'),
        () => showMsg(fmtCode(S.fid)),
      );
  },
  leave() {
    if (!ui.leaveArm) {
      ui.leaveArm = true;
      render(true);
    } else {
      ui.leaveArm = false;
      ui.tab = 'now';
      leave('');
    }
  },
};
