// Funktionstests: Indsigt, statistik, rapport og forslag. Fælles opsætning som i de øvrige features-*.test.js.
// Tests af: Dage med tre afsnit, foldbare grupper, opvågninger rettet enkeltvis, hjulvælger,
// amningsstatistik, valg af rapportindhold, CSV med opvågninger som rækker, enhedsliste og skift af kode.
const {useFixedClock,fs,makeFB,B,js,html,device,sleep,openAll,ST,H,M,key,hhmm,ok,reset,family,put,setSettings,flush,until,sess,done}=require('./harness');
useFixedClock(); // fast dato: testene giver samme resultat uanset kørselsdag

const $ = (D, sel) => D.d.querySelector(sel), $$ = (D, sel) => [...D.d.querySelectorAll(sel)];
const tx = el => el ? el.textContent.replace(/\s+/g, ' ').replace(/\u00a0/g, ' ').trim() : '';
const csvOf = async A => { A.click('[data-act="dlCsv"]'); await sleep(40); return A.read(A.getCap()); };
const repOf = async A => { A.click('[data-act="dlHtml"]'); await sleep(40); return A.read(A.getCap()); };
// Klokkeslæt på dagen, der starter ved base (lokal midnat): wallAt(T, 20, 58) = kl. 20:58 den dag – også på dage
// med 23 eller 25 timer (skift mellem sommer- og vintertid), hvor "midnat + 20 timer" ikke er kl. 20.
const wallAt = (base, h, m = 0) => { const d = new Date(base); d.setHours(0, 0, 0, 0); return d.setHours(0, Math.round(h * 60) + m, 0, 0); };
(async () => {
 const now = Date.now();
 // Fast nat fra i går 19:55 med 3 opvågninger (2 amninger) + 3 lure i går
 // Testene køres, som om klokken er 13:00 i dag, så de ikke afhænger af, hvornår de køres (fx lige efter midnat).
// Uret flyttes ens for testen og for appen i hver telefon.
const __realNow = Date.now.bind(Date), __noon = new Date(); __noon.setHours(13, 0, 0, 0);
const __off = __noon.getTime() - __realNow();
Date.now = () => __realNow() + __off;
// "+ Tilføj lur" ligger i gruppen "Dagen", som er foldet sammen om natten: fold den ud først, som en bruger.
function addNapOf(X) { if (!X.d.querySelector('[data-act="addNap"]')) X.click('.grp-h[data-v$=":day"]'); X.click('[data-act="addNap"]'); }
async function scenario(name) {
  reset(); const f = await family(name || 'Vincent'); const b = new Date(); b.setHours(0,0,0,0); const y = b.getTime() - 24*H;
  // Nattetid lægges omkring "nu", så testen virker uanset hvornår på døgnet den køres.
  setSettings(f.code, { nightFrom: hhmm(Date.now() - 8*H), nightTo: hhmm(Date.now() + 3*H) });
  put(f.code, 'l1', 'nap', y + 8.5*H, y + 10.5*H, []); put(f.code, 'l2', 'nap', y + 12.83*H, y + 14.17*H, []); put(f.code, 'l3', 'nap', y + 16.92*H, y + 17.5*H, []);
  put(f.code, 'nt', 'night', y + 19.92*H, null, [{ start: y + 22.67*H, end: y + 23*H, feed: true }, { start: y + 24.17*H, end: y + 24.25*H, feed: false }, { start: y + 25.08*H, end: y + 25.5*H, feed: true }]);
  await flush(); f.A.click('.tabs [data-v="now"]'); await sleep(10); return { ...f, y, b: b.getTime() };
 }

 console.log('F. Amningsstatistik');
 { reset(); const { A, code } = await family(); const b = new Date(); b.setHours(0,0,0,0);
   for (let i = 1; i <= 5; i++) { const d0 = b.getTime() - i*24*H; put(code, 'a'+i, 'nap', d0+10*H, d0+11*H, []);
     put(code, 'n'+i, 'night', d0+19*H, d0+31*H, [{ start: d0+23*H, end: d0+23*H+20*M, feed: true }, { start: d0+26*H, end: d0+26*H+20*M, feed: true }, ...(i === 2 ? [{ start: d0+29*H, end: d0+29*H+10*M, feed: true }] : [])]); }
   await flush(); A.click('.tabs [data-v="insights"]'); A.click('[data-act="period"][data-v="7"]'); await sleep(20); openAll(A); await sleep(5);
   const tiles = Object.fromEntries($$(A, '.stat').map(x => [tx(x.querySelector('.l')), tx(x.querySelector('.v'))]));
   ok('"Amninger i alt" og "Længste tid mellem amninger" er fjernet fra kortene', !('Amninger i alt' in tiles) && !('Længste tid mellem amninger' in tiles));
   ok('Nat har de tre amningstal', ['Amninger pr. nat', 'Typisk tid mellem amninger', 'Første amning efter puttetid'].every(l => l in tiles), Object.keys(tiles).join(' | '));
   ok('første amning efter puttetid = 4 t', tiles['Første amning efter puttetid'] === '4 t', tiles['Første amning efter puttetid']);
   A.click('[data-act="metric"][data-v="feeds"]'); await sleep(10);
   ok('detaljearket: én række pr. nat, nyeste øverst', $$(A, '#sheet .mrow .mv').map(tx).join('|') === '2|3|2|2|2', $$(A, '#sheet .mrow .mv').map(tx).join('|'));
   ok('detaljearket: nætter hedder "Natten til …"', tx(A.d.querySelector('#sheet .mrow .ml')).startsWith('Natten til'));
   A.click('[data-act="edClose"]'); await sleep(5);

   console.log('G. Rapport og CSV med valgbart indhold');
   let csv = await csvOf(A); const rows = csv.replace(/^\ufeff/, '').split('\r\n'); const hdr = rows[0];
   ok('CSV: opvågninger som egne rækker', rows.filter(r => r.includes(';"Amning";')).length === 11, rows.filter(r => r.includes('"Amning"')).length);
   ok('CSV: kolonner for amning og nat', hdr.includes('Tid siden forrige amning (min)') && hdr.includes('Hører til nat'));
   ok('CSV: tid siden forrige amning = 180', rows.some(r => r.includes(';"Amning";') && r.includes(';"180";')));
   let rep = await repOf(A);
   ok('rapport: amningsopsummering pr. nat', rep.includes('3 amninger · typisk hver 3 t'), (rep.match(/[0-9] amninger[^<]*/) || [''])[0]);
   ok('rapport: uge-tabellen har amninger, opvågninger og længste stræk', ['Amnin-<br>ger', 'Opvåg-<br>ninger', 'Længste<br>stræk'].every(l => (rep.split('class="wtab"')[1] || '').split('</table>')[0].includes(l)));
   A.click('[data-act="rpOpt"][data-v="feeds"]'); await sleep(5);
   ok('knappen Amning slås fra', !$(A, '[data-act="rpOpt"][data-v="feeds"]').classList.contains('on'));
   rep = await repOf(A); csv = await csvOf(A);
   ok('rapport uden amning', !rep.includes('Amning om natten') && !rep.includes('>Amning<'));
   ok('CSV uden amningsrækker og -kolonner', !csv.includes('"Amning"') && !csv.includes('Tid siden forrige amning'));
   A.click('[data-act="rpOpt"][data-v="night"]'); await sleep(5);
   ok('uden nattesøvn er Opvågninger og Amning låst', $(A, '[data-act="rpOpt"][data-v="wakings"]').disabled && $(A, '[data-act="rpOpt"][data-v="feeds"]').disabled);
   rep = await repOf(A); csv = await csvOf(A);
   ok('rapport uden nat', !rep.includes('Natten til') && rep.includes('>Lur<'));
   ok('CSV uden nat', !csv.includes('"Nattesøvn"') && csv.includes('"Lur"'));
   A.click('[data-act="rpOpt"][data-v="night"]'); A.click('[data-act="rpOpt"][data-v="naps"]'); A.click('[data-act="rpOpt"][data-v="band"]'); await sleep(5);
   rep = await repOf(A);
   ok('rapport uden lure og tidslinje', !rep.includes('<rect class="p"') && !rep.includes('class="page land"') && !rep.includes('>Lure</span>') && rep.includes('Nætterne i detaljer'));
   ok('valget huskes', JSON.parse(A.w.localStorage.getItem('babysovn:report')).naps === false); }

 console.log('L. Korte opvågninger og amning tæller som søvn');
 { reset(); const { A, code } = await family(); const b = new Date(); b.setHours(0,0,0,0); const Y = b.getTime() - 24*H, Z = wallAt(Y, -24, 0);
   // Nat Z 19:00 → Y 07:00: kort opvågning 10 min, amning 25 min, lang opvågning 40 min
   put(code, 'nz', 'night', Z + 19*H, wallAt(Y, 7, 0), [{ start: Z + 22*H, end: Z + 22*H + 10*M }, { start: Z + 25*H, end: Z + 25*H + 25*M, feed: true }, { start: Z + 28*H, end: Z + 28*H + 40*M }]);
   put(code, 'ny', 'night', wallAt(Y, 19, 0), wallAt(Y, 31, 0), []); put(code, 'py', 'nap', wallAt(Y, 10, 0), wallAt(Y, 11, 0), []); put(code, 'pz', 'night', Z - 5*H, Z + 7*H, []);
   await flush();
   const dayTiles = async k => { A.click('.tabs [data-v="days"]'); await sleep(5); A.click('[data-act="openDay"][data-k="' + k + '"]'); await sleep(10);
     return Object.fromEntries($$(A, '#view .stat').map(x => [tx(x.querySelector('.l')), tx(x.querySelector('.v'))])); };
   let t = await dayTiles(key(Y));
   // 00–07 = 7 t; lang opvågning 40 min trækkes fra (ligger 04:00–04:40 på Y); + lur 1 t + nat fra 19 = 5 t
   ok('kun den lange opvågning trækkes fra søvnen', t['Søvn i døgnet'] === '12 t 20 min', JSON.stringify(t));
   ok('vågentid fra 00–24 tæller kun den lange opvågning (24 t − 12 t 20 min søvn = 11 t 40 min)', t['Søvn i døgnet'] === '12 t 20 min', JSON.stringify(t));
   ok('forklaring vises under tallene', A.text().includes('Korte opvågninger på op til 15 min og amning om natten tæller som søvn.'));
   ok('tidslinje: amning som tynd streg, lang opvågning som hul', A.d.querySelectorAll('#view .barbox rect.b-tick-f').length === 1 && A.d.querySelectorAll('#view .barbox rect.b-wk').length === 1);
   A.click('.tabs [data-v="settings"]'); await sleep(5);
   const sel = A.d.getElementById('setMicro'); sel.value = '0'; sel.dispatchEvent(new A.w.Event('change', { bubbles: true }));
   const cb = A.d.getElementById('setFeedSleep'); cb.checked = false; cb.dispatchEvent(new A.w.Event('change', { bubbles: true })); await sleep(40);
   ok('indstillingerne gemmes for familien', ST.docs.get('families/' + code).settings.microWake === 0 && ST.docs.get('families/' + code).settings.feedAsSleep === false);
   t = await dayTiles(key(Y));
   ok('uden reglen trækkes alle opvågninger fra (også amningen på 25 min)', t['Søvn i døgnet'] === '11 t 55 min', JSON.stringify(t));
   t = await dayTiles(key(Z));
   ok('dagen før: med reglen slået fra tæller den korte opvågning som vågen (11 t 50 min søvn)', t['Søvn i døgnet'] === '11 t 50 min', JSON.stringify(t));
   A.click('.tabs [data-v="settings"]'); await sleep(5);
   const sel2 = A.d.getElementById('setMicro'); sel2.value = '15'; sel2.dispatchEvent(new A.w.Event('change', { bubbles: true }));
   const cb2 = A.d.getElementById('setFeedSleep'); cb2.checked = true; cb2.dispatchEvent(new A.w.Event('change', { bubbles: true })); await sleep(40);
   t = await dayTiles(key(Z));
   ok('dagen før: med reglen tæller kun den lange opvågning ikke (12 t søvn)', t['Søvn i døgnet'] === '12 t', JSON.stringify(t));
   ok('antal opvågninger er uændret (3)', A.text().includes('3 opvågninger · 1 amning'), A.text().slice(0, 400));
   A.click('.tabs [data-v="insights"]'); A.click('[data-act="period"][data-v="custom"]'); await sleep(5);
   const f = A.d.getElementById('rpFrom'); f.value = key(Z); f.dispatchEvent(new A.w.Event('change', { bubbles: true })); await sleep(10);
   const csv = await csvOf(A); const rows = csv.split('\r\n');
   ok('CSV: kolonnen "Tæller som søvn"', rows[0].includes('Tæller som søvn') && rows.filter(r => r.includes(';"Ja";')).length === 2 && rows.filter(r => r.includes(';"Nej";')).length === 1, rows.filter(r => /Opvågning|Amning/.test(r)).join(' | '));
   const rep = await repOf(A); ok('rapport forklarer reglen', rep.includes('tæller som søvn.')); }

 console.log('X. Ny Indsigt: overblik, anbefaling efter alder og detaljeark');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime();
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00' });
   for (let i = 0; i <= 28; i++) { const d0 = T - i*24*H, more = i <= 13 ? 20*M : 0; // nætterne i de seneste 14 dage er 20 min længere
     put(code, 'n'+i, 'night', d0 - 4.5*H, d0 + 6.5*H + more, []); put(code, 'p'+i, 'nap', d0 + 9*H, d0 + 10.5*H, []); put(code, 'q'+i, 'nap', d0 + 13.5*H, d0 + 14.5*H, []); }
   await flush(); A.click('.tabs [data-v="insights"]'); A.click('[data-act="period"][data-v="14"]'); await sleep(20);
   const ov = $$(A, '.mcard').slice(0, 4).map(x => tx(x.querySelector('.l')));
   ok('overblik: de fire tal med navne for perioden', ov.join(',') === 'Søvn pr. døgn,Nattesøvn pr. nat,Lur-søvn pr. dag,Vågentid om dagen', ov.join(','));
   const night = A.d.querySelector('.mcard[data-v="night"]');
   ok('udvikling ift. perioden før: ▲ 20 min nattesøvn', tx(night).includes('▲ 20 min'), tx(night));
   ok('uden fødselsdato: henvisning til Indstillinger', tx(A.d.querySelector('.mcard[data-v="sleep"]')).includes('Angiv fødselsdato'));
   const bd = m => { const d = new Date(T); d.setMonth(d.getMonth() - m); return key(d.getTime()); };
   setSettings(code, { birthDate: bd(6) }); await flush(); A.click('.tabs [data-v="insights"]'); await sleep(10);
   ok('6 mdr.: anbefalet 12–16 t', tx(A.d.querySelector('.mcard[data-v="sleep"]')).includes('anbefalet 12–16 t (4–12 mdr.)') && !!A.d.querySelector('.advice u'));
   setSettings(code, { birthDate: bd(2) }); await flush(); A.click('.tabs [data-v="insights"]'); await sleep(10);
   ok('2 mdr.: ingen anbefaling', tx(A.d.querySelector('.mcard[data-v="sleep"]')).includes('Ingen anbefaling for under 4 mdr.'));
   setSettings(code, { birthDate: bd(18) }); await flush(); A.click('.tabs [data-v="insights"]'); await sleep(10);
   ok('18 mdr.: anbefalet 11–14 t', tx(A.d.querySelector('.mcard[data-v="sleep"]')).includes('anbefalet 11–14 t (1–2 år)'));
   A.click('.mcard[data-v="dayAwake"]'); await sleep(10);
   ok('detaljearket: 14 dage med vågentid om dagen', $$(A, '#sheet .mrow').length === 14 && A.sheet().includes('Vågentid om dagen'), $$(A, '#sheet .mrow').length);
   ok('detaljearket: 06:50–19:30 minus 2 t 30 min lur = 10 t 10 min (den ældste dag vågnede kl. 06:30: 10 t 30 min)', $$(A, '#sheet .mrow .mv').slice(0, 13).every(x => tx(x) === '10 t 10 min') && tx($$(A, '#sheet .mrow .mv')[13]) === '10 t 30 min', $$(A, '#sheet .mrow .mv').map(tx).slice(0, 3).join(','));
   A.click('#sheet .mrow'); await sleep(10);
   ok('tryk på en række åbner dagen', A.d.getElementById('sheet').hidden && A.text().includes('Natten til'));
   for (const gk of ['g:i-rytme']) { A.click('.tabs [data-v="insights"]'); await sleep(5); A.click(`[data-act="fold"][data-v="${gk}"]`); await sleep(5); }
   ok('rytme: puttetid med spænd', tx(A.d.querySelector('.mcard[data-v="bed"]')).includes('19:30') && tx(A.d.querySelector('.mcard[data-v="bed"]')).includes('± 0 min'), tx(A.d.querySelector('.mcard[data-v="bed"]')));
   ok('Søvnbånd og diagrammet over lurene er væk', !A.text().includes('Søvnbånd') && !A.d.querySelector('.hist'));
   A.click('.tabs [data-v="days"]'); await sleep(10);
   ok('Dage: ingen tal i højre side', !A.d.querySelector('.dayrow .ds'));
   A.click('.tabs [data-v="now"]'); await sleep(5); A.click('.tilesnow .tilebtn'); await sleep(5);
   A.click('#sheet [data-act="metric"][data-v="sleep"]'); await sleep(10);
   ok('"Tal lige nu" › åbner detaljearket for de seneste 14 dage', A.sheet().includes('Søvn pr. døgn') && $$(A, '#sheet .mrow').length === 14);
   A.click('[data-act="edClose"]'); }

 console.log('AH. Forslag til lur og puttetid i appen');
 { reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now + 5*H), nightTo: hhmm(now - 6*H) });
   put(code, 'n0', 'night', now - 17*H, now - 7*H, []); put(code, 'a', 'nap', now - 5*H, now - 3*H - 45*M, []);
   await flush(); A.click('.tabs [data-v="now"]'); await sleep(20);
   const tilesBefore = $$(A, '.tilesnow .tilebtn .l').map(tx).join('|');
   const line = A.d.querySelector('.fcline');
   ok('linjen under cirklen viser næste lur og puttetid', !!line && /Næste lur ca\. kl\. \d\d:\d\d/.test(tx(line)) && /puttetid ca\. kl\. \d\d:\d\d/.test(tx(line)), line && tx(line));
   ok('den gamle "typisk ca."-linje vises ikke samtidig', !/typisk ca\./.test(tx(A.d.querySelector('.view') || A.d.body)));
   A.click('.fcline'); await sleep(10);
   ok('tryk åbner "Hvorfor?" med overskrift, konklusion, plan, "Derfor" og kontrol', !!A.d.querySelector('#sheet .fc-title') && /^\d lure? i dag|^Ingen flere lure/.test(tx(A.d.querySelector('#sheet .fc-sum'))) && A.sheet().includes('Putning') && A.sheet().includes('Derfor') && A.sheet().includes('typisk') && (A.sheet().includes('Ramt de seneste 14 dage') || A.sheet().includes('nok dage at måle på')));
   ok('"Derfor" viser det valgte antal lure (✓), de fravalgte (–) og puttetiden (⇢)', $$(A, '#sheet .fcwhy').length >= 3 && tx($$(A, '#sheet .fcwhy')[0]).startsWith('✓') && !!A.d.querySelector('#sheet .fcwhy.no') && tx($$(A, '#sheet .fcwhy').slice(-1)[0]).includes('Puttetid'));
   ok('"Hvorfor?" viser dagens bånd med forudsigelse og en tydelig nu-markering', !!A.d.querySelector('#sheet svg.fcbar .fc-plan-night') && tx(A.d.querySelector('#sheet .fcnow-lbl')).startsWith('Nu ') && !!A.d.querySelector('#sheet .fcnow'));
   const wins = $$(A, '#sheet .fcgap').map(tx);
   ok('planen har skinnen: "Op for dagen" og vågenvinduet på skinnen før hver lur og før putning (stiplet fra nu)', A.sheet().includes('Op for dagen') && wins.length >= 2 && wins.every(w => w.startsWith('vågen ')) && !!A.d.querySelector('#sheet .fcgap.fut') && !!A.d.querySelector('#sheet .fcnowtag'), wins.join(' | '));
   const html = A.d.getElementById('sheet').innerHTML;
   ok('"Derfor" og kontrollen står under planen', html.indexOf('fcwhy') > html.indexOf('fcgap') && html.indexOf('Rammerne ændres') > html.indexOf('fcwhy'));
   A.click('[data-act="edClose"]'); await sleep(5);
   ok('felterne under cirklen er uændrede', $$(A, '.tilesnow .tilebtn .l').map(tx).join('|') === tilesBefore, tilesBefore);
   A.click('.tabs [data-v="settings"]'); await sleep(10);
   ok('Indstillinger har kortet Dagsrytme med standardværdier (sidste vindue 3–4¼ t)', A.text().includes('Dagsrytme') && A.d.getElementById('setMinLast').value === '180' && A.d.getElementById('setMaxLast').value === '255' && A.d.getElementById('setBedT').value === '19:30' && !A.d.getElementById('setWakeT'));
   const bt = A.d.getElementById('setBedT'); bt.value = '19:15'; bt.dispatchEvent(new A.w.Event('change', { bubbles: true })); await sleep(30);
   ok('ændret tilsigtet putning gemmes for familien', ST.docs.get(`families/${code}`).settings.bedTarget === '19:15'); }

 console.log('AN. Rapporten viser, hvilke opvågninger der hænger sammen');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime(), Y = wallAt(T, -24, 0);
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00', mergeWake: 5 });
   put(code, 'n', 'night', wallAt(Y, 19.5, 0), wallAt(T, 6.5, 0), [{ start: wallAt(T, 1.75, 0), end: wallAt(T, 1.75, 10), feed: true }, { start: wallAt(T, 1.75, 10), end: wallAt(T, 2.5, 4) }, { start: wallAt(T, 3, 5), end: wallAt(T, 3, 6) }, { start: wallAt(T, 3, 9), end: wallAt(T, 3, 12) }]);
   await flush(); A.click('.tabs [data-v="insights"]'); await sleep(10); A.click('[data-act="reportSheet"]'); await sleep(10); A.click('[data-act="dlHtml"]'); await sleep(40);
   const rep = await A.read(A.getCap()), cls = [...rep.matchAll(/<div class="ev ([ftw]( j)?)"><span>(\d\d:\d\d)/g)].map(m => `${m[3]} ${m[1]}`);
   const at = t0 => cls.find(x => x.startsWith(t0)) || '';
   ok('amning 01:45 og opvågning 01:55 hænger sammen (samme opvågning)', !at('01:45').includes(' j') && at('01:55').includes(' j'), cls.join(' | '));
   ok('03:05 er en ny opvågning (mellemrum), 03:09 hænger sammen med den (3 min søvn imellem)', !at('03:05').includes(' j') && at('03:09').includes(' j'), cls.join(' | '));
   ok('rapporten har ingen tom række for dagen i dag', !rep.includes(`>${['Søn','Man','Tir','Ons','Tor','Fre','Lør'][new Date().getDay()]} ${new Date().getDate()}/${new Date().getMonth() + 1}</td><td>–`));
   ok('rapporten har mellemrum mellem selvstændige opvågninger og op for dagen til sidst', rep.includes('margin-top:4px') && rep.includes('.ev.j{margin-top:0}') && rep.includes('<b>Op for dagen</b>')); }

 console.log('AO. Opvågninger, der faldt selv til ro og var korte: lyseblå og tæller ikke som opvågning');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime(), Y = wallAt(T, -24, 0);
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00', mergeWake: 5 });
   put(code, 'n', 'night', wallAt(Y, 19, 30), wallAt(T, 6, 30), [{ start: wallAt(Y, 21, 0), end: wallAt(Y, 21, 4), self: true }, { start: wallAt(Y, 22, 0), end: wallAt(Y, 22, 10) }, { start: wallAt(T, 2, 0), end: wallAt(T, 2, 3), self: true }]); await flush();
   A.click('.tabs [data-v="settings"]'); await sleep(10);
   ok('Indstillinger: "Selv til ro tæller ikke" med standard 5 min', A.d.getElementById('setSelfQ') && A.d.getElementById('setSelfQ').value === '5');
   A.click('.tabs [data-v="days"]'); await sleep(10); A.click(`[data-act="openDay"][data-k="${key(Y)}"]`); await sleep(10);
   const fold = () => tx($$(A, '.foldline').find(f => /opvågning/.test(tx(f))) || null);
   ok('stille opvågning er lyseblå i dagens bånd', $$(A, 'rect.b-tick-s').length >= 1, $$(A, 'rect.b-tick-s').length);
   ok('kun den almindelige opvågning tæller: "1 opvågning"', /^1 opvågning\b/.test(fold()), fold());
   ok('forklaringen har "Selv til ro"', A.text().includes('Selv til ro'));
   if (!$$(A, '.wrow').length) { const f = $$(A, '.foldline').find(x => /opvågning/.test(tx(x))); if (f) { f.click(); await sleep(10); } }
   ok('listen: de to stille opvågninger er lyseblå, den almindelige ikke', $$(A, '.wrow.s').length === 2 && $$(A, '.wrow').length === 3, $$(A, '.wrow').map(r => r.className).join(' | '));
   A.click('.tabs [data-v="insights"]'); await sleep(10); A.click('[data-act="dlHtml"]'); await sleep(40); const rep = await A.read(A.getCap());
   ok('rapporten: lyseblå rækker og reglen nævnt', (rep.match(/class="ev s/g) || []).length === 2 && rep.includes('vises lyseblå og tæller ikke som opvågning'));
   A.click('.tabs [data-v="settings"]'); await sleep(10); { const sel = A.d.getElementById('setSelfQ'); sel.value = '0'; sel.dispatchEvent(new A.w.Event('change', { bubbles: true })); } await sleep(60);
   A.click('.tabs [data-v="days"]'); await sleep(10); A.click(`[data-act="openDay"][data-k="${key(Y)}"]`); await sleep(10);
   if (!$$(A, '.wrow').length) { const f = $$(A, '.foldline').find(x => /opvågning/.test(tx(x))); if (f) { f.click(); await sleep(10); } }
   ok('"Fra": alle tre tæller igen, og intet er lyseblå (heller ikke i listen)', /^3 opvågninger\b/.test(fold()) && !$$(A, 'rect.b-tick-s').length && !$$(A, '.wrow.s').length, fold()); }
 console.log('AR. Forslag: samlet vågentid indtil nu, forventet for hele dagen og typisk');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime();
   const dur = t => { const m = /(?:(\d+) t)?\s*(?:(\d+) min)?/.exec(t); return ((+m[1] || 0) * 60 + (+m[2] || 0)); };
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00' });
   // 6 hele dage: op 07:00, lur 12:00–14:00, putning 19:30 → vågen 12 t 30 min − 2 t = 10 t 30 min
   for (let i = 6; i >= 1; i--) { const D = wallAt(T, -24 * i); put(code, 'n' + i, 'night', wallAt(D, -4.5), wallAt(D, 7), []); put(code, 'a' + i, 'nap', wallAt(D, 12), wallAt(D, 14), []); }
   put(code, 'n0', 'night', wallAt(T, -4.5), wallAt(T, 7), []);
   // I dag: lur 09:30–11:00 med 20 min vågen midt i (over grænsen på 15 min) → 70 min søvn. Klokken er 13:00.
   put(code, 'a0', 'nap', wallAt(T, 9.5), wallAt(T, 11), [{ start: wallAt(T, 10), end: wallAt(T, 10, 20) }]);
   await flush(); A.click('.tabs [data-v="now"]'); await sleep(20); A.click('.fcline'); await sleep(10);
   const cells = $$(A, '#sheet .fcawake > div').map(tx);
   ok('to felter: "Vågen indtil nu" og "Vågen i dag i alt"', cells.length === 2 && cells[0].startsWith('Vågen indtil nu') && cells[1].startsWith('Vågen i dag i alt') && cells[1].includes('forventet til putning'), cells.join(' | '));
   ok('indtil nu: 07:00–13:00 minus 70 min lur-søvn = 4 t 50 min', tx($$(A, '#sheet .fca-v')[0]) === '4 t 50 min', tx($$(A, '#sheet .fca-v')[0]));
   const gaps = $$(A, '#sheet .fcgap .fcgl b').map(x => dur(tx(x))), total = dur(tx($$(A, '#sheet .fca-v')[1]));
   ok('i alt = vågenvinduerne på skinnen + de 20 min vågen i luren', total === gaps.reduce((a, x) => a + x, 0) + 20, `${total} vs ${gaps.join('+')}+20`);
   ok('typisk 10 t 30 min de seneste 14 dage, med forskel til i dag', tx(A.d.querySelector('#sheet .fca-typ')).startsWith('Typisk 10 t 30 min de seneste 14 dage · i dag ') && /(mere|mindre) end typisk|som typisk/.test(tx(A.d.querySelector('#sheet .fca-typ'))), tx(A.d.querySelector('#sheet .fca-typ')));
   const html = A.d.getElementById('sheet').innerHTML;
   ok('vågentiden står lige under konklusionen og over planen', html.indexOf('fcawake') > html.indexOf('fc-sum') && html.indexOf('fcawake') < html.indexOf('fcplan'));
   // Lur i gang: indtil nu tæller ikke luren; i alt trækker resten af luren fra
   put(code, 'a1x', 'nap', wallAt(T, 12, 30), null, []); await flush(); A.click('[data-act="edClose"]'); await sleep(5); A.click('.fcline'); await sleep(10);
   ok('lur i gang siden 12:30: indtil nu = 07:00–12:30 minus 70 min = 4 t 20 min', tx($$(A, '#sheet .fca-v')[0]) === '4 t 20 min', tx($$(A, '#sheet .fca-v')[0]));
   const gaps2 = $$(A, '#sheet .fcgap .fcgl b').map(x => dur(tx(x))), total2 = dur(tx($$(A, '#sheet .fca-v')[1]));
   ok('lur i gang: i alt = vågenvinduerne + 20 min', total2 === gaps2.reduce((a, x) => a + x, 0) + 20, `${total2} vs ${gaps2.join('+')}+20`);
   A.click('[data-act="edClose"]'); }
 console.log('AS. Tilsigtet vågentid: indstilling og forslag');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime();
   const dur = t => { const m = /(?:(\d+) t)?\s*(?:(\d+) min)?/.exec(t); return ((+m[1] || 0) * 60 + (+m[2] || 0)); };
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00' });
   for (let i = 6; i >= 1; i--) { const D = wallAt(T, -24 * i); put(code, 'n' + i, 'night', wallAt(D, -4.5), wallAt(D, 7), []); put(code, 'a' + i, 'nap', wallAt(D, 12), wallAt(D, 14), []); }
   put(code, 'n0', 'night', wallAt(T, -4.5), wallAt(T, 7), []); put(code, 'a0', 'nap', wallAt(T, 9.5), wallAt(T, 11), []);
   await flush(); A.click('.tabs [data-v="settings"]'); await sleep(10);
   const sel = A.d.getElementById('setAwakeT');
   ok('Dagsrytme har "Tilsigtet vågentid", standard Fra, med typisk som hjælpetekst', sel && sel.value === '0' && sel.closest('.srow').textContent.includes('typisk 10 t 30 min'), sel && sel.closest('.srow').textContent);
   ok('valg fra 8 t til 13 t i trin på 15 min', sel.options.length === 1 + 21 && sel.options[1].textContent === '8 t' && sel.options[sel.options.length - 1].textContent === '13 t');
   A.click('.tabs [data-v="now"]'); await sleep(10); A.click('.fcline'); await sleep(10);
   ok('uden mål: "forventet til putning" og ingen mål-linjer i Derfor', A.sheet().includes('forventet til putning') && !A.sheet().includes('mål ') && A.sheet().includes('Rammerne ændres'));
   const bedOff = A.d.querySelector('#sheet .fc-sum').textContent;
   A.click('[data-act="edClose"]'); await sleep(5); A.click('.tabs [data-v="settings"]'); await sleep(10);
   const setGoal = async v => { if (A.d.querySelector('[data-act="edClose"]')) { A.click('[data-act="edClose"]'); await sleep(5); } A.click('.tabs [data-v="settings"]'); await sleep(10); const e = A.d.getElementById('setAwakeT'); e.value = String(v); e.dispatchEvent(new A.w.Event('change', { bubbles: true })); await sleep(30); A.click('.tabs [data-v="now"]'); await sleep(10); A.click('.fcline'); await sleep(10); };
   await setGoal(630);
   ok('valgt mål (10 t 30 min) gemmes for familien', ST.docs.get(`families/${code}`).settings.awakeTarget === 630, ST.docs.get(`families/${code}`).settings.awakeTarget);
   let total = dur(tx($$(A, '#sheet .fca-v')[1])), why = $$(A, '#sheet .fcwhy').map(tx);
   ok('feltet viser målet: "forventet · mål 10 t 30 min"', tx(A.d.querySelector('#sheet .fca-s')) === 'forventet · mål 10 t 30 min', tx(A.d.querySelector('#sheet .fca-s')));
   ok('vågen i dag i alt rammer målet (10 t 30 min ±5 min)', Math.abs(total - 630) <= 5, total + ' ' + why.join(' | '));
   ok('Derfor: valgt plan med vågen i alt og "(målet)"', why[0].includes('vågen i alt') && why[0].includes('(målet)'), why[0]);
   ok('Derfor: puttetiden er der, hvor målet nås', why.some(w => w.startsWith('⇢Puttetid:') && w.includes('hvor målet nås')), why.join(' | '));
   ok('Derfor: ændrede vinduer nævnes som fordelt på dem, der er tilbage', why.filter(w => w.startsWith('⇢Vågenvinduer')).every(w => /: (forlænget|forkortet) .* fordelt på de vinduer, der er tilbage/.test(w)), why.join(' | '));
   ok('fodnoten nævner målet', A.sheet().includes('Målet og rammerne ændres'));
   let gaps = $$(A, '#sheet .fcgap .fcgl b').map(x => dur(tx(x)));
   ok('vinduerne på skinnen summer til vågen i alt', Math.abs(gaps.reduce((a, x) => a + x, 0) - total) <= 2, `${gaps.join('+')} / ${total}`);
   // 11 t kan ikke nås her: vinduerne er ved loftet (4 t og 4 t 15 min)
   await setGoal(660);
   total = dur(tx($$(A, '#sheet .fca-v')[1])); why = $$(A, '#sheet .fcwhy').map(tx);
   ok('mål 11 t, der ikke kan nås: tættest muligt og forklaret', total < 660 && why[0].includes('tættest muligt inden for rammerne') && why.some(w => w.startsWith('⇢Vågenvinduer: forlænget')) && why.some(w => w.includes('længere vågenvinduer tillader rammerne ikke')), total + ' ' + why.join(' | '));
   ok('puttetiden er rykket senere end uden mål', A.d.querySelector('#sheet .fc-sum').textContent !== bedOff, bedOff);
   gaps = $$(A, '#sheet .fcgap .fcgl b').map(x => dur(tx(x)));
   ok('vinduerne holder rammerne (højst 4 t før en lur, 4 t 15 min før natten)', gaps.slice(1, -1).every(x => x <= 240) && gaps[gaps.length - 1] <= 255, gaps.join('+'));
   A.click('[data-act="edClose"]'); await sleep(5); A.click('.tabs [data-v="settings"]'); await sleep(10);
   const s3 = A.d.getElementById('setAwakeT'); s3.value = '0'; s3.dispatchEvent(new A.w.Event('change', { bubbles: true })); await sleep(30);
   A.click('.tabs [data-v="now"]'); await sleep(10); A.click('.fcline'); await sleep(10);
   ok('sat til Fra igen: forslaget er som før', A.d.querySelector('#sheet .fc-sum').textContent === bedOff && A.sheet().includes('forventet til putning'));
   A.click('[data-act="edClose"]'); }
 done();
})().catch(e => { console.log('EXC', e.stack); process.exit(1); });
