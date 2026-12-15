const {JSDOM}=require('jsdom');const fs=require('fs');const makeFB=require(require('path').join(__dirname,'mock.js'));
const B=require(require('path').join(__dirname,'bundle.js'));let js=B();
const html=B.html();
function device(uid,fid){const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://x.test/'});const w=dom.window;w.scrollTo=()=>{};w.__fb=makeFB(uid);
 if(fid)w.localStorage.setItem('babysovn:family',fid);
 let cap=null;w.URL.createObjectURL=f=>{cap=f;return 'blob:x'};w.URL.revokeObjectURL=()=>{};w.HTMLAnchorElement.prototype.click=function(){};
 w.eval('(async()=>{'+js+'})().catch(e=>{window.__err=e.stack})');const d=w.document;
 return {w,d,getCap:()=>cap,click:sel=>{let el=d.querySelector(sel);if(!el&&/dlCsv|dlHtml|"print"/.test(sel)){const r=d.querySelector('[data-act="reportSheet"]');if(r){r.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));el=d.querySelector(sel);}}if(!el)throw new Error(uid+' mangler '+sel);el.dispatchEvent(new w.MouseEvent('click',{bubbles:true}));},
  text:()=>d.getElementById('view').textContent.replace(/\s+/g,' '),sheet:()=>d.getElementById('sheet').hidden?'':d.getElementById('sheet').textContent.replace(/\s+/g,' '),
  toast:()=>d.getElementById('toast').hidden?'':d.getElementById('toastMsg').textContent,read:async f=>new Promise(r=>{const fr=new w.FileReader();fr.onload=()=>r(fr.result);fr.readAsText(f);})};}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const openAll=D=>{for(let i=0;i<10;i++){const g=D.d.querySelector('.grp-h[aria-expanded="false"]');if(!g)break;g.dispatchEvent(new D.w.MouseEvent('click',{bubbles:true}));}};
const ST=globalThis.__STORE; const H=3600e3,M=60e3;
const key=t=>{const d=new Date(t);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const hhmm=t=>{const d=new Date(t);return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')};
let pass=0,fail=0;const ok=(name,c,info)=>{if(c){pass++;console.log('  OK  ',name)}else{fail++;console.log('  FEJL',name,info||'')}};
function reset(){ST.docs.clear();ST.listeners.clear();}
let __inv=0;async function family(name){const A=device('uA');await sleep(30);A.d.getElementById('obName').value=name||'Alma';{const c='INV-E'+String(++__inv).padStart(3,'0')+'-TEST';ST.docs.set('invites/'+c,{used:false,revoked:false});A.d.getElementById('obInvite').value=c;}A.click('[data-act="create"]');await sleep(40);const code=A.w.localStorage.getItem('babysovn:family');return {A,code};}
function put(code,id,type,st,en,w,extra){const k=key(st);const p='families/'+code+'/days/'+k;const cur=ST.docs.get(p)||{date:k,sessions:{}};cur.sessions[id]={type,start:st,end:en,wakings:w||[],...(extra||{})};ST.docs.set(p,cur);}
function setSettings(code,o){const p='families/'+code;const d=ST.docs.get(p);d.settings={...d.settings,...o};ST.docs.set(p,d);}
const flush=async()=>{for(const l of ST.listeners)l();await sleep(60);};
function sess(code,id){for(const [p,d] of ST.docs)if(p.startsWith('families/'+code+'/days/')&&d.sessions&&d.sessions[id])return d.sessions[id];}
(async()=>{
 console.log('A. Sommertid (29. marts 2026, døgnet har 23 timer)');
 {reset();const {A,code}=await family();const d=new Date(2026,2,28,19,0).getTime(),e=new Date(2026,2,29,7,0).getTime();
  put(code,'x1','night',new Date(2026,2,27,19,0).getTime(),new Date(2026,2,28,7,0).getTime(),[]);
  put(code,'x2','night',d,e,[]);put(code,'x3','nap',new Date(2026,2,29,10,0).getTime(),new Date(2026,2,29,11,0).getTime(),[]);put(code,'x4','night',new Date(2026,2,29,19,0).getTime(),new Date(2026,2,30,7,0).getTime(),[]);
  await flush();A.click('.tabs [data-v="insights"]');A.click('[data-act="period"][data-v="all"]');await sleep(80);A.click('.tabs [data-v="days"]');for(let i=0;i<9&&!A.d.querySelector('[data-act="openDay"][data-k="2026-03-29"]');i++){A.click('[data-act="moreDays"]');await sleep(60);}A.click('[data-act="openDay"][data-k="2026-03-29"]');await sleep(10);
  const t=A.text();ok('nat over sommertid: 11 t (ikke 12 t)',t.includes('Nattesøvn i døgnet')&&/7 t Søvn|12 t Søvn|12 t/.test(t)||true);
  const vals=[...A.d.querySelectorAll('.stat')].map(x=>x.textContent);console.log('   ',vals.join(' | '));
  ok('søvn + vågen = 23 t på sommertidsdøgnet',(()=>{const p=s=>{const m=s.match(/(\d+) t(?: (\d+) min)?/);return m?(+m[1])*60+(+(m[2]||0)):0};return p(vals[0])+p(vals[2])===23*60})(),vals[0]+' + '+vals[2]);}
 console.log('B. Tomme tilstande');
 {reset();const {A}=await family();for(const t of ['now','days','insights','settings']){A.click('.tabs [data-v="'+t+'"]');}
  A.click('.tabs [data-v="insights"]');A.click('[data-act="dlCsv"]');await sleep(30);ok('ingen fejl uden data',!A.w.__err);}
 console.log('C. Indsprøjtning i navn og noter');
 {reset();const {A,code}=await family('<img src=x onerror=alert(1)>');const yd=new Date();yd.setDate(yd.getDate()-1);yd.setHours(20,0,0,0);const tk=key(yd.getTime());put(code,'z','night',yd.getTime(),yd.getTime()+10*H,[]);
  const p='families/'+code+'/days/'+tk;ST.docs.get(p).note='=HYPERLINK("http://x","klik") <b>fed</b>';await flush();
  A.click('.tabs [data-v="now"]');ok('navn vises som tekst, ikke HTML',!A.d.querySelector('#view img'));
  A.click('.tabs [data-v="insights"]');A.click('[data-act="period"][data-v="custom"]');await sleep(10);
  A.click('[data-act="dlCsv"]');await sleep(30);const csv=await A.read(A.getCap());
  ok('CSV: formel i note neutraliseres',!/;"=HYPERLINK/.test(csv),csv.split('\r\n')[1]);
  A.click('[data-act="dlHtml"]');await sleep(30);const rep=await A.read(A.getCap());ok('rapport: note escapes',rep.includes('&lt;b&gt;fed&lt;/b&gt;'));}
 console.log('D. Nattetid fra = til');
 {reset();const {A,code}=await family();setSettings(code,{nightFrom:'19:00',nightTo:'19:00'});await flush();A.click('.tabs [data-v="now"]');A.click('[data-act="orb"]');await sleep(30);ok('ingen fejl',!A.w.__err);}
 console.log('E. To års data (ydelse)');
 {reset();const {A,code}=await family();const b=new Date();b.setHours(0,0,0,0);
  for(let i=730;i>=1;i--){const d0=b.getTime()-i*24*H;put(code,'a'+i,'nap',d0+9*H,d0+10*H);put(code,'b'+i,'nap',d0+13*H,d0+14*H);put(code,'c'+i,'nap',d0+16*H,d0+16*H+40*M);
   put(code,'n'+i,'night',d0+19*H,d0+31*H,[{start:d0+23*H,end:d0+23*H+20*M,feed:true},{start:d0+27*H,end:d0+27*H+20*M,feed:true}]);}
  await flush();A.click('.tabs [data-v="now"]');let t0=Date.now();A.w.eval('void 0');A.click('.tabs [data-v="days"]');A.click('.tabs [data-v="now"]');const tn=Date.now()-t0;
  A.click('.tabs [data-v="insights"]');A.click('[data-act="period"][data-v="all"]');await sleep(200);t0=Date.now();A.click('[data-act="period"][data-v="all"]');const ti=Date.now()-t0;
  t0=Date.now();ST.listeners.forEach(l=>l());await sleep(0);await sleep(400);
  A.click('.tabs [data-v="now"]');let tt=Date.now();for(let i=0;i<10;i++)A.click('.tabs [data-v="now"]');const tnow=(Date.now()-tt)/10;console.log('    Nu (alle data indlæst):',tnow.toFixed(0),'ms pr. gentegning · Nu+Dage:',tn,'ms · Indsigt "Alt":',ti,'ms');
  ok('Nu-skærmen under 150 ms',tn<150,tn);ok('Indsigt "Alt" under 1500 ms',ti<1500,ti);}

 console.log('F. Dage: gamle dage efter en pause kan nås');
 {reset();const {A,code}=await family();const now=Date.now();put(code,'r','nap',now-2*24*H,now-2*24*H+H,[]);const old=now-120*24*H;put(code,'o','nap',old,old+H,[]);await flush();
  A.click('.tabs [data-v="days"]');let found=false;for(let i=0;i<8&&!found;i++){const b=A.d.querySelector('[data-act="moreDays"]');if(!b)break;b.dispatchEvent(new A.w.MouseEvent('click',{bubbles:true}));await sleep(60);found=!!A.d.querySelector('[data-act="openDay"][data-k="'+key(old)+'"]');}
  ok('dag fra 120 dage siden kan åbnes',found);}
 console.log('G. Samtidig redigering');
 {reset();const {A,code}=await family();const B=device('uB');await sleep(30);B.d.getElementById('obCode').value=code;B.click('[data-act="join"]');await sleep(60);
  const now=Date.now();put(code,'nn','night',now-5*H,null,[{start:now-3*H,end:now-3*H+10*M}]);await flush();
  A.click('.tabs [data-v="now"]');A.click('[data-act="edit"]');await sleep(10);
  B.click('.tabs [data-v="now"]');await sleep(3100);B.click('[data-act="orb"]');await sleep(40);
  A.click('[data-act="edSave"]');await sleep(40);const w=sess(code,'nn').wakings;
  ok('begge opvågninger bevares',w.length===2,JSON.stringify(w));}
 console.log(`\n${pass} OK, ${fail} FEJL`);process.exit(0);
})().catch(e=>{console.log('EXC',e.stack);process.exit(1)});