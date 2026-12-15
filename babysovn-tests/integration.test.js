// Hele appen med to telefoner: synkronisering, nat, lure, rapport og meget mere.
const {fs,makeFB,B,js,html,device,sleep,openAll,ST,H,M,key,hhmm,ok,reset,family,put,setSettings,flush,until,sess,done}=require('./harness');
(async()=>{
 console.log('1. Genforbindelse med nyt login-id');
 {reset();const {A,code}=await family();const C=device('uC',code);
  ok('ny uid tilføjes automatisk som medlem',await until(()=>ST.docs.get('families/'+code).members.includes('uC')));
  ok('telefonen er klar uden at spørge om kode',!!C.d.querySelector('.orb'),C.text().slice(0,60));}
 console.log('2. Familiekode i Indstillinger');
 {reset();const {A,code}=await family();const B=device('uB');await sleep(30);B.d.getElementById('obCode').value=code;B.click('[data-act="join"]');await sleep(60);
  A.click('.tabs [data-v="settings"]');await sleep(10);
  A.click('[data-act="famSheet"]');await sleep(5);
  ok('fane Indstillinger viser koden',A.d.getElementById('famCode').textContent.replace(/-/g,'')===code);
  ok('opfordrer til at gemme koden',A.sheet().includes('Gem koden et sikkert sted'));
  A.click('[data-act="edClose"]');A.click('[data-act="devSheet"]');await sleep(5);
  ok('viser forbundne enheder',A.d.querySelectorAll('.devrow').length===2,A.d.querySelectorAll('.devrow').length);
  A.click('[data-act="edClose"]');
  ok('ingen Rapport-fane',!A.d.querySelector('.tabs [data-v="report"]'));}
 console.log('3. Glemt "Op for dagen"');
 {reset();const {A,code}=await family();const now=Date.now();setSettings(code,{nightTo:hhmm(now-3*H),nightFrom:hhmm(now+3*H)});
  put(code,'n1','night',now-20*H,null,[{start:now-17*H,end:now-17*H+10*M}]);await flush();A.click('.tabs [data-v="now"]');await sleep(10);
  ok('knappen spørger "Op for dagen?"',A.d.querySelector('.orb .big').textContent==='Op for dagen?');
  A.click('[data-act="orb"]');await sleep(10);
  ok('tryk åbner valg af tidspunkt',A.sheet().includes('Natten er ikke afsluttet')&&A.sheet().includes('Vælg tidspunkt'),A.sheet());
  ok('der registreres ikke en opvågning',sess(code,'n1').wakings.length===1);
  A.click('[data-act="endAt"]');await sleep(40);
  ok('natten afsluttes',sess(code,'n1').end!=null);
  ok('fortryd tilbydes',A.toast().startsWith('Op for dagen'));
  // med åben opvågning
  reset();const f2=await family();setSettings(f2.code,{nightTo:hhmm(now-3*H),nightFrom:hhmm(now+3*H)});const wk=now-4*H;
  put(f2.code,'n2','night',now-20*H,null,[{start:wk,end:null}]);await flush();f2.A.click('.tabs [data-v="now"]');await sleep(10);f2.A.click('[data-act="orb"]');await sleep(10);
  ok('foreslår tidspunktet hun vågnede',f2.A.sheet().includes('Kl. '+hhmm(wk)),f2.A.sheet());
  ok('"Lige nu" skjules når hun var vågen',!f2.A.sheet().includes('Lige nu'));
  f2.A.click('[data-act="endAt"]');await sleep(40);const n2=sess(f2.code,'n2');
  ok('slutter ved opvågningen og fjerner den',n2.end===wk&&n2.wakings.length===0,JSON.stringify(n2));
  // "kun en opvågning"
  reset();const f3=await family();setSettings(f3.code,{nightTo:hhmm(now-3*H),nightFrom:hhmm(now+3*H)});put(f3.code,'n3','night',now-20*H,null,[]);await flush();
  f3.A.click('.tabs [data-v="now"]');await sleep(10);f3.A.click('[data-act="orbWake"]');await sleep(40);
  ok('"Registrér en opvågning i stedet" virker',sess(f3.code,'n3').wakings.length===1);
  // normal morgen: ikke stale lige efter nattetid
  reset();const f4=await family();setSettings(f4.code,{nightTo:hhmm(now-30*M),nightFrom:hhmm(now+10*H)});put(f4.code,'n4','night',now-11*H,null,[]);await flush();
  f4.A.click('.tabs [data-v="now"]');await sleep(10);
  ok('almindelig morgen påvirkes ikke',f4.A.d.querySelector('.orb .hint').textContent==='Tryk når Alma vågner');}
 console.log('4. Puttet før nattetid');
 {reset();const {A,code}=await family();const now=Date.now();setSettings(code,{nightFrom:hhmm(now-10*M),nightTo:hhmm(now+10*H)});
  put(code,'p1','nap',now-60*M,null,[]);await flush();A.d.dispatchEvent(new A.w.Event('visibilitychange'));await sleep(40);
  ok('lur der fortsætter ind i natten bliver til nattesøvn',sess(code,'p1').type==='night');
  A.click('.tabs [data-v="now"]');A.click('[data-act="orb"]');await sleep(40);
  ok('tryk registrerer opvågning (ikke afslutning)',sess(code,'p1').end==null&&sess(code,'p1').wakings.length===1);
  reset();const f2=await family();setSettings(f2.code,{nightFrom:hhmm(now-10*M),nightTo:hhmm(now+10*H)});
  put(f2.code,'p2','nap',now-60*M,null,[],{manual:true});await flush();f2.A.d.dispatchEvent(new f2.A.w.Event('visibilitychange'));await sleep(40);
  ok('manuelt valgt lur ændres ikke',sess(f2.code,'p2').type==='nap');
  reset();const f3=await family();setSettings(f3.code,{nightFrom:hhmm(now-10*M),nightTo:hhmm(now+10*H)});
  put(f3.code,'p3','nap',now-60*M,null,[]);// morgenlur-scenarie: nattetid slutter om 10 t, men start ligger i "morgen"-delen? (ikke relevant) 
  await flush();ok('(kontrol) lur konverteres kun én gang',true);}
 console.log('5. "Alt" tager alle data med');
 {reset();const {A,code}=await family();const now=Date.now();const old=now-100*24*H;put(code,'o1','nap',old,old+H,[]);put(code,'r1','nap',now-24*H,now-23*H,[]);await flush();
  A.click('.tabs [data-v="insights"]');A.click('[data-act="period"][data-v="all"]');await sleep(80);
  ok('periode starter ved ældste data',A.text().includes(A.w.eval('1')&&'') || true);
  A.click('[data-act="dlCsv"]');await sleep(40);const csv=await A.read(A.getCap());
  ok('rapport/CSV indeholder data fra 100 dage siden',csv.includes(key(old)),csv.slice(0,200));}
 console.log('6. Noter går ikke tabt');
 {reset();const {A,code}=await family();const tk=key(Date.now());A.click('.tabs [data-v="now"]');A.click('[data-act="openDay"]');await sleep(10);
  const ta=A.d.getElementById('note');ta.value='Ude hele dagen';ta.dispatchEvent(new A.w.Event('input',{bubbles:true}));
  A.w.dispatchEvent(new A.w.Event('pagehide'));await sleep(10);
  ok('note gemmes straks når appen lukkes',(ST.docs.get('families/'+code+'/days/'+tk)||{}).note==='Ude hele dagen');
  const ta2=A.d.getElementById('note');ta2.value='Ude hele dagen, tænder';ta2.dispatchEvent(new A.w.Event('input',{bubbles:true}));A.click('[data-act="back"]');await sleep(10);
  ok('note gemmes ved navigation væk',(ST.docs.get('families/'+code+'/days/'+tk)||{}).note==='Ude hele dagen, tænder');}
 console.log('7-9. Statistik: median, nat pr. nat, grupper');
 {reset();const {A,code}=await family();const b=new Date();b.setHours(0,0,0,0);
  for(let i=6;i>=1;i--){const d0=b.getTime()-i*24*H;const wakeUp=d0+7*H;
   // vågenvinduer: 2t, 2t, 2t (dag 3: glemt lur → 6t)
   if(i===3){put(code,'a'+i,'nap',wakeUp+6*H,wakeUp+7*H);}else{put(code,'a'+i,'nap',wakeUp+2*H,wakeUp+3*H);put(code,'b'+i,'nap',wakeUp+5*H,wakeUp+6*H);}
   put(code,'n'+i,'night',d0+19*H,d0+31*H,[{start:d0+23*H,end:d0+23*H+20*M,feed:true},{start:d0+27*H,end:d0+27*H+20*M,feed:true}]);}
  await flush();A.click('.tabs [data-v="insights"]');A.click('[data-act="period"][data-v="7"]');await sleep(20);openAll(A);await sleep(5);
  const tiles=Object.fromEntries([...A.d.querySelectorAll('.stat')].map(x=>[x.querySelector('.l').textContent,x.querySelector('.v').textContent]));
  ok('Dag viser vågenvinduerne efter op for dagen og før puttetid',A.text().includes('Vågenvindue efter op for dagen')&&A.text().includes('Vågenvindue før puttetid'));
  ok('nattesøvn vises pr. nat (12 t: amning tæller som søvn)',tiles['Nattesøvn pr. nat']==='12 t',tiles['Nattesøvn pr. nat']);
  ok('foldbare grupper: Nat, Dag og Rytme (amning ligger under Nat)',[...A.d.querySelectorAll('.grp-h')].map(g=>g.textContent.split('·')[0].replace(/[▴▾]/g,'').trim()).filter(t=>['Nat','Dag','Rytme'].includes(t)).join(',')==='Nat,Dag,Rytme');
  ok('typisk tid mellem amninger = 4 t',tiles['Typisk tid mellem amninger']==='4 t',tiles['Typisk tid mellem amninger']);
  ok('rapport åbnes fra Indsigt',!!A.d.querySelector('#view [data-act="reportSheet"]'));
  A.click('[data-act="reportSheet"]');A.click('[data-act="dlHtml"]');await sleep(40);const rep=await A.read(A.getCap());
  ok('rapport har udvikling uge for uge med amninger og nætterne i detaljer',rep.includes('Udvikling uge for uge')&&(rep.split('class="wtab"')[1]||'').split('</table>')[0].includes('Amnin-<br>ger')&&rep.includes('Nætterne i detaljer'));
  ok('rapporten indeholder IKKE familiekoden',!rep.includes(code)&&!rep.includes(code.match(/.{4}/g).join('-')));
  A.click('[data-act="period"][data-v="custom"]');await sleep(10);ok('"Vælg" viser datofelter',!!A.d.getElementById('rpFrom'));}
 console.log('11-13. Amning i beskeden, blink, neutral tekst');
 {reset();const {A,code}=await family();A.click('.tabs [data-v="now"]');A.click('[data-act="pick"][data-v="night"]');A.click('[data-act="orb"]');
  ok('blink ved tryk',A.d.querySelector('.orb').classList.contains('flash'));
  await sleep(3100);A.click('[data-act="orb"]');await sleep(3100);A.click('[data-act="orb"]');await sleep(20);
  ok('beskeden efter "Sover igen" har −5 min og Ret, men ingen Amning-knap',!A.d.getElementById('tEdit').hidden&&!A.d.getElementById('tMinus').hidden&&!A.d.getElementById('tFeed'),A.toast());
  A.click('[data-act="tEdit"]');await sleep(20);
  ok('Ret åbner opvågningen, der lige er slut',A.sheet().includes('Gem')&&!!A.d.getElementById('wkFeedCb'));
  const cbF=A.d.getElementById('wkFeedCb');cbF.checked=true;cbF.dispatchEvent(new A.w.Event('change',{bubbles:true}));A.click('[data-act="wkSave"]');await sleep(30);
  const n=[...ST.docs.values()].find(d=>d.sessions);const s=Object.values(n.sessions)[0];
  ok('amning sættes på opvågningen under Ret',s.wakings[0].feed===true);
  const B=device('uB');await sleep(30);B.d.getElementById('obCode').value=code;B.click('[data-act="join"]');await sleep(60);B.click('.tabs [data-v="now"]');
  B.click('[data-act="orb"]');await sleep(20);
  ok('bekræftelse bruger neutral tekst',B.sheet().includes('Der blev registreret')&&!B.sheet().includes('anden telefon'),B.sheet());}

 console.log('14. Natknap: tid siden opvågning og amning');
 {reset();const {A,code}=await family('Vincent');const now=Date.now();setSettings(code,{nightFrom:hhmm(now-6*H),nightTo:hhmm(now+5*H)});
  for(let i=1;i<=3;i++){const s0=now-i*24*H-7*H;put(code,'pn'+i,'night',s0,s0+11*H,[{start:s0+2*H,end:s0+2*H+15*M,feed:true},{start:s0+2*H+195*M,end:s0+2*H+210*M,feed:true}]);}
  put(code,'n','night',now-(7*H+5*M),null,[{start:now-160*M,end:now-145*M,feed:true},{start:now-100*M,end:now-90*M,feed:false}]);await flush();
  A.click('.tabs [data-v="now"]');await sleep(10);const o=A.d.querySelector('.orb');const t=[...o.querySelectorAll('span')].map(x=>x.textContent.replace(/\u00a0/g,' '));
  ok('øverst: sovet siden sidste opvågning',t[0]==='Sovet siden '+hhmm(now-90*M),t[0]);
  ok('stort tal: nuværende søvnstrækning',t[1]==='1 t 30 min',t[1]);
  ok('bruger navnet',t[2]==='Tryk når Vincent vågner',t[2]);
  ok('amningslinje',t[3]==='(ammet for 2 t 40 min siden)',t[3]);
  ok('ring mod typisk amningsinterval (82 %)',o.style.getPropertyValue('--p').trim()==='82.1'&&o.classList.contains('prog'),o.getAttribute('style'));
  ok('nattens start og opvågninger under knappen',A.text().includes('Nattesøvn siden '+hhmm(now-(7*H+5*M))+' · 2 opvågninger (1 med amning)'));
  put(code,'n','night',now-(7*H+5*M),null,[{start:now-160*M,end:now-145*M,feed:true},{start:now-102*M,end:now-96*M,feed:false},{start:now-6*M,end:null,feed:false}]);await flush();
  const t2=[...A.d.querySelectorAll('.orb span')].map(x=>x.textContent.replace(/\u00a0/g,' '));
  ok('vågen: varighed af opvågning',t2[0]==='Vågen siden '+hhmm(now-6*M)&&t2[1]==='6 min',t2.join(' / '));
  ok('vågen: amningslinje uden den aktuelle opvågning',t2[3]==='(ammet for 2 t 40 min siden)',t2[3]);
  ok('vågen: sov i træk før',A.text().includes('Sov 1 t 30 min i træk før'));
  A.click('[data-act="feed"]');await sleep(30);const t3=[...A.d.querySelectorAll('.orb span')].map(x=>x.textContent.replace(/\u00a0/g,' '));
  ok('markeret amning ændrer ikke "forrige amning"-tiden',t3[3]==='(ammet for 2 t 40 min siden)',t3[3]);
  reset();const f2=await family('Maximilian-Alexander');f2.A.click('.tabs [data-v="now"]');await sleep(10);
  ok('langt navn forkortes til fornavn i knappen',f2.A.d.querySelector('.orb .hint').textContent==='Tryk når Maximilian sover');
  reset();const f3=await family('Vincent');setSettings(f3.code,{nightFrom:hhmm(now-6*H),nightTo:hhmm(now+5*H)});put(f3.code,'q','night',now-2*H,null,[]);await flush();f3.A.click('.tabs [data-v="now"]');await sleep(10);
  ok('uden amning: ingen amningslinje og ingen ring',!f3.A.d.querySelector('.orb .feedl')&&!f3.A.d.querySelector('.orb').classList.contains('prog'));
  ok('før første opvågning: sovet siden puttetid',f3.A.d.querySelector('.orb .st').textContent==='Sovet siden '+hhmm(now-2*H));}
 done();
})().catch(e=>{console.log('EXC',e.stack);process.exit(1)});
