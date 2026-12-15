// useFixedClock(): fast "nu" (onsdag 30. sep. 2026 kl. 13:00; ingen skift mellem sommer- og vintertid i de 90 dage før), så en
// testfil giver samme resultat, uanset hvilken dag den køres. Tiden går stadig (forskydning, ikke stop). Bruges af
// features-*.test.js; de øvrige testfiler bruger det rigtige ur. Tests af selve tidsskiftet har egne faste datoer.
const __RealDate = Date, __OFF = new __RealDate(2026, 8, 30, 13, 0, 0).getTime() - __RealDate.now();
const fixDate = D => class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + __OFF); } static now() { return D.now() + __OFF; } };
let __fixed = false;
// Slås til af testfiler, der skal være uafhængige af dagens dato (features-*.test.js).
function useFixedClock() {
  if (__fixed) return;
  __fixed = true;
  global.Date = fixDate(__RealDate);
}
// Fælles testopsætning: simuleret Firebase, telefoner (jsdom med appens moduler) og hjælpefunktioner.
// Bruges af integrations-, funktions-, genforbindelses-, optagelses- og abe-testene.
const {JSDOM}=require('jsdom');const fs=require('fs');const makeFB=require(require('path').join(__dirname,'mock.js'));
const B=require(require('path').join(__dirname,'bundle.js'));let js=B();
const html=B.html();
function device(uid,fid){const dom=new JSDOM(html,{runScripts:'outside-only',pretendToBeVisual:true,url:'https://x.test/'});const w=dom.window;if(__fixed)w.Date=fixDate(w.Date);w.Date.now=()=>Date.now();w.scrollTo=()=>{};w.__fb=makeFB(uid);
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
function reset(){ST.docs.clear();ST.listeners.clear();ST.cacheFirst=false;}
// Ubrugt invitation i attrappen, så en ny familie kan oprettes (som i appen kræver en invitation).
let __inv=0;function invite(){const c='INV-T'+String(++__inv).padStart(3,'0')+'-TEST';ST.docs.set('invites/'+c,{used:false,revoked:false,note:'test',createdAt:Date.now()});return c;}
async function family(name){const A=device('uA');await sleep(30);A.d.getElementById('obName').value=name||'Alma';A.d.getElementById('obInvite').value=invite();A.click('[data-act="create"]');await sleep(40);const code=A.w.localStorage.getItem('babysovn:family');return {A,code};}
function put(code,id,type,st,en,w,extra){const k=key(st);const p='families/'+code+'/days/'+k;const cur=ST.docs.get(p)||{date:k,sessions:{}};cur.sessions[id]={type,start:st,end:en,wakings:w||[],...(extra||{})};ST.docs.set(p,cur);}
function setSettings(code,o){const p='families/'+code;const d=ST.docs.get(p);d.settings={...d.settings,...o};ST.docs.set(p,d);}
const flush=async()=>{for(const l of ST.listeners)l();await sleep(60);};
// Venter, til en betingelse er opfyldt (højst 2 s), i stedet for et fast antal millisekunder.
const until=async(f,ms=2000)=>{const t0=Date.now();while(!f()&&Date.now()-t0<ms)await sleep(20);return f();};
function sess(code,id){for(const [p,d] of ST.docs)if(p.startsWith('families/'+code+'/days/')&&d.sessions&&d.sessions[id])return d.sessions[id];}

// Afslutter en testfil med en opsummering og fejlkode 1, hvis noget fejlede.
function done(){console.log(`\n${pass} OK, ${fail} FEJL`);process.exit(fail?1:0);}
module.exports={fixDate,useFixedClock,invite,JSDOM,fs,makeFB,B,js,html,device,sleep,openAll,ST,H,M,key,hhmm,ok,reset,family,put,setSettings,flush,until,sess,done};
