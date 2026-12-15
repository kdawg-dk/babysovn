// Handlinger (data-act) for Putteritual og trøsteplan. main.js samler alle områders handlinger i ét opslag.
import { render } from './bus.js';
import { editPlanSteps, nextStep, openPlan, openPlanEditor, resetTicks, savePlanEd, toggleTick } from './plans.js';
import { rt } from './state.js';

export const PLANS_ACTS = {
  // Putteritual og trøsteplan
  planOpen: (_el, v) => openPlan(v),
  planTick(el, v) {
    toggleTick(v, +el.dataset.i);
    openPlan(v);
  },
  planNext(_el, v) {
    nextStep(v);
    openPlan(v);
  },
  planReset(_el, v) {
    resetTicks(v);
    openPlan(v);
  },
  planEdit: (_el, v) => openPlanEditor(v),
  planCancel(_el, v) {
    rt.planEd = null;
    openPlan(v);
  },
  planAdd: () => editPlanSteps(s => s.push('')),
  planDel: el => editPlanSteps(s => s.splice(+el.dataset.i, 1)),
  planUp: el =>
    editPlanSteps(s => {
      const i = +el.dataset.i;
      [s[i - 1], s[i]] = [s[i], s[i - 1]];
    }),
  planDown: el =>
    editPlanSteps(s => {
      const i = +el.dataset.i;
      [s[i + 1], s[i]] = [s[i], s[i + 1]];
    }),
  planSave: () => {
    savePlanEd();
    render();
  },
};
