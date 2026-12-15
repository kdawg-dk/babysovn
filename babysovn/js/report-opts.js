// Hvad rapporten skal indeholde (valgt med knapperne i rapportarket). Bruges af både rapporten og Indsigt.
export const LS_REPORT = 'babysovn:report';
export const DEF_OPTS = {
  key: true,
  band: true,
  naps: true,
  wake: true,
  night: true,
  wakings: true,
  feeds: true,
  notes: true,
};
export function reportOpts() {
  let o = {};
  try {
    o = JSON.parse(localStorage.getItem(LS_REPORT) || '{}');
  } catch {
    /* ingen lagring */
  }
  const r = { ...DEF_OPTS, ...o };
  if (!r.night) {
    r.wakings = false;
    r.feeds = false;
  }
  return r;
}
