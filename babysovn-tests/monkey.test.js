// "Abe-test": tilfældige tryk i hele appen med tiden spolet frem mellem trykkene.
// Efter hvert tryk kontrolleres, at data stadig er gyldige, og at der ikke er opstået JavaScript-fejl.
// Deterministisk (SEED), så en fejl kan genskabes.  node monkey.test.js
const {fs,makeFB,B,js,html,device,sleep,openAll,ST,H,M,key,hhmm,ok,reset,family,put,setSettings,flush,until,sess,done}=require('./harness');

let seed = +(process.env.SEED || 7);
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = a => a[Math.floor(rnd() * a.length)];
const STEPS = +(process.env.STEPS || 350);

const tx0 = el => el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
function invariants(code, now) {
  const errs = [], all = [];
  for (const [p, d] of ST.docs) if (p.startsWith('families/' + code + '/days/')) for (const [id, s] of Object.entries(d.sessions || {})) all.push({ id, ...s, k: p.split('/').pop() });
  all.sort((a, b) => a.start - b.start);
  if (all.filter(s => s.end == null).length > 1) errs.push('mere end én igangværende søvn');
  for (const s of all) {
    if (typeof s.start !== 'number' || !isFinite(s.start)) errs.push(s.id + ': ugyldig start');
    if (s.end != null && !(s.end > s.start)) errs.push(s.id + ': slut før start');
    if (s.type !== 'nap' && s.type !== 'night') errs.push(s.id + ': ukendt type');
    if (s.type === 'nap' && (s.wakings || []).length) errs.push(s.id + ': lur med opvågninger');
    const ws = (s.wakings || []).slice().sort((a, b) => a.start - b.start);
    ws.forEach((w, i) => {
      const lim = s.end ?? now;
      if (w.start < s.start || w.start > lim) errs.push(s.id + ': opvågning uden for natten');
      if (w.end != null && (w.end < w.start || w.end > lim + 60000)) errs.push(s.id + ': opvågning slutter forkert');
      if (w.end == null && s.end != null) errs.push(s.id + ': åben opvågning i afsluttet nat');
      if (i && w.start < (ws[i - 1].end ?? now)) errs.push(s.id + ': opvågninger overlapper');
    });
  }
  for (let i = 1; i < all.length; i++) if (all[i].start < (all[i - 1].end ?? now)) errs.push('overlap: ' + all[i - 1].id + '/' + all[i].id);
  return errs;
}

(async () => {
  let totalSteps = 0, problems = [];
  for (const run of [1, 2, 3]) {
    reset();
    const { A, code } = await family('Vincent');
    const w = A.w, d = A.d;
    // Start i dag kl. 18 (appen lytter på dagene fra 62 dage før den dag, familien åbnes)
    const start = new Date(); start.setHours(18, 0, 0, 0);
    let now = start.getTime();
    // Hele appens ur følger "now" (også new Date()), så testen ikke afhænger af dagens dato
    const RealDate = w.Date;
    w.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(now); } static now() { return now; } };
    setSettings(code, { nightFrom: '19:00', nightTo: '07:00' });
    await flush();
    const click = el => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    const all$ = sel => [...d.querySelectorAll(sel)].filter(e => !e.disabled);
    const setField = (id, v) => { const el = d.getElementById(id); if (!el || el.disabled) return; el.dataset.v = String(v); el.dispatchEvent(new w.Event('change', { bubbles: true })); };
    const log = [];
    for (let step = 0; step < STEPS; step++) {
      now += Math.floor(1 + rnd() * 110) * 60000;
      const sheetOpen = !d.getElementById('sheet').hidden;
      const actions = sheetOpen
        ? ['sheetBtn', 'sheetBtn', 'sheetField', 'sheetField', 'close']
        : ['orb', 'orb', 'orb', 'orb', 'orb', 'feed', 'toast', 'toast', 'add', 'edit', 'wake', 'wake', 'tab', 'fold', 'insights', 'setting', 'daynav', 'hold', 'swipe', 'swipe', 'plans', 'tiles'];
      const a = pick(actions);
      log.push(a);
      try {
        if (a === 'orb') { click(d.querySelector('.tabs [data-v="now"]')); click(d.querySelector('.orb')); }
        else if (a === 'feed') { click(d.querySelector('.tabs [data-v="now"]')); click(d.querySelector('[data-act="feed"]')); }
        else if (a === 'toast') click(pick(all$('#toast:not([hidden]) button:not([hidden])')));
        else if (a === 'add') { click(d.querySelector('.tabs [data-v="now"]')); click(pick(all$('[data-act="addNap"], [data-act="addNight"]'))); }
        else if (a === 'plans') { click(d.querySelector('.tabs [data-v="settings"]')); click(pick(all$('[data-act="planOpen"]'))); click(pick(all$('#sheet [data-act="planEdit"], #sheet [data-act="planTick"], #sheet [data-act="planNext"]'))); click(pick(all$('#sheet [data-act="planAdd"], #sheet [data-act="planDel"], #sheet [data-act="planUp"], #sheet [data-act="planSave"], #sheet [data-act="planSave"]'))); click(pick(all$('#sheet [data-act="planSave"], #sheet [data-act="edClose"]'))); }
        else if (a === 'tiles') { click(d.querySelector('.tabs [data-v="now"]')); click(pick(all$('.tilesnow .tilebtn'))); click(pick(all$('#sheet [data-act="tileEdit"]'))); click(pick(all$('#sheet .pickrow, #sheet [data-act="tilePhase"], #sheet [data-act="tileSame"], #sheet [data-act="tileReset"]'))); click(d.querySelector('#sheet [data-act="edClose"]')); }
        else if (a === 'swipe') { const row = pick(all$('#view .swipe .swipe-fg')); if (row) { const r0 = { clientX: 300, clientY: 10, bubbles: true }; row.dispatchEvent(new w.MouseEvent('pointerdown', r0)); d.dispatchEvent(new w.MouseEvent('pointermove', { ...r0, clientX: 180 })); d.dispatchEvent(new w.MouseEvent('pointerup', { ...r0, clientX: 180 })); if (rnd() < 0.7) click(d.querySelector('.swipe.open .swipe-del')); else click(d.querySelector('.tabs [data-v="now"]')); } }
        else if (a === 'edit') click(pick(all$('#view [data-act="edit"]')));
        else if (a === 'wake') { click(pick(all$('#view .foldline'))); click(pick(all$('#view .wrow, #view .addw'))); }
        else if (a === 'tab') click(d.querySelector('.tabs [data-v="' + pick(['now', 'days', 'insights', 'settings']) + '"]'));
        else if (a === 'fold') click(pick(all$('#view [data-act="fold"]')));
        else if (a === 'insights') { click(d.querySelector('.tabs [data-v="insights"]')); click(pick(all$('[data-act="period"]'))); }
        else if (a === 'setting') { click(d.querySelector('.tabs [data-v="settings"]')); const s = d.getElementById('setMicro'); if (s) { s.value = pick(['0', '10', '15', '25']); s.dispatchEvent(new w.Event('change', { bubbles: true })); } }
        else if (a === 'daynav') { click(d.querySelector('.tabs [data-v="days"]')); click(pick(all$('[data-act="openDay"]'))); click(pick(all$('[data-act="dayNav"]'))); }
        else if (a === 'hold') { click(d.querySelector('.tabs [data-v="now"]')); const o = d.querySelector('.orb[data-long="1"]'); if (o) { o.dispatchEvent(new w.Event('pointerdown', { bubbles: true })); await sleep(2100); d.dispatchEvent(new w.Event('pointerup', { bubbles: true })); } }
        else if (a === 'sheetField') {
          const f = pick(all$('#sheet .dtf'));
          if (f) setField(f.id, Math.round((now - Math.floor(rnd() * 20) * 30 * 60000) / 300000) * 300000);
          else click(pick(all$('#sheet [data-act="edType"], #sheet #edOngoing, #sheet #wkOpen, #sheet [data-act="wkFeed"]')));
        } else if (a === 'sheetBtn') click(pick(all$('#sheet button[data-act]:not(.back)')));
        else if (a === 'close') click(d.querySelector('#sheet [data-act="edClose"]'));
        await sleep(8);
      } catch (e) { problems.push('kørsel ' + run + ' trin ' + step + ' (' + a + '): ' + e.message); }
      if (w.__err) { problems.push('kørsel ' + run + ': ' + w.__err); w.__err = null; }
      if (process.env.DEBUG && step % 25 === 0) console.log('    trin', step, 'ark:', !d.getElementById('sheet').hidden, tx0(d.getElementById('sheet')).slice(0,60), '| knap:', tx0(d.querySelector('.orb')).slice(0,50), '| fane', d.querySelector('.tabs [aria-current]') && d.querySelector('.tabs [aria-current]').dataset.v);
      const inv = invariants(code, now);
      if (inv.length) { problems.push('kørsel ' + run + ' trin ' + step + ' efter ' + log.slice(-6).join(' → ') + ': ' + inv.join('; ')); break; }
      totalSteps++;
    }
    const sess = [...ST.docs.entries()].filter(([p]) => p.includes('/days/')).reduce((t, [, dd]) => t + Object.keys(dd.sessions || {}).length, 0);
    const wk = [...ST.docs.entries()].filter(([p]) => p.includes('/days/')).reduce((t, [, dd]) => t + Object.values(dd.sessions || {}).reduce((u, x) => u + (x.wakings || []).length, 0), 0);
    console.log('  kørsel ' + run + ': ' + STEPS + ' tilfældige tryk, ' + sess + ' søvnperioder og ' + wk + ' opvågninger');
    w.Date = RealDate;
  }
  ok('ingen ugyldige data eller JavaScript-fejl efter ' + totalSteps + ' tilfældige tryk', problems.length === 0, '\n    ' + problems.slice(0, 6).join('\n    '));
  done();
})().catch(e => { console.log('EXC', e.stack); process.exit(1); });
