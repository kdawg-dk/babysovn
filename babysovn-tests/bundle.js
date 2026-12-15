// Samler appens moduler til ét script, så de kan køres i jsdom (som ikke understøtter ES-moduler). Kun til test.
// esbuild følger importerne (ingen håndskrevet rækkefølge) og bevarer hvert moduls eget scope.
// Til test erstattes Firebase-indlæsningen med testens udgave, og konfigurationen med en testkonfiguration;
// det gøres på en midlertidig kopi af app-mappen, så appen selv ikke røres.
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  esbuild = require('esbuild');
const APP = process.env.APP || path.join(__dirname, '..', 'babysovn');
const FB_IMPORT = /await Promise\.all\(\[\s*import\(FB \+ 'firebase-app\.js'\)[\s\S]*?\]\)/;

module.exports = function bundle() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'babysovn-'));
  try {
    fs.cpSync(path.join(APP, 'js'), path.join(tmp, 'js'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'firebase-config.js'), 'export const firebaseConfig = { apiKey: "test" };\n');
    const sync = path.join(tmp, 'js', 'sync.js'),
      src = fs.readFileSync(sync, 'utf8');
    if (!FB_IMPORT.test(src)) throw new Error('bundle: Firebase-import ikke fundet i sync.js');
    fs.writeFileSync(sync, src.replace(FB_IMPORT, '[window.__fb.appM, window.__fb.authM, window.__fb.fs]'));
    const r = esbuild.buildSync({ entryPoints: [path.join(tmp, 'js', 'main.js')], bundle: true, format: 'esm', target: 'es2022', write: false, logLevel: 'silent', charset: 'utf8' });
    // Ingen import/export tilbage (alt er samlet), så scriptet kan køres inde i harness' async-funktion.
    // version.js indlæses af index.html som et selvstændigt script (ikke importeret), så den lægges foran.
    return fs.readFileSync(path.join(APP, 'js', 'version.js'), 'utf8') + '\n' + r.outputFiles[0].text;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};
module.exports.html = () => fs.readFileSync(path.join(APP, 'index.html'), 'utf8').replace(/<script type="module" src="js\/main.js[^"]*"><\/script>/, '');
