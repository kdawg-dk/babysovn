// Enhedstests af indlæsning af sikkerhedskopi (js/backup.js):  node backup.test.mjs
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = process.env.APP || path.join(here, '..', 'babysovn');
const B = await import(pathToFileURL(path.join(app, 'js', 'backup.js')).href);

let pass = 0, fail = 0;
const ok = (name, cond, info = '') => { if (cond) pass++; else fail++; console.log((cond ? '  OK   ' : '  FEJL ') + name + (cond ? '' : '  ' + info)); };
const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const NOW = at(2026, 9, 30, 12);
const H = 3600e3, M = 60e3;
const HEAD = '"Dato";"Type";"Start";"Slut";"Varighed (min)";"Søvn (min)";"Vågen før (min)";"Opvågninger";"Amninger";"Tid siden forrige amning (min)";"Tid siden puttetid (min)";"Hører til nat";"Tæller som søvn";"Dagsnote"';
const row = (...v) => v.map(x => '"' + String(x).replace(/"/g, '""') + '"').join(';');

console.log('CSV-læsning');
{
  const t = '\ufeff' + HEAD + '\r\n' + row('2026-09-28', 'Note', '', '', '', '', '', '', '', '', '', '', '', 'Ude hele dagen; "tænder"\nlinje 2') + '\r\n';
  const p = B.parseCSV(t);
  ok('overskrifter uden BOM', p.header[0] === 'Dato' && p.header.length === 14);
  ok('semikolon, anførselstegn og linjeskift i felt', p.rows[0].Dagsnote === 'Ude hele dagen; "tænder"\nlinje 2', JSON.stringify(p.rows[0].Dagsnote));
  const c = B.parseCSV('Dato,Type,Start\n2026-09-28,Lur,2026-09-28 10:00\n');
  ok('komma som skilletegn', c.rows[0].Type === 'Lur');
  ok('formelbeskyttelse fjernes', B.parseCSV("Dato;Type;Start;Dagsnote\n2026-09-28;Note;;'=HYPERLINK\n").rows[0].Dagsnote === '=HYPERLINK');
  ok('tomme linjer ignoreres', B.parseCSV('Dato;Type;Start\n\n\n').rows.length === 0);
}

console.log('Tidspunkter');
{
  const t = at(2026, 9, 29, 6, 55);
  ok('2026-09-29 06:55', B.parseDT('2026-09-29 06:55') === t);
  ok('29-09-2026 06:55', B.parseDT('29-09-2026 06:55') === t);
  ok('29.09.2026 06.55', B.parseDT('29.09.2026 06.55') === t);
  ok('29/09/2026 06:55:00', B.parseDT('29/09/2026 06:55:00') === t);
  ok('2026-09-29T06:55', B.parseDT('2026-09-29T06:55') === t);
  ok('ugyldigt giver null', B.parseDT('i går') === null && B.parseDT('') === null);
}

console.log('Plan: nuværende format');
{
  const csv = [HEAD,
    row('2026-09-28', 'Lur', '2026-09-28 10:00', '2026-09-28 11:00', 60, 60, '', '', '', '', '', '', '', 'God dag'),
    row('2026-09-28', 'Nattesøvn', '2026-09-28 19:00', '2026-09-29 07:00', 720, 690, '', 2, 1, '', '', '', '', ''),
    row('2026-09-28', 'Amning', '2026-09-28 23:00', '2026-09-28 23:20', 20, '', '', '', '', '', 240, '2026-09-28 19:00', 'Ja', ''),
    row('2026-09-29', 'Opvågning', '2026-09-29 03:00', '2026-09-29 03:30', 30, '', '', '', '', '', 480, '2026-09-28 19:00', 'Nej', ''),
    row('2026-09-29', 'Note', '', '', '', '', '', '', '', '', '', '', '', 'Tænder'),
  ].join('\r\n');
  const p = B.planImport(B.parseCSV(csv), [], NOW);
  ok('ingen fejl', !p.error && !p.warnings.length, JSON.stringify(p.warnings));
  ok('1 lur og 1 nat', p.counts.naps === 1 && p.counts.nights === 1);
  const n = p.sessions.find(s => s.type === 'night');
  ok('opvågninger knyttet til natten', n.wakings.length === 2 && n.wakings[0].feed === true && n.wakings[1].feed === false);
  ok('dagsnoter fra begge dage', p.notes['2026-09-28'] === 'God dag' && p.notes['2026-09-29'] === 'Tænder');
  ok('periode', p.from === '2026-09-28' && p.to === '2026-09-29');
  ok('dagen følger startdatoen', p.sessions.every(s => s.dayKey === (s.type === 'nap' ? '2026-09-28' : '2026-09-28')));
}

console.log('Plan: tidligere format (Opvågningstider)');
{
  const old = ['"Dato";"Type";"Start";"Slut";"Varighed (min)";"Søvn (min)";"Opvågninger";"Opvågninger (min)";"Heraf med amning";"Tid mellem amninger (min)";"Opvågningstider";"Vågen før (min)";"Dagsnote"',
    row('2026-09-28', 'Nattesøvn', '2026-09-28 19:55', '2026-09-29 06:55', 660, 600, 3, 55, 2, 145, '22:40-23:00 (amning), 00:10-00:15, 01:05-01:30 (amning)', 145, 'Første nat')].join('\r\n');
  const p = B.planImport(B.parseCSV(old), [], NOW);
  const n = p.sessions[0];
  ok('tre opvågninger fra tekstkolonnen', n.wakings.length === 3, JSON.stringify(n.wakings));
  ok('tider efter midnat lægges på næste dag', n.wakings[1].start === at(2026, 9, 29, 0, 10) && n.wakings[2].end === at(2026, 9, 29, 1, 30));
  ok('amning genkendt', n.wakings.filter(w => w.feed).length === 2);
  ok('note med', p.notes['2026-09-28'] === 'Første nat');
}

console.log('Plan: dubletter, overlap og mangler');
{
  const csv = [HEAD,
    row('2026-09-28', 'Lur', '2026-09-28 10:00', '2026-09-28 11:00'),
    row('2026-09-28', 'Lur', '2026-09-28 13:00', '2026-09-28 14:00'),
    row('2026-09-28', 'Lur', '2026-09-28 15:00', '2026-09-28 14:00'),
    row('2026-09-28', 'Lur', 'engang', ''),
    row('2026-09-28', 'Opvågning', '2026-09-28 12:00', '2026-09-28 12:10'),
    row('2026-09-28', 'Lur', '2026-09-28 16:00', ''),
  ].join('\n');
  const existing = [{ type: 'nap', start: at(2026, 9, 28, 10, 1), end: at(2026, 9, 28, 11) }, { type: 'nap', start: at(2026, 9, 28, 13, 30), end: at(2026, 9, 28, 14, 30) }];
  const p = B.planImport(B.parseCSV(csv), existing, NOW);
  ok('dublet springes over', p.dup === 1);
  ok('overlap springes over med advarsel', p.warnings.some(w => /overlapper/.test(w)));
  ok('slut før start afvises', p.warnings.some(w => /slut ligger før start/.test(w)));
  ok('ukendt tidspunkt afvises', p.warnings.some(w => /ukendt tidspunkt "engang"/.test(w)));
  ok('opvågning uden nat afvises', p.warnings.some(w => /uden en nat/.test(w)));
  ok('gammel søvn uden slut springes over', p.warnings.some(w => /intet sluttidspunkt/.test(w)));
  ok('intet at indlæse', p.sessions.length === 0, JSON.stringify(p.sessions));
  ok('forkert fil giver klar fejl', /ligner ikke en sikkerhedskopi/.test(B.planImport(B.parseCSV('Navn;Alder\nVincent;0\n'), [], NOW).error || ''));
  const s2 = [HEAD, row('2026-09-30', 'Nattesøvn', '2026-09-29 19:00', '2026-09-30 07:00'), row('2026-09-30', 'Opvågning', '2026-09-30 02:00', '2026-09-30 02:10', '', '', '', '', '', '', '', '', '', '')].join('\n');
  const q = B.planImport(B.parseCSV(s2), [], NOW);
  ok('opvågning uden "Hører til nat" findes via tidspunkt', q.sessions[0].wakings.length === 1);
  const s3 = [HEAD, row('2026-09-30', 'Nattesøvn', '2026-09-30 05:00', '')].join('\n');
  ok('igangværende søvn inden for et døgn bevares', B.planImport(B.parseCSV(s3), [], NOW).sessions[0].end === null);
  void H;
}


console.log('Noter der allerede findes');
{
  const csv = [HEAD, row('2026-09-28', 'Note', '', '', '', '', '', '', '', '', '', '', '', 'Tænder'), row('2026-09-29', 'Note', '', '', '', '', '', '', '', '', '', '', '', 'Ny note')].join('\n');
  const p = B.planImport(B.parseCSV(csv), [], NOW, { '2026-09-28': 'Tænder\n\nEkstra', '2026-09-29': 'Noget andet' });
  ok('eksisterende note springes over', !('2026-09-28' in p.notes));
  ok('ny note på dag med anden note bevares', p.notes['2026-09-29'] === 'Ny note');
  ok('tæller kun nye noter', p.counts.notes === 1);
}
// ---------- Klokkeslæt, der findes to gange (25. okt. 2026 kl. 02–03), gendannes præcist via tidszonen
{
  console.log('Tidszone ved klokkeslæt, der findes to gange');
  const first = new Date(2026, 9, 25, 2, 36).getTime(); // første gang (sommertid, +02:00)
  const second = first + 3600000;                       // anden gang (vintertid, +01:00)
  ok('"02:36 +02:00" er første gang', B.parseDT('2026-10-25 02:36 +02:00') === first);
  ok('"02:36 +01:00" er anden gang', B.parseDT('2026-10-25 02:36 +01:00') === second);
  ok('uden tidszone læses som før (gamle sikkerhedskopier)', B.parseDT('2026-10-25 02:36') === new Date(2026, 9, 25, 2, 36).getTime());
  ok('almindelige tider uændrede', B.parseDT('2026-10-12 19:30') === new Date(2026, 9, 12, 19, 30).getTime());
}

console.log(`\n${pass} OK, ${fail} FEJL`);
process.exit(fail ? 1 : 0);
