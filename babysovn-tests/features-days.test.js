// Funktionstests: Dage, lister og redigering. Fælles opsætning som i de øvrige features-*.test.js.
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

 console.log('A. Dage: tre afsnit, natten vises på begge dage');
 { const { A, y } = await scenario();
   A.click('.tabs [data-v="now"]'); A.click('[data-act="openDay"]'); await sleep(10);
   const heads = $$(A, '#view h3.grp').map(tx);
   ok('tre afsnit i dag', heads.length === 3 && heads[0].startsWith('Natten til') && heads[1] === 'Dagen' && heads[2].startsWith('Natten til'), heads.join(' | '));
   const firstSec = $$(A, '#view .ncard')[0];
   ok('nattesøvnen fra i går vises under "Natten til" i dag', firstSec && tx(firstSec).includes('19:55–nu'), tx(firstSec));
   ok('ingen "Ingen registreringer" for i dag', !A.text().includes('Ingen registreringer denne dag'));
   A.click('[data-act="dayNav"][data-v="-1"]'); await sleep(10);
   const heads2 = $$(A, '#view h3.grp'), secs = A.d.getElementById('view').innerHTML;
   ok('i går: natten står under det sidste afsnit', /Natten til[\s\S]*Dagen[\s\S]*Natten til[\s\S]*19:55–nu/.test(tx(A.d.getElementById('view'))));
   ok('i går: tre lure under Dagen', $$(A, '#view .item .dot.nap').length === 3); }

 console.log('B. Seneste: foldbare grupper');
 { const { A } = await scenario();
   const groups = $$(A, '.grp-h').map(tx);
   ok('tre grupper: Natten før, Dagen og I nat', groups.length === 3 && groups[0].startsWith('Natten før') && groups[1].startsWith('Dagen · i går · 3 lure') && groups[2].startsWith('I nat · fra kl.'), groups.join(' | '));
   ok('om natten er kun "I nat" foldet ud', $$(A, '.grp-h').map(g => g.getAttribute('aria-expanded')).join(',') === 'false,false,true');
   ok('nattekort med › og foldelinje', !!$(A, '.ncard .item .chev') && !!$(A, '.ncard .foldline'));
   ok('ingen "Ret"-tekst i listerne', !$$(A, '#view .item').some(x => /\bRet\b/.test(tx(x))));
   ok('foldelinjen samler antal uden gentagelser', tx($(A, '.foldline')).startsWith('3 opvågninger · 2 amninger') && !tx($(A, '.ncard .item')).includes('opvågning'), tx($(A, '.foldline')) + ' | ' + tx($(A, '.ncard .item')));
   A.click('.foldline'); await sleep(10);
   ok('udfoldet: 3 opvågninger + tilføj-knap', $$(A, '.wrow').length === 3 && !!$(A, '.addw'));
   ok('udfoldet: amningsinterval øverst', tx($(A, '.wsum')).startsWith('Amning typisk hver 2 t 25 min'), tx($(A, '.wsum')));
   ok('amning markeret og tid efter puttetid', tx($$(A, '.wrow')[0]).includes('Amning') && tx($$(A, '.wrow')[0]).includes('efter puttetid'), tx($$(A, '.wrow')[0]));
   A.click('.grp-h[data-v$=":day"]'); await sleep(10);
   ok('Dagen kan foldes ud', !!$$(A, '.grp-box')[1].querySelector('.list') && $$(A, '.grp-box')[1].querySelectorAll('.swipe.nap').length === 3);
   A.click('.tabs [data-v="days"]'); A.click('.tabs [data-v="now"]'); await sleep(10);
   ok('egen foldning huskes i samme fase', !!$$(A, '.grp-box')[1].querySelector('.list') && $$(A, '.wrow').length === 3); }

 console.log('C. Ret én opvågning');
 { const { A, code } = await scenario();
   A.click('.foldline'); await sleep(10); $$(A, '.wrow')[1].dispatchEvent(new A.w.MouseEvent('click', { bubbles: true })); await sleep(10);
   ok('arket "Ret opvågning" åbner', A.sheet().includes('Ret opvågning') && A.sheet().includes('Slet opvågning'));
   const cbF = A.d.getElementById('wkFeedCb'); cbF.checked = !cbF.checked; cbF.dispatchEvent(new A.w.Event('change', { bubbles: true })); await sleep(5); A.click('[data-act="wkSave"]'); await sleep(40);
   ok('amning sat på den valgte opvågning', sess(code, 'nt').wakings.filter(w => w.feed).length === 3);
   ok('fortryd tilbydes', A.toast().startsWith('Opvågning gemt'));
   A.click('[data-act="tUndo"]'); await sleep(40);
   ok('fortryd virker', sess(code, 'nt').wakings.filter(w => w.feed).length === 2);
   A.click('.foldline'); await sleep(5); if (!$(A, '.wrow')) { A.click('.foldline'); await sleep(5); }
   $$(A, '.wrow')[1].dispatchEvent(new A.w.MouseEvent('click', { bubbles: true })); await sleep(10);
   const st = +A.d.getElementById('wkStart').dataset.v; const first = sess(code, 'nt').wakings[0];
   A.w.document.getElementById('wkStart').dataset.v = String(first.start + 5*M); A.click('[data-act="wkSave"]'); await sleep(20);
   ok('overlap afvises med forklaring', /Overlapper/.test(A.sheet()), A.sheet().slice(0, 160));
   A.d.getElementById('wkStart').dataset.v = String(st); A.click('[data-act="wkDel"]'); await sleep(5);
   ok('sletning kræver to tryk', sess(code, 'nt').wakings.length === 3 && A.sheet().includes('Tryk igen'));
   A.click('[data-act="wkDel"]'); await sleep(40);
   ok('opvågning slettet', sess(code, 'nt').wakings.length === 2);
   if (!$(A, '.addw')) A.click('.foldline'); await sleep(5);
   A.click('.addw'); await sleep(10);
   ok('"+ Tilføj opvågning" åbner tomt ark', A.sheet().includes('Tilføj opvågning') && !A.sheet().includes('Slet opvågning'));
   ok('"Stadig vågen" tilbydes i en igangværende nat', !!A.d.getElementById('wkOpen'));
   A.click('[data-act="wkSave"]'); await sleep(40);
   ok('ny opvågning tilføjet', sess(code, 'nt').wakings.length === 3, JSON.stringify(sess(code, 'nt').wakings.map(w => new Date(w.start).toTimeString().slice(0,5)))); }

 console.log('D. Nattens redigering uden opvågningsliste');
 { const { A, code, y } = await scenario(); const B = device('uB'); await sleep(30); B.d.getElementById('obCode').value = code; B.click('[data-act="join"]'); await sleep(60);
   A.click('.ncard .item'); await sleep(10);
   ok('ingen opvågningsfelter i nattens ark', !A.d.getElementById('wS0') && A.sheet().includes('rettes direkte i listen'));
   B.click('.tabs [data-v="now"]'); await sleep(3100); B.click('[data-act="orb"]'); await sleep(40);
   A.click('[data-act="edSave"]'); await sleep(40);
   ok('partnerens nye opvågning bevares ved gem', sess(code, 'nt').wakings.length === 4);
   A.click('.ncard .item'); await sleep(10); const og = A.d.getElementById('edOngoing'); og.checked = false; og.dispatchEvent(new A.w.Event('change', { bubbles: true })); await sleep(5);
   A.d.getElementById('edEnd').dataset.v = String(y + 24.1*H); A.click('[data-act="edSave"]'); await sleep(20);
   ok('slut før en afsluttet opvågning afvises', /ligger efter det nye sluttidspunkt/.test(A.sheet()), A.sheet().slice(0, 200));
   const open = sess(code, 'nt').wakings.find(w => w.end == null);
   A.d.getElementById('edEnd').dataset.v = String(open.start); A.click('[data-act="edSave"]'); await sleep(40);
   const n = sess(code, 'nt'); ok('slut ved åben opvågning: natten slutter og opvågningen fjernes', n.end === open.start && n.wakings.length === 3 && n.wakings.every(w => w.end != null), JSON.stringify(n.wakings)); }

 console.log('E. Hjulvælger med 5-minutters trin');
 { const { A } = await scenario(); addNapOf(A); await sleep(10);
   A.click('.dtf#edStart'); await sleep(10);
   const mins = $$(A, '#picker .wheel[data-w="m"] .wopt').map(tx);
   ok('minutter på minuttet (alle 60)', mins.length === 60 && mins.slice(0, 4).join(',') === '00,01,02,03', mins.join(','));
   const opt = $$(A, '#picker .wheel[data-w="m"] .wopt').find(o => tx(o) === '25'); opt.dispatchEvent(new A.w.MouseEvent('click', { bubbles: true }));
   const h = $$(A, '#picker .wheel[data-w="h"] .wopt').find(o => tx(o) === '12'); h.dispatchEvent(new A.w.MouseEvent('click', { bubbles: true }));
   A.click('[data-act="pkDone"]'); await sleep(10);
   const v = new Date(+A.d.getElementById('edStart').dataset.v);
   ok('valgt tid overføres til feltet', v.getHours() === 12 && v.getMinutes() === 25, v.toTimeString());
   ok('feltet viser tiden', tx(A.d.getElementById('edStart')).endsWith('12:25'), tx(A.d.getElementById('edStart')));
   ok('vælgeren lukkes', A.d.getElementById('picker').hidden);
   A.click('[data-act="nudge"][data-t="edStart"][data-d="5"]'); await sleep(5);
   ok('+5 virker stadig', new Date(+A.d.getElementById('edStart').dataset.v).getMinutes() === 30);
   A.click('.dtf#edStart'); await sleep(5); A.click('[data-act="pkCancel"]'); await sleep(5);
   ok('annullér ændrer ikke tiden', new Date(+A.d.getElementById('edStart').dataset.v).getMinutes() === 30); }

 console.log('K. Nat der starter efter midnat (skærmbillede 29. sep)');
 { reset(); const { A, code } = await family(); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime(), Y = wallAt(T, -24, 0);
   const w5 = Array.from({ length: 5 }, (_, i) => ({ start: Y + (i+1)*H, end: Y + (i+1)*H + 15*M, feed: false }));
   put(code, 'early', 'night', Y, wallAt(Y, 6.5, 0), w5);
   put(code, 'eve', 'night', wallAt(Y, 19.92, 0), wallAt(T, 6.92, 0), [{ start: wallAt(Y, 22.67, 0), end: wallAt(Y, 23, 0), feed: true }]);
   await flush();
   const secs = () => { const v = A.d.getElementById('view'); const out = {}; let cur = null;
     for (const el of v.querySelectorAll('h3.grp, .ncard')) { if (el.tagName === 'H3') { cur = tx(el); out[cur] = []; } else out[cur].push(tx(el.querySelector('.t'))); } return out; };
   A.click('.tabs [data-v="now"]'); A.click('[data-act="openDay"]'); await sleep(10);
   let s1 = secs(), keys = Object.keys(s1);
   ok('i dag: kun aftenens nat under "Natten til" i dag', s1[keys[0]].length === 1 && s1[keys[0]][0].includes('19:55'), JSON.stringify(s1));
   A.click('[data-act="dayNav"][data-v="-1"]'); await sleep(10);
   s1 = secs(); keys = Object.keys(s1);
   ok('i går: natten fra 00:00 står under "Natten til" i går', s1[keys[0]].length === 1 && s1[keys[0]][0].includes('00:00'), JSON.stringify(s1));
   ok('i går: aftenens nat står under det sidste afsnit', s1[keys[2]].length === 1 && s1[keys[2]][0].includes('19:55'), JSON.stringify(s1));
   A.click('.tabs [data-v="insights"]'); A.click('[data-act="period"][data-v="custom"]'); await sleep(5);
   const f = A.d.getElementById('rpFrom'); f.value = key(wallAt(Y, -24, 0)); f.dispatchEvent(new A.w.Event('change', { bubbles: true })); await sleep(10);
   const rep = await repOf(A);
   const blocks = rep.split('<section class="day">').slice(1).map(x => x.replace(/<[^>]+>/g, ' ').replace(/s+/g, ' '));
   const where = t => blocks.findIndex(bl => bl.includes(t));
   ok('rapport: natten fra 00:00 står under dagen før (nætterne i detaljer)', where('puttet 00:00') === 0, blocks.map(bl => bl.slice(0, 80)).join(' || '));
   ok('rapport: aftenens nat står under gårsdagen', where('puttet 19:55') === 1); }

 console.log('O. Tilføj-knapper i listerne og swipe for at slette');
 { reset(); const { A, code } = await family('Vincent'); const now = Date.now(); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime(), Y = wallAt(T, -24, 0);
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00' });
   put(code, 'p1', 'nap', wallAt(Y, 10, 0), wallAt(Y, 11, 0), []);
   put(code, 'n0', 'night', wallAt(Y, -5, 0), wallAt(Y, 7, 0), [{ start: wallAt(Y, -2, 0), end: wallAt(Y, -2, 0) + 20*M, feed: true }, { start: wallAt(Y, 1, 0), end: wallAt(Y, 1, 10) }]);
   await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   ok('"+ Tilføj søvn manuelt" er fjernet', !A.text().includes('Tilføj søvn manuelt'));
   A.click('.grp-h[data-v$=":day"]'); await sleep(5);
   ok('Dagen har "+ Tilføj lur"', !!A.d.querySelector('[data-act="addNap"]'));
   ok('natten til i dag mangler: "+ Tilføj nat" i Nat-gruppen', !!A.d.querySelector('.grp-box [data-act="addNight"]'));
   addNapOf(A); await sleep(10);
   ok('"+ Tilføj lur" åbner arket som lur', A.sheet().includes('Tilføjes som lur') && A.d.querySelector('#sheet [data-act="edType"][data-v="nap"]').getAttribute('aria-pressed') === 'true');
   ok('sluttiden ligger ikke i fremtiden', +A.d.getElementById('edEnd').dataset.v <= Date.now());
   A.click('[data-act="edClose"]');
   A.click('[data-act="addNight"]'); await sleep(10);
   const st = +A.d.getElementById('edStart').dataset.v;
   ok('"+ Tilføj nat" foreslår puttetid kl. 19 i går aftes', st === wallAt(Y, 19, 0), new Date(st).toString());
   ok('arket åbner som nattesøvn', A.sheet().includes('Tilføjes som nattesøvn'));
   A.click('#sheet [data-act="edType"][data-v="nap"]'); await sleep(5);
   ok('skift type: teksten skifter til manuelt valg', A.sheet().includes('Valgt manuelt'));
   A.click('[data-act="edClose"]');
   // Dage: Dagen har "+ Tilføj lur"; tom nat har "+ Tilføj nat"; natten til i morgen (fremtid) har ingen
   A.click('.tabs [data-v="days"]'); A.click('[data-act="openDay"][data-k="' + key(Y) + '"]'); await sleep(10);
   ok('Dage: "+ Tilføj søvn" er fjernet', !A.text().includes('Tilføj søvn'));
   ok('Dage: "Dagen" har "+ Tilføj lur"', !!A.d.querySelector('[data-act="addNap"][data-k="' + key(Y) + '"]'));
   ok('Dage: tom "Natten til i dag" har "+ Tilføj nat"', !!A.d.querySelector('[data-act="addNight"][data-k="' + key(T) + '"]'));
   A.click('[data-act="dayNav"][data-v="1"]'); await sleep(10);
   ok('Dage i dag: natten til i morgen kan ikke tilføjes endnu', !A.d.querySelector('[data-act="addNight"][data-k="' + key(wallAt(T, 24, 0)) + '"]') || now > wallAt(T, 19, 0));
   // Swipe for at slette en lur
   A.click('[data-act="dayNav"][data-v="-1"]'); await sleep(10);
   const swipeOpen = sel => { const fg = A.d.querySelector(sel); const o = { clientX: 300, clientY: 20, bubbles: true };
     fg.dispatchEvent(new A.w.MouseEvent('pointerdown', o)); A.d.dispatchEvent(new A.w.MouseEvent('pointermove', { ...o, clientX: 200 })); A.d.dispatchEvent(new A.w.MouseEvent('pointerup', { ...o, clientX: 200 })); };
   swipeOpen('.swipe.nap .swipe-fg'); await sleep(450);
   ok('swipe mod venstre på en lur viser skraldespanden', !!A.d.querySelector('.swipe.nap.open'));
   A.click('.tabs [data-v="days"]'); await sleep(10);
   ok('tryk andre steder lukker igen uden at slette', !A.d.querySelector('.swipe.open') && !!sess(code, 'p1'));
   A.click('[data-act="openDay"][data-k="' + key(Y) + '"]'); await sleep(10);
   swipeOpen('.swipe.nap .swipe-fg'); await sleep(450);
   A.click('.swipe.open .swipe-del'); await sleep(20);
   ok('tryk på skraldespanden spørger først (luren er der stadig)', !!sess(code, 'p1') && A.sheet().includes('Slet lur?') && A.sheet().includes('slettes'));
   A.click('#sheet [data-act="delGo"]'); await sleep(20);
   ok('"Slet" virker ikke det første øjeblik (dobbelttryk sletter ikke)', !!sess(code, 'p1'));
   await sleep(750); A.click('#sheet [data-act="delGo"]'); await sleep(20);
   ok('tryk på "Slet" efter et øjeblik sletter luren', !sess(code, 'p1'));
   ok('beskeden kan fortryde', A.toast().includes('Registrering slettet') && !!A.d.querySelector('#toast [data-act="tUndo"]:not([hidden])'));
   A.click('#toast [data-act="tUndo"]'); await sleep(20);
   ok('fortryd bringer luren tilbage', !!sess(code, 'p1'));
   // Swipe på en amning inde i natten
   A.click('.foldline'); await sleep(10);
   ok('nattekortet selv kan ikke swipes', !A.d.querySelector('.swipe .ncard, .ncard.swipe'));
   swipeOpen('.swipe.wake .swipe-fg'); await sleep(450);
   const ws = +A.d.querySelector('.swipe.wake.open .swipe-del').dataset.ws;
   A.click('.swipe.open .swipe-del'); await sleep(20);
   ok('swipe og tryk sletter amningen', !sess(code, 'n0').wakings.some(w => w.start === ws) && A.toast().includes('Amning slettet'), A.toast());
   A.click('#toast [data-act="tUndo"]'); await sleep(20);
   ok('fortryd bringer amningen tilbage', sess(code, 'n0').wakings.some(w => w.start === ws));
   ok('en kort swipe åbner ikke', (() => { const fg = A.d.querySelector('.swipe.nap .swipe-fg'); const o = { clientX: 300, clientY: 20, bubbles: true };
     fg.dispatchEvent(new A.w.MouseEvent('pointerdown', o)); A.d.dispatchEvent(new A.w.MouseEvent('pointermove', { ...o, clientX: 275 })); A.d.dispatchEvent(new A.w.MouseEvent('pointerup', { ...o, clientX: 275 })); return !A.d.querySelector('.swipe.open'); })());
   // Rapporten: farveforklaring som SVG og klokkeslæt under tidslinjen
   await sleep(450);
   A.click('.tabs [data-v="insights"]'); A.click('[data-act="period"][data-v="7"]'); await sleep(10);
   const rep = await repOf(A);
   ok('rapport: farveforklaring tegnet som SVG', (rep.match(/class="sw"/g) || []).length >= 6 && !rep.includes('Tidslinje 00–24'));
   ok('rapport: tidsaksen går fra kl. 05 til kl. 09 næste morgen, hver 2. time', rep.includes('<span style="left:0%">05</span>') && rep.includes('<span style="left:100%">09</span>') && (rep.split('<div class="ax">')[1] || '').split('</div>')[0].split('<span').length - 1 === 15);
   ok('rapport: farver bevares ved print', rep.includes('print-color-adjust:exact')); }

 console.log('Q. Nu: gruppen med det seneste foldes ud');
 { reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now + 6*H), nightTo: hhmm(now - 3*H) });
   // Morgen: natten sluttede for 1 t siden, ingen lure endnu
   put(code, 'nb', 'night', now - 12*H, now - H, [{ start: now - 8*H, end: now - 8*H + 20*M, feed: true }]);
   await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   const st = () => $$(A, '.grp-h').map(g => tx(g).split(' ·')[0].replace(/[▴▾]/g, '').trim() + ':' + g.getAttribute('aria-expanded')).join(', ');
   ok('morgen: Natten før er åben, "I nat" er skjult', st() === 'Natten før:true, Dagen:false', st());
   ok('morgen: Natten før viser søvn og opvågninger i overskriften', tx($$(A, '.grp-h')[0]).includes('1 opvågning'), tx($$(A, '.grp-h')[0]));
   // Dagen: første lur er registreret
   put(code, 'p1', 'nap', now - 50*M, now - 10*M, []); await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   ok('dag: Dagen er åben, Natten før er lukket', st() === 'Natten før:false, Dagen:true', st());
   ok('dag: Dagen hedder "i dag"', tx($$(A, '.grp-h')[1]).includes('i dag · 1 lur'), tx($$(A, '.grp-h')[1]));
   // Nat: natten er startet
   put(code, 'n2', 'night', now - 5*M, null, []); await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   ok('nat: "I nat" vises og er åben, de andre er lukkede', st() === 'Natten før:false, Dagen:false, I nat:true', st());
   ok('nat: "Natten før" er natten før dagen', tx($$(A, '.grp-h')[0]).includes('1 opvågning')); }

 console.log('S. Samme rækkefølge overalt: ældste øverst');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime();
   const NOW = wallAt(T, 13, 0), realNow = A.w.Date.now; A.w.Date.now = () => NOW; // appens ur låses til kl. 13 i dag
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00' });
   put(code, 'n1', 'night', wallAt(T, -5, 0), wallAt(T, 6.5, 0), [{ start: wallAt(T, 1, 0), end: wallAt(T, 1, 10) }, { start: wallAt(T, 3, 0), end: wallAt(T, 3, 10), feed: true }]);
   put(code, 'p1', 'nap', wallAt(T, 9, 0), wallAt(T, 10, 0), []); put(code, 'p2', 'nap', wallAt(T, 11.5, 0), wallAt(T, 12, 0), []);
   await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   const naps = $$(A, '.grp-box .swipe.nap .item').map(x => x.dataset.id);
   ok('Nu: lure med ældste øverst', naps.join(',') === 'p1,p2', naps.join(','));
   A.click('.grp-h[data-v$=":before"]'); await sleep(5); A.click('.foldline'); await sleep(5);
   const ws = $$(A, '.wrow').map(x => +x.dataset.ws);
   ok('Nu: opvågninger med ældste øverst', ws.length === 2 && ws[0] < ws[1], ws.join(','));
   A.click('[data-act="openDay"]'); await sleep(10);
   const dn = $$(A, '.swipe.nap .item').map(x => x.dataset.id);
   ok('Dage: lure med ældste øverst', dn.join(',') === 'p1,p2', dn.join(','));
   A.w.Date.now = realNow; }

 console.log('V. Gennemgang: rettelser');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime(), Y = wallAt(T, -24, 0);
   const realNow = A.w.Date.now; A.w.Date.now = () => T + 2*M; // kl. 00:02
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00' }); await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   A.click('[data-act="pick"][data-v="nap"]'); await sleep(5); A.click('.orb'); await sleep(20);
   const where = () => { const out = {}; for (const [p, d] of ST.docs) if (p.startsWith('families/' + code + '/days/')) for (const [id, x] of Object.entries(d.sessions || {})) if (x.type === 'nap') out[p.split('/').pop()] = x.start; return out; };
   ok('lur startet kl. 00:02 ligger i dag', where()[key(T)] === T + 2*M, JSON.stringify(where()));
   A.click('#toast [data-act="tMinus"]'); await sleep(30);
   ok('"−5 min" fra 00:02: først til hele 5 minutter (00:00), stadig i dag', where()[key(T)] === T && !where()[key(Y)], JSON.stringify(where()));
   A.click('#toast [data-act="tMinus"]'); await sleep(30);
   const w = where();
   ok('"−5 min" over midnat: luren ligger nu i går kl. 23:55', w[key(Y)] === T - 5*M && !w[key(T)], JSON.stringify(w));
   A.click('#toast [data-act="tMinus"]'); await sleep(30);
   ok('endnu "−5 min" virker på den flyttede lur (23:50)', where()[key(Y)] === T - 10*M, JSON.stringify(where()));
   A.w.Date.now = realNow;
   // En telefon med en gammel kopi af indstillingerne må ikke overskrive den andens ændringer
   const B = device('uB'); await sleep(30); B.d.getElementById('obCode').value = code; B.click('[data-act="join"]'); await sleep(60);
   A.click('.tabs [data-v="settings"]'); await sleep(5);
   const setVal = (X, id, v) => { const el = X.d.getElementById(id); el.value = v; el.dispatchEvent(new X.w.Event('change', { bubbles: true })); };
   B.click('.tabs [data-v="settings"]'); await sleep(5);
   // Begge ændrer samtidig, før ændringen når den anden telefon (som hvis B var offline)
   setVal(A, 'setFrom', '20:00'); setVal(B, 'setMicro', '25'); await sleep(40);
   const st = ST.docs.get('families/' + code).settings;
   ok('telefon B overskriver ikke telefon A´s nyere nattetid', st.nightFrom === '20:00' && st.microWake === 25, JSON.stringify(st));
   // Familie fra en ældre version (kun longNap): ny grænse for lange lure bevares efter genindlæsning
   ST.docs.get('families/' + code).settings = { name: 'Vincent', nightFrom: '20:00', nightTo: '07:00', longNap: 60 }; await flush(); await sleep(20);
   A.click('.tabs [data-v="settings"]'); await sleep(5); setVal(A, 'setLong', '120'); await sleep(30);
   const st2 = ST.docs.get('families/' + code).settings;
   ok('ny grænse gemmes sammen med den korte, så overgangen ikke sletter den', st2.longNap === 120 && st2.shortNap === 45, JSON.stringify(st2)); }

 console.log('Z. Udelad en dag eller en nat fra statistikken');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime();
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00' });
   for (let i = 1; i <= 8; i++) { const d0 = T - i*24*H, short = i === 3; // natten fra dag 4 til dag 3 er kun 6 t (ufuldstændig)
     put(code, 'n'+i, 'night', d0 - 4.5*H, d0 + (short ? 1.5 : 6.5)*H, []); put(code, 'p'+i, 'nap', d0 + 9*H, d0 + (i === 5 ? 9.2 : 10.5)*H, []); }
   const B = device('uB'); await sleep(30); B.d.getElementById('obCode').value = code; B.click('[data-act="join"]'); await sleep(60);
   await flush(); A.click('.tabs [data-v="insights"]'); A.click('[data-act="period"][data-v="7"]'); await sleep(20);
   const v = id => tx(A.d.querySelector(`.mcard[data-v="${id}"] .v`));
   const night0 = v('night'), sleep0 = v('sleep'), nap0 = v('nap');
   // Udelad den korte nat (den hører til dag 4, fører ind i dag 3)
   A.click('.tabs [data-v="days"]'); await sleep(10); A.click(`[data-act="openDay"][data-k="${key(T - 3*24*H)}"]`); await sleep(10);
   const nb = A.d.querySelector('[data-act="exNight"][data-id="n3"]');
   ok('dagsvisningen har kontakten "Natten til …" under Statistik (slået til)', !!nb && nb.checked && /^Natten til \S+$/.test(tx(nb.closest('.srow'))));
   ok('kontakterne står under Statistik, ikke ved Tilføj', !!nb.closest('.section') && tx(nb.closest('.section')).startsWith('Statistik'));
   A.click('[data-act="exNight"][data-id="n3"]'); await sleep(30);
   ok('natten er markeret og gemt', sess(code, 'n3').excluded === true && !A.d.querySelector('[data-act="exNight"][data-id="n3"]').checked && A.text().includes('udeladt'));
   B.click('.tabs [data-v="days"]'); await sleep(10); B.click(`[data-act="openDay"][data-k="${key(T - 3*24*H)}"]`); await sleep(10);
   ok('den anden telefon ser markeringen', B.d.querySelector('[data-act="exNight"][data-id="n3"]').checked === false);
   A.click('.tabs [data-v="insights"]'); await sleep(20);
   ok('nattesøvn pr. nat stiger, når den korte nat er udeladt', v('night') !== night0 && v('night') === '11 t', `${night0} → ${v('night')}`);
   ok('søvn pr. døgn regnes uden de to dage, natten strækker sig over', v('sleep') !== sleep0, `${sleep0} → ${v('sleep')}`);
   ok('linjen siger, at en nat er udeladt af jer', A.text().includes('1 nat udeladt af jer'));
   // Udelad en dag med en ufuldstændig lur
   A.click('.tabs [data-v="days"]'); await sleep(10); A.click(`[data-act="openDay"][data-k="${key(T - 5*24*H)}"]`); await sleep(10);
   A.click('[data-act="exDay"]'); await sleep(30);
   ok('dagen er markeret og gemt', ST.docs.get(`families/${code}/days/${key(T - 5*24*H)}`).excluded === true);
   A.click('.tabs [data-v="days"]'); await sleep(10);
   ok('Dage-listen viser "udeladt" ved dagen', tx(A.d.querySelector(`[data-act="openDay"][data-k="${key(T - 5*24*H)}"]`)).includes('udeladt'));
   A.click('.tabs [data-v="insights"]'); await sleep(20);
   ok('lur-søvn pr. dag regnes uden den udeladte dag', v('nap') === '1 t 30 min' && v('nap') !== nap0, `${nap0} → ${v('nap')}`);
   A.click('[data-act="fold"][data-v="g:how"]'); await sleep(10);
   ok('"Sådan regnes tallene" lister den udeladte dag og nat', A.text().includes('Udeladt af jer') && A.text().includes('Natten til'));
   // Rapporten
   A.click('[data-act="reportSheet"]'); await sleep(10); A.click('[data-act="dlHtml"]'); await sleep(40);
   const rep = await A.read(A.getCap());
   ok('rapporten lister det udeladte tydeligt', rep.includes('Udeladt fra tallene af jer:') && rep.includes('(dagen)') && rep.includes('natten til'));
   ok('rapporten mærker dagen og natten dag for dag og i nætterne', rep.includes('Dagen er udeladt fra tallene') && rep.includes('Natten er udeladt fra tallene') && rep.includes('natten er udeladt fra tallene'));
   A.click('[data-act="edClose"]');
   // Sikkerhedskopi frem og tilbage
   A.click('.tabs [data-v="settings"]'); await sleep(5); A.click('[data-act="backupSheet"]'); await sleep(5); A.click('[data-act="backupDl"]'); await sleep(80);
   const csv = await A.read(A.getCap());
   ok('sikkerhedskopien har kolonnen Udeladt og en række for dagen', csv.includes('"Udeladt"') && csv.includes('"Udeladt dag"'));
   const C = device('uC'); await sleep(40); C.d.getElementById('obName').value = 'Vincent';
   { const ie = C.d.getElementById('obInvite'); ie.value = invite(); ie.dispatchEvent(new C.w.Event('change', { bubbles: true })); } const inp = C.d.getElementById('obRestore'); Object.defineProperty(inp, 'files', { value: [new C.w.File([csv], 'kopi.csv', { type: 'text/csv' })], configurable: true });
   inp.dispatchEvent(new C.w.Event('change', { bubbles: true })); await until(() => C.sheet().includes('impGo') || C.sheet().includes('Opret familie fra sikkerhedskopi'), 3000); await sleep(20);
   ok('forhåndsvisningen nævner den udeladte dag', C.sheet().includes('1 dag udeladt fra statistikken'));
   C.click('[data-act="impGo"]'); await sleep(250);
   const nc = C.w.localStorage.getItem('babysovn:family');
   ok('markeringerne er gendannet i den nye familie', ST.docs.get(`families/${nc}/days/${key(T - 5*24*H)}`).excluded === true && Object.values(ST.docs.get(`families/${nc}/days/${key(T - 4*24*H)}`).sessions).some(x => x.excluded === true));
   // Medtag igen
   A.click('.tabs [data-v="days"]'); await sleep(10); A.click(`[data-act="openDay"][data-k="${key(T - 3*24*H)}"]`); await sleep(10); A.click('[data-act="exNight"][data-id="n3"]'); await sleep(30);
   ok('"medtag igen" fjerner markeringen', sess(code, 'n3').excluded === false); }

 console.log('AA. Amning efterfulgt af opvågning tæller som én opvågning');
 { reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now - 8*H), nightTo: hhmm(now + 6*H) });
   const n0 = now - 5*H; // amning 01:45–01:55 og opvågning 01:55–02:34 (som i eksemplet), plus en kort opvågning senere
   put(code, 'nn', 'night', n0, null, [{ start: n0 + 2*H, end: n0 + 2*H + 10*M, feed: true }, { start: n0 + 2*H + 10*M, end: n0 + 2*H + 49*M }, { start: n0 + 4*H, end: n0 + 4*H + 5*M }]);
   await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   const fold = () => tx(A.d.querySelector('.ncard .foldline'));
   ok('nattekortet: 2 opvågninger (amning + opvågning tæller som én)', fold().startsWith('2 opvågninger · 1 amning'), fold());
   A.click('.ncard .foldline'); await sleep(10);
   ok('registreringen, der fortsætter opvågningen, er markeret', $$(A, '.wrow').map(x => x.classList.contains('joined')).join(',') === 'false,true,false');
   A.click('.tabs [data-v="settings"]'); await sleep(5);
   ok('indstillingen findes med standard 5 min', A.d.getElementById('setMerge') && A.d.getElementById('setMerge').value === '5');
   const el = A.d.getElementById('setMerge'); el.value = '0'; el.dispatchEvent(new A.w.Event('change', { bubbles: true })); await sleep(30);
   ok('indstillingen gemmes for familien', ST.docs.get('families/' + code).settings.mergeWake === 0);
   A.click('.tabs [data-v="now"]'); await sleep(10);
   ok('slået fra: 3 opvågninger', fold().startsWith('3 opvågninger'), fold()); }

 console.log('AA. Opvågningslisten, Statistik-rækkefølge, vibration, zoom og overgange');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime(), Y = wallAt(T, -24, 0);
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00', mergeWake: 5, microWake: 15 });
   put(code, 'n0', 'night', wallAt(Y, -4.5, 0), wallAt(Y, 6.5, 0), []);
   put(code, 'n1', 'night', wallAt(Y, 19.2, 0), wallAt(T, 7, 0), [{ start: wallAt(T, 1.75, 0), end: wallAt(T, 1.75, 10), feed: true }, { start: wallAt(T, 1.75, 10), end: wallAt(T, 2.5, 4) }, { start: wallAt(T, 3, 5), end: wallAt(T, 3, 6) }]);
   const calls = []; A.w.navigator.vibrate = p => { calls.push(p); return true; };
   await flush(); A.click('.tabs [data-v="days"]'); await sleep(10); A.click(`[data-act="openDay"][data-k="${key(Y)}"]`); await sleep(10);
   $$(A, '.foldline').find(f => tx(f).includes('amning')).click(); await sleep(10);
   ok('foldelinjen tæller amning + opvågning i forlængelse som én', $$(A, '.foldline').some(f => tx(f).startsWith('2 opvågninger · 1 amning')));
   const rows = $$(A, '.wrow').map(r => r.className);
   ok('amning + opvågning i forlængelse: tæt sammen (jfirst/joined)', rows[0].includes('jfirst') && rows[1].includes('joined'), rows.join(' | '));
   const lab = $$(A, '.wrow .l').map(tx);
   ok('opvågning, der tæller som vågentid, står med "vågen" (fremhævet)', lab[1].includes('39 min vågen') && !!$$(A, '.wrow')[1].querySelector('.awk'), lab.join(' | '));
   ok('amning og kort opvågning (tæller som søvn) står ens uden "vågen"', !lab[0].includes('vågen') && !lab[2].includes('vågen') && !$$(A, '.wrow')[2].querySelector('.awk'), lab.join(' | '));
   ok('ingen nedtoning af opvågninger længere', !A.d.querySelector('.wrow.sl'));
   A.click('.tabs [data-v="insights"]'); await sleep(10); A.click('[data-act="reportSheet"]'); await sleep(10); A.click('[data-act="dlHtml"]'); await sleep(40);
   const repAA = await A.read(A.getCap()); A.click('[data-act="edClose"]'); await sleep(5);
   ok('rapporten markerer det samme: "39 min vågen", ikke den korte eller amningen', repAA.includes('<span class="awk">39 min vågen</span>') && !repAA.includes('1 min vågen') && !repAA.includes('10 min vågen'));
   A.click('.tabs [data-v="days"]'); await sleep(10); A.click(`[data-act="openDay"][data-k="${key(Y)}"]`); await sleep(10);
   ok('ingen pil foran tidspunktet', !A.text().includes('↳'));
   const lbls = $$(A, '.statsec .srow > span:first-child').map(tx);
   ok('Statistik: natten før, dagen, natten efter', lbls.length === 3 && /^Natten til/.test(lbls[0]) && lbls[1] === 'Dagen' && /^Natten til/.test(lbls[2]), lbls.join(' | '));
   calls.length = 0; A.click('.tabs [data-v="insights"]'); await sleep(10);
   ok('vibration ved skift af fane (meget kort)', calls.length === 1 && calls[0] === 8, JSON.stringify(calls));
   ok('ny skærm glider frem (overgang)', A.d.getElementById('view').classList.contains('enter'));
   A.click('[data-act="fold"][data-v="g:i-nat"]'); await sleep(10);
   ok('gruppe, der foldes ud, glider frem', !!A.d.querySelector('.list.opening'));
   A.click('.tabs [data-v="settings"]'); await sleep(10);
   const hs = A.d.getElementById('setHaptic');
   ok('Indstillinger: kontakten "Vibration ved tryk" (slået til)', !!hs && hs.checked);
   hs.checked = false; hs.dispatchEvent(new A.w.Event('change', { bubbles: true })); await sleep(10);
   calls.length = 0; A.click('.tabs [data-v="now"]'); await sleep(10);
   ok('slået fra: ingen vibration', calls.length === 0 && A.w.localStorage.getItem('babysovn:haptic') === 'off');
   ok('zoom er slået fra i viewport', A.d.querySelector('meta[name="viewport"]').content.includes('user-scalable=no')); }

 console.log('J. "Ret" i beskeden åbner opvågningen');
 { reset(); const { A } = await family(); A.click('.tabs [data-v="now"]'); A.click('[data-act="pick"][data-v="night"]'); A.click('[data-act="orb"]'); await sleep(3100); A.click('[data-act="orb"]'); await sleep(20);
   A.click('[data-act="tEdit"]'); await sleep(10);
   ok('beskeden efter opvågning åbner opvågningens ark', A.sheet().includes('Ret opvågning')); }

 done();
})().catch(e => { console.log('EXC', e.stack); process.exit(1); });
