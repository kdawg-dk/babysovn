// Handlinger (data-act) for Dage og dag-visningen. main.js samler alle områders handlinger i ét opslag.
import { render } from './bus.js';
import { isOpen, toggleOpen } from './lists.js';
import { findSession, S, ui } from './state.js';
import { modifyDay } from './days-store.js';
import { ensureRange } from './sync.js';
import { addDays, todayKey } from './util.js';

export const DAYS_ACTS = {
  fold(el, v) {
    toggleOpen(v, el.dataset.def !== 'false');
    ui.justOpened = isOpen(v, el.dataset.def !== 'false') ? v : null; // gruppen glider frem, når den foldes ud
    render(true);
    ui.justOpened = null;
  },
  // Udelad en dag eller en nat fra statistikken (og medtag den igen)
  exDay(el) {
    const excluded = !(S.days[el.dataset.k] || {}).excluded; // sæt en bestemt værdi (ikke et skift)
    modifyDay(el.dataset.k, d => {
      d.excluded = excluded;
    });
    render(true);
  },
  exNight(el) {
    const cur = findSession(el.dataset.k, el.dataset.id),
      excluded = !(cur && cur.excluded); // sæt en bestemt værdi (ikke et skift)
    modifyDay(el.dataset.k, d => {
      const s = d.sessions.find(x => x.id === el.dataset.id);
      if (s) s.excluded = excluded;
    });
    render(true);
  },
  openDay(el) {
    ui.tab = 'days';
    ui.dayKey = el.dataset.k;
    ensureRange(el.dataset.k);
    window.scrollTo(0, 0);
    render(true);
    // "+ Note til i dag": gå direkte til notefeltet og sæt markøren der (i samme tryk, så tastaturet kommer frem)
    if (el.dataset.focus === 'note') {
      const t = document.getElementById('note');
      if (t) t.focus({ preventScroll: true }); // rulles op over tastaturet af focusin nedenfor
    }
  },
  back() {
    ui.dayKey = null;
    render(true);
  },
  dayNav(_el, v) {
    const n = addDays(ui.dayKey, +v);
    if (n <= todayKey()) {
      ui.dayKey = n;
      ensureRange(n);
      render(true);
    }
  },
  moreDays() {
    ui.daysShown += 30;
    ensureRange(addDays(todayKey(), -ui.daysShown - 2));
    render(true);
  },
};
