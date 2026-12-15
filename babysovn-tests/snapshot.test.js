// Sammenligner appens HTML på alle skærme med en gemt "før"-optagelse med faste data og fast tid.
// Bruges til at bevise, at en refaktorering ikke ændrer noget.  node snapshot.test.js [--save]
const {useFixedClock,fs,makeFB,B,js,html,device,sleep,openAll,ST,H,M,key,hhmm,ok,reset,family,put,setSettings,flush,until,sess,done}=require('./harness');
useFixedClock(); // appen starter i slutningen af september (som testens data), uanset hvilken dag testen køres

const FILE = require('path').join(__dirname, 'snapshot.json');
const SAVE = process.argv.includes('--save');
(async () => {
  reset();
  const { A, code } = await family('Vincent');
  const w = A.w, d = A.d;
  const NOW = new Date(2026, 8, 29, 5, 40).getTime();
  // Fast tidspunkt for både Date.now() og new Date() (ellers afhænger resultatet af, hvilken dag testen køres).
  const RealDate = w.Date;
  w.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
  const b = new Date(2026, 8, 29).getTime();
  for (let i = 2; i <= 16; i++) { const d0 = b - i * 24 * H; // i = 1 er den igangværende nat nedenfor
    put(code, 'a'+i, 'nap', d0 + 9*H, d0 + 10*H + (i % 3) * 10*M, []); put(code, 'b'+i, 'nap', d0 + 12.5*H, d0 + 14*H, []);
    put(code, 'n'+i, 'night', d0 + 19.5*H, d0 + 30.8*H, [{ start: d0 + 22.7*H, end: d0 + 23*H, feed: true }, { start: d0 + 24.2*H, end: d0 + 24.3*H }, { start: d0 + 26*H, end: d0 + 26.4*H, feed: true }]); }
  put(code, 'a1', 'nap', b - 24*H + 9*H, b - 24*H + 10*H, []); put(code, 'b1', 'nap', b - 24*H + 12.5*H, b - 24*H + 14*H, []);
  put(code, 'cur', 'night', b - 4.5*H, null, [{ start: b + 1*H, end: b + 1.3*H, feed: true }, { start: b + 5.5*H, end: null }]);
  ST.docs.get('families/' + code + '/days/' + key(b - 3*24*H)).note = 'Ude hele dagen';
  setSettings(code, { nightFrom: '19:00', nightTo: '07:00' });
  await flush();
  const norm = s => s.replace(/data-v="\d+"/g, 'data-v="#"').replace(/[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/g, 'KODE').replace(/;? ?--breath: ?[0-9.]+;?/g, '');
  const shots = {};
  const snap = async (name, sel = '#view') => { await sleep(15); shots[name] = norm(d.querySelector(sel).innerHTML); };
  const click = sel => { const el = d.querySelector(sel); if (!el) throw new Error('mangler ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); };
  click('.tabs [data-v="now"]'); await snap('nu');
  click('.foldline'); await snap('nu-foldet-ud');
  click('.wrow'); await snap('ark-opvaagning', '#sheet'); click('[data-act="edClose"]');
  click('.ncard .item'); await snap('ark-nat', '#sheet'); click('[data-act="edClose"]');
  click('.grp-h[data-v$=":day"]'); await sleep(10); click('[data-act="addNap"]'); await snap('ark-ny-soevn', '#sheet'); click('[data-act="edClose"]');
  click('.tabs [data-v="days"]'); await snap('dage');
  click('[data-act="openDay"]'); await snap('dag-i-dag');
  click('[data-act="dayNav"][data-v="-1"]'); await snap('dag-i-gaar');
  click('.tabs [data-v="insights"]'); await snap('indsigt');
  for (const g of ['g:i-lure', 'g:i-nat', 'g:i-amn', 'g:i-band']) { const el = d.querySelector('[data-act="fold"][data-v="' + g + '"]'); if (el) { el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); } }
  await snap('indsigt-alt-foldet-ud');
  click('[data-act="reportSheet"]'); await snap('ark-rapport', '#sheet'); click('[data-act="edClose"]');
  click('.tabs [data-v="settings"]'); await snap('indstillinger');
  click('.tabs [data-v="insights"]'); await sleep(10);
  click('[data-act="reportSheet"]'); await sleep(10);
  const file = async act => { click('[data-act="' + act + '"]'); await sleep(40); return A.read(A.getCap()); };
  shots['csv'] = await file('dlCsv');
  click('[data-act="reportSheet"]'); await sleep(10);
  // Datoen, rapporten er lavet, skifter fra dag til dag og tælles ikke med
  shots['rapport'] = (t => { const a = t.indexOf('Lavet '); return a < 0 ? t : t.slice(0, a) + 'Lavet #.' + t.slice(t.indexOf('</p>', a)); })(await file('dlHtml'));
  click('[data-act="edClose"]');
  if (SAVE) { require('fs').writeFileSync(FILE, JSON.stringify(shots, null, 1)); console.log('Gemt ' + Object.keys(shots).length + ' skærme'); process.exit(0); }
  const before = JSON.parse(require('fs').readFileSync(FILE, 'utf8'));
  // Versionsnummeret skifter ved hver udgave og er ikke en ændring af appen.
  const normVer = o => { for (const k of Object.keys(o)) if (typeof o[k] === 'string') o[k] = o[k].replace(/Babysøvn version \d+/g, 'Babysøvn version N'); };
  normVer(before); normVer(shots);
  for (const [k, v] of Object.entries(before)) {
    const now = shots[k] || '';
    let i = 0; while (i < v.length && v[i] === now[i]) i++;
    ok('uændret: ' + k + ' (' + v.length + ' tegn)', now === v, 'forskel ved tegn ' + i + ': før "' + v.slice(i, i + 70) + '" · nu "' + now.slice(i, i + 70) + '"');
  }
  void RealDate;
  done();
})().catch(e => { console.log('EXC', e.stack); process.exit(1); });
