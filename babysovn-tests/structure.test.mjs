// Strukturtest: appens offline-liste (sw.js) skal indeholde alle appens filer og intet andet,
// så appen virker uden net. Fejler, hvis en ny fil glemmes i listen, eller en slettet fil står der endnu.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url)), app = process.env.APP || path.join(here, '..', 'babysovn');
let okN = 0, bad = 0;
const ok = (name, cond, info = '') => (cond ? (okN++, console.log('  OK  ', name)) : (bad++, console.log('  FEJL', name, info)));
console.log('Struktur: offline-listen i sw.js');
const sw = fs.readFileSync(path.join(app, 'sw.js'), 'utf8');
const listed = new Set([...sw.matchAll(/'\.\/([^']+)'/g)].map(m => m[1]));
const jsFiles = fs.readdirSync(path.join(app, 'js')).filter(f => f.endsWith('.js')).map(f => 'js/' + f);
const missing = jsFiles.filter(f => !listed.has(f));
ok('alle moduler i js/ står i offline-listen', !missing.length, missing.join(', '));
const stale = [...listed].filter(f => f && !fs.existsSync(path.join(app, f)));
ok('offline-listen nævner kun filer, der findes', !stale.length, stale.join(', '));
for (const f of ['index.html', 'styles.css', 'firebase-config.js', 'manifest.webmanifest'])
  if (fs.existsSync(path.join(app, f))) ok(`${f} står i offline-listen`, listed.has(f));
// Alle moduler, main.js når via importer, skal findes (ingen import af en fil, der ikke findes)
const seen = new Set(), queue = ['main.js'];
while (queue.length) {
  const f = queue.pop();
  if (seen.has(f)) continue;
  seen.add(f);
  const src = fs.readFileSync(path.join(app, 'js', f), 'utf8');
  for (const m of src.matchAll(/(?:from|import)\s*\(?\s*'\.\/([\w-]+\.js)'/g)) queue.push(m[1]);
}
const unreached = jsFiles.map(f => f.slice(3)).filter(f => !seen.has(f) && f !== 'version.js');
ok('alle moduler bruges (nås fra main.js eller er versionsfilen)', !unreached.length, unreached.join(', '));
const fontFiles = fs.existsSync(path.join(app, 'fonts')) ? fs.readdirSync(path.join(app, 'fonts')).filter(f => f.endsWith('.woff2')).map(f => 'fonts/' + f) : [];
ok('skrifttyperne står i offline-listen', fontFiles.length >= 2 && fontFiles.every(f => listed.has(f)), fontFiles.filter(f => !listed.has(f)).join(', '));
// ---------- Sikkerhed og privatliv: headers og ingen tredjeparts-skrifttyper
console.log('Struktur: sikkerheds-headers og tredjeparter');
const headers = fs.readFileSync(path.join(app, '_headers'), 'utf8');
for (const h of ["X-Content-Type-Options: nosniff", "X-Frame-Options: DENY", "frame-ancestors 'none'", 'Referrer-Policy:', 'Permissions-Policy:', 'Strict-Transport-Security:'])
  ok(`_headers sætter ${h.split(':')[0]}`, new RegExp('^/\\*\\s*$[\\s\\S]*' + h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'm').test(headers));
const html = fs.readFileSync(path.join(app, 'index.html'), 'utf8') + fs.readFileSync(path.join(app, 'styles.css'), 'utf8');
ok('ingen Google Fonts (privatliv: ingen IP-adresser til Google ved hver åbning)', !/fonts\.(googleapis|gstatic)\.com/.test(html + sw));
// ---------- CSS: ingen død CSS, faste afsnit og ingen dubletter inden for et afsnit
console.log('Struktur: styles.css');
const css = fs.readFileSync(path.join(app, 'styles.css'), 'utf8'), cssBody = css.replace(/\/\*[\s\S]*?\*\//g, '');
const code = fs.readdirSync(path.join(app, 'js')).map(f => fs.readFileSync(path.join(app, 'js', f), 'utf8')).join('\n') + fs.readFileSync(path.join(app, 'index.html'), 'utf8');
const classes = [...new Set([...cssBody.replace(/url\([^)]*\)|\d*\.\d+/g, '').matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m => m[1]))];
const dead = classes.filter(c => !new RegExp('(?<![\\w-])' + c.replace(/[-]/g, '\\-') + '(?![\\w-])').test(code));
ok('ingen død CSS (alle klasser bruges i appen)', !dead.length, dead.join(', '));
const heads = [...css.matchAll(/\/\* =+ (\d+)\. /g)];
ok('styles.css har sine nummererede afsnit med indholdsfortegnelse øverst', heads.length >= 10 && /Indhold/.test(css.slice(0, 600)), heads.length);
ok('ingen regler før første afsnit', !/[{}]/.test(css.slice(0, heads.length ? heads[0].index : 0).replace(/\/\*[\s\S]*?\*\//g, '')));
const dupes = [];
heads.forEach((h, i) => {
  const part = css.slice(h.index, i + 1 < heads.length ? heads[i + 1].index : css.length).replace(/\/\*[\s\S]*?\*\//g, '');
  let depth = 0, sel = '', seen = new Map();
  for (const ch of part) {
    if (ch === '{') { if (depth === 0) { const s2 = sel.trim(); if (s2 && !s2.startsWith('@')) seen.set(s2, (seen.get(s2) || 0) + 1); } depth++; sel = ''; }
    else if (ch === '}') { depth--; sel = ''; }
    else if (depth === 0) sel += ch;
  }
  for (const [k, n] of seen) if (n > 1) dupes.push(`${k} ×${n} (afsnit ${h[1]})`);
});
ok('ingen selektor er defineret to gange i samme afsnit', !dupes.length, dupes.join(', '));
console.log(`\n${okN} OK, ${bad} FEJL`);
process.exitCode = bad ? 1 : 0;
