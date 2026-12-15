// Funktionstests: Indstillinger, familie, synkronisering, sikkerhedskopi, tilbage-knap og ark. Fælles opsætning som i de øvrige features-*.test.js.
// Tests af: Dage med tre afsnit, foldbare grupper, opvågninger rettet enkeltvis, hjulvælger,
// amningsstatistik, valg af rapportindhold, CSV med opvågninger som rækker, enhedsliste og skift af kode.
const {invite,useFixedClock,fs,makeFB,B,js,html,device,sleep,openAll,ST,H,M,key,hhmm,ok,reset,family,put,setSettings,flush,until,sess,done}=require('./harness');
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

 console.log('H. Forbundne enheder');
 { reset(); const { A, code } = await family(); const B = device('uB'); await sleep(30); B.d.getElementById('obCode').value = code; B.click('[data-act="join"]'); await sleep(60);
   const fam = ST.docs.get('families/' + code); fam.members.push('uOld'); fam.devices = { ...(fam.devices || {}), uOld: { os: 'iPhone', app: 'browser', lastSeen: Date.now() - 40*24*H } }; ST.docs.set('families/' + code, fam); await flush();
   A.click('.tabs [data-v="settings"]'); await sleep(10); A.click('[data-act="devSheet"]'); await sleep(5);
   const rows = $$(A, '.devrow');
   ok('tre enheder vises', rows.length === 3, rows.map(tx).join(' | '));
   ok('denne enhed er markeret', tx(rows[0]).includes('denne'));
   ok('aktiv partner kan ikke fjernes', rows.filter(r => r.querySelector('[data-act="devRemove"]')).length === 1);
   ok('gammel enhed viser sidst aktiv', rows.some(r => tx(r).includes('iPhone (browser)') && tx(r).includes('sidst aktiv')));
   ok('teksten siger ærligt, at fjern kun fjerner fra listen, og at kodeskift lukker ude', A.sheet().includes('kan fjernes fra listen') && A.sheet().includes('kommer selv tilbage') && A.sheet().includes('Skal en telefon lukkes ude, så skift familiekode'), A.sheet().slice(0, 400));
   A.click('[data-act="devRemove"]'); await sleep(5); A.click('[data-act="devRemove"]'); await sleep(60);
   ok('gammel enhed fjernet', !ST.docs.get('families/' + code).members.includes('uOld') && !(ST.docs.get('families/' + code).devices || {}).uOld);
   ok('beskeden siger "fjernet fra listen"', A.toast() === 'Enheden er fjernet fra listen.', A.toast()); }

 console.log('I. Skift familiekode');
 { const { A, code } = await scenario(); const B = device('uB'); await sleep(30); B.d.getElementById('obCode').value = code; B.click('[data-act="join"]'); await sleep(80);
   const before = [...ST.docs.keys()].filter(p => p.startsWith('families/' + code + '/days/')).length;
   { const f = ST.docs.get('families/' + code); f.plans = { ritual: { steps: ['Bad', 'Bog'], updatedAt: 1 } }; ST.docs.set('families/' + code, f); }
   ST.docs.set('families/' + code + '/history/' + key(Date.now()), { entries: [{ t: Date.now() - 6e4, k: key(Date.now()), by: 'uA', label: 'Lur tilføjet', big: false, before: null }] });
   await flush();
   A.click('.tabs [data-v="settings"]'); A.click('[data-act="devSheet"]'); A.click('[data-act="rotateAsk"]'); await sleep(5);
   ok('bekræftelse forklarer konsekvensen', A.sheet().includes('den gamle holder op med at virke'));
   A.click('[data-act="rotateGo"]'); await sleep(200);
   const newCode = A.w.localStorage.getItem('babysovn:family');
   ok('ny kode vises', newCode && newCode !== code && A.sheet().replace(/-/g, '').includes(newCode));
   ok('alle dage kopieret', [...ST.docs.keys()].filter(p => p.startsWith('families/' + newCode + '/days/')).length === before && before > 0);
   ok('gamle data slettet', [...ST.docs.keys()].filter(p => p.startsWith('families/' + code + '/days/')).length === 0);
   const old = ST.docs.get('families/' + code);
   ok('gammel kode lukket', old.closed === true && old.members.length === 0);
   ok('putteritual og trøsteplan følger med til den nye kode', JSON.stringify(ST.docs.get('families/' + newCode).plans) === JSON.stringify({ ritual: { steps: ['Bad', 'Bog'], updatedAt: 1 } }), JSON.stringify(ST.docs.get('families/' + newCode).plans));
   ok('ændringshistorikken følger med', (ST.docs.get('families/' + newCode + '/history/' + key(Date.now())) || {}).entries?.length === 1);
   ok('den gamle kodes historik og planer er slettet', ![...ST.docs.keys()].some(p => p.startsWith('families/' + code + '/history/')) && old.plans === undefined, JSON.stringify(old.plans));
   A.click('[data-act="edClose"]'); A.click('.tabs [data-v="now"]'); await sleep(20);
   ok('data stadig synlige efter skift', !!$(A, '.ncard'));
   await sleep(60);
   ok('partner med gammel kode får besked', B.text().includes('Familiekoden er blevet skiftet'), B.text().slice(0, 120));
   const C = device('uC'); await sleep(30); C.d.getElementById('obCode').value = code; C.click('[data-act="join"]'); await sleep(60);
   ok('den gamle kode kan ikke bruges', C.text().includes('ikke længere i brug'), C.text().slice(0, 200));
   B.d.getElementById('obCode').value = newCode; B.click('[data-act="join"]'); await sleep(80);
   ok('partner kommer ind med ny kode', !!B.d.querySelector('.orb')); }


 console.log('M. Sikkerhedskopi: hent og gendan i ny familie');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0);
   for (let i = 1; i <= 90; i++) { const d0 = b.getTime() - i*24*H;
     put(code, 'p'+i, 'nap', d0+10*H, d0+11*H+i*M, []);
     put(code, 'n'+i, 'night', d0+19*H+5*M, d0+31*H, [{ start: d0+23*H, end: d0+23*H+20*M, feed: true }, { start: d0+26*H, end: d0+26*H+7*M, feed: false }]); }
   ST.docs.get('families/'+code+'/days/'+key(b.getTime()-3*24*H)).note = 'Vaccination; feber "let"\nSov dårligt';
   ST.docs.get('families/'+code+'/days/'+key(b.getTime()-80*24*H)).note = '=ikke en formel';
   await flush();
   const snapshot = cd => { const out = []; for (const [p, d] of ST.docs) if (p.startsWith('families/'+cd+'/days/')) for (const x of Object.values(d.sessions || {})) out.push([x.type, Math.floor(x.start/M), x.end && Math.floor(x.end/M), (x.wakings||[]).map(w => [Math.floor(w.start/M), Math.floor(w.end/M), !!w.feed]).join('|')].join(';'));
     return out.sort().join('\n'); };
   const notesOf = cd => { const o = {}; for (const [p, d] of ST.docs) if (p.startsWith('families/'+cd+'/days/') && d.note) o[p.split('/').pop()] = d.note; return Object.fromEntries(Object.entries(o).sort()); };
   A.click('.tabs [data-v="settings"]'); await sleep(10);
   A.click('[data-act="backupSheet"]'); await sleep(5);
   ok('arket Sikkerhedskopi vises', A.sheet().includes('Sikkerhedskopi') && !!A.d.getElementById('importFile'));
   A.click('[data-act="backupDl"]'); await sleep(80);
   const csv = await A.read(A.getCap());
   ok('sikkerhedskopien indeholder også data ældre end 2 måneder', csv.includes(key(b.getTime()-90*24*H)));
   ok('sidste sikkerhedskopi huskes', A.sheet().includes('Seneste sikkerhedskopi fra denne telefon: i dag'));
   A.click('[data-act="edClose"]'); await sleep(5);
   ok('og vises i Indstillinger', tx(A.d.querySelector('[data-act="backupSheet"]')).includes('i dag'));
   // Ny telefon uden familie: gendan
   const C = device('uC'); await sleep(40); C.d.getElementById('obName').value = 'Vincent';
   { const ie = C.d.getElementById('obInvite'); ie.value = invite(); ie.dispatchEvent(new C.w.Event('change', { bubbles: true })); } const inp = C.d.getElementById('obRestore');
   Object.defineProperty(inp, 'files', { value: [new C.w.File([csv], 'babysovn-sikkerhedskopi.csv', { type: 'text/csv' })], configurable: true });
   inp.dispatchEvent(new C.w.Event('change', { bubbles: true })); await until(() => C.sheet().includes('impGo') || C.sheet().includes('Opret familie fra sikkerhedskopi'), 3000); await sleep(20);
   ok('forhåndsvisning med antal', C.sheet().includes('Opret familie fra sikkerhedskopi') && C.sheet().includes('90 nætter og 90 lure') && C.sheet().includes('180 opvågninger (heraf 90 amninger)') && C.sheet().includes('2 dagsnoter'), C.sheet().slice(0, 300));
   C.click('[data-act="impGo"]'); await sleep(250);
   const newCode = C.w.localStorage.getItem('babysovn:family');
   ok('ny familie oprettet med ny kode', newCode && newCode !== code);
   ok('alle søvnperioder og opvågninger er identiske', snapshot(newCode) === snapshot(code) && snapshot(code).split('\n').length === 180, snapshot(newCode).split('\n').length);
   ok('dagsnoter er identiske (inkl. semikolon, anførselstegn, linjeskift og "=")', JSON.stringify(notesOf(newCode)) === JSON.stringify(notesOf(code)), JSON.stringify(notesOf(newCode)));
   ok('navnet fra opstartsskærmen bruges', ST.docs.get('families/'+newCode).settings.name === 'Vincent');
   ok('appen er klar efter gendannelse', !!C.d.querySelector('.orb') && C.toast().startsWith('Indlæst: 90 nætter'), C.toast());
   // Indlæs igen i samme familie: intet nyt
   C.click('.tabs [data-v="settings"]'); await sleep(10); C.click('[data-act="backupSheet"]'); await sleep(5);
   const inp2 = C.d.getElementById('importFile');
   Object.defineProperty(inp2, 'files', { value: [new C.w.File([csv], 'igen.csv', { type: 'text/csv' })], configurable: true });
   inp2.dispatchEvent(new C.w.Event('change', { bubbles: true })); await sleep(80);
   ok('samme fil igen: intet nyt at indlæse', C.sheet().includes('Der er intet nyt at indlæse') && C.sheet().includes('Alle 180 søvnperioder findes allerede'), C.sheet().slice(0, 200));
   C.click('[data-act="edClose"]');
   // Delvis: slet 10 dage i den nye familie og indlæs igen → kun de 10 dage tilbage
   let del = 0; for (const p of [...ST.docs.keys()]) if (p.startsWith('families/'+newCode+'/days/') && del < 10) { ST.docs.delete(p); del++; }
   await flush(); await sleep(30);
   C.click('[data-act="backupSheet"]'); await sleep(5);
   const inp3 = C.d.getElementById('importFile');
   Object.defineProperty(inp3, 'files', { value: [new C.w.File([csv], 'igen.csv', { type: 'text/csv' })], configurable: true });
   inp3.dispatchEvent(new C.w.Event('change', { bubbles: true })); await sleep(80);
   ok('kun manglende data indlæses', /[0-9]+ søvnperioder findes allerede/.test(C.sheet()) && !C.sheet().includes('Der er intet nyt'), C.sheet().slice(0, 240));
   C.click('[data-act="impGo"]'); await sleep(200);
   ok('efter delvis indlæsning er alt identisk igen', snapshot(newCode) === snapshot(code));
   // Forkert fil
   C.click('[data-act="backupSheet"]'); await sleep(5);
   const inp4 = C.d.getElementById('importFile');
   Object.defineProperty(inp4, 'files', { value: [new C.w.File(['Navn;Alder\nVincent;0'], 'forkert.csv')], configurable: true });
   inp4.dispatchEvent(new C.w.Event('change', { bubbles: true })); await sleep(60);
   ok('forkert fil giver klar besked', C.sheet().includes('Filen kunne ikke læses') && C.sheet().includes('ligner ikke en sikkerhedskopi'));
   C.click('[data-act="edClose"]');
   ok('25 minutter kan vælges', [...C.d.querySelectorAll('#setMicro option')].map(o => o.value).join(',') === '0,5,10,15,20,25,30'); }

 console.log('T. Putteritual, trøsteplan og app-adresse');
 { reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now + 30*M), nightTo: hhmm(now + 11*H) });
   put(code, 'p0', 'nap', now - 3*H, now - 2*H, []); await flush();
   const B = device('uB'); await sleep(30); B.d.getElementById('obCode').value = code; B.click('[data-act="join"]'); await sleep(60);
   A.click('.tabs [data-v="settings"]'); await sleep(10);
   ok('Indstillinger: Planer med "Ikke oprettet"', A.text().includes('Putteritual') && A.text().includes('Trøsteplan') && A.text().includes('Ikke oprettet'));
   ok('Indstillinger: app-adressen læses fra adressen', A.text().includes('x.test'));
   A.click('[data-act="urlSheet"]'); await sleep(5);
   ok('arket viser hele adressen', A.sheet().includes('https://x.test/'));
   A.click('[data-act="edClose"]');
   A.click('[data-act="planOpen"][data-v="ritual"]'); await sleep(5);
   ok('tom plan: forklaring og "Opret"', A.sheet().includes('trin for trin') && A.sheet().includes('Opret'));
   A.click('[data-act="planEdit"][data-v="ritual"]'); await sleep(5);
   const fill = (i, v) => { const el = A.d.querySelectorAll('#sheet .pin')[i]; el.value = v; };
   fill(0, 'Bad'); A.click('[data-act="planAdd"]'); await sleep(5); fill(1, 'Amning'); A.click('[data-act="planAdd"]'); await sleep(5); fill(2, 'Godnatsang');
   A.click('[data-act="planAdd"]'); await sleep(5); fill(3, 'Slet mig');
   A.click('[data-act="planUp"][data-i="2"]'); await sleep(5);
   ok('↑ flytter et trin op', [...A.d.querySelectorAll('#sheet .pin')].map(x => x.value).join(',') === 'Bad,Godnatsang,Amning,Slet mig');
   A.click('[data-act="planDel"][data-i="3"]'); await sleep(5);
   A.click('[data-act="planAdd"]'); await sleep(5); // tomt trin gemmes ikke
   A.click('[data-act="planSave"]'); await sleep(40);
   const fam = () => ST.docs.get('families/' + code);
   ok('gemt på familien uden tomme trin', JSON.stringify(fam().plans.ritual.steps) === JSON.stringify(['Bad', 'Godnatsang', 'Amning']), JSON.stringify(fam().plans));
   ok('visningen viser de nummererede trin', A.d.querySelectorAll('#sheet .pstep').length === 3 && A.sheet().includes('Godnatsang'));
   B.click('.tabs [data-v="settings"]'); await sleep(10);
   ok('den anden telefon ser planen straks', B.text().includes('3 trin'));
   A.click('[data-act="planTick"][data-i="0"]'); await sleep(5);
   ok('tryk krydser et trin af', !!A.d.querySelector('.pstep.done[data-i="0"]') && A.sheet().includes('Start forfra'));
   A.click('[data-act="edClose"]');
   // Om aftenen: knappen under cirklen
   A.click('.tabs [data-v="now"]'); await sleep(10);
   ok('om aftenen: "Putteritual ›" under cirklen', !!A.d.querySelector('.orbactions [data-act="planOpen"][data-v="ritual"]'));
   A.click('.orbactions [data-act="planOpen"]'); await sleep(5);
   ok('knappen åbner putteritualet, afkrydsningen er der stadig', A.sheet().includes('Putteritual') && !!A.d.querySelector('.pstep.done'));
   A.click('[data-act="edClose"]');
   setSettings(code, { nightFrom: hhmm(now + 5*H), nightTo: hhmm(now + 14*H) }); await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   ok('ellers ingen putteritual-knap', !A.d.querySelector('.orbactions [data-act="planOpen"]'));
   // Trøsteplan
   A.click('.tabs [data-v="settings"]'); await sleep(5); A.click('[data-act="planOpen"][data-v="comfort"]'); await sleep(5); A.click('[data-act="planEdit"][data-v="comfort"]'); await sleep(5);
   fill(0, 'Vent 2 min'); A.click('[data-act="planAdd"]'); await sleep(5); fill(1, 'Sut'); A.click('[data-act="planAdd"]'); await sleep(5); fill(2, 'Amning');
   A.click('[data-act="planSave"]'); await sleep(30); A.click('[data-act="edClose"]');
   put(code, 'nn', 'night', now - 2*H, null, [{ start: now - 5*M, end: null }]); await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   ok('vågen om natten: "Trøsteplan ›" som link under knapperne', !!A.d.querySelector('.chiprow [data-act="feed"]') && !!A.d.querySelector('.planlink[data-act="planOpen"][data-v="comfort"]'));
   ok('putteritualets afkrydsning er nulstillet, når natten er startet', (() => { A.click('.tabs [data-v="settings"]'); A.click('[data-act="planOpen"][data-v="ritual"]'); return !A.d.querySelector('#sheet .pstep.done'); })());
   A.click('[data-act="edClose"]'); A.click('.tabs [data-v="now"]'); await sleep(5); A.click('.planlink[data-act="planOpen"]'); await sleep(5);
   ok('første trin er det aktuelle', !!A.d.querySelector('.pstep.cur[data-i="0"]'));
   A.click('[data-act="planNext"]'); await sleep(5);
   ok('"Hjalp ikke – næste trin" går videre', !!A.d.querySelector('.pstep.done[data-i="0"]') && !!A.d.querySelector('.pstep.cur[data-i="1"]'));
   A.click('[data-act="planNext"]'); await sleep(5);
   ok('ved sidste trin står det tydeligt', A.sheet().includes('sidste trin'));
   A.click('[data-act="edClose"]');
   // Sikkerhedskopien har planerne med og gendanner dem i en ny familie
   A.click('.tabs [data-v="settings"]'); await sleep(5); A.click('[data-act="backupSheet"]'); await sleep(5); A.click('[data-act="backupDl"]'); await sleep(80);
   const csv = await A.read(A.getCap());
   ok('sikkerhedskopien indeholder trinene', csv.includes('"Putteritual"') && csv.includes('"Godnatsang"') && csv.includes('"Trøsteplan"'));
   const C = device('uC'); await sleep(40); C.d.getElementById('obName').value = 'Vincent';
   { const ie = C.d.getElementById('obInvite'); ie.value = invite(); ie.dispatchEvent(new C.w.Event('change', { bubbles: true })); } const inp = C.d.getElementById('obRestore'); Object.defineProperty(inp, 'files', { value: [new C.w.File([csv], 'kopi.csv', { type: 'text/csv' })], configurable: true });
   inp.dispatchEvent(new C.w.Event('change', { bubbles: true })); await until(() => C.sheet().includes('impGo') || C.sheet().includes('Opret familie fra sikkerhedskopi'), 3000); await sleep(20);
   ok('forhåndsvisningen nævner planerne', C.sheet().includes('Putteritual: 3 trin') && C.sheet().includes('Trøsteplan: 3 trin'), C.sheet().slice(0, 300));
   C.click('[data-act="impGo"]'); await sleep(250);
   const nc = C.w.localStorage.getItem('babysovn:family');
   ok('planerne er gendannet i den nye familie', JSON.stringify((ST.docs.get('families/' + nc).plans || {}).ritual.steps) === JSON.stringify(['Bad', 'Godnatsang', 'Amning']));
   ok('ingen dagsnoter fra planrækkerne', ![...ST.docs.keys()].some(p => p.startsWith('families/' + nc + '/days/') && (ST.docs.get(p).note || '').includes('Godnatsang'))); }

 console.log('Y. Telefonens tilbage-knap går ét niveau tilbage');
 { reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now + 6*H), nightTo: hhmm(now - 9*H) });
   put(code, 'n0', 'night', now - 16*H, now - 5*H, [{ start: now - 10*H, end: now - 10*H + 15*M }]); put(code, 'p0', 'nap', now - 3*H, now - 2*H, []);
   await flush(); A.click('.tabs [data-v="now"]'); await sleep(20);
   // Browserens "tilbage" sker asynkront: vent, til historikken er faldet til ro
   const back = async () => { A.w.history.back(); await sleep(150); };
   const shut = () => A.d.getElementById('sheet').hidden;
   await until(() => A.w.history.state == null, 2000);
   ok('Nu uden noget åbent: ingen ekstra post i historikken', A.w.history.state == null);
   A.click('.tilesnow .tilebtn'); await sleep(20);
   ok('et ark lægger en post i historikken', !shut() && A.w.history.state && A.w.history.state.babysovn === 1);
   await back();
   ok('tilbage lukker arket og bliver på Nu', shut() && !!A.d.querySelector('.orb'));
   ok('derefter står appen i ro, så næste tilbage lukker den', A.w.history.state == null);
   A.click('.tabs [data-v="insights"]'); await sleep(20); A.click('.mcard[data-v="sleep"]'); await sleep(20);
   await back();
   ok('Indsigt: tilbage lukker detaljearket og bliver på Indsigt', shut() && A.text().includes('Overblik'));
   await back();
   ok('Indsigt: næste tilbage går til Nu', !!A.d.querySelector('.orb') && A.w.history.state == null);
   A.click('.tabs [data-v="days"]'); await sleep(20); A.click('[data-act="openDay"]'); await sleep(20);
   await back();
   ok('Dage: tilbage fra en dag går til listen', !!A.d.querySelector('.dayrow') && !A.d.querySelector('[data-act="dayNav"]'));
   await back();
   ok('Dage: næste tilbage går til Nu', !!A.d.querySelector('.orb'));
   if (!A.d.querySelector('.swipe.nap .item')) { A.click('.grp-h[data-v$=":day"]'); await sleep(5); }
   A.click('.swipe.nap .item'); await sleep(20);
   A.click('#sheet [data-act="pick5"]'); await sleep(20);
   const pk = () => { const p = A.d.getElementById('picker'); return !!p && !p.hidden; };
   ok('tidsvælgeren er åben over redigeringen', pk() && !shut());
   await back();
   ok('tilbage lukker først tidsvælgeren, redigeringen er stadig åben', !pk() && !shut());
   await back();
   ok('næste tilbage lukker redigeringen', shut() && A.w.history.state == null);
   A.click('.tabs [data-v="settings"]'); await sleep(20); A.click('.tabs [data-v="now"]');
   ok('tilbage til Nu via fanen fjerner den ekstra post', await until(() => A.w.history.state == null)); }


 console.log('AC. Familiens data vises, også når telefonen starter fra sin gemte kopi');
 { reset(); const { A, code } = await family('Vincent');
   const B = device('uB'); await sleep(30); B.d.getElementById('obCode').value = code; B.click('[data-act="join"]'); await sleep(80);
   A.click('.tabs [data-v="settings"]'); await sleep(5); A.click('[data-act="planOpen"][data-v="ritual"]'); await sleep(5); A.click('[data-act="planEdit"][data-v="ritual"]'); await sleep(5);
   A.d.querySelector('#sheet .pin').value = 'Bad'; A.click('[data-act="planSave"]'); await sleep(40); A.click('[data-act="edClose"]');
   // En telefon, der åbner appen igen: første svar fra den gemte kopi, ingen ændringer på serveren
   ST.cacheFirst = true;
   const C = device('uB', code); await sleep(120);
   C.click('.tabs [data-v="settings"]'); await sleep(10);
   const row = [...C.d.querySelectorAll('.srow')].find(r => r.textContent.includes('Forbundne enheder'));
   ok('Forbundne enheder viser antal', !!row && /2/.test(row.textContent), row && row.textContent.trim());
   C.click('[data-act="devSheet"]'); await sleep(10);
   ok('arket viser enhederne', C.sheet().includes('Forbundne enheder') && C.d.querySelectorAll('#sheet .devrow').length === 2, C.d.querySelectorAll('#sheet .devrow').length);
   C.click('[data-act="edClose"]'); await sleep(5);
   ok('putteritualet vises (ikke "Ikke oprettet")', C.text().includes('1 trin'));
   ok('"sidst aktiv" opdateres, når serveren har bekræftet', (ST.docs.get('families/' + code).devices || {}).uB && ST.docs.get('families/' + code).devices.uB.lastSeen > 0);
   ST.cacheFirst = false; }

 console.log('AD. To telefoner ændrer samme nat næsten samtidig (amning og "sover igen")');
 for (const [label, gap] of [['samtidig', 0], ['lige efter hinanden', 60]]) {
   reset(); const { A: K, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now - 10*H), nightTo: hhmm(now + 67*M), morningLead: 120 });
   put(code, 'n', 'night', now - 10*H, null, [{ start: now - 13*M, end: null }]);
   const W = device('uW'); await sleep(30); W.d.getElementById('obCode').value = code; W.click('[data-act="join"]'); await sleep(80);
   await flush(); K.click('.tabs [data-v="now"]'); W.click('.tabs [data-v="now"]'); await sleep(20);
   W.click('[data-act="feed"]'); if (gap) await sleep(gap); K.click('.orb'); await sleep(120);
   const w0 = sess(code, 'n').wakings;
   ok(`${label}: begge ændringer bevares (opvågningen er slut OG markeret som amning)`, w0.length === 1 && w0[0].end != null && w0[0].feed === true, JSON.stringify(w0));
   ok(`${label}: begge telefoner viser, at han sover igen`, /sleeping/.test(K.d.querySelector('.orb').className) && /sleeping/.test(W.d.querySelector('.orb').className));
 }
 { // Konen trykker "sover igen" på en telefon, der endnu ikke har fået mandens tryk: ingen ny opvågning
   reset(); const { A: K, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now - 10*H), nightTo: hhmm(now + 67*M), morningLead: 120 });
   put(code, 'n', 'night', now - 10*H, null, [{ start: now - 13*M, end: null }]);
   const W = device('uW'); await sleep(30); W.d.getElementById('obCode').value = code; W.click('[data-act="join"]'); await sleep(80);
   await flush(); K.click('.tabs [data-v="now"]'); W.click('.tabs [data-v="now"]'); await sleep(20);
   K.click('.orb'); W.click('.orb'); await sleep(150); // begge trykker "sover igen" før de ser hinandens tryk
   const ws = sess(code, 'n').wakings;
   ok('begge trykker "sover igen": én afsluttet opvågning, ingen ny åben', ws.length === 1 && ws[0].end != null, JSON.stringify(ws)); }
 { // Udelad en dag på begge telefoner samtidig: resultatet er "udeladt", ikke ophævet
   reset(); const { A: K, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const Y = b.getTime() - 24*H;
   put(code, 'p', 'nap', wallAt(Y, 9, 0), wallAt(Y, 10, 0), []);
   const W = device('uW'); await sleep(30); W.d.getElementById('obCode').value = code; W.click('[data-act="join"]'); await sleep(80);
   await flush(); for (const X of [K, W]) { X.click('.tabs [data-v="days"]'); X.click(`[data-act="openDay"][data-k="${key(Y)}"]`); } await sleep(20);
   K.click('[data-act="exDay"]'); W.click('[data-act="exDay"]'); await sleep(150);
   ok('udelad dagen på begge telefoner samtidig: dagen er udeladt (ikke ophævet)', ST.docs.get(`families/${code}/days/${key(Y)}`).excluded === true); }

 console.log('AM. Ark glider op ved åbning og ned ved lukning');
 { reset(); const { A, code } = await family('Vincent'); await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   A.click('.tilesnow .tilebtn'); await sleep(5);
   ok('åbning: arket får animationen (glider op)', A.d.getElementById('sheet').classList.contains('opening'));
   await sleep(360);
   ok('…og animationen fjernes igen bagefter', !A.d.getElementById('sheet').classList.contains('opening'));
   const before = A.d.getElementById('sheet').innerHTML.length; A.click('[data-act="metric"]'); await sleep(5);
   ok('indholdet skifter i et åbent ark: ingen ny animation', !A.d.getElementById('sheet').classList.contains('opening') && A.d.getElementById('sheet').innerHTML.length !== before);
   A.click('[data-act="edClose"]'); await sleep(5);
   const ghost = A.d.querySelector('.sheet-ghost');
   ok('lukning: arket er lukket med det samme, en kopi glider ud', A.d.getElementById('sheet').hidden && !!ghost);
   ok('kopien har ingen id\'er eller handlinger', !!ghost && !ghost.querySelector('[id]') && !ghost.querySelector('[data-act]') && !ghost.id);
   await sleep(360);
   ok('kopien fjernes bagefter', !A.d.querySelector('.sheet-ghost')); }


 console.log('AQ. Bekræftelse før sletning, og Seneste ændringer med gendan');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime(), Y = wallAt(T, -24, 0);
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00' });
   put(code, 'n', 'night', wallAt(Y, 19, 40), wallAt(T, 6, 50), [{ start: wallAt(Y, 22, 0), end: wallAt(Y, 22, 10) }, { start: wallAt(T, 1, 0), end: wallAt(T, 1, 15), feed: true }, { start: wallAt(T, 3, 0), end: wallAt(T, 3, 5) }]);
   put(code, 'p', 'nap', wallAt(Y, 13, 0), wallAt(Y, 14, 0), []); await flush();
   const hist = () => { const d = ST.docs.get('families/' + code + '/history/' + key(Date.now())); return (d && d.entries) || []; };
   const openNight = async () => { A.click('.tabs [data-v="days"]'); await sleep(10); A.click(`[data-act="openDay"][data-k="${key(Y)}"]`); await sleep(10); A.click('[data-act="edit"][data-id="n"]'); await sleep(10); };
   await openNight();
   A.click('#sheet [data-act="edDel"]'); await sleep(10);
   ok('"Slet registrering" spørger først og siger, hvad der slettes', A.sheet().includes('Slet nattesøvn?') && A.sheet().includes('2 opvågninger og 1 amning') && !!sess(code, 'n'), A.sheet().slice(0, 160));
   A.click('#sheet [data-act="delGo"]'); await sleep(20);
   ok('dobbelttryk: "Slet" virker ikke det første øjeblik', !!sess(code, 'n'));
   A.click('#sheet [data-act="edClose"]'); await sleep(10);
   ok('"Behold" lukker uden at slette', !!sess(code, 'n') && A.d.getElementById('sheet').hidden);
   await openNight(); A.click('#sheet [data-act="edDel"]'); await sleep(760); A.click('#sheet [data-act="delGo"]'); await sleep(40);
   ok('"Slet" efter et øjeblik sletter natten', !sess(code, 'n'));
   ok('ændringen står i historikken med natten, som den var', hist().some(e => /Nattesøvn slettet/.test(e.label) && e.big && e.before && e.before.sessions.n && e.before.sessions.n.wakings.length === 3), JSON.stringify(hist().map(e => e.label)));
   A.click('.tabs [data-v="settings"]'); await sleep(10); A.click('[data-act="histSheet"]'); await sleep(40);
   ok('Indstillinger → Seneste ændringer viser sletningen', A.sheet().includes('Seneste ændringer') && A.sheet().includes('Nattesøvn slettet') && A.sheet().includes('Denne telefon'));
   const i = [...A.d.querySelectorAll('#sheet [data-act="histUndo"]')].findIndex(x => /Nattesøvn slettet/.test(x.closest('.hrow').textContent));
   A.d.querySelectorAll('#sheet [data-act="histUndo"]')[i].click(); await sleep(10);
   ok('"Gendan til før" spørger først', A.sheet().includes('Gendan') && A.sheet().includes('før denne ændring') && !sess(code, 'n'));
   await sleep(760); A.click('#sheet [data-act="histGo"]'); await sleep(40);
   const n = sess(code, 'n');
   ok('natten er gendannet med alle opvågninger', !!n && n.wakings.length === 3 && n.end === wallAt(T, 6, 50), n && n.wakings.length);
   ok('gendannelsen står selv i historikken', hist().some(e => /^Gendannet som kl\./.test(e.label)));
   // Gendan alt som for 5 min siden: lur slettet ved swipe-bekræftelsen, derefter gendannet
   A.click('.tabs [data-v="days"]'); await sleep(10); A.click(`[data-act="openDay"][data-k="${key(Y)}"]`); await sleep(10);
   A.click('[data-act="edit"][data-id="p"]'); await sleep(10); A.click('#sheet [data-act="edDel"]'); await sleep(760); A.click('#sheet [data-act="delGo"]'); await sleep(40);
   ok('luren er slettet', !sess(code, 'p'));
   A.click('.tabs [data-v="settings"]'); await sleep(10); A.click('[data-act="histSheet"]'); await sleep(40);
   A.click('#sheet [data-act="histSince"][data-v="5"]'); await sleep(10);
   ok('"for 5 min siden" viser, hvad der fortrydes', /ændring(er)? efter kl\./.test(A.sheet()) && A.sheet().includes('Lur slettet'));
   await sleep(760); A.click('#sheet [data-act="histGo"]'); await sleep(40);
   ok('alt er som for 5 min siden: luren og natten (med opvågninger) findes', !!sess(code, 'p') && !!sess(code, 'n') && sess(code, 'n').wakings.length === 3);
   // Nat → lur med opvågninger: spørg først
   await openNight(); A.click('#sheet [data-act="edType"][data-v="nap"]'); await sleep(5); A.click('#sheet [data-act="edSave"]'); await sleep(10);
   ok('nat gemt som lur med opvågninger: spørger først', A.sheet().includes('Gem som lur?') && A.sheet().includes('3 opvågninger') && sess(code, 'n').type === 'night');
   A.click('#sheet [data-act="edBack"]'); await sleep(10);
   ok('"Tilbage" viser redigeringen igen (som lur, ikke gemt)', A.sheet().includes('Ret søvn') && sess(code, 'n').type === 'night');
   A.click('#sheet [data-act="edSave"]'); await sleep(760); A.click('#sheet [data-act="edSaveNap"]'); await sleep(40);
   ok('"Gem som lur" efter et øjeblik gemmer den som lur', sess(code, 'n').type === 'nap' && !(sess(code, 'n').wakings || []).length); }
 console.log('AT. Dobbeltregistrering lægges sammen og beholder "udeladt"');
 { reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   put(code, 'n1', 'night', now - 30 * H, now - 20 * H, [], { excluded: true });
   put(code, 'n2', 'night', now - 30 * H + 60e3, now - 19.5 * H, []);
   await flush(); await sleep(700);
   const all = [...ST.docs.entries()].filter(([p]) => p.startsWith(`families/${code}/days/`)).flatMap(([, d]) => Object.entries(d.sessions || {}));
   ok('de to nætter er lagt sammen til én', all.length === 1, all.map(x => x[0]).join(','));
   ok('den samlede nat er stadig udeladt fra tallene', all.length === 1 && all[0][1].excluded === true, JSON.stringify(all[0] && all[0][1]));
   ok('den samlede nat slutter ved den seneste afslutning', all.length === 1 && all[0][1].end === now - 19.5 * H); }
 console.log('AU. Ark: modal dialog, fokus til overskriften og tilbage ved lukning');
 { const { A } = await scenario();
   A.click('.tabs [data-v="settings"]'); await sleep(10);
   const opener = A.d.querySelector('[data-act="devSheet"]'); opener.focus(); A.click('[data-act="devSheet"]'); await sleep(20);
   const card = A.d.querySelector('#sheet [role="dialog"]'), act = A.d.activeElement;
   ok('arket er markeret som modal dialog', card && card.getAttribute('aria-modal') === 'true');
   ok('fokus flyttes til arkets overskrift', act && act.tagName === 'H2' && A.d.getElementById('sheet').contains(act), act && act.outerHTML.slice(0, 80));
   A.click('#sheet [data-act="edClose"]'); await sleep(400);
   ok('fokus tilbage på knappen, der åbnede arket', A.d.activeElement === opener || !opener.isConnected, A.d.activeElement && A.d.activeElement.outerHTML.slice(0, 80));
   // Et ark, der selv giver et felt fokus (dagens note), beholder det
   A.click('.tabs [data-v="now"]'); await sleep(10);
   const note = A.d.querySelector('[data-focus="note"]'); if (note) { A.click('[data-focus="note"]'); await sleep(60); }
   const ta = A.d.querySelector('#view textarea, #sheet textarea');
   ok('noten beholder fokus (overskriften tager det ikke)', !!ta && A.d.activeElement === ta, (ta ? 'ta findes' : 'ingen textarea') + ' / ' + (A.d.activeElement && A.d.activeElement.tagName)); }

 console.log('AV. Fejl, som ingen fanger: kort besked og gemt til fejlfinding');
 { const { A } = await scenario();
   const fire = (file, msg) => A.w.dispatchEvent(new A.w.ErrorEvent('error', { message: msg, filename: file, error: { stack: 'TypeError: ' + msg + '\n    at ' + file + ':1:1' } }));
   fire('https://andet-sted.example/udvidelse.js', 'fremmed fejl'); await sleep(10);
   ok('fejl fra en browserudvidelse ignoreres', !A.toast().includes('Noget gik galt') && !A.w.localStorage.getItem('babysovn:lastError'), A.toast());
   fire(A.w.location.origin + '/js/actions.js', "Cannot read properties of undefined (reading 'x')"); await sleep(10);
   ok('fejl fra appen giver en kort dansk besked', A.toast() === 'Noget gik galt. Prøv igen, eller luk og åbn appen.', A.toast());
   const saved = JSON.parse(A.w.localStorage.getItem('babysovn:lastError') || 'null');
   ok('fejlen gemmes på telefonen med tid, tekst og sted', saved && saved.msg.includes('reading') && saved.where.includes('/js/actions.js') && Math.abs(saved.t - Date.now()) < 5000, JSON.stringify(saved));
   A.click('.tabs [data-v="now"]'); await sleep(10); A.click('.tabs [data-v="settings"]'); await sleep(10);
   ok('den seneste fejl står nederst i Indstillinger', (A.d.querySelector('.errline') || {}).textContent?.includes('Seneste fejl') && A.d.querySelector('.errline').textContent.includes('reading'));
   fire(A.w.location.origin + '/js/actions.js', 'anden fejl'); await sleep(10);
   ok('højst én besked hvert 30. sekund, men den nyeste fejl gemmes', JSON.parse(A.w.localStorage.getItem('babysovn:lastError')).msg === 'anden fejl'); }
 done();
})().catch(e => { console.log('EXC', e.stack); process.exit(1); });
