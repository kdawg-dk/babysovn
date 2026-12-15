// Kører alle tests:  npm install  og derefter  npm test   (hurtigt uden browsertests:  npm run test:quick)
// Tidszonen sættes til Danmark, så sommertid og døgnskift testes som på jeres telefoner.
// Testsæt, der ikke afhænger af tid eller skærm, køres samtidig; jsdom-testene og browsertesten køres hver for
// sig, fordi de er følsomme over for belastning. Output fra samtidige testsæt skrives samlet, når de er færdige.
const { spawn, spawnSync } = require('child_process');
const env = { ...process.env, TZ: 'Europe/Copenhagen' };
const quick = process.argv.includes('--quick');
const STAGES = [
  // [navn på trin, samtidig?, testsæt]
  ['Rene beregninger', true, [
    ['Beregninger (enhedstests)', 'node', ['stats.test.mjs']],
    ['Sikkerhedskopi (enhedstests)', 'node', ['backup.test.mjs']],
    ['Uafhængige referenceberegninger', 'node', ['oracle.test.mjs']],
    ['Struktur: offline-liste og CSS', 'node', ['structure.test.mjs']],
    ['Reference: beregninger på rigtige data', 'node', ['golden.test.mjs']],
  ]],
  ['Hele appen i jsdom', false, [
    ['Hele appen, to telefoner', 'node', ['integration.test.js']],
    ['Genforbindelse', 'node', ['rejoin.test.js']],
    ['Edge cases', 'node', ['edge.test.js']],
    ['Funktioner: Dage, lister og redigering', 'node', ['features-days.test.js']],
    ['Funktioner: Nu', 'node', ['features-now.test.js']],
    ['Funktioner: Indsigt, rapport og forslag', 'node', ['features-insights.test.js']],
    ['Funktioner: indstillinger, familie og app', 'node', ['features-app.test.js']],
    ['Uændret HTML, CSV og rapport', 'node', ['snapshot.test.js']],
    ['Tilfældige tryk (3 forløb)', 'node', ['monkey.test.js']],
  ]],
];
const hasPlaywright = !quick && spawnSync('python3', ['-c', 'import playwright'], { env }).status === 0;
if (hasPlaywright)
  STAGES.push(
    ['Rigtig browser', false, [['Rigtig browser (Chromium)', 'python3', ['browser_test.py']], ['Adminpanel og invitationer', 'python3', ['admin_test.py']]]],
    // Begge bruger et stoppet ur og er derfor upåvirkede af at køre samtidig
    ['Referencer i browser', true, [
      ['Reference: rapport, CSV og skærme i browser', 'python3', ['golden_browser.py']],
      ['Visuel reference: stil og skærmbilleder (lyst og mørkt)', 'python3', ['visual_golden.py']],
    ]],
  );
const run = ([name, cmd, args]) =>
  new Promise(res => {
    const t0 = Date.now(), p = spawn(cmd, args, { cwd: __dirname, env });
    let out = '';
    p.stdout.on('data', d => (out += d));
    p.stderr.on('data', d => (out += d));
    p.on('close', code => res({ name, code, out, secs: (Date.now() - t0) / 1000 }));
  });
(async () => {
  const T0 = Date.now(), times = [];
  let failed = 0;
  for (const [stage, parallel, suites] of STAGES) {
    const results = [];
    if (parallel) results.push(...(await Promise.all(suites.map(run))));
    else for (const s of suites) results.push(await run(s));
    for (const r of results) {
      console.log(`\n=== ${r.name} === (${r.secs.toFixed(0)} s)`);
      process.stdout.write(r.out);
      if (r.code !== 0) failed++;
      times.push([r.name, r.secs]);
    }
  }
  console.log('\nTid pr. testsæt: ' + times.sort((a, b) => b[1] - a[1]).map(([n, s]) => `${n} ${s.toFixed(0)} s`).join(' · '));
  console.log(`I alt ${((Date.now() - T0) / 1000).toFixed(0)} s${quick ? ' (hurtig kørsel uden browsertests)' : ''}`);
  if (!hasPlaywright && !quick) console.log('\n(Browsertestene blev sprunget over: pip install playwright && playwright install chromium)');
  console.log(failed ? `\n${failed} testsæt fejlede` : '\nAlle testsæt bestod');
  process.exit(failed ? 1 : 0);
})();
