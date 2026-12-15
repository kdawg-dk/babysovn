// Funktionstests: Nu: cirklen, felter, beskeder, nattens start og morgenen. Fælles opsætning som i de øvrige features-*.test.js.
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

 console.log('N. Hold-knap, næste lur og forslag til sluttid');
 { reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now - 8*H), nightTo: hhmm(now + 1*H) }); // morgenvinduet er nu
   put(code, 'nn', 'night', now - 5*H, null, []); await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   const orb = () => A.d.querySelector('.orb');
   const down = () => orb().dispatchEvent(new A.w.Event('pointerdown', { bubbles: true }));
   const up = () => A.d.dispatchEvent(new A.w.Event('pointerup', { bubbles: true }));
   const clickOrb = () => orb().dispatchEvent(new A.w.MouseEvent('click', { bubbles: true }));
   ok('ingen separat knap under cirklen', !A.d.querySelector('[data-hold], [data-act="endNight"]'));
   ok('om morgenen: langt tryk er slået til og hjælpeteksten vises', orb().dataset.long === '1' && tx(A.d.querySelector('.holdhint')) === 'Hold cirklen nede for op for dagen');
   down(); await sleep(1500); up(); clickOrb(); await sleep(20);
   ok('slip midt i (1–2 s): ingenting, og beskeden siger, at et kort tryk virker', sess(code, 'nn').end == null && sess(code, 'nn').wakings.length === 0 && A.toast().includes('Et kort tryk registrerer en opvågning'), A.toast());
   await sleep(800);
   down(); await sleep(900); up(); clickOrb(); await sleep(30);
   ok('et søvnigt tryk på 0,9 sekund registrerer en opvågning', sess(code, 'nn').end == null && sess(code, 'nn').wakings.length === 1, JSON.stringify(sess(code, 'nn').wakings));
   await sleep(3200); clickOrb(); await sleep(3200); // sover igen
   down(); await sleep(1150);
   ok('efter 1 sekund vises "Op for dagen…" i cirklen', !!A.d.querySelector('.orb .press') && tx(A.d.querySelector('.orb .press')).startsWith('Op for dagen'));
   await sleep(1000);
   ok('hold knap 2 sekunder: natten afsluttes', sess(code, 'nn').end != null && A.toast().startsWith('Op for dagen'), A.toast());
   up(); clickOrb(); await sleep(20);
   ok('slippet efter et langt tryk starter ikke en ny søvn', ![...ST.docs.values()].some(d => d.sessions && Object.values(d.sessions).some(x => x.end == null)));
   // Uden for morgenvinduet
   reset(); const o2 = await family('Vincent'); setSettings(o2.code, { nightFrom: hhmm(now - 3*H), nightTo: hhmm(now + 6*H) });
   put(o2.code, 'n2', 'night', now - 2*H, null, []); await flush(); o2.A.click('.tabs [data-v="now"]'); await sleep(10);
   const orb2 = o2.A.d.querySelector('.orb');
   ok('om natten: langt tryk er slået fra og ingen hjælpetekst', orb2.dataset.long === '0' && !o2.A.d.querySelector('.holdhint'));
   orb2.dispatchEvent(new o2.A.w.Event('pointerdown', { bubbles: true })); await sleep(1650);
   ok('om natten: langt tryk afslutter ikke natten', sess(o2.code, 'n2').end == null);
   o2.A.d.dispatchEvent(new o2.A.w.Event('pointerup', { bubbles: true })); await sleep(10);
   o2.A.click('.foldline'); await sleep(5); o2.A.click('.addw'); await sleep(10);
   const card = o2.A.d.querySelector('#sheet > .card'), grab = card.querySelector('.grab');
   grab.dispatchEvent(new o2.A.w.MouseEvent('pointerdown', { bubbles: true, clientY: 300 }));
   o2.A.d.dispatchEvent(new o2.A.w.MouseEvent('pointermove', { bubbles: true, clientY: 420 }));
   o2.A.d.dispatchEvent(new o2.A.w.MouseEvent('pointerup', { bubbles: true, clientY: 420 })); await sleep(10);
   ok('træk ned lukker arket', o2.A.d.getElementById('sheet').hidden);
   // Swipe mellem dage
   o2.A.click('.tabs [data-v="now"]'); o2.A.click('[data-act="openDay"]'); await sleep(10);
   const title = () => tx(o2.A.d.querySelector('#view h1'));
   const t0 = title();
   o2.A.d.getElementById('view').dispatchEvent(new o2.A.w.MouseEvent('pointerdown', { bubbles: true, clientX: 300, clientY: 500 }));
   o2.A.d.dispatchEvent(new o2.A.w.MouseEvent('pointerup', { bubbles: true, clientX: 150, clientY: 510 })); await sleep(10);
   ok('swipe til højre er blokeret for i morgen (i dag er seneste)', title() === t0);
   o2.A.d.getElementById('view').dispatchEvent(new o2.A.w.MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 500 }));
   o2.A.d.dispatchEvent(new o2.A.w.MouseEvent('pointerup', { bubbles: true, clientX: 260, clientY: 505 })); await sleep(10);
   ok('swipe mod højre viser dagen før', title() !== t0, title());
   o2.A.d.getElementById('view').dispatchEvent(new o2.A.w.MouseEvent('pointerdown', { bubbles: true, clientX: 100, clientY: 300 }));
   o2.A.d.dispatchEvent(new o2.A.w.MouseEvent('pointerup', { bubbles: true, clientX: 150, clientY: 500 })); await sleep(10);
   ok('lodret bevægelse skifter ikke dag', title() !== t0);
   // Næste lur som klokkeslæt: 4 dage med vågenvindue på 2 t
   reset(); const f = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0);
   for (let i = 1; i <= 4; i++) { const d0 = b.getTime() - i*24*H; put(f.code, 'n'+i, 'night', d0 - 5*H, d0 + 7*H, []); put(f.code, 'p'+i, 'nap', d0 + 9*H, d0 + 10*H, []); put(f.code, 'q'+i, 'nap', d0 + 12*H, d0 + 13*H, []); }
   const t = Date.now(); put(f.code, 'last', 'nap', t - 2.5*H, t - 30*M, []);
   setSettings(f.code, { nightFrom: hhmm(t + 6*H), nightTo: hhmm(t - 10*H) }); await flush();
   f.A.click('.tabs [data-v="now"]'); await sleep(10);
   const nl = tx(f.A.d.querySelector('.nextline'));
   const exp = new Date(Math.round((t - 30*M + 2*H) / (5*M)) * 5*M);
   ok('næste lur vises som klokkeslæt', nl === 'Næste lur typisk ca. kl. ' + String(exp.getHours()).padStart(2,'0') + ':' + String(exp.getMinutes()).padStart(2,'0'), nl);
   // Forslag til sluttid for ny lur (typisk lur = 1 t)
   addNapOf(f.A); await sleep(10);
   ok('forslaget forklares', f.A.sheet().includes('Foreslået ud fra typisk lur (1 t)'), f.A.sheet().slice(0, 300));
   const setDt = (id, v) => { const el = f.A.d.getElementById(id); el.dataset.v = String(v); el.dispatchEvent(new f.A.w.Event('change', { bubbles: true })); };
   const st = Math.floor((t - 5*H) / (5*M)) * 5*M; setDt('edStart', st); await sleep(10);
   ok('sluttid følger starttid (start + 1 t)', +f.A.d.getElementById('edEnd').dataset.v === st + H, new Date(+f.A.d.getElementById('edEnd').dataset.v).toTimeString());
   setDt('edEnd', st + 70*M); await sleep(10);
   ok('rettet sluttid: forklaringen forsvinder', !f.A.sheet().includes('Foreslået'));
   setDt('edStart', st - 30*M); await sleep(10);
   ok('rettet sluttid flyttes ikke længere', +f.A.d.getElementById('edEnd').dataset.v === st + 70*M);
   f.A.click('[data-act="edClose"]'); addNapOf(f.A); await sleep(10);
   const st2 = Math.floor((t - 20*M) / (5*M)) * 5*M; setDt('edStart', st2); await sleep(10);
   ok('forslag lægges aldrig i fremtiden', +f.A.d.getElementById('edEnd').dataset.v <= Date.now());
   f.A.click('[data-act="edClose"]');
   // Forslag for ny opvågning: typisk opvågning 10 min, amning 25 min
   reset(); const g = await family('Vincent'); const n0 = Date.now();
   for (let i = 1; i <= 3; i++) { const s0 = n0 - i*24*H - 10*H; put(g.code, 'w'+i, 'night', s0, s0 + 11*H, [{ start: s0 + 2*H, end: s0 + 2*H + 10*M }, { start: s0 + 5*H, end: s0 + 5*H + 25*M, feed: true }]); }
   put(g.code, 'cur', 'night', n0 - 5*H, null, []); setSettings(g.code, { nightFrom: hhmm(n0 - 8*H), nightTo: hhmm(n0 + 3*H) }); await flush();
   g.A.click('.tabs [data-v="now"]'); await sleep(10); g.A.click('.foldline'); await sleep(5); g.A.click('.addw'); await sleep(10);
   const ws = Math.floor((n0 - 3*H) / (5*M)) * 5*M; const el = g.A.d.getElementById('wkStart'); el.dataset.v = String(ws); el.dispatchEvent(new g.A.w.Event('change', { bubbles: true })); await sleep(10);
   ok('ny opvågning: slut = start + typisk opvågning (10 min)', +g.A.d.getElementById('wkEnd').dataset.v === ws + 10*M);
   { const cb = g.A.d.getElementById('wkFeedCb'); cb.checked = true; cb.dispatchEvent(new g.A.w.Event('change', { bubbles: true })); } await sleep(10);
   ok('amning: slut = start + typisk amning (25 min)', +g.A.d.getElementById('wkEnd').dataset.v === ws + 25*M && g.A.sheet().includes('typisk amning (25 min)')); }

 console.log('P. Tre slags lure og tidspunkt for op for dagen');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const Y = b.getTime() - 24*H;
   // Gammel indstilling: kun én grænse (1 t) → de nye standardværdier bruges
   // Som en familie fra en tidligere version: kun longNap, ingen shortNap
   ST.docs.get('families/' + code).settings = { name: 'Vincent', nightFrom: '19:00', nightTo: '07:00', longNap: 60, microWake: 15, feedAsSleep: true };
   [30, 50, 70, 95, 120].forEach((m, i) => put(code, 'q' + i, 'nap', Y - i*24*H + 10*H, Y - i*24*H + 10*H + m*M, []));
   await flush();
   A.click('.tabs [data-v="settings"]'); await sleep(10);
   const val = id => A.d.getElementById(id).value;
   ok('gammel grænse på 1 t erstattes af 45 min og 1 t 30 min', val('setShort') === '45' && val('setLong') === '90', val('setShort') + '/' + val('setLong'));
   ok('ny række: op for dagen (standard 2 t før = kl. 05:00)', val('setLead') === '120' && A.text().includes('Op for dagen') && A.d.querySelector('#setLead option:checked').textContent === 'kl. 05:00');
   const setVal = (id, v) => { const el = A.d.getElementById(id); el.value = v; el.dispatchEvent(new A.w.Event('change', { bubbles: true })); };
   setVal('setLong', '60'); await sleep(30); setVal('setShort', '60'); await sleep(30);
   const st = ST.docs.get('families/' + code).settings;
   ok('lang lur bliver altid længere end kort', st.shortNap === 60 && st.longNap === 75, st.shortNap + '/' + st.longNap);
   A.click('.tabs [data-v="settings"]'); await sleep(10);
   ok('valgmuligheder for lang lur er kun længere end kort', [...A.d.querySelectorAll('#setLong option')].every(o => +o.value > 60));
   setVal('setShort', '45'); await sleep(30); setVal('setLong', '90'); await sleep(30);
   setVal('setLead', '60'); await sleep(30);
   ok('tidspunkt for op for dagen gemmes for familien', ST.docs.get('families/' + code).settings.morningLead === 60);
   A.click('.tabs [data-v="insights"]'); A.click('[data-act="period"][data-v="7"]'); await sleep(10);
   const g = A.d.querySelector('[data-act="fold"][data-v="g:i-dag"]'); if (g && g.getAttribute('aria-expanded') !== 'true') { A.click('[data-act="fold"][data-v="g:i-dag"]'); await sleep(10); }
   ok('Indsigt: typisk lurplan i Dag', !!A.d.querySelector('.plancard') && tx(A.d.querySelector('.plancard')).includes('1. lur'));
   A.click('.plancard'); await sleep(10);
   ok('lurarket: fordelingen på de tre slags lure', A.sheet().includes('1 kort, 2 mellemlange og 2 lange lure'), A.sheet().slice(0, 300));
   A.click('[data-act="edClose"]'); await sleep(5);
   // Langt tryk: med 1 t virker det først fra kl. 06:00
   const now = Date.now();
   put(code, 'nn', 'night', now - 5*H, null, []);
   setSettings(code, { nightFrom: hhmm(now - 8*H), nightTo: hhmm(now + 90*M), shortNap: 45, longNap: 90, morningLead: 60 }); await flush();
   A.click('.tabs [data-v="now"]'); await sleep(10);
   ok('1 t før: 1,5 t før nattetid slutter er der intet langt tryk', A.d.querySelector('.orb').dataset.long === '0' && !A.text().includes('Hold cirklen nede'));
   setSettings(code, { nightFrom: hhmm(now - 8*H), nightTo: hhmm(now + 90*M), shortNap: 45, longNap: 90, morningLead: 120 }); await flush();
   A.click('.tabs [data-v="now"]'); await sleep(10);
   ok('2 t før: nu virker det lange tryk', A.d.querySelector('.orb').dataset.long === '1' && A.text().includes('Hold cirklen nede')); }

 console.log('R. Udskiftelige felter under tidslinjen');
 { reset(); const { A, code } = await family('Vincent'); const now = Date.now(), b = new Date(); b.setHours(0,0,0,0); const T = b.getTime();
   setSettings(code, { nightFrom: hhmm(now + 6*H), nightTo: hhmm(now - 9*H) });
   // 5 tidligere døgn med samme mønster: nat til kl. 06, lur 09–10. I dag: nat til kl. 06, ingen lur endnu.
   for (let i = 1; i <= 6; i++) { const d0 = T - i*24*H; put(code, 'n'+i, 'night', d0 + 19*H, d0 + 30*H, []); if (i <= 5) put(code, 'p'+i, 'nap', d0 + 9*H, d0 + 10*H, []); }
   await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   const tiles = () => $$(A, '.tilesnow .tilebtn').map(t => (t.querySelector('.auto') ? '◐' : '') + tx(t.querySelector('.l')) + '=' + tx(t.querySelector('.v')));
   const t0 = tiles();
   ok('standard om dagen: Søvn · Vågen · ◐ Ift. typisk', t0[0].startsWith('Søvn=') && t0[1].startsWith('Vågen=') && t0[2].startsWith('◐Ift. typisk='), t0.join(' | '));
   // Forventet: i dag har han sovet 00–06 (6 t); typisk på samme klokkeslæt 6 t + lur 09–10 hvis klokken er efter 10
   const tod = (now - T) / H, typ = 6 + Math.max(0, Math.min(tod, 10) - 9), diff = 6 - Math.min(tod, 6) * 0 - typ;
   ok('"ift. typisk" regnes rigtigt', Math.abs(diff) < 5/60 ? t0[2].endsWith('Som typisk') : t0[2].includes(diff < 0 ? '−' : '+'), t0[2] + ' (forventet ' + diff.toFixed(2) + ' t)');
   A.click('.tilesnow .tilebtn'); await sleep(10);
   ok('tryk viser alle tal grupperet i I dag, I nat og Døgnet med forklaring', A.sheet().includes('Tal lige nu') && ['I dag', 'I nat', 'Døgnet'].every(g => $$(A, '#sheet .tsec').map(tx).includes(g)) && A.sheet().includes('Længste søvnstræk') && A.sheet().includes('Søvn de seneste 24 t') && A.sheet().includes('siden midnat'));
   A.click('[data-act="edClose"]');
   // Langt tryk på felt 1 åbner valg
   const t1 = A.d.querySelectorAll('.tilesnow .tilebtn')[0];
   t1.dispatchEvent(new A.w.Event('pointerdown', { bubbles: true })); await sleep(650); A.d.dispatchEvent(new A.w.Event('pointerup', { bubbles: true })); await sleep(400);
   ok('langt tryk åbner valg for feltet', A.sheet().includes('Felt 1') && A.sheet().includes('Om dagen') && !!A.d.querySelector('.pickrow.on[data-m="sleep"]'));
   A.click('.pickrow[data-m="naps"]'); await sleep(10);
   ok('valgt tal vises med det samme', tiles()[0].startsWith('◐Lure=0'), tiles()[0]);
   A.click('[data-act="tileSame"]'); await sleep(10);
   ok('"hele døgnet": fast felt uden ◐', tiles()[0] === 'Lure=0', tiles()[0]);
   ok('valget huskes på telefonen', JSON.parse(A.w.localStorage.getItem('babysovn:tiles'))[0].d === 'naps');
   A.click('[data-act="tilePhase"][data-v="n"]'); await sleep(5); A.click('.pickrow[data-m="wakes"]'); await sleep(10);
   ok('forskelligt dag og nat giver ◐', tiles()[0].startsWith('◐Lure'), tiles()[0]);
   A.click('[data-act="edClose"]');
   // Om natten skifter de automatiske felter
   put(code, 'nn', 'night', now - 2*H, null, [{ start: now - H, end: now - H + 5*M }]); await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   const tn = tiles();
   ok('om natten: felt 1 viser opvågninger, felt 3 længste stræk', tn[0].startsWith('◐Opvågninger=1') && tn[2].startsWith('◐Længste stræk='), tn.join(' | '));
   ok('om natten: Vågen er stadig fast', tn[1].startsWith('Vågen='));
   A.click('.tilesnow .tilebtn'); await sleep(5); A.click('[data-act="tileEdit"][data-i="0"]'); await sleep(5); A.click('[data-act="tileReset"]'); await sleep(10);
   ok('nulstil giver standard igen', tiles()[0].startsWith('Søvn=') && !A.w.localStorage.getItem('babysovn:tiles'), tiles()[0]); }

 console.log('U. "−5 min" rammer den rigtige opvågning, selv når listen ændres imens');
 { reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now - 8*H), nightTo: hhmm(now + 6*H) });
   put(code, 'nn', 'night', now - 3*H, null, [{ start: now - 2*H, end: now - 2*H + 10*M }]); await flush();
   A.click('.tabs [data-v="now"]'); await sleep(10); A.click('.orb'); await sleep(20);
   const mine = sess(code, 'nn').wakings.find(w => w.end == null).start;
   // Den anden telefon tilføjer samtidig en tidligere opvågning, så rækkefølgen i listen ændres
   const d = [...ST.docs.entries()].find(([p, v]) => v.sessions && v.sessions.nn)[1];
   d.sessions.nn.wakings.unshift({ start: now - 150*M, end: now - 140*M, feed: false }); await flush(); await sleep(20);
   A.click('#toast [data-act="tMinus"]'); await sleep(20);
   const ws = sess(code, 'nn').wakings;
   ok('min opvågning er flyttet til forrige hele 5 minutter', ws.some(w => w.end == null && w.start === Math.ceil(mine / (5*M)) * 5*M - 5*M), JSON.stringify(ws.map(w => [w.start - now, w.end && w.end - now])));
   ok('de andre opvågninger er urørte', ws.some(w => w.start === now - 150*M) && ws.some(w => w.start === now - 2*H)); }

 console.log('W. Felt: vågen i dag (fra op til puttetid)');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime();
   const realNow = A.w.Date.now; A.w.Date.now = () => wallAt(T, 13, 0); // kl. 13:00
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00' });
   put(code, 'n0', 'night', wallAt(T, -4.5, 0), wallAt(T, 6.5, 0), [{ start: wallAt(T, 2, 0), end: wallAt(T, 2, 30) }]); // op kl. 06:30, lang opvågning kl. 02 (tæller ikke med)
   put(code, 'p1', 'nap', wallAt(T, 9, 0), wallAt(T, 10, 0), []); put(code, 'p2', 'nap', wallAt(T, 11.5, 0), wallAt(T, 12, 0), []);
   await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   // Læg det nye tal i felt 3 (om dagen og om natten)
   A.click('.tilesnow .tilebtn'); await sleep(5); A.click('[data-act="tileEdit"][data-i="2"]'); await sleep(5);
   A.click('.pickrow[data-m="dayAwake"]'); await sleep(5); A.click('[data-act="tileSame"]'); await sleep(5); A.click('[data-act="edClose"]'); await sleep(10);
   const t3 = () => { const t = $$(A, '.tilesnow .tilebtn')[2]; return tx(t.querySelector('.l')) + '=' + tx(t.querySelector('.v')); };
   ok('om dagen: fra kl. 06:30 til 13:00 minus 1 t 30 min lur = 5 t', t3() === 'Vågen i dag=5 t', t3());
   ok('"Vågen" (fra midnat) er noget andet: tæller nattens opvågning og tiden før 06:30 med', tx($$(A, '.tilesnow .tilebtn')[1].querySelector('.v')) !== '5 t');
   // Natten starter kl. 12:30: tallet fryses ved puttetid
   put(code, 'n1', 'night', wallAt(T, 12.5, 0), null, []); await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   ok('om natten: dagen, der lige er slut (06:30–12:30 minus lure = 4 t 30 min)', t3() === 'Vågen i dag=4 t 30 min', t3());
   ok('"Dagen" i Seneste viser de samme to lure', tx(A.d.querySelector('.grp-h[data-v$=":day"]')).includes('2 lure'));
   A.click('.tilesnow .tilebtn'); await sleep(5);
   ok('arket skelner mellem de to vågen-tal', A.sheet().includes('Vågentid om dagen') && A.sheet().includes('fra op for dagen til puttetid') && A.sheet().includes('siden midnat'));
   A.click('[data-act="edClose"]'); A.w.Date.now = realNow; }

 console.log('AB. "−5 min" i beskeden følger hele 5 minutter, som i redigeringen');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime();
   const NOW = wallAt(T, 20, 58), realNow = A.w.Date.now; A.w.Date.now = () => NOW; // kl. 20:58
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00' });
   put(code, 'nn', 'night', wallAt(T, 19.5, 0), null, [{ start: wallAt(T, 20, 40), end: null }]);
   await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   A.click('.orb'); await sleep(20); // Vincent sover igen kl. 20:58
   const end = () => sess(code, 'nn').wakings[0].end, t = x => new Date(x).toTimeString().slice(0, 5);
   ok('opvågningen slutter kl. 20:58', t(end()) === '20:58', t(end()));
   A.click('#toast [data-act="tMinus"]');
   ok('første "−5 min": 20:55', await until(() => t(end()) === '20:55'), t(end()));
   A.click('#toast [data-act="tMinus"]');
   ok('andet "−5 min": 20:50', await until(() => t(end()) === '20:50'), t(end()));
   A.w.Date.now = realNow; }

 console.log('AE. Kort tryk på cirklen om morgenen virker, som på iPhone (trykket går til den cirkel, fingeren ramte)');
 for (const [label, inMorning] of [['om morgenen (langt tryk aktivt)', true], ['midt om natten', false]]) {
   reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now - 10*H), nightTo: hhmm(now + (inMorning ? 67*M : 5*H)), morningLead: 120 });
   put(code, 'n', 'night', now - 10*H, null, [{ start: now - 13*M, end: null, feed: true }]);
   await flush(); A.click('.tabs [data-v="now"]'); await sleep(20);
   const orb = A.d.querySelector('.orb');
   ok(`${label}: langt tryk ${inMorning ? 'er' : 'er ikke'} aktivt`, orb.dataset.long === (inMorning ? '1' : '0'));
   orb.dispatchEvent(new A.w.Event('pointerdown', { bubbles: true })); await sleep(120);
   A.d.dispatchEvent(new A.w.Event('pointerup', { bubbles: true }));
   ok(`${label}: cirklen tegnes ikke om, når fingeren løftes`, orb.isConnected);
   orb.dispatchEvent(new A.w.MouseEvent('click', { bubbles: true })); await sleep(40);
   ok(`${label}: "sover igen" registreres (amning bevares)`, sess(code, 'n').wakings[0].end != null && sess(code, 'n').wakings[0].feed === true, JSON.stringify(sess(code, 'n').wakings));
 }

 console.log('AF. Tidsvælgeren går på minuttet, −5/+5 i hele 5 minutter');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const Y = b.getTime() - 24*H;
   put(code, 'p', 'nap', wallAt(Y, 9, 3), wallAt(Y, 10, 12), []); await flush();
   A.click('.tabs [data-v="days"]'); await sleep(10); A.click(`[data-act="openDay"][data-k="${key(Y)}"]`); await sleep(10);
   A.click('[data-act="edit"][data-id="p"]'); await sleep(10);
   const fid = A.d.querySelector('#sheet [data-act^="pick"]').dataset.v || A.d.querySelector('#sheet [data-act^="pick"]').id;
   A.click('#sheet [data-act^="pick"]'); await sleep(20);
   const opts = $$(A, '#picker .wheel[data-w="m"] .wopt').map(tx);
   ok('minuthjulet har alle 60 minutter', opts.length === 60 && opts[0] === '00' && opts[7] === '07' && opts[59] === '59', opts.length);
   ok('det aktuelle minut (03) er valgt', tx($$(A, '#picker .wheel[data-w="m"] .wopt')[+A.d.querySelector('#picker .wheel[data-w="m"]').dataset.sel]) === '03'); }

 console.log('AG. Nattens start: hængende typevalg, delt nat og to samtidige starter');
 { // 1. "Lur" valgt for længe siden (luren blev startet på den anden telefon) må ikke bruges kl. 19:25
   reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now - 25*M), nightTo: hhmm(now + 11*H) });
   put(code, 'p1', 'nap', now - 6*H, now - 5*H, []); await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   A.click('[data-act="pick"][data-v="nap"]'); await sleep(10);
   put(code, 'p2', 'nap', Date.now() + 1000, Date.now() + 2000, []); await flush(); await sleep(20); // luren startet andetsteds
   A.click('.orb'); await sleep(40);
   if (A.d.querySelector('#sheet [data-act="cfYes"]')) { A.click('#sheet [data-act="cfYes"]'); await sleep(40); } // "Der er lige blevet registreret" → ja
   const ss = Object.values(ST.docs.get(`families/${code}/days/${key(now)}`).sessions).filter(s => s.end == null);
   ok('et gammelt "Lur"-valg bruges ikke: tryk i nattetiden starter nattesøvn', ss.length === 1 && ss[0].type === 'night' && !ss[0].manual, JSON.stringify(ss)); }
 { // 2. Natten registreret som lur 19:25, vågnede 21:15, sover igen 21:18 → natten fortsætter (ingen ny nat)
   reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now - 2*H - 55*M), nightTo: hhmm(now + 9*H) }); // som 19:00
   put(code, 'a', 'nap', now - 2*H - 30*M, now - 3*M, []); // som 19:25–21:15, nu er 21:18
   const d = ST.docs.get(`families/${code}/days/${key(now - 2*H)}`); d.sessions.a.manual = true; await flush();
   A.click('.tabs [data-v="now"]'); await sleep(10); A.click('.orb'); await sleep(40);
   const all = Object.values(ST.docs.get(`families/${code}/days/${key(now - 2*H)}`).sessions);
   const a = all.find(s => s.id === 'a' || s.start === now - 2*H - 30*M) || sess(code, 'a');
   ok('ingen ny nat: kun én søvn i aften', all.length === 1, JSON.stringify(all.map(s => [s.type, s.end])));
   ok('søvnen fortsætter som nat (ikke lur), i gang', a.type === 'night' && a.end == null && !a.manual, JSON.stringify(a));
   ok('pausen 21:15–21:18 er en opvågning', (a.wakings || []).some(w => w.start === now - 3*M && w.end != null), JSON.stringify(a.wakings));
   ok('beskeden siger, at natten fortsætter', A.toast().startsWith('Natten fortsætter'), A.toast());
   A.click('.tabs [data-v="now"]'); await sleep(10);
   ok('"I nat" viser én nattesøvn', $$(A, '.nightcard, .card .item').filter(x => /Nattesøvn/.test(tx(x))).length <= 1); }
 { // 3. En kort aftenlur, der startede før nattetiden, slås ikke sammen med natten
   reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now - 30*M), nightTo: hhmm(now + 11*H) });
   put(code, 'c', 'nap', now - 60*M, now - 20*M, []); await flush();
   A.click('.tabs [data-v="now"]'); await sleep(10); A.click('.orb'); await sleep(40);
   const ent = Object.entries(ST.docs.get(`families/${code}/days/${key(now)}`).sessions), all = ent.map(([, s]) => s), c0 = (ent.find(([id]) => id === 'c') || [])[1];
   ok('aftenluren er uændret, og natten starter for sig', all.length === 2 && c0 && c0.end === now - 20*M && c0.type === 'nap' && all.some(s => s.type === 'night' && s.end == null), JSON.stringify(ent.map(([id, s]) => [id, s.type, s.end]))); }
 { // 4. To telefoner trykker "sover" i samme øjeblik: kun én søvn
   reset(); const { A: K, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now - 30*M), nightTo: hhmm(now + 11*H) });
   const W = device('uW'); await sleep(30); W.d.getElementById('obCode').value = code; W.click('[data-act="join"]'); await sleep(80);
   await flush(); K.click('.tabs [data-v="now"]'); W.click('.tabs [data-v="now"]'); await sleep(20);
   K.click('.orb'); W.click('.orb'); await sleep(150);
   const open = Object.values((ST.docs.get(`families/${code}/days/${key(now)}`) || { sessions: {} }).sessions).filter(s => s.end == null);
   ok('to samtidige tryk på "sover": én søvn i gang', open.length === 1, open.length); }

 console.log('AI. Faldt selv til ro');
 { reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now - 3*H), nightTo: hhmm(now + 8*H) });
   put(code, 'n', 'night', now - 2*H, null, [{ start: now - 90*M, end: now - 80*M, feed: false, self: true }]);
   await flush(); A.click('.tabs [data-v="now"]'); await sleep(10);
   A.click('.orb'); await sleep(30); // han vågner
   const ws = () => sess(code, 'n').wakings, open = () => ws().find(w => w.end == null);
   ok('ny opvågning: udgangspunktet er "med hjælp" (gemt som ikke selv)', open() && open().self === false, JSON.stringify(open()));
   const chips = $$(A, '.chiprow .chip').map(tx);
   ok('knapperne "Faldt selv til ro" og "Amning" står side om side', chips.length === 2 && chips[0] === 'Faldt selv til ro' && chips[1] === 'Amning', chips.join(' | '));
   A.click('[data-act="selfCalm"]'); await sleep(30);
   ok('tryk "Faldt selv til ro": markeret', open().self === true && tx(A.d.querySelector('[data-act="selfCalm"]')).startsWith('✓'));
   A.click('[data-act="feed"]'); await sleep(30);
   ok('tryk "Amning": amning til, "faldt selv til ro" fra (de udelukker hinanden)', open().feed === true && open().self === false);
   A.click('[data-act="selfCalm"]'); await sleep(30);
   ok('tryk "Faldt selv til ro" igen: amning slås fra', open().self === true && open().feed === false);
   await sleep(3100); A.click('.orb'); await sleep(30); // sover igen (efter beskyttelsen mod dobbelttryk)
   ok('beskeden er uændret (−5 min og Ret)', !A.d.getElementById('tMinus').hidden && !A.d.getElementById('tEdit').hidden && !A.d.getElementById('toast').textContent.includes('selv'));
   A.click('.tabs [data-v="now"]'); await sleep(10);
   if (A.d.querySelector('[data-act="fold"][data-v$=":tonight"]') && A.d.querySelector('[data-act="fold"][data-v$=":tonight"]').getAttribute('aria-expanded') === 'false') { A.click('[data-act="fold"][data-v$=":tonight"]'); await sleep(10); }
   const fl = $$(A, '.foldline').map(tx).find(t => t.includes('opvågning'));
   ok('foldelinjen tæller "selv til ro"', !!fl && fl.includes('2 selv til ro'), fl);
   $$(A, '.foldline').find(f => tx(f).includes('opvågning')).click(); await sleep(10);
   ok('listen markerer opvågninger, han klarede selv', $$(A, '.wrow .selfc').length === 2 && tx(A.d.querySelector('.wrow .selfc')) === '· faldt selv til ro');
   // Ret opvågning: kontakten under Amning, og de udelukker hinanden
   A.click('.wrow'); await sleep(10);
   const sc = A.d.getElementById('wkSelfCb'), fc = A.d.getElementById('wkFeedCb');
   ok('Ret opvågning har kontakten "Faldt selv til ro" (slået til)', !!sc && sc.checked && A.sheet().includes('Faldt selv til ro'));
   fc.checked = true; fc.dispatchEvent(new A.w.Event('change', { bubbles: true })); await sleep(10);
   ok('Ret: amning til slår "faldt selv til ro" fra', A.d.getElementById('wkFeedCb').checked && !A.d.getElementById('wkSelfCb').checked);
   A.click('[data-act="wkSave"]'); await sleep(40);
   ok('Ret: gemt som amning, ikke selv', ws()[0].feed === true && ws()[0].self === false, JSON.stringify(ws()[0]));
   // Tal lige nu, Indsigt, rapport og sikkerhedskopi
   A.click('.tabs [data-v="now"]'); await sleep(10); A.click('.tilesnow .tilebtn'); await sleep(10);
   const tr = $$(A, '#sheet .trow').map(tx).find(t => t.startsWith('Klaret selv'));
   ok('"Tal lige nu": Klaret selv i nat "1 af 2"', !!tr && tr.includes('1 af 2'), tr);
   A.click('[data-act="edClose"]'); await sleep(5); }
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime();
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00' });
   for (let i = 1; i <= 4; i++) { const d0 = T - i*24*H; put(code, 'n'+i, 'night', d0 - 4.5*H, d0 + 6.5*H, i <= 2 ? [{ start: d0 + H, end: d0 + H + 5*M, self: true }, { start: d0 + 3*H, end: d0 + 3*H + 20*M, self: false }] : [{ start: d0 + H, end: d0 + H + 5*M }]); put(code, 'p'+i, 'nap', d0 + 9*H, d0 + 10*H, []); }
   await flush(); A.click('.tabs [data-v="insights"]'); await sleep(20);
   const ng = A.d.querySelector('[data-act="fold"][data-v="g:i-nat"]'); if (ng && ng.getAttribute('aria-expanded') !== 'true') { A.click('[data-act="fold"][data-v="g:i-nat"]'); await sleep(10); }
   const card = A.d.querySelector('.mcard[data-v="selfPct"]');
   ok('Indsigt → Nat: "Opvågninger klaret selv" i procent (kun nætter, hvor det er angivet)', !!card && tx(card.querySelector('.v')) === '50 %', card && tx(card));
   A.click('[data-act="reportSheet"]'); await sleep(10); A.click('[data-act="dlHtml"]'); await sleep(40);
   const rep = await A.read(A.getCap()); A.click('[data-act="edClose"]');
   ok('rapporten: "1 af 2 opvågninger faldt selv til ro" pr. nat', rep.includes('1 af 2 opvågninger faldt selv til ro'));
   A.click('.tabs [data-v="settings"]'); await sleep(5); A.click('[data-act="backupSheet"]'); await sleep(5); A.click('[data-act="backupDl"]'); await sleep(80);
   const csv = await A.read(A.getCap());
   ok('sikkerhedskopien har kolonnen "Faldt selv til ro" (Ja/Nej, tom hvis ikke angivet)', csv.includes('"Faldt selv til ro"') && csv.includes('"Ja"') && csv.includes('"Nej"'));
   const C = device('uC'); await sleep(40); C.d.getElementById('obName').value = 'Vincent';
   { const ie = C.d.getElementById('obInvite'); ie.value = invite(); ie.dispatchEvent(new C.w.Event('change', { bubbles: true })); } const inp = C.d.getElementById('obRestore'); Object.defineProperty(inp, 'files', { value: [new C.w.File([csv], 'kopi.csv', { type: 'text/csv' })], configurable: true });
   inp.dispatchEvent(new C.w.Event('change', { bubbles: true })); await sleep(80); C.click('[data-act="impGo"]'); await sleep(250);
   const nc = C.w.localStorage.getItem('babysovn:family'), all = [...ST.docs.entries()].filter(([p]) => p.startsWith(`families/${nc}/days/`)).flatMap(([, d]) => Object.values(d.sessions || {})).flatMap(s => s.wakings || []);
   ok('gendannet: markeringerne er bevaret, gamle opvågninger stadig "ikke angivet"', all.filter(w => w.self === true).length === 2 && all.filter(w => w.self === false).length === 2 && all.some(w => w.self == null), JSON.stringify(all.map(w => w.self))); }

 console.log('AJ. "Faldt selv til ro" tælles for hver registrering, uafhængigt af sammenlægningen');
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime(), Y = wallAt(T, -24, 0);
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00', mergeWake: 5 });
   put(code, 'n', 'night', wallAt(Y, 19.5, 0), wallAt(T, 6.5, 0), [
     { start: wallAt(T, 1.75, 0), end: wallAt(T, 1.75, 10), feed: true, self: false },
     { start: wallAt(T, 1.75, 10), end: wallAt(T, 2.5, 4), self: true },
     { start: wallAt(T, 4, 0), end: wallAt(T, 4.5, 0), self: false },
     { start: wallAt(T, 4.5, 2), end: wallAt(T, 4.5, 7), self: true } ]);
   await flush(); A.click('.tabs [data-v="days"]'); await sleep(10); A.click(`[data-act="openDay"][data-k="${key(T)}"]`); await sleep(10);
   const fl = $$(A, '.foldline').map(tx).find(t => t.includes('amning'));
   ok('amning + "selv", og 30 min hjælp + "selv": 2 samlede opvågninger, 2 selv til ro, 1 amning', !!fl && fl.startsWith('2 opvågninger · 2 selv til ro · 1 amning'), fl);
   A.click('.tabs [data-v="now"]'); await sleep(10); A.click('.tabs [data-v="insights"]'); await sleep(20);
   const ng = A.d.querySelector('[data-act="fold"][data-v="g:i-nat"]'); if (ng && ng.getAttribute('aria-expanded') !== 'true') { A.click('[data-act="fold"][data-v="g:i-nat"]'); await sleep(10); }
   const card = A.d.querySelector('.mcard[data-v="selfPct"]');
   ok('procenten tæller hver registrering: 2 af 4 = 50 %', !!card && tx(card.querySelector('.v')) === '50 %', card && tx(card)); }

 console.log('AK. Forslaget under en lur, linjens pil og "+ Note til i dag"');
 { reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now + 5*H), nightTo: hhmm(now - 6*H) });
   put(code, 'n0', 'night', now - 17*H, now - 7*H, []); put(code, 'a', 'nap', now - 5*H, now - 3*H - 45*M, []);
   put(code, 'b', 'nap', now - 20*M, null, []); // lur i gang
   await flush(); A.click('.tabs [data-v="now"]'); await sleep(20);
   const line = A.d.querySelector('.fcline');
   ok('under en lur: forslaget står stadig (vågner/væk ham + puttetid)', !!line && /^(Vågner|Væk Vincent) ca\. kl\. \d\d:\d\d · puttetid ca\. kl\. \d\d:\d\d/.test(tx(line)), line && tx(line));
   ok('puttetid og pil står samlet (brydes ikke fra hinanden)', !!line && !!line.querySelector('.nw .chev'));
   A.click('.fcline'); await sleep(10);
   ok('og "Hvorfor?" kan åbnes under luren', A.sheet().includes('Forslag til lur og puttetid'));
   A.click('[data-act="edClose"]'); await sleep(5);
   A.click('[data-act="openDay"][data-focus="note"]'); await sleep(20);
   ok('"+ Note til i dag": dagen åbnes med markøren i notefeltet', A.d.activeElement && A.d.activeElement.id === 'note');
   ok('mens der skrives, får siden plads til at rulle feltet op over tastaturet', A.d.body.classList.contains('typing'));
   A.d.getElementById('note').blur(); await sleep(10);
   ok('når man er færdig, forsvinder den ekstra plads igen', !A.d.body.classList.contains('typing')); }

 console.log('AL. Op for dagen om morgenen: knap under opvågningen og "Han sov ikke igen"');
 for (const [label, toEnd, since, want, lead] of [['i morgenvinduet (2 t før)', 60*M, 10*M, true, 120], ['3 t før, vindue 2 t: før vinduet', 3*H, 40*M, false, 120], ['3 t før, vindue 4 t: i vinduet', 3*H, 10*M, true, 240], ['midt om natten', 6*H, 40*M, false, 120]]) {
   reset(); const { A, code } = await family('Vincent'); const now = Date.now();
   setSettings(code, { nightFrom: hhmm(now - 8*H), nightTo: hhmm(now + toEnd), morningLead: lead });
   put(code, 'n', 'night', now - 7*H, null, [{ start: now - since, end: null, self: false }]); await flush();
   A.click('.tabs [data-v="now"]'); await sleep(10);
   const btn = A.d.querySelector('.upbtn');
   ok(`${label}: knappen "Op for dagen" ${want ? 'vises' : 'vises ikke'} (samme vindue som det lange tryk)`, !!btn === want && (A.d.querySelector('.orb').dataset.long === '1') === want, btn && tx(btn));
   if (want) {
     A.click('[data-act="upNow"]'); await sleep(40);
     if (A.d.querySelector('#sheet [data-act="cfYes"]')) { A.click('#sheet [data-act="cfYes"]'); await sleep(40); }
     const s = sess(code, 'n');
     ok(`${label}: natten slutter, da han vågnede, og opvågningen fjernes`, s.end === now - since && !(s.wakings || []).some(w => w.start === now - since), JSON.stringify([s.end - now, s.wakings]));
   } }
 { reset(); const { A, code } = await family('Vincent'); const b = new Date(); b.setHours(0,0,0,0); const T = b.getTime(), Y = wallAt(T, -24, 0);
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00' });
   put(code, 'n', 'night', wallAt(Y, 19.5, 0), wallAt(T, 6.75, 0), [{ start: wallAt(T, 2, 0), end: wallAt(T, 2, 10) }, { start: wallAt(T, 5, 40), end: wallAt(T, 6, 5) }]); await flush();
   A.click('.tabs [data-v="days"]'); await sleep(10); A.click(`[data-act="openDay"][data-k="${key(T)}"]`); await sleep(10);
   $$(A, '.foldline').find(f => tx(f).includes('opvågning')).click(); await sleep(10);
   $$(A, '.wrow')[0].click(); await sleep(10);
   ok('"Han sov ikke igen" vises ikke for en tidligere opvågning', !A.d.querySelector('[data-act="wkUpHere"]'));
   A.click('[data-act="edClose"]'); await sleep(5); $$(A, '.wrow')[1].click(); await sleep(10);
   const l = A.d.querySelector('[data-act="wkUpHere"]');
   ok('nattens sidste opvågning: "Han sov ikke igen · op for dagen kl. 05:40"', !!l && tx(l).includes('op for dagen kl. 05:40'), l && tx(l));
   A.click('[data-act="wkUpHere"]'); await sleep(40);
   const s = sess(code, 'n');
   ok('natten slutter 05:40, opvågningen er fjernet, den tidligere bevaret', s.end === wallAt(T, 5, 40) && s.wakings.length === 1 && s.wakings[0].start === wallAt(T, 2, 0), JSON.stringify(s.wakings));
   ok('beskeden "Op for dagen" vises (med Fortryd/−5/Ret)', A.toast().startsWith('Op for dagen'), A.toast()); }


 console.log('AP. Søvnbåndene passer med tidsaksen på en dag med 25 timer (25. okt.)');
 { reset(); const { A, code } = await family('Vincent'); const T = new Date(2026, 9, 25).getTime(), Y = new Date(2026, 9, 24).getTime();
   const NOW = wallAt(T, 14, 42), realNow = A.w.Date.now; A.w.Date.now = () => NOW;
   setSettings(code, { nightFrom: '19:00', nightTo: '07:00' });
   for (let i = 1; i <= 7; i++) { const D = wallAt(Y, -24 * (i - 1), 0); put(code, 'h' + i, 'night', wallAt(D, -4.5, 0), wallAt(D, 6, 45), []); put(code, 'a' + i, 'nap', wallAt(D, 9, 15), wallAt(D, 10, 30), []); }
   put(code, 'n0', 'night', wallAt(Y, 19, 30), wallAt(T, 6, 45), []); put(code, 'x', 'nap', wallAt(T, 9, 15), wallAt(T, 10, 30), []); await flush();
   A.click('.tabs [data-v="days"]'); await sleep(10); A.click('.tabs [data-v="now"]'); await sleep(20);
   const nowRect = A.d.querySelector('.bar rect.b-now'), x = nowRect ? (+nowRect.getAttribute('x') + 2) / 1440 : -1;
   ok('Nu-båndet: "nu" står ved 14:42 på aksen (61,25 %)', Math.abs(x - 882 / 1440) < 0.002, (x * 100).toFixed(2) + ' %');
   const nap = [...A.d.querySelectorAll('.bar rect.b-nap')].map(r2 => +r2.getAttribute('x')).sort((a, b) => a - b)[0];
   ok('Nu-båndet: luren kl. 09:15 står ved 09:15 på aksen', Math.abs(nap - 555) < 1.5, nap);
   A.click('.fcline'); await sleep(30);
   const lbl = A.d.querySelector('#sheet .fcnow-lbl'), left = lbl ? parseFloat(lbl.style.left) : -1;
   ok('"Hvorfor?": nu-markeringen står ved 14:42 (61,25 %)', Math.abs(left - 61.25) < 0.1, left);
   A.w.Date.now = realNow; }
 done();
})().catch(e => { console.log('EXC', e.stack); process.exit(1); });
